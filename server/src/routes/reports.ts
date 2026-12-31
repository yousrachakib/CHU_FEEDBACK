import type { FastifyInstance } from "fastify";
import { type AppDeps, HttpError, requireRole } from "../http.js";

const TZ = "Africa/Casablanca";
export const RESPONSE_TARGET_HOURS = 48;

interface Query {
  from?: string;
  to?: string;
}

function defaultPeriod(): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 89);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(from), to: iso(to) };
}

export async function reportRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool } = deps;

  app.get<{ Querystring: Query }>(
    "/api/reports",
    {
      preHandler: requireRole("validator"),
      schema: {
        querystring: {
          type: "object",
          properties: { from: { type: "string", format: "date" }, to: { type: "string", format: "date" } },
        },
      },
    },
    async (req) => {
      const period = { ...defaultPeriod(), ...req.query };
      if (period.from > period.to) throw new HttpError(400, "invalid_period", "La date de début doit précéder la date de fin.");

      const bounds = `(($1::date)::timestamp AT TIME ZONE '${TZ}') AS p_from, (($2::date + 1)::timestamp AT TIME ZONE '${TZ}') AS p_to`;
      const p = [period.from, period.to];

      const [summary, backlog, people, monthly, google] = await Promise.all([

        pool.query(
          `WITH b AS (SELECT ${bounds}),
           received AS (
             SELECT DISTINCT a.review_id FROM activity_log a, b
              WHERE a.action = 'review_received' AND NOT coalesce((a.details->>'initialImport')::boolean, false)
                AND a.created_at >= b.p_from AND a.created_at < b.p_to),
           first_pub AS (
             SELECT DISTINCT ON (review_id) review_id, published_at, submitted_at FROM replies
              WHERE published_at IS NOT NULL ORDER BY review_id, published_at),
           pub_in AS (
             SELECT f.*, r.first_seen_at,
                    extract(epoch FROM f.published_at - r.first_seen_at) / 3600 AS response_h,
                    extract(epoch FROM f.published_at - f.submitted_at) / 3600 AS validation_h
               FROM first_pub f JOIN reviews r ON r.id = f.review_id, b
              WHERE f.published_at >= b.p_from AND f.published_at < b.p_to),
           acts AS (SELECT a.action, a.details FROM activity_log a, b WHERE a.created_at >= b.p_from AND a.created_at < b.p_to)
           SELECT
             (SELECT count(*)::int FROM received) AS received,
             (SELECT count(*)::int FROM received x JOIN first_pub f USING (review_id)) AS received_answered,
             (SELECT count(*)::int FROM replies p, b WHERE p.published_at >= b.p_from AND p.published_at < b.p_to) AS published,
             (SELECT count(*)::int FROM acts WHERE action = 'reply_rejected') AS rejected,
             (SELECT count(*)::int FROM acts WHERE action = 'closed' AND coalesce(details->>'from', '') <> 'replied') AS closed_without_reply,
             (SELECT count(*)::int FROM acts WHERE action = 'review_removed_from_google') AS removed_from_google,
             (SELECT count(*)::int FROM acts WHERE action = 'publish_failed') AS publish_failed,
             (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY response_h) FROM pub_in) AS median_response_h,
             (SELECT avg(response_h) FROM pub_in) AS avg_response_h,
             (SELECT count(*) FILTER (WHERE response_h <= ${RESPONSE_TARGET_HOURS})::int FROM pub_in) AS within_target,
             (SELECT count(*)::int FROM pub_in) AS first_replies,
             (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY validation_h) FROM pub_in WHERE validation_h IS NOT NULL) AS median_validation_h`,
          p,
        ),

        pool.query(
          `SELECT
             count(*) FILTER (WHERE status = 'new')::int AS new,
             count(*) FILTER (WHERE status = 'assigned')::int AS assigned,
             count(*) FILTER (WHERE status = 'pending_validation')::int AS pending_validation,
             count(*) FILTER (WHERE status IN ('new', 'assigned', 'pending_validation') AND first_seen_at < now() - interval '${RESPONSE_TARGET_HOURS} hours')::int AS overdue,
             extract(epoch FROM now() - min(first_seen_at) FILTER (WHERE status IN ('new', 'assigned', 'pending_validation'))) / 86400 AS oldest_open_days,
             (SELECT extract(epoch FROM now() - min(p.submitted_at)) / 3600 FROM replies p JOIN reviews r ON r.id = p.review_id
               WHERE r.status = 'pending_validation' AND p.published_at IS NULL) AS oldest_pending_validation_h
           FROM reviews WHERE removed_from_google_at IS NULL`,
        ),

        pool.query(
          `WITH b AS (SELECT ${bounds})
           SELECT u.id, u.name, u.role, u.active,
             (SELECT count(*)::int FROM replies p WHERE p.written_by = u.id AND p.published_at >= b.p_from AND p.published_at < b.p_to) AS written,
             (SELECT count(*)::int FROM replies p WHERE p.validated_by = u.id AND p.published_at >= b.p_from AND p.published_at < b.p_to) AS validated,
             (SELECT count(*)::int FROM activity_log a WHERE a.user_id = u.id AND a.action = 'reply_rejected' AND a.created_at >= b.p_from AND a.created_at < b.p_to) AS rejections_given,
             (SELECT count(*)::int FROM activity_log a WHERE a.user_id = u.id AND a.action = 'note_added' AND a.created_at >= b.p_from AND a.created_at < b.p_to) AS notes,
             (SELECT count(*)::int FROM reviews r WHERE r.assigned_to = u.id AND r.status IN ('assigned', 'pending_validation') AND r.removed_from_google_at IS NULL) AS open_assigned
           FROM users u, b
           ORDER BY u.active DESC, u.name`,
          p,
        ),

        pool.query(
          `WITH b AS (SELECT ${bounds}),
           months AS (
             SELECT generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), interval '1 month')::date AS m),
           first_pub AS (
             SELECT DISTINCT ON (p.review_id) p.review_id, p.published_at,
                    extract(epoch FROM p.published_at - r.first_seen_at) / 3600 AS response_h
               FROM replies p JOIN reviews r ON r.id = p.review_id
              WHERE p.published_at IS NOT NULL ORDER BY p.review_id, p.published_at)
           SELECT to_char(m, 'YYYY-MM') AS month,
             (SELECT count(DISTINCT a.review_id)::int FROM activity_log a, b
               WHERE a.action = 'review_received' AND NOT coalesce((a.details->>'initialImport')::boolean, false)
                 AND a.created_at >= b.p_from AND a.created_at < b.p_to
                 AND date_trunc('month', a.created_at AT TIME ZONE '${TZ}')::date = m) AS received,
             (SELECT count(*)::int FROM replies p, b
               WHERE p.published_at >= b.p_from AND p.published_at < b.p_to
                 AND date_trunc('month', p.published_at AT TIME ZONE '${TZ}')::date = m) AS published,
             (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY f.response_h) FROM first_pub f, b
               WHERE f.published_at >= b.p_from AND f.published_at < b.p_to
                 AND date_trunc('month', f.published_at AT TIME ZONE '${TZ}')::date = m) AS median_response_h
           FROM months ORDER BY m`,
          p,
        ),

        pool.query(
          `SELECT average_rating::float AS average_rating, total_review_count, fetched_at
             FROM google_summary WHERE id = 1 AND fetched_at > now() - interval '30 days'`,
        ),
      ]);

      const s = summary.rows[0];
      const num = (v: unknown) => (v === null || v === undefined ? null : Math.round(Number(v) * 10) / 10);
      return {
        period,
        generatedAt: new Date().toISOString(),
        responseTargetHours: RESPONSE_TARGET_HOURS,
        summary: {
          received: s.received,
          receivedAnswered: s.received_answered,
          responseRate: s.received ? s.received_answered / s.received : null,
          published: s.published,
          rejected: s.rejected,
          rejectionRate: s.published + s.rejected ? s.rejected / (s.published + s.rejected) : null,
          closedWithoutReply: s.closed_without_reply,
          removedFromGoogle: s.removed_from_google,
          publishFailed: s.publish_failed,
          medianResponseHours: num(s.median_response_h),
          averageResponseHours: num(s.avg_response_h),
          withinTargetRate: s.first_replies ? s.within_target / s.first_replies : null,
          medianValidationHours: num(s.median_validation_h),
        },
        backlog: {
          ...backlog.rows[0],
          oldest_open_days: num(backlog.rows[0].oldest_open_days),
          oldest_pending_validation_h: num(backlog.rows[0].oldest_pending_validation_h),
        },
        people: people.rows,
        monthly: monthly.rows.map((m) => ({ ...m, median_response_h: num(m.median_response_h) })),
        google: google.rows[0] ?? null,
      };
    },
  );
}
