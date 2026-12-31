export type StarRating = 1 | 2 | 3 | 4 | 5;

export interface ProviderReview {
  googleReviewId: string;
  reviewerName: string | null;
  rating: StarRating | null;
  comment: string | null;
  createTime: Date;
  updateTime: Date;
  reply: {
    body: string;
    updateTime: Date;
    state: string | null;
  } | null;
}

export interface ProviderListing {
  reviews: ProviderReview[];
  averageRating: number | null;
  totalReviewCount: number | null;
}

export interface ReviewProvider {
  readonly name: "fake" | "google";

  listReviews(): Promise<ProviderListing>;

  publishReply(googleReviewId: string, body: string): Promise<{ updateTime: Date }>;

  deleteReply(googleReviewId: string): Promise<void>;
}

export const MAX_REPLY_BYTES = 4096;

export class ProviderError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "ProviderError";
  }
}
