import type { Role, Status } from "./api";
import { isRtl, type Key, locale, t, tDynamic } from "./i18n";

export const statusLabel = (s: Status) => t(`status.${s}` as Key);

export const STATUS_VARIANT: Record<Status, "info" | "warning" | "primary" | "success" | "secondary"> = {
  new: "info",
  assigned: "primary",
  pending_validation: "warning",
  replied: "success",
  closed: "secondary",
};

export const roleLabel = (r: Role) => t(`role.${r}` as Key);

const RANK: Record<Role, number> = { writer: 1, validator: 2, admin: 3 };
export const can = (role: Role | undefined, minimum: Role) => !!role && RANK[role] >= RANK[minimum];

export const ACTIONS = [
  "login", "microsoft_linked", "microsoft_unlinked", "logout", "review_received", "initial_import",
  "review_updated_on_google", "review_removed_from_google", "assigned", "unassigned", "note_added",
  "draft_saved", "submitted_for_validation", "reply_rejected", "reply_published", "publish_failed",
  "reply_unpublished", "closed", "reopened", "alert_sent", "sync_completed", "sync_failed",
  "user_created", "user_updated", "template_created", "template_updated", "google_connected",
  "patient_message_received", "patient_message_handled", "patient_message_reopened", "patient_messages_purged",
  "department_created", "department_updated", "referral_sent", "referral_viewed", "referral_answer_recorded", "referral_cancelled",
] as const;
export const actionLabel = (a: string) => tDynamic(`action.${a}`, a);

const isolate = (s: string) => (isRtl() ? `\u2068${s}\u2069` : s);
export const formatDate = (iso: string | null | undefined) =>
  iso ? isolate(new Intl.DateTimeFormat(locale(), { day: "2-digit", month: "short", year: "numeric" }).format(new Date(iso))) : "—";
export const formatDateTime = (iso: string | null | undefined) =>
  iso ? isolate(new Intl.DateTimeFormat(locale(), { dateStyle: "short", timeStyle: "short" }).format(new Date(iso))) : "—";
