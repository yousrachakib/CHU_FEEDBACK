import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { reviewIdFor, setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test("report counts our own workflow and contains no Google content", async () => {
  const c = (ctx = await setup());
  await c.as("admin").post("/api/sync");
  await c.fake.addReview({
    googleReviewId: "fake-report",
    reviewerName: "Personne Inventée Rapport",
    rating: 2,
    comment: "Commentaire secret inventé",
    createTime: new Date(),
    updateTime: new Date(),
    reply: null,
  });
  await c.as("admin").post("/api/sync");
  const id = await reviewIdFor(c.pool, "fake-report");

  await c.as("writer").put(`/api/reviews/${id}/draft`, { body: "Merci, contactez-nous : relations@hopital.test" });
  await c.as("writer").post(`/api/reviews/${id}/submit`);
  await c.as("validator").post(`/api/reviews/${id}/reject`, { reason: "Plus court" });
  await c.as("writer").put(`/api/reviews/${id}/draft`, { body: "Merci. relations@hopital.test" });
  await c.as("writer").post(`/api/reviews/${id}/submit`);
  assert.equal((await c.as("validator").post(`/api/reviews/${id}/approve`, { privacyConfirmed: true })).statusCode, 200);

  const res = await c.as("validator").get(`/api/reports?from=${day(-1)}&to=${day(1)}`);
  assert.equal(res.statusCode, 200, res.body);
  const r = res.json();
  assert.equal(r.summary.received, 1, "initial import excluded");
  assert.equal(r.summary.receivedAnswered, 1);
  assert.equal(r.summary.responseRate, 1);
  assert.equal(r.summary.published, 1);
  assert.equal(r.summary.rejected, 1);
  assert.equal(r.summary.rejectionRate, 0.5);
  assert.equal(r.summary.withinTargetRate, 1);
  const writer = r.people.find((p: { id: number }) => p.id === c.users.writer.id);
  const validator = r.people.find((p: { id: number }) => p.id === c.users.validator.id);
  assert.equal(writer.written, 1);
  assert.equal(validator.validated, 1);
  assert.equal(validator.rejections_given, 1);
  assert.equal(r.google.total_review_count, 11, "Google's own total, as returned");

  const text = res.body;
  for (const forbidden of ["Commentaire secret", "Personne Inventée", "rating\":2", "Merci"]) {
    assert.ok(!text.includes(forbidden), `report leaks: ${forbidden}`);
  }
});

test("report is for validators and admins only", async () => {
  const c = (ctx = await setup());
  assert.equal((await c.as("writer").get("/api/reports")).statusCode, 403);
  assert.equal((await c.as("writer").get("/api/reports")).statusCode, 403);
  assert.equal((await c.as("admin").get("/api/reports")).statusCode, 200);
  assert.equal((await c.as("admin").get("/api/reports?from=2026-12-10&to=2026-12-01")).statusCode, 400);
});
