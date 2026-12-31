import { FAKE_TENANT_ID, startFakeMicrosoft } from "../src/dev/fake-microsoft.js";

if (process.env.NODE_ENV === "production") {
  console.error("Refused: the fake Microsoft is for local development only.");
  process.exit(1);
}
const clientId = process.env.MICROSOFT_CLIENT_ID;
const clientSecret = process.env.MICROSOFT_CLIENT_SECRET;
if (!clientId || !clientSecret || process.env.MICROSOFT_TENANT_ID !== FAKE_TENANT_ID) {
  console.error(`Set MICROSOFT_TENANT_ID=${FAKE_TENANT_ID}, MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in .env first.`);
  process.exit(1);
}
const port = Number(new URL(process.env.MICROSOFT_AUTHORITY ?? "http://localhost:3011").port || 3011);
const fake = await startFakeMicrosoft({ port, clientId, clientSecret });
console.log(`Fake Microsoft sign-in on ${fake.authority} (invented accounts only).`);
