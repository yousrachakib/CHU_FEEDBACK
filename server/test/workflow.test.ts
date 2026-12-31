import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { purgeOldContent, syncReviews } from "../src/sync.js";
import { ProviderError, type ReviewProvider } from "../src/providers/types.js";
import { FAKE_REVIEWS } from "../src/providers/fake-fixtures.js";
import { reviewIdFor, setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

async function synced(...args: Parameters<typeof setup>) {
  ctx = await setup(...args);
  const res = await ctx.as("admin").post("/api/sync");
  assert.equal(res.statusCode, 200, res.body);
  return ctx;
}

async function draftAndSubmit(c: NonNullable<typeof ctx>, id: number, role: "writer" | "validator" = "writer") {
  let res = await c.as(role).put(`/api/reviews/${id}/draft`, { body: "Merci pour votre retour. Contactez-nous : [CONTACT]." });
  assert.equal(res.statusCode, 200, res.body);
  res = await c.as(role).post(`/api/reviews/${id}/submit`);
  assert.equal(res.statusCode, 200, res.body);
}

test("first sync imports the 10 fake reviews without sending alerts", async () => {
  const c = await synced();
  const { rows } = await c.pool.query("SELECT count(*)::int AS n FROM reviews");
  assert.equal(rows[0].n, FAKE_REVIEWS.length);
  assert.equal(c.mailer.sent.length, 0);
  const replied = await c.pool.query("SELECT status FROM reviews WHERE google_review_id = 'fake-005'");
  assert.equal(replied.rows[0].status, "replied", "a review already answered on Google starts as replied");
});

test("a new review sends an alert to writers, validators and admins, without its text", async () => {
  const c = await synced();
  await c.fake.addReview({
    googleReviewId: "fake-new",
    reviewerName: "Zineb Inventée",
    rating: 2,
    comment: "Texte confidentiel inventé pour le test",
    createTime: new Date(),
    updateTime: new Date(),
    reply: null,
  });
  await c.as("admin").post("/api/sync");
  const to = c.mailer.sent.map((m) => m.to).sort();
  assert.deepEqual(to, ["admin@hopital.test", "validator@hopital.test", "writer@hopital.test"]);
  for (const m of c.mailer.sent) {
    assert.ok(!m.text.includes("confidentiel") && !m.subject.includes("confidentiel"), "no review text in emails");
    assert.ok(!m.text.includes("Zineb"), "no reviewer name in emails");
  }
});

test("access control is enforced by the server", async () => {
  const c = await synced();
  const id = await reviewIdFor(c.pool, "fake-001");
  assert.equal((await c.app.inject({ method: "GET", url: "/api/reviews" })).statusCode, 401);
  assert.equal((await c.as("writer").get("/api/reviews")).statusCode, 200);
  assert.equal((await c.app.inject({ method: "GET", url: "/api/reviews" })).statusCode, 401, "signed-in staff only");
  assert.equal((await c.as("writer").get("/api/users")).statusCode, 403);
  assert.equal((await c.as("writer").get("/api/activity")).statusCode, 403);
  assert.equal((await c.as("validator").post("/api/sync")).statusCode, 403);
});

test("full flow: draft, submit, validate, publish", async () => {
  const c = await synced();
  const id = await reviewIdFor(c.pool, "fake-001");
  await draftAndSubmit(c, id);

  assert.equal((await c.as("writer").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true })).statusCode, 403);
  assert.equal((await c.as("validator").post(`/api/reviews/${id}/approve`, { privacyConfirmed: false })).statusCode, 400);

  const res = await c.as("validator").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true });
  assert.equal(res.statusCode, 200, res.body);

  const { rows } = await c.pool.query(
    "SELECT r.status, p.validated_by, p.published_at FROM reviews r JOIN replies p ON p.review_id = r.id WHERE r.id = $1",
    [id],
  );
  assert.equal(rows[0].status, "replied");
  assert.equal(rows[0].validated_by, c.users.validator.id);
  assert.ok(rows[0].published_at);
  const onGoogle = (await c.fake.listReviews()).reviews.find((r) => r.googleReviewId === "fake-001");
  assert.match(onGoogle!.reply!.body, /Merci pour votre retour/);
});

test("a draft cannot be published without going through validation", async () => {
  const c = await synced();
  const id = await reviewIdFor(c.pool, "fake-002");
  await c.as("writer").put(`/api/reviews/${id}/draft`, { body: "Merci !" });
  const res = await c.as("validator").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true });
  assert.equal(res.statusCode, 409, "not submitted yet");
});

test("a pending reply is locked, and rejection sends it back with a note", async () => {
  const c = await synced();
  const id = await reviewIdFor(c.pool, "fake-003");
  await draftAndSubmit(c, id);
  assert.equal((await c.as("writer").put(`/api/reviews/${id}/draft`, { body: "changement" })).statusCode, 409);

  const res = await c.as("validator").post(`/api/reviews/${id}/reject`, { reason: "Ton trop familier" });
  assert.equal(res.statusCode, 200);
  const detail = (await c.as("writer").get(`/api/reviews/${id}`)).json();
  assert.equal(detail.review.status, "assigned");
  assert.match(detail.notes.at(-1).body, /Ton trop familier/);
});

