import type { Db } from "./db.js";

export type Action =
  | "login"
  | "microsoft_linked"
  | "microsoft_unlinked"
  | "logout"
  | "review_received"
  | "initial_import"
  | "review_updated_on_google"
  | "review_removed_from_google"
  | "assigned"
  | "unassigned"
  | "note_added"
  | "draft_saved"
  | "submitted_for_validation"
  | "reply_rejected"
  | "reply_published"
  | "publish_failed"
  | "reply_unpublished"
  | "closed"
  | "reopened"
  | "alert_sent"
  | "sync_completed"
  | "sync_failed"
  | "user_created"
  | "user_updated"
  | "template_created"
  | "template_updated"
  | "google_connected"
  | "patient_message_received"
  | "patient_message_handled"
  | "patient_message_reopened"
  | "patient_messages_purged"
  | "department_created"
  | "department_updated"
  | "referral_sent"
  | "referral_viewed"
  | "referral_answer_recorded"
  | "referral_cancelled";

export async function logActivity(
  db: Db,
  entry: { userId: number | null; reviewId?: number | null; action: Action; details?: Record<string, unknown> },
): Promise<void> {
  await db.query(
    "INSERT INTO activity_log (user_id, review_id, action, details) VALUES ($1, $2, $3, $4)",
    [entry.userId, entry.reviewId ?? null, entry.action, JSON.stringify(entry.details ?? {})],
  );
}
