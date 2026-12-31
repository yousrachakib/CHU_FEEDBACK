import type pg from "pg";
import { logActivity } from "./activity.js";
import { withTx } from "./db.js";
import { newReviewMail, type Mailer } from "./mailer.js";
import type { ProviderReview, ReviewProvider } from "./providers/types.js";

export const CONTENT_RETENTION_DAYS = 30;

export interface SyncResult {
  fetched: number;
  created: number;
  reopened: number;
  removed: number;
  purged: number;
  initialImport: boolean;
  alertsSent: number;
}

export async function syncReviews(deps: {
  pool: pg.Pool;
  provider: ReviewProvider;
  mailer: Mailer;
  appUrl: string;
  log?: { error: (obj: object, msg: string) => void };
}): Promise<SyncResult> {
  const listing = await deps.provider.listReviews();
  const reviews = listing.reviews;

  const result = await withTx(deps.pool, async (db) => {

    await db.query("SELECT pg_advisory_xact_lock(4242)");

    const { rows: countRows } = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM reviews");
    const initialImport = countRows[0]!.n === 0;
    const created: { id: number; rating: number | null }[] = [];
    let reopened = 0;

    for (const r of reviews) {
      const existing = await db.query<{
        id: number;
        status: string;
        assigned_to: number | null;
        rating: number | null;
        comment: string | null;
        has_content: boolean;
      }>(
        `SELECT r.id, r.status, r.assigned_to, c.rating, c.comment, (c.review_id IS NOT NULL) AS has_content
           FROM reviews r LEFT JOIN review_content c ON c.review_id = r.id
          WHERE r.google_review_id = $1`,
        [r.googleReviewId],
      );
      const row = existing.rows[0];

      if (!row) {

        const status = r.reply ? "replied" : "new";
        const { rows } = await db.query<{ id: number }>(
          "INSERT INTO reviews (google_review_id, status) VALUES ($1, $2) RETURNING id",
          [r.googleReviewId, status],
        );
        const id = rows[0]!.id;
        await upsertContent(db, id, r);
        await logActivity(db, { userId: null, reviewId: id, action: "review_received", details: { rating: r.rating, initialImport } });
        created.push({ id, rating: r.rating });
        continue;
      }

      const changed = row.has_content && (row.rating !== r.rating || (row.comment ?? null) !== (r.comment ?? null));
      await upsertContent(db, row.id, r);
      await db.query("UPDATE reviews SET removed_from_google_at = NULL WHERE id = $1 AND removed_from_google_at IS NOT NULL", [row.id]);

      if (changed && (row.status === "replied" || row.status === "closed")) {
        const status = row.assigned_to ? "assigned" : "new";
        await db.query("UPDATE reviews SET status = $2, updated_at = now() WHERE id = $1", [row.id, status]);
        await logActivity(db, { userId: null, reviewId: row.id, action: "review_updated_on_google", details: { from: row.status, to: status } });
        reopened++;
      }
    }

    const ids = reviews.map((r) => r.googleReviewId);
    const { rows: gone } = await db.query<{ id: number }>(
      `UPDATE reviews SET removed_from_google_at = now(), updated_at = now()
        WHERE removed_from_google_at IS NULL AND NOT (google_review_id = ANY($1::text[]))
        RETURNING id`,
      [ids],
    );
    for (const g of gone) {
      await db.query("DELETE FROM review_content WHERE review_id = $1", [g.id]);
      await logActivity(db, { userId: null, reviewId: g.id, action: "review_removed_from_google" });
    }

    await db.query(
      `INSERT INTO google_summary (id, average_rating, total_review_count, fetched_at) VALUES (1, $1, $2, now())
       ON CONFLICT (id) DO UPDATE SET average_rating = EXCLUDED.average_rating,
         total_review_count = EXCLUDED.total_review_count, fetched_at = now()`,
      [listing.averageRating, listing.totalReviewCount],
    );
    const purged = await purgeOldContent(db);

    if (initialImport && created.length) {
      await logActivity(db, { userId: null, action: "initial_import", details: { count: created.length } });
    }
    return { fetched: reviews.length, created, reopened, removed: gone.length, purged, initialImport };
  });

  let alertsSent = 0;
  if (!result.initialImport && result.created.length) {
    const { rows: recipients } = await deps.pool.query<{ email: string }>(
      `SELECT email FROM users WHERE active AND notify_new_reviews AND role IN ('writer', 'validator', 'admin')`,
    );
    for (const review of result.created) {
      let sent = 0;
      for (const { email } of recipients) {
        try {
          await deps.mailer.send(newReviewMail(email, review.rating, `${deps.appUrl}/avis/${review.id}`));
          sent++;
        } catch (err) {
          deps.log?.error({ err: (err as Error).message, reviewId: review.id }, "alert email failed");
        }
      }
      await logActivity(deps.pool, { userId: null, reviewId: review.id, action: "alert_sent", details: { recipients: sent } });
      alertsSent += sent;
    }
  }

  const summary: SyncResult = {
    fetched: result.fetched,
    created: result.created.length,
    reopened: result.reopened,
    removed: result.removed,
    purged: result.purged,
    initialImport: result.initialImport,
    alertsSent,
  };
  await logActivity(deps.pool, { userId: null, action: "sync_completed", details: { ...summary } });
  return summary;
}

async function upsertContent(db: pg.PoolClient, reviewId: number, r: ProviderReview): Promise<void> {
  await db.query(
    `INSERT INTO review_content
       (review_id, reviewer_name, rating, comment, review_date, review_updated_at,
        google_reply_body, google_reply_updated_at, google_reply_state, fetched_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())
     ON CONFLICT (review_id) DO UPDATE SET
       reviewer_name = EXCLUDED.reviewer_name, rating = EXCLUDED.rating, comment = EXCLUDED.comment,
       review_date = EXCLUDED.review_date, review_updated_at = EXCLUDED.review_updated_at,
       google_reply_body = EXCLUDED.google_reply_body, google_reply_updated_at = EXCLUDED.google_reply_updated_at,
       google_reply_state = EXCLUDED.google_reply_state, fetched_at = now()`,
    [
      reviewId,
      r.reviewerName,
      r.rating,
      r.comment,
      r.createTime,
      r.updateTime,
      r.reply?.body ?? null,
      r.reply?.updateTime ?? null,
      r.reply?.state ?? null,
    ],
  );
}

export async function purgeOldContent(db: pg.Pool | pg.PoolClient): Promise<number> {
  const { rowCount } = await db.query(
    `DELETE FROM review_content WHERE fetched_at < now() - make_interval(days => $1)`,
    [CONTENT_RETENTION_DAYS],
  );
  await db.query(`DELETE FROM google_summary WHERE fetched_at < now() - make_interval(days => $1)`, [CONTENT_RETENTION_DAYS]);
  return rowCount ?? 0;
}
