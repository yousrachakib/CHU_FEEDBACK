import pg from "pg";
import { loadConfig } from "../src/config.js";
import { FakeReviewProvider } from "../src/providers/fake.js";
import type { StarRating } from "../src/providers/types.js";

const config = loadConfig();
if (config.reviewProvider !== "fake") {
  console.error("Refused: demo history is only for REVIEW_PROVIDER=fake.");
  process.exit(1);
}

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
const hours = (n: number) => n * 3_600_000;

const NAMES = ["Sami R.", "Khadija B.", "Anas T.", "Meryem O.", "Reda F.", "سعاد ل.", "Ilyas K.", "Ghita M.", "يونس ح.", "Zakaria E."];
const COMMENTS = [
  "Accueil correct, attente un peu longue.",
  "Personnel aimable et locaux propres.",
  "Difficile de trouver le bon bâtiment.",
  "Très bonne organisation, merci.",
  "Le parking était complet.",
  "الاستقبال جيد والمكان نظيف.",
  "Rendez-vous respecté à l'heure.",
  null,
];

const client = new pg.Client({ connectionString: config.databaseUrl });
await client.connect();
const fake = new FakeReviewProvider(config.fakeGoogleFile);

try {
  const { rows: existing } = await client.query("SELECT 1 FROM reviews WHERE google_review_id LIKE 'demo-%' LIMIT 1");
  if (existing.length) {
    console.log("Demo history already present. Nothing to do.");
    process.exit(0);
  }
  const user = async (email: string) =>
    (await client.query<{ id: number }>("SELECT id FROM users WHERE lower(email) = $1", [email])).rows[0]?.id;
  const writer = await user("redacteur@hopital.test");
  const validator = await user("validateur@hopital.test");
  const admin = await user("admin@hopital.test");
  if (!writer || !validator || !admin) throw new Error("Run `npm run seed:dev` first.");

  const log = (userId: number | null, reviewId: number, action: string, at: Date, details: object = {}) =>
    client.query("INSERT INTO activity_log (user_id, review_id, action, details, created_at) VALUES ($1, $2, $3, $4, $5)", [
      userId,
      reviewId,
      action,
      JSON.stringify(details),
      at,
    ]);

  await client.query("BEGIN");
  const now = Date.now();
  const COUNT = 40;
  for (let i = 0; i < COUNT; i++) {

    const ageDays = Math.floor(Math.pow(rand(), 1.3) * 340) + 1;
    const received = new Date(now - ageDays * 86_400_000 - hours(rand() * 10));
    const rating = (Math.ceil(rand() * 5) || 1) as StarRating;
    const gid = `demo-${String(i + 1).padStart(3, "0")}`;
    const comment = pick(COMMENTS);

    const roll = rand();
    const outcome = ageDays < 3 && roll < 0.6 ? pick(["new", "assigned", "pending_validation"] as const) : roll < 0.12 ? "closed" : "replied";

    const author = rand() < 0.8 ? writer : validator;
    const approver = author === validator ? admin : rand() < 0.75 ? validator : admin;
    const assignedAt = new Date(received.getTime() + hours(0.5 + rand() * 20));
    const submittedAt = new Date(assignedAt.getTime() + hours(0.3 + rand() * 30));
    const rejected = rand() < 0.2;
    const resubmittedAt = rejected ? new Date(submittedAt.getTime() + hours(1 + rand() * 20)) : submittedAt;
    const publishedAt = new Date(resubmittedAt.getTime() + hours(0.2 + rand() * (rand() < 0.15 ? 90 : 18)));
    const replyBody = "Merci pour votre avis. Pour en parler en toute confidentialité : relations.patients@hopital.test";

    await fake.addReview({
      googleReviewId: gid,
      reviewerName: pick(NAMES),
      rating,
      comment,
      createTime: received,
      updateTime: received,
      reply: outcome === "replied" ? { body: replyBody, updateTime: publishedAt, state: "APPROVED" } : null,
    });

    const status = outcome;
    const assignedTo = outcome === "new" || outcome === "closed" ? null : author;
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO reviews (google_review_id, status, assigned_to, first_seen_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $4, $4) RETURNING id`,
      [gid, status, assignedTo, received],
    );
    const id = rows[0]!.id;
    await log(null, id, "review_received", received, { rating, initialImport: false });

    if (outcome === "closed") {
      await log(validator, id, "closed", new Date(received.getTime() + hours(2 + rand() * 30)), { from: "new" });
      continue;
    }
    if (outcome === "new") continue;

    await log(author, id, "assigned", assignedAt, { assigneeId: author });
    await log(author, id, "draft_saved", new Date(submittedAt.getTime() - hours(0.2)), {});
    if (outcome === "assigned") {
      await client.query("INSERT INTO replies (review_id, body, written_by, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)", [id, replyBody, author, submittedAt]);
      continue;
    }
    await log(author, id, "submitted_for_validation", submittedAt, {});
    if (rejected) {
      await log(approver, id, "reply_rejected", new Date(submittedAt.getTime() + hours(0.5)), {});
      await log(author, id, "submitted_for_validation", resubmittedAt, {});
    }
    if (outcome === "pending_validation") {
      await client.query(
        "INSERT INTO replies (review_id, body, written_by, submitted_at, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $4)",
        [id, replyBody, author, resubmittedAt, assignedAt],
      );
      continue;
    }
    const { rows: rep } = await client.query<{ id: number }>(
      `INSERT INTO replies (review_id, body, written_by, validated_by, validated_at, published_at, submitted_at, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $5) RETURNING id`,
      [id, replyBody, author, approver, publishedAt, resubmittedAt, assignedAt],
    );
    await log(approver, id, "reply_published", publishedAt, { replyId: rep[0]!.id, provider: "fake" });
  }
  await client.query("COMMIT");
  console.log(`Added ${COUNT} invented reviews with their (invented) handling history.`);
  console.log("Next sync brings their Google content in. Open Rapports, period « 12 mois ».");
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  throw err;
} finally {
  await client.end();
}
