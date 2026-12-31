import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { logActivity } from "../activity.js";
import { withTx } from "../db.js";
import { type AppDeps, currentUser, HttpError, idParam, notFound, requireRole } from "../http.js";
import { requestLang, translate } from "../messages.js";
import { privacyWarnings } from "../privacy.js";
import { MAX_REPLY_BYTES, ProviderError } from "../providers/types.js";
import { STATUSES, type Status } from "../roles.js";

interface ReviewRow {
  id: number;
  google_review_id: string;
  status: Status;
  assigned_to: number | null;
  removed_from_google_at: Date | null;
}

interface DraftRow {
  id: number;
  body: string;
  written_by: number;
  submitted_at: Date | null;
}

async function lockReview(db: pg.PoolClient, id: number): Promise<ReviewRow> {
  const { rows } = await db.query<ReviewRow>(
    "SELECT id, google_review_id, status, assigned_to, removed_from_google_at FROM reviews WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

async function openDraft(db: pg.Pool | pg.PoolClient, reviewId: number): Promise<DraftRow | null> {
  const { rows } = await db.query<DraftRow>(
    "SELECT id, body, written_by, submitted_at FROM replies WHERE review_id = $1 AND published_at IS NULL",
    [reviewId],
  );
  return rows[0] ?? null;
}

function badState(message: string) {
  return new HttpError(409, "invalid_state", message);
}

async function setStatus(db: pg.PoolClient, id: number, status: Status, assignedTo?: number | null) {
  if (assignedTo === undefined) {
    await db.query("UPDATE reviews SET status = $2, updated_at = now() WHERE id = $1", [id, status]);
  } else {
    await db.query("UPDATE reviews SET status = $2, assigned_to = $3, updated_at = now() WHERE id = $1", [id, status, assignedTo]);
  }
}

const textBody = (max: number) =>
  ({
    type: "object",
    required: ["body"],
    properties: { body: { type: "string", minLength: 1, maxLength: max } },
  }) as const;

export async function reviewRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool, provider, config } = deps;

  app.get<{
    Querystring: { status?: string; rating?: number; assigned?: string; q?: string; from?: string; to?: string };
  }>(
    "/api/reviews",
    {
      preHandler: requireRole("writer"),
      schema: {
        querystring: {
          type: "object",
          properties: {
            status: { type: "string", enum: [...STATUSES, "open", "all"] },
            rating: { type: "integer", minimum: 1, maximum: 5 },
            assigned: { type: "string", pattern: "^(me|none|[0-9]+)$" },
            q: { type: "string", maxLength: 200 },
            from: { type: "string", format: "date" },
            to: { type: "string", format: "date" },
          },
        },
      },
    },
    async (req) => {
      const user = currentUser(req);
      const where: string[] = [];
      const params: unknown[] = [];
      const add = (sql: string, value: unknown) => {
        params.push(value);
        where.push(sql.replace("?", `$${params.length}`));
      };
      const { status, rating, assigned, q, from, to } = req.query;
      if (status === "open") where.push("r.status IN ('new', 'assigned', 'pending_validation')");
      else if (status && status !== "all") add("r.status = ?", status);
      if (rating) add("c.rating = ?", rating);
      if (assigned === "me") add("r.assigned_to = ?", user.id);
      else if (assigned === "none") where.push("r.assigned_to IS NULL");
      else if (assigned) add("r.assigned_to = ?", Number(assigned));
      if (q?.trim()) {
        params.push(`%${q.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
        const p = `$${params.length}`;
        where.push(`(c.comment ILIKE ${p} OR c.reviewer_name ILIKE ${p})`);
      }
      if (from) add("c.review_date >= ?::date", from);
      if (to) add("c.review_date < (?::date + 1)", to);

      const { rows: items } = await pool.query(
        `SELECT r.id, r.status, r.assigned_to, u.name AS assigned_name, r.removed_from_google_at,
                c.reviewer_name, c.rating, c.comment, c.review_date,
                (c.google_reply_body IS NOT NULL) AS has_google_reply,
                (c.review_id IS NOT NULL) AS has_content
           FROM reviews r
           LEFT JOIN review_content c ON c.review_id = r.id
           LEFT JOIN users u ON u.id = r.assigned_to
          ${where.length ? "WHERE " + where.join(" AND ") : ""}
          ORDER BY coalesce(c.review_date, r.first_seen_at) DESC, r.id DESC
          LIMIT 500`,
        params,
      );
      const { rows: counts } = await pool.query<{ status: Status; n: number }>(
        "SELECT status, count(*)::int AS n FROM reviews GROUP BY status",
      );
      return { items, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) };
    },
  );

  app.get("/api/reviews/counts", { preHandler: requireRole("writer") }, async (req) => {
    const user = currentUser(req);
    const { rows } = await pool.query<{ status: Status; n: number; mine: number }>(
      `SELECT status, count(*)::int AS n,
              count(*) FILTER (WHERE assigned_to = $1)::int AS mine
         FROM reviews WHERE removed_from_google_at IS NULL GROUP BY status`,
      [user.id],
    );
    const by = (s: Status) => rows.find((r) => r.status === s);
    const open = (["new", "assigned", "pending_validation"] as Status[]).map(by);
    return {
      new: by("new")?.n ?? 0,
      assigned: by("assigned")?.n ?? 0,
      pendingValidation: by("pending_validation")?.n ?? 0,
      replied: by("replied")?.n ?? 0,
      closed: by("closed")?.n ?? 0,
      open: open.reduce((n, r) => n + (r?.n ?? 0), 0),
      mineOpen: open.reduce((n, r) => n + (r?.mine ?? 0), 0),
    };
  });

  app.get<{ Params: { id: number } }>(
    "/api/reviews/:id",
    { preHandler: requireRole("writer"), schema: { params: idParam } },
    async (req) => {
      const id = req.params.id;
      const { rows } = await pool.query(
        `SELECT r.id, r.google_review_id, r.status, r.assigned_to, u.name AS assigned_name,
                r.first_seen_at, r.removed_from_google_at,
                c.reviewer_name, c.rating, c.comment, c.review_date, c.review_updated_at,
                c.google_reply_body, c.google_reply_updated_at, c.google_reply_state, c.fetched_at,
                (c.review_id IS NOT NULL) AS has_content
           FROM reviews r
           LEFT JOIN review_content c ON c.review_id = r.id
           LEFT JOIN users u ON u.id = r.assigned_to
          WHERE r.id = $1`,
        [id],
      );
      if (!rows[0]) throw notFound();
      const [notes, replies, activity] = await Promise.all([
        pool.query(
          `SELECT n.id, n.body, n.created_at, u.name AS author_name
             FROM notes n JOIN users u ON u.id = n.author_id
            WHERE n.review_id = $1 ORDER BY n.created_at`,
          [id],
        ),
        pool.query(
          `SELECT p.id, p.body, p.created_at, p.updated_at, p.submitted_at, p.validated_at, p.published_at, p.unpublished_at,
                  p.written_by, w.name AS written_by_name, v.name AS validated_by_name
             FROM replies p
             JOIN users w ON w.id = p.written_by
             LEFT JOIN users v ON v.id = p.validated_by
            WHERE p.review_id = $1 ORDER BY p.created_at`,
          [id],
        ),
        pool.query(
          `SELECT a.id, a.action, a.details, a.created_at, u.name AS user_name
             FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
            WHERE a.review_id = $1 ORDER BY a.created_at DESC, a.id DESC`,
          [id],
        ),
      ]);
      const draft = replies.rows.find((r) => !r.published_at) ?? null;
      return {
        review: rows[0],
        notes: notes.rows,
        replies: replies.rows,
        draft,
        draftWarnings: draft ? privacyWarnings(draft.body).map((w) => translate(requestLang(req), w)) : [],
        activity: activity.rows,
        allowSelfValidation: config.allowSelfValidation,
      };
    },
  );

  app.post<{ Params: { id: number }; Body: { userId: number | null } }>(
    "/api/reviews/:id/assign",
    {
      preHandler: requireRole("writer"),
      schema: {
        params: idParam,
        body: {
          type: "object",
          required: ["userId"],
          properties: { userId: { anyOf: [{ type: "integer", minimum: 1 }, { type: "null" }] } },
        },
      },
    },
    async (req) => {
      const user = currentUser(req);
      const { userId } = req.body;
      return withTx(pool, async (db) => {
        const review = await lockReview(db, req.params.id);
        if (review.status === "closed" || review.status === "replied") {
          throw badState("Cet avis est déjà traité : rouvrez-le d'abord.");
        }
        if (userId === null) {
          if (review.status === "pending_validation") throw badState("Une réponse est en attente de validation.");
          await setStatus(db, review.id, "new", null);
          await logActivity(db, { userId: user.id, reviewId: review.id, action: "unassigned" });
          return { ok: true };
        }
        const { rows } = await db.query(
          "SELECT id FROM users WHERE id = $1 AND active AND role IN ('writer', 'validator', 'admin')",
          [userId],
        );
        if (!rows[0]) throw new HttpError(400, "invalid_assignee", "Cette personne ne peut pas recevoir d'avis.");
        const status = review.status === "pending_validation" ? "pending_validation" : "assigned";
        await setStatus(db, review.id, status, userId);
        await logActivity(db, { userId: user.id, reviewId: review.id, action: "assigned", details: { assigneeId: userId } });
        return { ok: true };
      });
    },
  );

  app.post<{ Params: { id: number }; Body: { body: string } }>(
    "/api/reviews/:id/notes",
    { preHandler: requireRole("writer"), schema: { params: idParam, body: textBody(5000) } },
    async (req) => {
      const user = currentUser(req);
      const body = req.body.body.trim();
      if (!body) throw new HttpError(400, "empty", "La note est vide.");
      return withTx(pool, async (db) => {
        const review = await lockReview(db, req.params.id);
        const { rows } = await db.query<{ id: number }>(
          "INSERT INTO notes (review_id, author_id, body) VALUES ($1, $2, $3) RETURNING id",
          [review.id, user.id, body],
        );
        await logActivity(db, { userId: user.id, reviewId: review.id, action: "note_added", details: { noteId: rows[0]!.id } });
        return { id: rows[0]!.id };
      });
    },
  );

  app.put<{ Params: { id: number }; Body: { body: string } }>(
    "/api/reviews/:id/draft",
    { preHandler: requireRole("writer"), schema: { params: idParam, body: textBody(4096) } },
    async (req) => {
      const user = currentUser(req);
      const body = req.body.body.trim();
      if (!body) throw new HttpError(400, "empty", "La réponse est vide.");
      if (Buffer.byteLength(body, "utf8") > MAX_REPLY_BYTES) {
        throw new HttpError(400, "too_long", "Réponse trop longue pour Google (4096 octets maximum).");
      }
      return withTx(pool, async (db) => {
        const review = await lockReview(db, req.params.id);
        if (review.status !== "new" && review.status !== "assigned") {
          throw badState(
            review.status === "pending_validation"
              ? "La réponse est en attente de validation : elle ne peut plus être modifiée."
              : "Cet avis est déjà traité : rouvrez-le d'abord.",
          );
        }
        if (review.status === "new") {

          await setStatus(db, review.id, "assigned", user.id);
          await logActivity(db, { userId: user.id, reviewId: review.id, action: "assigned", details: { assigneeId: user.id } });
        }
        const draft = await openDraft(db, review.id);
        let replyId: number;
        if (draft) {
          await db.query("UPDATE replies SET body = $2, written_by = $3, updated_at = now() WHERE id = $1", [draft.id, body, user.id]);
          replyId = draft.id;
        } else {
          const { rows } = await db.query<{ id: number }>(
            "INSERT INTO replies (review_id, body, written_by) VALUES ($1, $2, $3) RETURNING id",
            [review.id, body, user.id],
          );
          replyId = rows[0]!.id;
        }
        await logActivity(db, { userId: user.id, reviewId: review.id, action: "draft_saved", details: { replyId } });
        return { id: replyId, warnings: privacyWarnings(body).map((w) => translate(requestLang(req), w)) };
      });
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/reviews/:id/submit",
    { preHandler: requireRole("writer"), schema: { params: idParam } },
    async (req) => {
      const user = currentUser(req);
      return withTx(pool, async (db) => {
        const review = await lockReview(db, req.params.id);
        if (review.status !== "assigned") throw badState("Seul un avis assigné peut être envoyé en validation.");
        const draft = await openDraft(db, review.id);
        if (!draft) throw badState("Rédigez une réponse avant de l'envoyer en validation.");
        await db.query("UPDATE replies SET submitted_at = now() WHERE id = $1", [draft.id]);
        await setStatus(db, review.id, "pending_validation");
        await logActivity(db, { userId: user.id, reviewId: review.id, action: "submitted_for_validation", details: { replyId: draft.id } });
        return { ok: true };
      });
    },
  );

  app.post<{ Params: { id: number }; Body: { reason: string } }>(
    "/api/reviews/:id/reject",
    {
      preHandler: requireRole("validator"),
      schema: {
        params: idParam,
        body: { type: "object", required: ["reason"], properties: { reason: { type: "string", minLength: 1, maxLength: 2000 } } },
      },
    },
    async (req) => {
      const user = currentUser(req);
      const reason = req.body.reason.trim();
      if (!reason) throw new HttpError(400, "empty", "Indiquez la raison du refus.");
      return withTx(pool, async (db) => {
        const review = await lockReview(db, req.params.id);
        if (review.status !== "pending_validation") throw badState("Aucune réponse en attente de validation.");
        const draft = await openDraft(db, review.id);
        if (draft) await db.query("UPDATE replies SET submitted_at = NULL WHERE id = $1", [draft.id]);
        await db.query("INSERT INTO notes (review_id, author_id, body) VALUES ($1, $2, $3)", [
          review.id,
          user.id,
          `Réponse renvoyée en rédaction : ${reason}`,
        ]);
        await setStatus(db, review.id, "assigned");
        await logActivity(db, { userId: user.id, reviewId: review.id, action: "reply_rejected", details: { replyId: draft?.id ?? null } });
        return { ok: true };
      });
    },
  );

  app.post<{ Params: { id: number }; Body: { privacyConfirmed: boolean } }>(
    "/api/reviews/:id/approve",
    {
      preHandler: requireRole("validator"),
      schema: {
        params: idParam,
        body: { type: "object", required: ["privacyConfirmed"], properties: { privacyConfirmed: { type: "boolean" } } },
      },
    },
    async (req) => {
      const user = currentUser(req);
      if (req.body.privacyConfirmed !== true) {
        throw new HttpError(400, "privacy_not_confirmed", "Confirmez que la réponse ne révèle aucune information de santé.");
      }
      try {
        return await withTx(pool, async (db) => {
          const review = await lockReview(db, req.params.id);
          if (review.status !== "pending_validation") throw badState("Aucune réponse en attente de validation.");
          if (review.removed_from_google_at) throw badState("Cet avis n'existe plus sur Google.");
          const draft = await openDraft(db, review.id);
          if (!draft || !draft.submitted_at) throw badState("Aucune réponse en attente de validation.");
          if (!config.allowSelfValidation && draft.written_by === user.id) {
            throw new HttpError(403, "self_validation", "Une autre personne doit valider votre propre réponse.");
          }

          await db.query(
            `UPDATE replies SET validated_by = $2, validated_at = now(), published_at = now(), updated_at = now()
              WHERE id = $1`,
            [draft.id, user.id],
          );

          const { updateTime } = await provider.publishReply(review.google_review_id, draft.body);

          await db.query(
            `UPDATE review_content SET google_reply_body = $2, google_reply_updated_at = $3, google_reply_state = NULL
              WHERE review_id = $1`,
            [review.id, draft.body, updateTime],
          );
          await setStatus(db, review.id, "replied");
          await logActivity(db, { userId: user.id, reviewId: review.id, action: "reply_published", details: { replyId: draft.id, provider: provider.name } });
          return { ok: true };
        });
      } catch (err) {
        if (err instanceof ProviderError) {
          await logActivity(pool, { userId: user.id, reviewId: req.params.id, action: "publish_failed", details: { status: err.status ?? null } });
          throw new HttpError(502, "publish_failed", "Google a refusé la publication. Réessayez plus tard.");
        }
        throw err;
      }
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/reviews/:id/close",
    { preHandler: requireRole("validator"), schema: { params: idParam } },
    async (req) => {
      const user = currentUser(req);
      return withTx(pool, async (db) => {
        const review = await lockReview(db, req.params.id);
        if (review.status === "closed") throw badState("Cet avis est déjà clôturé.");
        if (review.status === "pending_validation") throw badState("Validez ou refusez d'abord la réponse en attente.");
        await setStatus(db, review.id, "closed");
        await logActivity(db, { userId: user.id, reviewId: review.id, action: "closed", details: { from: review.status } });
        return { ok: true };
      });
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/reviews/:id/reopen",
    { preHandler: requireRole("validator"), schema: { params: idParam } },
    async (req) => {
      const user = currentUser(req);
      return withTx(pool, async (db) => {
        const review = await lockReview(db, req.params.id);
        if (review.status !== "closed" && review.status !== "replied") throw badState("Cet avis est déjà ouvert.");
        const status = review.assigned_to ? "assigned" : "new";
        await setStatus(db, review.id, status);
        await logActivity(db, { userId: user.id, reviewId: review.id, action: "reopened", details: { from: review.status } });
        return { ok: true };
      });
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/reviews/:id/unpublish",
    { preHandler: requireRole("admin"), schema: { params: idParam } },
    async (req) => {
      const user = currentUser(req);
      try {
        return await withTx(pool, async (db) => {
          const review = await lockReview(db, req.params.id);
          if (review.status !== "replied") throw badState("Cet avis n'a pas de réponse publiée.");
          const { rows } = await db.query<{ id: number }>(
            `UPDATE replies SET unpublished_at = now() WHERE id = (
               SELECT id FROM replies WHERE review_id = $1 AND published_at IS NOT NULL AND unpublished_at IS NULL
                ORDER BY published_at DESC LIMIT 1)
             RETURNING id`,
            [review.id],
          );
          await provider.deleteReply(review.google_review_id);
          await db.query(
            "UPDATE review_content SET google_reply_body = NULL, google_reply_updated_at = NULL, google_reply_state = NULL WHERE review_id = $1",
            [review.id],
          );
          await setStatus(db, review.id, review.assigned_to ? "assigned" : "new");
          await logActivity(db, { userId: user.id, reviewId: review.id, action: "reply_unpublished", details: { replyId: rows[0]?.id ?? null } });
          return { ok: true };
        });
      } catch (err) {
        if (err instanceof ProviderError) throw new HttpError(502, "unpublish_failed", "Google a refusé la suppression. Réessayez plus tard.");
        throw err;
      }
    },
  );
}
