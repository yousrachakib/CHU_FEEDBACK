import { rm } from "node:fs/promises";
import { loadConfig } from "../src/config.js";
import { FakeReviewProvider } from "../src/providers/fake.js";
import { EXTRA_FAKE_COMMENTS } from "../src/providers/fake-fixtures.js";

const config = loadConfig();
const fake = new FakeReviewProvider(config.fakeGoogleFile);
const [cmd, arg] = process.argv.slice(2);

if (cmd === "new") {
  const existing = (await fake.listReviews()).reviews;
  const pick = EXTRA_FAKE_COMMENTS[existing.length % EXTRA_FAKE_COMMENTS.length]!;
  const id = `fake-${String(existing.length + 1).padStart(3, "0")}-${Date.now().toString(36)}`;
  const now = new Date();
  await fake.addReview({ googleReviewId: id, reviewerName: pick.name, rating: pick.rating, comment: pick.comment, createTime: now, updateTime: now, reply: null });
  console.log(`Added ${id} (${pick.rating}/5). It appears at the next sync (or click "Synchroniser").`);
} else if (cmd === "remove" && arg) {
  await fake.removeReview(arg);
  console.log(`Removed ${arg}.`);
} else if (cmd === "reset") {
  await rm(config.fakeGoogleFile, { force: true });
  await fake.listReviews();
  console.log("Fake Google reset to the 10 initial reviews.");
} else {
  console.log("Usage: npm run fake -- new | remove <googleReviewId> | reset");
}
