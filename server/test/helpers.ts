import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { buildApp } from "../src/app.js";
import { loadConfig, type Config } from "../src/config.js";
import { randomToken, sha256 } from "../src/crypto.js";
import { createPool } from "../src/db.js";
import type { Mail, Mailer } from "../src/mailer.js";
import { runMigrations } from "../src/migrate.js";
import { FakeReviewProvider } from "../src/providers/fake.js";
import type { ReviewProvider } from "../src/providers/types.js";
import type { Role } from "../src/roles.js";

const TEST_URL = process.env.TEST_DATABASE_URL;
if (!TEST_URL || !/_test\b/.test(TEST_URL)) {
  throw new Error("TEST_DATABASE_URL must be set and name a *_test database (it is wiped).");
}

let prepared = false;
async function prepareDatabase() {
  if (prepared) return;
  const url = new URL(TEST_URL!);
  const dbName = url.pathname.slice(1);
  url.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  const { rowCount } = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
  if (!rowCount) await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  const c = new pg.Client({ connectionString: TEST_URL });
  await c.connect();
  await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await c.end();
  await runMigrations(TEST_URL!, () => {});
  prepared = true;
}

export class CaptureMailer implements Mailer {
  sent: Mail[] = [];
  async send(mail: Mail) {
    this.sent.push(mail);
  }
}

export async function setup(overrides: Partial<Config> = {}, provider?: ReviewProvider) {
  await prepareDatabase();
  const config: Config = {
    ...loadConfig(),
    databaseUrl: TEST_URL!,
    logLevel: "silent",
    fakeGoogleFile: join(mkdtempSync(join(tmpdir(), "avis-test-")), "fake-google.json"),
    allowSelfValidation: true,
    ...overrides,
  };
  const pool = createPool(TEST_URL!);
  await pool.query(
    `TRUNCATE activity_log, notes, replies, review_content, reply_templates, sessions,
              google_credentials, google_summary, oidc_logins, referrals, departments, patient_messages, reviews, users RESTART IDENTITY CASCADE`,
  );
  const fake = new FakeReviewProvider(config.fakeGoogleFile);
  const mailer = new CaptureMailer();
  const app = await buildApp({ config, pool, provider: provider ?? fake, mailer });

  const users: Record<Role, { id: number; cookie: string }> = {} as never;
  for (const role of ["writer", "validator", "admin"] as Role[]) {
    const { rows } = await pool.query<{ id: number }>(
      "INSERT INTO users (email, name, role) VALUES ($1, $2, $3) RETURNING id",
      [`${role}@hopital.test`, `Test ${role}`, role],
    );
    const token = randomToken();
    await pool.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [
      sha256(token),
      rows[0]!.id,
    ]);
    users[role] = { id: rows[0]!.id, cookie: `avis_session=${token}` };
  }

  const as = (role: Role) => ({
    get: (url: string) => app.inject({ method: "GET", url, headers: { cookie: users[role].cookie } }),
    post: (url: string, payload?: object) =>
      app.inject({ method: "POST", url, payload: payload ?? {}, headers: { cookie: users[role].cookie } }),
    put: (url: string, payload: object) => app.inject({ method: "PUT", url, payload, headers: { cookie: users[role].cookie } }),
    patch: (url: string, payload: object) => app.inject({ method: "PATCH", url, payload, headers: { cookie: users[role].cookie } }),
  });

  const close = async () => {
    await app.close();
    await pool.end();
  };
  return { app, pool, fake, mailer, users, as, config, close };
}

export async function reviewIdFor(pool: pg.Pool, googleId: string): Promise<number> {
  const { rows } = await pool.query<{ id: number }>("SELECT id FROM reviews WHERE google_review_id = $1", [googleId]);
  return rows[0]!.id;
}
