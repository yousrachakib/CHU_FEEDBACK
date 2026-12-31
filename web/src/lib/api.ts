import { getLang, t } from "./i18n";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",

    headers: { "accept-language": getLang(), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error ?? "error", data.message ?? t("common.error"));
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>("GET", url),
  post: <T = { ok: true }>(url: string, body: unknown = {}) => request<T>("POST", url, body),
  put: <T = { ok: true }>(url: string, body: unknown) => request<T>("PUT", url, body),
  patch: <T = { ok: true }>(url: string, body: unknown) => request<T>("PATCH", url, body),
};

export type Role = "writer" | "validator" | "admin";
export type Status = "new" | "assigned" | "pending_validation" | "replied" | "closed";

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
}

export interface ReviewListItem {
  id: number;
  status: Status;
  assigned_to: number | null;
  assigned_name: string | null;
  removed_from_google_at: string | null;
  reviewer_name: string | null;
  rating: number | null;
  comment: string | null;
  review_date: string | null;
  has_google_reply: boolean;
  has_content: boolean;
}

export interface Reply {
  id: number;
  body: string;
  created_at: string;
  updated_at: string;
  submitted_at: string | null;
  validated_at: string | null;
  published_at: string | null;
  unpublished_at: string | null;
  written_by: number;
  written_by_name: string;
  validated_by_name: string | null;
}

export interface ActivityEntry {
  id: number;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  user_name: string | null;
  review_id?: number | null;
}

export interface ReviewDetail {
  review: ReviewListItem & {
    google_review_id: string;
    first_seen_at: string;
    review_updated_at: string | null;
    google_reply_body: string | null;
    google_reply_updated_at: string | null;
    google_reply_state: string | null;
    fetched_at: string | null;
  };
  notes: { id: number; body: string; created_at: string; author_name: string }[];
  replies: Reply[];
  draft: Reply | null;
  draftWarnings: string[];
  activity: ActivityEntry[];
  allowSelfValidation: boolean;
}

export interface Template {
  id: number;
  title: string;
  body: string;
  active: boolean;
}

export interface Report {
  period: { from: string; to: string };
  generatedAt: string;
  responseTargetHours: number;
  summary: {
    received: number;
    receivedAnswered: number;
    responseRate: number | null;
    published: number;
    rejected: number;
    rejectionRate: number | null;
    closedWithoutReply: number;
    removedFromGoogle: number;
    publishFailed: number;
    medianResponseHours: number | null;
    averageResponseHours: number | null;
    withinTargetRate: number | null;
    medianValidationHours: number | null;
  };
  backlog: {
    new: number;
    assigned: number;
    pending_validation: number;
    overdue: number;
    oldest_open_days: number | null;
    oldest_pending_validation_h: number | null;
  };
  people: {
    id: number;
    name: string;
    role: Role;
    active: boolean;
    written: number;
    validated: number;
    rejections_given: number;
    notes: number;
    open_assigned: number;
  }[];
  monthly: { month: string; received: number; published: number; median_response_h: number | null }[];
  google: { average_rating: number | null; total_review_count: number | null; fetched_at: string } | null;
}
