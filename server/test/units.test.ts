import assert from "node:assert/strict";
import { test } from "node:test";
import { decrypt, encrypt } from "../src/crypto.js";
import { privacyWarnings } from "../src/privacy.js";
import { GoogleReviewProvider, mapGoogleReview } from "../src/providers/google.js";
import { setup } from "./helpers.js";

test("privacy check flags replies that reveal care", () => {
  assert.ok(privacyWarnings("Nous espérons que votre opération s'est bien passée.").length > 0);
  assert.ok(privacyWarnings("Notre équipe est ravie que vous ayez été bien opéré.").length > 0);
  assert.ok(privacyWarnings("Merci pour votre prise en charge rapide").length > 0);
  assert.ok(privacyWarnings("نتمنى أن يكون علاجك قد تم بنجاح").length > 0);
  assert.ok(privacyWarnings("En tant que patiente, vous méritiez mieux.").length > 0);
  assert.deepEqual(privacyWarnings("Merci pour votre avis. Contactez notre service : [CONTACT]."), []);

  assert.deepEqual(privacyWarnings("Écrivez au service Relations Patients : relations.patients@hopital.test"), []);
});

test("tokens are encrypted with AES-256-GCM and tampering is detected", () => {
  const key = Buffer.alloc(32, 7).toString("base64");
  const enc = encrypt("refresh-token-invente", key);
  assert.ok(!enc.includes("refresh-token-invente"));
  assert.equal(decrypt(enc, key), "refresh-token-invente");
  const parts = enc.split(":");
  parts[3] = Buffer.from("autre chose").toString("base64");
  assert.throws(() => decrypt(parts.join(":"), key));
});

test("Google review mapping (shape from the v4 reference)", () => {
  const r = mapGoogleReview({
    reviewId: "abc",
    reviewer: { displayName: "Personne Inventée", isAnonymous: false },
    starRating: "FOUR",
    comment: "Texte inventé",
    createTime: "2026-12-01T10:00:00Z",
    updateTime: "2026-12-01T10:00:00Z",
    reviewReply: { comment: "Merci", updateTime: "2026-12-02T10:00:00Z", reviewReplyState: "PENDING" },
  });
  assert.equal(r.rating, 4);
  assert.equal(r.reply?.state, "PENDING");
  assert.equal(mapGoogleReview({ reviewId: "x", reviewer: { isAnonymous: true }, createTime: "2026-12-01T10:00:00Z", updateTime: "2026-12-01T10:00:00Z" }).reviewerName, null);
});

test("GoogleReviewProvider: pagination, reply PUT and DELETE (mocked HTTP)", async () => {
  const c = await setup();
  const key = Buffer.alloc(32, 9).toString("base64");
  await c.pool.query("INSERT INTO google_credentials (id, refresh_token_encrypted) VALUES (1, $1)", [encrypt("rt-invente", key)]);
  const calls: { method: string; url: string; body?: string }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url, body: init.body?.toString() });
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    if (url.includes("oauth2.googleapis.com")) return json({ access_token: "at", expires_in: 3600 });
    if (url.includes("/reviews?") && !url.includes("pageToken")) {
      return json({ reviews: [{ reviewId: "r1", starRating: "ONE", createTime: "2026-12-01T00:00:00Z", updateTime: "2026-12-01T00:00:00Z" }], nextPageToken: "p2", averageRating: 3.1, totalReviewCount: 2 });
    }
    if (url.includes("pageToken=p2")) {
      return json({ reviews: [{ reviewId: "r2", starRating: "FIVE", createTime: "2026-12-02T00:00:00Z", updateTime: "2026-12-02T00:00:00Z" }] });
    }
    if (url.endsWith("/reply")) return json(init.method === "PUT" ? { comment: "ok", updateTime: "2026-12-03T00:00:00Z" } : {});
    return new Response("", { status: 404 });
  }) as typeof fetch;

  const g = new GoogleReviewProvider(c.pool, { clientId: "id", clientSecret: "s", accountId: "111", locationId: "222" }, key, fakeFetch);
  const listing = await g.listReviews();
  assert.deepEqual(listing.reviews.map((r) => r.googleReviewId), ["r1", "r2"]);
  assert.equal(listing.averageRating, 3.1);
  assert.equal(listing.totalReviewCount, 2);
  await g.publishReply("r1", "Merci");
  await g.deleteReply("r1");

  const put = calls.find((x) => x.method === "PUT")!;
  assert.equal(put.url, "https://mybusiness.googleapis.com/v4/accounts/111/locations/222/reviews/r1/reply");
  assert.deepEqual(JSON.parse(put.body!), { comment: "Merci" });
  assert.ok(calls.some((x) => x.method === "DELETE" && x.url.endsWith("/reviews/r1/reply")));
  assert.equal(calls.filter((x) => x.url.includes("oauth2")).length, 1, "access token reused");
  await c.close();
});

test("every French message the server can show is translated", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { TRANSLATED_MESSAGES } = await import("../src/messages.js");
  const files = ["src/app.ts", "src/http.ts", ...readdirSync("src/routes").map((f) => `src/routes/${f}`)];
  const found = new Set<string>();
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/"([A-ZÉÀ][^"]* [^"]*\.)"/g)) found.add(m[1]!);
  }
  for (const m of readFileSync("src/privacy.ts", "utf8").matchAll(/reason: "([^"]+)"/g)) found.add(m[1]!);
  assert.ok(found.size > 40, `expected many messages, found ${found.size}`);
  const missing = [...found].filter((m) => !TRANSLATED_MESSAGES.has(m));
  assert.deepEqual(missing, [], "add these to src/messages.ts");
});
