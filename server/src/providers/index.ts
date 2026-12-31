import type pg from "pg";
import type { Config } from "../config.js";
import { FakeReviewProvider } from "./fake.js";
import { GoogleReviewProvider } from "./google.js";
import type { ReviewProvider } from "./types.js";

export function createProvider(config: Config, pool: pg.Pool): ReviewProvider {
  if (config.reviewProvider === "google") {
    return new GoogleReviewProvider(pool, config.google, config.tokenEncryptionKey);
  }
  return new FakeReviewProvider(config.fakeGoogleFile);
}
