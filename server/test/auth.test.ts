import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { setup } from "./helpers.js";

let ctx: Awaited<ReturnType<typeof setup>> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

test("a deactivated user is logged out immediately", async () => {
  const c = (ctx = await setup());
  assert.equal((await c.as("writer").get("/api/me")).statusCode, 200);
  const res = await c.as("admin").patch(`/api/users/${c.users.writer.id}`, { active: false });
  assert.equal(res.statusCode, 200);
  assert.equal((await c.as("writer").get("/api/me")).statusCode, 401);
});

test("an admin cannot remove their own admin rights", async () => {
  const c = (ctx = await setup());
  const res = await c.as("admin").patch(`/api/users/${c.users.admin.id}`, { role: "writer" });
  assert.equal(res.statusCode, 400);
});

test("errors come back in the language the interface asks for", async () => {
  const c = await setup();
  try {
    const ask = (lang: string) => c.app.inject({ url: "/api/me", headers: { "accept-language": lang } });
    assert.equal((await ask("ar")).json().message, "يرجى تسجيل الدخول.");
    assert.equal((await ask("en-GB,en;q=0.9")).json().message, "Please sign in.");
    assert.equal((await ask("de")).json().message, "Veuillez vous connecter.");
  } finally {
    await c.close();
  }
});

test("roles: only writer, validator and admin exist; an admin can promote and demote others", async () => {
  const c = await setup();
  try {
    assert.equal((await c.as("admin").post("/api/users", { email: "x@hopital.test", name: "X", role: "reader" })).statusCode, 400);
    const w = c.users.writer.id;
    assert.equal((await c.as("admin").patch(`/api/users/${w}`, { role: "admin" })).statusCode, 200);
    assert.equal((await c.as("writer").get("/api/users")).statusCode, 200, "the promoted person is admin at once");
    assert.equal((await c.as("admin").patch(`/api/users/${w}`, { role: "validator" })).statusCode, 200);
    assert.equal((await c.as("writer").get("/api/users")).statusCode, 403, "and loses it at once");
    assert.equal((await c.as("validator").patch(`/api/users/${w}`, { role: "admin" })).statusCode, 403, "only admins change roles");
    const { rows } = await c.pool.query("SELECT details FROM activity_log WHERE action = 'user_updated' ORDER BY id DESC LIMIT 1");
    assert.equal(rows[0].details.previousRole, "admin");
    assert.equal(rows[0].details.role, "validator");
  } finally {
    await c.close();
  }
});
