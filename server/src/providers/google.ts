import type pg from "pg";
import { decrypt, encrypt } from "../crypto.js";
import { ProviderError, type ProviderListing, type ProviderReview, type ReviewProvider, type StarRating } from "./types.js";

export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/business.manage";
const API = "https://mybusiness.googleapis.com/v4";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";

export interface GoogleSettings {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  accountId?: string;
  locationId?: string;
}

type Fetch = typeof fetch;

const STARS: Record<string, StarRating> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

interface GoogleReview {
  reviewId: string;
  reviewer?: { displayName?: string; isAnonymous?: boolean };
  starRating?: string;
  comment?: string;
  createTime: string;
  updateTime: string;
  reviewReply?: { comment: string; updateTime: string; reviewReplyState?: string };
}

export function mapGoogleReview(g: GoogleReview): ProviderReview {
  return {
    googleReviewId: g.reviewId,
    reviewerName: g.reviewer?.isAnonymous ? null : (g.reviewer?.displayName ?? null),
    rating: (g.starRating && STARS[g.starRating]) || null,
    comment: g.comment ?? null,
    createTime: new Date(g.createTime),
    updateTime: new Date(g.updateTime),
    reply: g.reviewReply
      ? {
          body: g.reviewReply.comment,
          updateTime: new Date(g.reviewReply.updateTime),
          state: g.reviewReply.reviewReplyState ?? null,
        }
      : null,
  };
}

function need(settings: GoogleSettings, keys: (keyof GoogleSettings)[]): void {
  const missing = keys.filter((k) => !settings[k]);
  if (missing.length) throw new ProviderError(`Google settings missing: ${missing.join(", ")}`);
}

export function googleAuthUrl(settings: GoogleSettings, state: string): string {
  need(settings, ["clientId", "redirectUri"]);
  const params = new URLSearchParams({
    client_id: settings.clientId!,
    redirect_uri: settings.redirectUri!,
    response_type: "code",
    scope: GOOGLE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${AUTH_URL}?${params}`;
}

export async function storeGoogleAuthorization(opts: {
  pool: pg.Pool;
  settings: GoogleSettings;
  encryptionKey: string | undefined;
  code: string;
  userId: number;
  fetchImpl?: Fetch;
}): Promise<void> {
  const { settings } = opts;
  need(settings, ["clientId", "clientSecret", "redirectUri"]);
  const res = await (opts.fetchImpl ?? fetch)(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opts.code,
      client_id: settings.clientId!,
      client_secret: settings.clientSecret!,
      redirect_uri: settings.redirectUri!,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new ProviderError(`Google token exchange failed (${res.status})`, res.status);
  const json = (await res.json()) as { refresh_token?: string };
  if (!json.refresh_token) throw new ProviderError("Google did not return a refresh token");
  await opts.pool.query(
    `INSERT INTO google_credentials (id, refresh_token_encrypted, connected_by, connected_at)
     VALUES (1, $1, $2, now())
     ON CONFLICT (id) DO UPDATE SET refresh_token_encrypted = EXCLUDED.refresh_token_encrypted,
       connected_by = EXCLUDED.connected_by, connected_at = now()`,
    [encrypt(json.refresh_token, opts.encryptionKey), opts.userId],
  );
}

export class GoogleReviewProvider implements ReviewProvider {
  readonly name = "google" as const;
  private accessToken: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly pool: pg.Pool,
    private readonly settings: GoogleSettings,
    private readonly encryptionKey: string | undefined,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  private get locationPath(): string {
    need(this.settings, ["accountId", "locationId"]);
    return `accounts/${this.settings.accountId}/locations/${this.settings.locationId}`;
  }

  private async token(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt > Date.now() + 60_000) return this.accessToken.value;
    need(this.settings, ["clientId", "clientSecret"]);
    const { rows } = await this.pool.query<{ refresh_token_encrypted: string }>(
      "SELECT refresh_token_encrypted FROM google_credentials WHERE id = 1",
    );
    if (!rows[0]) throw new ProviderError("Google account not connected yet");
    const refreshToken = decrypt(rows[0].refresh_token_encrypted, this.encryptionKey);
    const res = await this.fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.settings.clientId!,
        client_secret: this.settings.clientSecret!,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!res.ok) throw new ProviderError(`Google token refresh failed (${res.status})`, res.status);
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.accessToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  private async call(method: string, path: string, body?: unknown): Promise<unknown> {
    const res = await this.fetchImpl(`${API}/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${await this.token()}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) throw new ProviderError(`Google API ${method} failed (${res.status})`, res.status);
    const text = await res.text();
    return text ? JSON.parse(text) : {};
  }

  async listReviews(): Promise<ProviderListing> {
    const all: ProviderReview[] = [];
    let averageRating: number | null = null;
    let totalReviewCount: number | null = null;
    let pageToken: string | undefined;
    do {
      const qs = new URLSearchParams({ pageSize: "50", ...(pageToken ? { pageToken } : {}) });
      const page = (await this.call("GET", `${this.locationPath}/reviews?${qs}`)) as {
        reviews?: GoogleReview[];
        nextPageToken?: string;
        averageRating?: number;
        totalReviewCount?: number;
      };
      all.push(...(page.reviews ?? []).map(mapGoogleReview));
      averageRating ??= page.averageRating ?? null;
      totalReviewCount ??= page.totalReviewCount ?? null;
      pageToken = page.nextPageToken;
    } while (pageToken);
    return { reviews: all, averageRating, totalReviewCount };
  }

  async publishReply(googleReviewId: string, body: string): Promise<{ updateTime: Date }> {
    const path = `${this.locationPath}/reviews/${encodeURIComponent(googleReviewId)}/reply`;
    const reply = (await this.call("PUT", path, { comment: body })) as { updateTime?: string };
    return { updateTime: reply.updateTime ? new Date(reply.updateTime) : new Date() };
  }

  async deleteReply(googleReviewId: string): Promise<void> {
    await this.call("DELETE", `${this.locationPath}/reviews/${encodeURIComponent(googleReviewId)}/reply`);
  }
}