test("self-validation can be forbidden by config", async () => {
  const c = await synced({ allowSelfValidation: false });
  const id = await reviewIdFor(c.pool, "fake-007");
  await draftAndSubmit(c, id, "validator");
  const res = await c.as("validator").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true });
  assert.equal(res.statusCode, 403);
  assert.equal((await c.as("admin").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true })).statusCode, 200);
});

test("if Google refuses the reply, nothing is marked as published", async () => {
  ctx = await setup();
  const failing: ReviewProvider = {
    name: "fake",
    listReviews: () => ctx!.fake.listReviews(),
    publishReply: async () => {
      throw new ProviderError("refused", 500);
    },
    deleteReply: async () => {},
  };
  await ctx.close();
  const c = (ctx = await setup({}, failing));
  await c.as("admin").post("/api/sync");
  const id = await reviewIdFor(c.pool, "fake-009");
  await draftAndSubmit(c, id);
  const res = await c.as("validator").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true });
  assert.equal(res.statusCode, 502);
  const { rows } = await c.pool.query(
    "SELECT r.status, p.published_at, p.validated_at FROM reviews r JOIN replies p ON p.review_id = r.id WHERE r.id = $1",
    [id],
  );
  assert.equal(rows[0].status, "pending_validation");
  assert.equal(rows[0].published_at, null);
  assert.equal(rows[0].validated_at, null);
  const log = await c.pool.query("SELECT 1 FROM activity_log WHERE review_id = $1 AND action = 'publish_failed'", [id]);
  assert.equal(log.rowCount, 1);
});

test("a review removed from Google loses its Google content but keeps our data", async () => {
  const c = await synced();
  const id = await reviewIdFor(c.pool, "fake-004");
  await c.as("writer").post(`/api/reviews/${id}/notes`, { body: "Note interne inventée" });
  await c.fake.removeReview("fake-004");
  await c.as("admin").post("/api/sync");
  const content = await c.pool.query("SELECT 1 FROM review_content WHERE review_id = $1", [id]);
  assert.equal(content.rowCount, 0);
  const review = await c.pool.query("SELECT removed_from_google_at FROM reviews WHERE id = $1", [id]);
  assert.ok(review.rows[0].removed_from_google_at);
  const notes = await c.pool.query("SELECT 1 FROM notes WHERE review_id = $1", [id]);
  assert.equal(notes.rowCount, 1);
});

test("Google content older than 30 days is purged, our data stays", async () => {
  const c = await synced();
  await c.pool.query("UPDATE review_content SET fetched_at = now() - interval '31 days' WHERE review_id = 1");
  assert.equal(await purgeOldContent(c.pool), 1);
  assert.equal((await c.pool.query("SELECT 1 FROM reviews WHERE id = 1")).rowCount, 1);
});

test("a replied review edited on Google is reopened", async () => {
  const c = await synced();
  const id = await reviewIdFor(c.pool, "fake-005");
  const data = (await c.fake.listReviews()).reviews;
  const r = data.find((x) => x.googleReviewId === "fake-005")!;
  await c.fake.removeReview("fake-005");
  await c.fake.addReview({ ...r, rating: 2, comment: "Avis modifié (inventé)", updateTime: new Date() });
  await syncReviews({ pool: c.pool, provider: c.fake, mailer: c.mailer, appUrl: "http://x" });
  const { rows } = await c.pool.query("SELECT status FROM reviews WHERE id = $1", [id]);
  assert.equal(rows[0].status, "new");
});

test("activity history never stores review or reply text", async () => {
  const c = await synced();
  const id = await reviewIdFor(c.pool, "fake-001");
  await draftAndSubmit(c, id);
  await c.as("validator").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true });
  const { rows } = await c.pool.query("SELECT details::text AS d FROM activity_log");
  for (const { d } of rows) {
    assert.ok(!d.includes("Merci pour votre retour"), "reply text found in activity_log");
    assert.ok(!d.includes("urgences"), "review text found in activity_log");
  }
});

test("search, filters and status counts", async () => {
  const c = await synced();
  const all = (await c.as("writer").get("/api/reviews?status=all")).json();
  assert.equal(all.items.length, 10);
  const ones = (await c.as("writer").get("/api/reviews?status=all&rating=1")).json();
  assert.equal(ones.items.length, 2);
  const search = (await c.as("writer").get("/api/reviews?status=all&q=radiologie")).json();
  assert.equal(search.items.length, 1);
  const arabic = (await c.as("writer").get(`/api/reviews?status=all&q=${encodeURIComponent("موعد")}`)).json();
  assert.equal(arabic.items.length, 1);
  assert.equal(all.counts.new, 9);
  assert.equal(all.counts.replied, 1);
});
