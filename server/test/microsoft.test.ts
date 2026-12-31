import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { FAKE_TENANT_ID, fakeOid, startFakeMicrosoft } from "../src/dev/fake-microsoft.js";
import { setup } from "./helpers.js";

const CLIENT = { clientId: "test-client", clientSecret: "test-secret" };
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function env(fakeOpts: Partial<Parameters<typeof startFakeMicrosoft>[0]> = {}) {
  const accounts = ["writer", "validator", "admin"].map((r) => ({ email: `${r}@hopital.test`, name: `Test ${r}` }));
  accounts.push({ email: "nouvelle.personne@hopital.test", name: "Sans accès" });
  const fake = await startFakeMicrosoft({ ...CLIENT, accounts, ...fakeOpts });
  cleanups.push(fake.close);
  const c = await setup({
    microsoft: { tenantId: FAKE_TENANT_ID, ...CLIENT, redirectUri: "http://localhost:5180/connexion/microsoft", authority: fake.authority },
  });
  cleanups.push(c.close);
  return c;
}

async function signIn(c: Awaited<ReturnType<typeof env>>, email: string, tamper?: (p: { code: string; state: string; cookie: string }) => void) {
  const start = await c.app.inject({ method: "POST", url: "/api/auth/microsoft/start" });
  assert.equal(start.statusCode, 200, start.body);
  const cookie = start.cookies.find((k) => k.name === "avis_ms_login")!;
  const authorize = new URL(start.json().url);
  assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
  authorize.searchParams.set("login_hint", email);
  const res = await fetch(authorize, { redirect: "manual" });
  const back = new URL(res.headers.get("location")!);
  const p = { code: back.searchParams.get("code")!, state: back.searchParams.get("state")!, cookie: `avis_ms_login=${cookie.value}` };
  tamper?.(p);
  return c.app.inject({
    method: "POST",
    url: "/api/auth/microsoft/callback",
    headers: { cookie: p.cookie },
    payload: { code: p.code, state: p.state },
  });
}

test("Microsoft sign-in links the account an admin created, then matches on oid", async () => {
  const c = await env();
  const methods = (await c.app.inject({ url: "/api/auth/methods" })).json();
  assert.deepEqual(methods, { microsoft: true });

  const first = await signIn(c, "writer@hopital.test");
  assert.equal(first.statusCode, 200, first.body);
  assert.equal(first.json().user.role, "writer");
  const session = first.cookies.find((k) => k.name === "avis_session")!;
  const me = await c.app.inject({ url: "/api/me", headers: { cookie: `avis_session=${session.value}` } });
  assert.equal(me.json().user.email, "writer@hopital.test");
  const { rows } = await c.pool.query("SELECT microsoft_oid FROM users WHERE id = $1", [c.users.writer.id]);
  assert.equal(rows[0].microsoft_oid, fakeOid("writer@hopital.test"));

  await c.pool.query("UPDATE users SET email = 'renamed@hopital.test' WHERE id = $1", [c.users.writer.id]);
  assert.equal((await signIn(c, "writer@hopital.test")).json().user.id, c.users.writer.id);

  const log = await c.pool.query("SELECT action, details FROM activity_log WHERE user_id = $1 ORDER BY id", [c.users.writer.id]);
  assert.deepEqual(log.rows.map((r) => r.action), ["microsoft_linked", "login", "login"]);
  assert.equal(log.rows[1].details.method, "microsoft");
});

test("Microsoft sign-in refuses unknown, inactive and conflicting accounts", async () => {
  const c = await env();
  const unknown = await signIn(c, "nouvelle.personne@hopital.test");
  assert.equal(unknown.statusCode, 403);
  assert.equal(unknown.json().error, "not_registered");
  assert.ok(!unknown.cookies.some((k) => k.name === "avis_session" && k.value));

  await c.pool.query("UPDATE users SET active = false WHERE id = $1", [c.users.writer.id]);
  assert.equal((await signIn(c, "writer@hopital.test")).json().error, "inactive");

  await c.pool.query("UPDATE users SET microsoft_oid = gen_random_uuid() WHERE id = $1", [c.users.validator.id]);
  assert.equal((await signIn(c, "validator@hopital.test")).json().error, "account_conflict");
});

test("Microsoft callback is single use, bound to the browser, and checks the tenant", async () => {
  const c = await env();

  const stolen = await signIn(c, "admin@hopital.test", (p) => (p.cookie = "avis_ms_login=someone-else"));
  assert.equal(stolen.json().error, "login_expired");

  const forged = await signIn(c, "admin@hopital.test", (p) => (p.state = "x".repeat(43)));
  assert.equal(forged.json().error, "login_expired");

  const badCode = await signIn(c, "admin@hopital.test", (p) => (p.code = "not-a-real-code"));
  assert.equal(badCode.statusCode, 401);

  let saved: { code: string; state: string; cookie: string } | undefined;
  const ok = await signIn(c, "admin@hopital.test", (p) => (saved = { ...p }));
  assert.equal(ok.statusCode, 200);
  const replay = await c.app.inject({ method: "POST", url: "/api/auth/microsoft/callback", headers: { cookie: saved!.cookie }, payload: { code: saved!.code, state: saved!.state } });
  assert.equal(replay.json().error, "login_expired");
});

test("tokens from another tenant are rejected", async () => {
  const c = await env({ tokenTenantId: "11111111-1111-4111-8111-111111111111" });
  const res = await signIn(c, "admin@hopital.test");
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, "microsoft_rejected");
});

test("Microsoft only: no email-link routes; Microsoft off when not configured", async () => {
  const c = await env();
  const req = await c.app.inject({ method: "POST", url: "/api/auth/request-link", payload: { email: "admin@hopital.test" } });
  assert.equal(req.statusCode, 404);
  assert.equal((await c.app.inject({ method: "POST", url: "/api/auth/verify", payload: { token: "x".repeat(20) } })).statusCode, 404);
  assert.equal(c.mailer.sent.length, 0);

  const plain = await setup({ microsoft: { tenantId: undefined, clientId: undefined, clientSecret: undefined, redirectUri: "x", authority: "x" } });
  cleanups.push(plain.close);
  assert.equal((await plain.app.inject({ url: "/api/auth/methods" })).json().microsoft, false);
  assert.equal((await plain.app.inject({ method: "POST", url: "/api/auth/microsoft/start" })).statusCode, 404);
});

test("admin can unlink a Microsoft account", async () => {
  const c = await env();
  await signIn(c, "writer@hopital.test");
  const list = (await c.as("admin").get("/api/users")).json().items;
  assert.equal(list.find((u: { id: number }) => u.id === c.users.writer.id).microsoft_linked, true);
  assert.equal((await c.as("writer").post(`/api/users/${c.users.writer.id}/microsoft-unlink`)).statusCode, 403);
  assert.equal((await c.as("admin").post(`/api/users/${c.users.writer.id}/microsoft-unlink`)).statusCode, 200);
  const { rows } = await c.pool.query("SELECT microsoft_oid FROM users WHERE id = $1", [c.users.writer.id]);
  assert.equal(rows[0].microsoft_oid, null);
});
