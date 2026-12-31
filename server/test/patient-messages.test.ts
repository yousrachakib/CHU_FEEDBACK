import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { purgePatientMessages } from "../src/routes/patient-messages.js";
import { setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

const SECRET = "Message inventé de test : chambre 000, rien de réel";
const send = (c: NonNullable<typeof ctx>, payload: object) =>
  c.app.inject({ method: "POST", url: "/api/public/contact", payload, headers: { "x-forwarded-for": "203.0.113.9" } });

test("public page sends a private message; staff see it; nothing leaks to emails or history", async () => {
  const c = (ctx = await setup({ patientContact: "test" }));
  const info = await c.app.inject({ method: "GET", url: "/api/public/contact" });
  assert.equal(info.json().mode, "test");

  const res = await send(c, { message: SECRET, name: "Personne Inventée", phone: "+212 600 000 000", consent: true });
  assert.equal(res.statusCode, 200, res.body);

  const list = await c.as("writer").get("/api/patient-messages");
  assert.equal(list.statusCode, 200);
  const items = list.json().items;
  assert.equal(items.length, 1);
  assert.equal(items[0].body, SECRET);
  assert.equal(items[0].is_test, true);

  assert.equal((await c.app.inject({ method: "GET", url: "/api/patient-messages" })).statusCode, 401);
  assert.ok(c.mailer.sent.every((m) => !m.text.includes("chambre") && !m.text.includes("Inventée")));
  const { rows } = await c.pool.query("SELECT details::text FROM activity_log");
  assert.ok(rows.every((r) => !r.details.includes("chambre") && !r.details.includes("Inventée")));

  const id = items[0].id;
  assert.equal((await c.as("writer").post(`/api/patient-messages/${id}/handled`)).statusCode, 200);
  assert.equal((await c.as("writer").get("/api/patient-messages?status=new")).json().items.length, 0);
  assert.equal((await c.as("writer").post(`/api/patient-messages/${id}/reopen`)).statusCode, 200);
  assert.equal((await c.as("writer").get("/api/patient-messages")).json().counts.new, 1);
});

test("no consent, a bad email or the page turned off: refused", async () => {
  const c = (ctx = await setup({ patientContact: "test" }));
  assert.equal((await send(c, { message: "Bonjour", consent: false })).statusCode, 400);
  assert.equal((await send(c, { message: "Bonjour", email: "pas-une-adresse", consent: true })).statusCode, 400);
  await c.close();

  const off = (ctx = await setup({ patientContact: "off" }));
  assert.equal((await send(off, { message: "Bonjour", consent: true })).statusCode, 404);
});

test("honeypot filled: answered OK but nothing stored", async () => {
  const c = (ctx = await setup({ patientContact: "test" }));
  assert.equal((await send(c, { message: "spam", consent: true, website: "http://spam.test" })).statusCode, 200);
  const { rows } = await c.pool.query("SELECT count(*)::int AS n FROM patient_messages");
  assert.equal(rows[0].n, 0);
});

test("messages older than the retention period are deleted", async () => {
  const c = (ctx = await setup({ patientContact: "test" }));
  await send(c, { message: "Ancien message inventé", consent: true });
  await send(c, { message: "Message récent inventé", consent: true });
  await c.pool.query("UPDATE patient_messages SET created_at = now() - interval '100 days' WHERE body LIKE 'Ancien%'");
  assert.equal(await purgePatientMessages(c.pool, 90), 1);
  const { rows } = await c.pool.query("SELECT body FROM patient_messages");
  assert.deepEqual(rows.map((r) => r.body), ["Message récent inventé"]);
});

test("behind the load balancer, the contact limit counts each visitor, not the balancer", async () => {
  const c = (ctx = await setup({ patientContact: "test", trustProxy: "127.0.0.1" }));
  const send = (ip: string) =>
    c.app.inject({ method: "POST", url: "/api/public/contact", headers: { "x-forwarded-for": ip }, payload: { message: "Message inventé", consent: true } });
  for (let i = 0; i < 5; i++) assert.equal((await send("10.99.0.1")).statusCode, 200);
  assert.equal((await send("10.99.0.1")).statusCode, 429, "same visitor is limited");
  assert.equal((await send("10.99.0.2")).statusCode, 200, "another visitor is not");
});
