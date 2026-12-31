import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { FAKE_REVIEWS } from "./fake-fixtures.js";
import { ProviderError, type ProviderListing, type ProviderReview, type ReviewProvider } from "./types.js";

type Stored = Omit<ProviderReview, "createTime" | "updateTime" | "reply"> & {
  createTime: string;
  updateTime: string;
  reply: { body: string; updateTime: string; state: string | null } | null;
};

function toStored(r: ProviderReview): Stored {
  return {
    ...r,
    createTime: r.createTime.toISOString(),
    updateTime: r.updateTime.toISOString(),
    reply: r.reply ? { ...r.reply, updateTime: r.reply.updateTime.toISOString() } : null,
  };
}

function fromStored(s: Stored): ProviderReview {
  return {
    ...s,
    createTime: new Date(s.createTime),
    updateTime: new Date(s.updateTime),
    reply: s.reply ? { ...s.reply, updateTime: new Date(s.reply.updateTime) } : null,
  };
}

export class FakeReviewProvider implements ReviewProvider {
  readonly name = "fake" as const;

  constructor(private readonly file: string) {}

  async read(): Promise<Stored[]> {
    if (!existsSync(this.file)) {
      const initial = FAKE_REVIEWS.map(toStored);
      await this.write(initial);
      return initial;
    }
    return JSON.parse(await readFile(this.file, "utf8")) as Stored[];
  }

  private async write(data: Stored[]): Promise<void> {
    await writeFile(this.file, JSON.stringify(data, null, 2) + "\n", "utf8");
  }

  async listReviews(): Promise<ProviderListing> {
    const reviews = (await this.read()).map(fromStored);

    const rated = reviews.filter((r) => r.rating);
    const averageRating = rated.length ? Math.round((rated.reduce((n, r) => n + r.rating!, 0) / rated.length) * 10) / 10 : null;
    return { reviews, averageRating, totalReviewCount: reviews.length };
  }

  async publishReply(googleReviewId: string, body: string): Promise<{ updateTime: Date }> {
    const data = await this.read();
    const review = data.find((r) => r.googleReviewId === googleReviewId);
    if (!review) throw new ProviderError(`Review ${googleReviewId} not found`, 404);
    const updateTime = new Date();
    review.reply = { body, updateTime: updateTime.toISOString(), state: "APPROVED" };
    await this.write(data);
    return { updateTime };
  }

  async deleteReply(googleReviewId: string): Promise<void> {
    const data = await this.read();
    const review = data.find((r) => r.googleReviewId === googleReviewId);
    if (!review) throw new ProviderError(`Review ${googleReviewId} not found`, 404);
    review.reply = null;
    await this.write(data);
  }

  async addReview(review: ProviderReview): Promise<void> {
    const data = await this.read();
    data.push(toStored(review));
    await this.write(data);
  }

  async removeReview(googleReviewId: string): Promise<void> {
    await this.write((await this.read()).filter((r) => r.googleReviewId !== googleReviewId));
  }
}
