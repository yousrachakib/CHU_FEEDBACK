import type { FastifyInstance } from "fastify";
import { logActivity } from "../activity.js";
import { randomToken, sha256 } from "../crypto.js";
import { withTx } from "../db.js";
import { type AppDeps, currentUser, HttpError, idParam, notFound, requireRole } from "../http.js";
import { referralMail } from "../mailer.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanEmails(list: string[]): string[] {
  const out = [...new Set(list.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!out.length || out.some((e) => !EMAIL.test(e))) throw new HttpError(400, "invalid_email", "Adresse e-mail invalide.");
  return out;
}

const departmentBody = {
  type: "object",
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 120 },
    emails: { type: "array", minItems: 1, maxItems: 10, items: { type: "string", maxLength: 254 } },
    active: { type: "boolean" },
  },
} as const;

const sendBody = {
  type: "object",
  required: ["departmentId"],
  additionalProperties: false,
  properties: {
    departmentId: { type: "integer", minimum: 1 },
    note: { type: "string", maxLength: 2000 },
  },
} as const;

export async function referralRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool, config, mailer } = deps;

  app.get("/api/departments", { preHandler: requireRole("writer") }, async () => {
    const { rows } = await pool.query(
      "SELECT id, name, emails, active, updated_at FROM departments ORDER BY active DESC, lower(name)",
    );
    return { items: rows };
  });

  app.post<{ Body: { name: string; emails: string[] } }>(
    "/api/departments",
    { preHandler: requireRole("admin"), schema: { body: { ...departmentBody, required: ["name", "emails"] } } },
    async (req) => {
      const user = currentUser(req);
      try {
        const { rows } = await pool.query<{ id: number }>(
          "INSERT INTO departments (name, emails) VALUES ($1, $2) RETURNING id",
          [req.body.name.trim(), cleanEmails(req.body.emails)],
        );
        await logActivity(pool, { userId: user.id, action: "department_created", details: { departmentId: rows[0]!.id } });
        return { id: rows[0]!.id };
      } catch (err) {
        if ((err as { code?: string }).code === "23505") throw new HttpError(409, "department_exists", "Ce service existe déjà.");
        throw err;
      }
    },
  );

  app.patch<{ Params: { id: number }; Body: { name?: string; emails?: string[]; active?: boolean } }>(
    "/api/departments/:id",
    { preHandler: requireRole("admin"), schema: { params: idParam, body: { ...departmentBody, minProperties: 1 } } },
    async (req) => {
      const user = currentUser(req);
      const { name, emails, active } = req.body;
      try {
        const { rowCount } = await pool.query(
          `UPDATE departments SET name = coalesce($2, name), emails = coalesce($3, emails),
                  active = coalesce($4, active), updated_at = now() WHERE id = $1`,
          [req.params.id, name?.trim() ?? null, emails ? cleanEmails(emails) : null, active ?? null],
        );
        if (!rowCount) throw notFound();
      } catch (err) {
        if ((err as { code?: string }).code === "23505") throw new HttpError(409, "department_exists", "Ce service existe déjà.");
        throw err;
      }
      await logActivity(pool, { userId: user.id, action: "department_updated", details: { departmentId: req.params.id, changed: Object.keys(req.body) } });
      return { ok: true };
    },
  );

  async function send(kind: "review" | "message", subjectId: number, req: { body: { departmentId: number; note?: string } }, userId: number, userEmail: string) {
    const exists = await pool.query(
      kind === "review" ? "SELECT 1 FROM reviews WHERE id = $1" : "SELECT 1 FROM patient_messages WHERE id = $1",
      [subjectId],
    );
    if (!exists.rowCount) throw notFound();
    const dep = await pool.query<{ id: number; name: string; emails: string[] }>(
      "SELECT id, name, emails FROM departments WHERE id = $1 AND active",
      [req.body.departmentId],
    );
    const d = dep.rows[0];
    if (!d) throw new HttpError(400, "department_unknown", "Service inconnu ou désactivé.");

    const token = randomToken();
    const note = req.body.note?.trim() || null;
    return withTx(pool, async (db) => {
      const { rows } = await db.query<{ id: number }>(
        `INSERT INTO referrals (review_id, patient_message_id, department_id, note, token_hash, expires_at, sent_by)
         VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6), $7) RETURNING id`,
        [kind === "review" ? subjectId : null, kind === "message" ? subjectId : null, d.id, note, sha256(token), config.referralLinkDays, userId],
      );
      const id = rows[0]!.id;
      await logActivity(db, {
        userId,
        reviewId: kind === "review" ? subjectId : null,
        action: "referral_sent",
        details: { referralId: id, departmentId: d.id, ...(kind === "message" ? { messageId: subjectId } : {}) },
      });

      try {
        await mailer.send(referralMail(d.emails, userEmail, d.name, kind, `${config.appUrl}/service#${token}`, config.referralLinkDays));
      } catch {
        throw new HttpError(503, "mail_unavailable", "L'envoi de l'e-mail a échoué. Réessayez plus tard.");
      }
      return { id };
    });
  }

  app.post<{ Params: { id: number }; Body: { departmentId: number; note?: string } }>(
    "/api/reviews/:id/referrals",
    { preHandler: requireRole("writer"), schema: { params: idParam, body: sendBody } },
    async (req) => {
      const u = currentUser(req);
      return send("review", req.params.id, req, u.id, u.email);
    },
  );

  app.post<{ Params: { id: number }; Body: { departmentId: number; note?: string } }>(
    "/api/patient-messages/:id/referrals",
    { preHandler: requireRole("writer"), schema: { params: idParam, body: sendBody } },
    async (req) => {
      const u = currentUser(req);
      return send("message", req.params.id, req, u.id, u.email);
    },
  );

  app.get<{ Querystring: { reviewId?: number; messageId?: number } }>(
    "/api/referrals",
    {
      preHandler: requireRole("writer"),
      schema: {
        querystring: {
          type: "object",
          properties: { reviewId: { type: "integer", minimum: 1 }, messageId: { type: "integer", minimum: 1 } },
        },
      },
    },
    async (req) => {
      const { reviewId, messageId } = req.query;
      if (!reviewId === !messageId) throw new HttpError(400, "invalid_request", "Requête invalide.");
      const { rows } = await pool.query(
        `SELECT f.id, f.status, f.note, f.sent_at, f.expires_at, f.first_viewed_at, f.answer, f.answer_recorded_at,
                d.name AS department_name, s.name AS sent_by_name, a.name AS answer_recorded_by_name,
                (f.expires_at < now()) AS expired
           FROM referrals f
           JOIN departments d ON d.id = f.department_id
           JOIN users s ON s.id = f.sent_by
           LEFT JOIN users a ON a.id = f.answer_recorded_by
          WHERE ${reviewId ? "f.review_id = $1" : "f.patient_message_id = $1"}
          ORDER BY f.sent_at DESC`,
        [reviewId ?? messageId],
      );
      return { items: rows };
    },
  );

  app.post<{ Params: { id: number }; Body: { answer: string } }>(
    "/api/referrals/:id/answer",
    {
      preHandler: requireRole("writer"),
      schema: {
        params: idParam,
        body: { type: "object", required: ["answer"], properties: { answer: { type: "string", minLength: 1, maxLength: 5000 } } },
      },
    },
    async (req) => {
      const user = currentUser(req);
      const answer = req.body.answer.trim();
      if (!answer) throw new HttpError(400, "invalid_request", "Requête invalide.");
      const { rows } = await pool.query<{ review_id: number | null }>(
        `UPDATE referrals SET answer = $2, status = 'answered', answer_recorded_by = $3, answer_recorded_at = now()
          WHERE id = $1 AND status <> 'cancelled' RETURNING review_id`,
        [req.params.id, answer, user.id],
      );
      if (!rows[0]) throw notFound();
      await logActivity(pool, { userId: user.id, reviewId: rows[0].review_id, action: "referral_answer_recorded", details: { referralId: req.params.id } });
      return { ok: true };
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/referrals/:id/cancel",
    { preHandler: requireRole("writer"), schema: { params: idParam } },
    async (req) => {
      const user = currentUser(req);
      const { rows } = await pool.query<{ review_id: number | null }>(
        "UPDATE referrals SET status = 'cancelled' WHERE id = $1 AND status = 'sent' RETURNING review_id",
        [req.params.id],
      );
      if (!rows[0]) throw notFound();
      await logActivity(pool, { userId: user.id, reviewId: rows[0].review_id, action: "referral_cancelled", details: { referralId: req.params.id } });
      return { ok: true };
    },
  );

  app.post<{ Body: { token: string } }>(
    "/api/public/referral",
    {
      config: { rateLimit: { max: 30, timeWindow: "15 minutes" } },
      schema: {
        body: { type: "object", required: ["token"], additionalProperties: false, properties: { token: { type: "string", minLength: 10, maxLength: 200 } } },
      },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT f.id, f.review_id, f.patient_message_id, f.note, f.sent_at, f.expires_at, f.status, f.first_viewed_at,
                d.name AS department_name, s.name AS sent_by_name
           FROM referrals f JOIN departments d ON d.id = f.department_id JOIN users s ON s.id = f.sent_by
          WHERE f.token_hash = $1`,
        [sha256(req.body.token)],
      );
      const f = rows[0];
      if (!f || f.status === "cancelled" || new Date(f.expires_at) < new Date()) {
        throw new HttpError(410, "link_expired", "Ce lien a expiré ou a été annulé. Demandez un nouveau lien à l'équipe communication.");
      }
      if (!f.first_viewed_at) {
        await pool.query("UPDATE referrals SET first_viewed_at = now() WHERE id = $1 AND first_viewed_at IS NULL", [f.id]);
        await logActivity(pool, { userId: null, reviewId: f.review_id, action: "referral_viewed", details: { referralId: f.id } });
      }

      let feedback: Record<string, unknown>;
      if (f.review_id) {
        const c = await pool.query(
          "SELECT reviewer_name, rating, comment, review_date FROM review_content WHERE review_id = $1",
          [f.review_id],
        );

        feedback = c.rows[0] ? { kind: "review", ...c.rows[0] } : { kind: "review", unavailable: true };
      } else {

        const m = await pool.query("SELECT body, created_at FROM patient_messages WHERE id = $1", [f.patient_message_id]);
        feedback = m.rows[0] ? { kind: "message", body: m.rows[0].body, created_at: m.rows[0].created_at } : { kind: "message", unavailable: true };
      }
      return {
        department: f.department_name,
        sentBy: f.sent_by_name,
        sentAt: f.sent_at,
        expiresAt: f.expires_at,
        note: f.note,
        feedback,
      };
    },
  );
}
