import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { reviewIdFor, setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const SECRET = "Commentaire inventé : attente au guichet de radiologie";

async function withReview() {
  const c = (ctx = await setup({ patientContact: "test" }));
  await c.as("admin").post("/api/sync");
  await c.fake.addReview({
    googleReviewId: "fake-referral",
    reviewerName: "Personne Inventée",
    rating: 2,
    comment: SECRET,
    createTime: new Date(),
    updateTime: new Date(),
    reply: null,
  });
  await c.as("admin").post("/api/sync");
  const reviewId = await reviewIdFor(c.pool, "fake-referral");
  const dep = await c.as("admin").post("/api/departments", { name: "Radiologie", emails: ["radiologie@hopital.test", " Chef.Radio@hopital.test "] });
  assert.equal(dep.statusCode, 200, dep.body);
  return { c, reviewId, departmentId: dep.json().id as number };
}

const tokenFrom = (text: string) => {
  const m = text.match(/\/service#([A-Za-z0-9_-]+)/);
  assert.ok(m, "link in the email");
  return m[1]!;
};

test("a review is sent to a department: the email holds only a link, the page shows the review", async () => {
  const { c, reviewId, departmentId } = await withReview();
  c.mailer.sent.length = 0;
  const res = await c.as("writer").post(`/api/reviews/${reviewId}/referrals`, { departmentId, note: "Que s'est-il passé ce jour-là ?" });
  assert.equal(res.statusCode, 200, res.body);

  assert.equal(c.mailer.sent.length, 1);
  const mail = c.mailer.sent[0]!;
  assert.equal(mail.to, "radiologie@hopital.test, chef.radio@hopital.test");
  assert.equal(mail.replyTo, "writer@hopital.test", "the department answers the person who sent it");
  assert.ok(!mail.text.includes(SECRET) && !mail.text.includes("guichet") && !mail.subject.includes("guichet"), "no review text in the email");
  assert.ok(!mail.text.includes("Inventée") && !mail.text.includes("passé ce jour"), "no name, no note in the email");

  const token = tokenFrom(mail.text);
  const page = await c.app.inject({ method: "POST", url: "/api/public/referral", payload: { token } });
  assert.equal(page.statusCode, 200, page.body);
  const p = page.json();
  assert.equal(p.department, "Radiologie");
  assert.equal(p.feedback.comment, SECRET);
  assert.equal(p.note, "Que s'est-il passé ce jour-là ?");

  let list = (await c.as("writer").get(`/api/referrals?reviewId=${reviewId}`)).json().items;
  assert.ok(list[0].first_viewed_at);
  const ans = await c.as("writer").post(`/api/referrals/${list[0].id}/answer`, { answer: "Réponse inventée du service." });
  assert.equal(ans.statusCode, 200);
  list = (await c.as("writer").get(`/api/referrals?reviewId=${reviewId}`)).json().items;
  assert.equal(list[0].status, "answered");

  const { rows } = await c.pool.query("SELECT details::text FROM activity_log WHERE action LIKE 'referral%'");
  assert.ok(rows.length >= 3);
  assert.ok(rows.every((r) => !r.details.includes("guichet") && !r.details.includes("inventée")));
});

test("a patient message is sent without the patient's contact details", async () => {
  const { c, departmentId } = await withReview();
  await c.app.inject({
    method: "POST",
    url: "/api/public/contact",
    payload: { message: "Message inventé pour le service", name: "Patient Inventé", phone: "+212 600 000 000", consent: true },
  });
  const msg = (await c.as("writer").get("/api/patient-messages")).json().items[0];
  c.mailer.sent.length = 0;
  assert.equal((await c.as("writer").post(`/api/patient-messages/${msg.id}/referrals`, { departmentId })).statusCode, 200);
  const page = (await c.app.inject({ method: "POST", url: "/api/public/referral", payload: { token: tokenFrom(c.mailer.sent[0]!.text) } })).json();
  assert.equal(page.feedback.body, "Message inventé pour le service");
  const shown = JSON.stringify(page);
  assert.ok(!shown.includes("Patient Inventé") && !shown.includes("600 000"), "no name or phone on the department page");
});

test("cancelled or expired links stop working; departments are admin-only; email failure records nothing", async () => {
  const { c, reviewId, departmentId } = await withReview();
  c.mailer.sent.length = 0;
  await c.as("writer").post(`/api/reviews/${reviewId}/referrals`, { departmentId });
  const token = tokenFrom(c.mailer.sent[0]!.text);
  const id = (await c.as("writer").get(`/api/referrals?reviewId=${reviewId}`)).json().items[0].id;
  assert.equal((await c.as("writer").post(`/api/referrals/${id}/cancel`)).statusCode, 200);
  assert.equal((await c.app.inject({ method: "POST", url: "/api/public/referral", payload: { token } })).statusCode, 410);

  await c.as("writer").post(`/api/reviews/${reviewId}/referrals`, { departmentId });
  const token2 = tokenFrom(c.mailer.sent[1]!.text);
  await c.pool.query("UPDATE referrals SET expires_at = now() - interval '1 minute' WHERE status = 'sent'");
  assert.equal((await c.app.inject({ method: "POST", url: "/api/public/referral", payload: { token: token2 } })).statusCode, 410);
  assert.equal((await c.app.inject({ method: "POST", url: "/api/public/referral", payload: { token: "x".repeat(40) } })).statusCode, 410);

  assert.equal((await c.as("writer").post("/api/departments", { name: "Urgences", emails: ["urgences@hopital.test"] })).statusCode, 403);
  assert.equal((await c.as("admin").post("/api/departments", { name: "radiologie", emails: ["x@hopital.test"] })).statusCode, 409, "same name");
  assert.equal((await c.as("admin").post("/api/departments", { name: "Urgences", emails: ["pas-une-adresse"] })).statusCode, 400);

  const before = (await c.pool.query("SELECT count(*)::int AS n FROM referrals")).rows[0].n;
  c.mailer.send = async () => {
    throw new Error("smtp down");
  };
  assert.equal((await c.as("writer").post(`/api/reviews/${reviewId}/referrals`, { departmentId })).statusCode, 503);
  assert.equal((await c.pool.query("SELECT count(*)::int AS n FROM referrals")).rows[0].n, before);
});
