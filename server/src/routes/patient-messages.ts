import type { FastifyInstance } from "fastify";
import { logActivity } from "../activity.js";
import type { Db } from "../db.js";
import { type AppDeps, currentUser, HttpError, idParam, notFound, requireRole } from "../http.js";
import { newPatientMessageMail } from "../mailer.js";

interface ContactBody {
  message: string;
  name?: string;
  phone?: string;
  email?: string;
  consent: boolean;
  website?: string;
}

const trimOrNull = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

export async function purgePatientMessages(db: Db, days: number): Promise<number> {
  const { rowCount } = await db.query("DELETE FROM patient_messages WHERE created_at < now() - make_interval(days => $1)", [days]);
  const n = rowCount ?? 0;
  if (n > 0) await logActivity(db, { userId: null, action: "patient_messages_purged", details: { count: n, days } });
  return n;
}

export async function patientMessageRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool, config, mailer } = deps;

  app.get("/api/public/contact", async () => ({
    mode: config.patientContact,
    googleReviewUrl: config.googleReviewUrl ?? null,
    retentionDays: config.patientMessageRetentionDays,
  }));

  app.post<{ Body: ContactBody }>(
    "/api/public/contact",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 hour" } },
      schema: {
        body: {
          type: "object",
          required: ["message", "consent"],
          additionalProperties: false,
          properties: {
            message: { type: "string", minLength: 1, maxLength: 2000 },
            name: { type: "string", maxLength: 120 },
            phone: { type: "string", maxLength: 40, pattern: "^[0-9 +().-]*$" },
            email: { type: "string", maxLength: 200 },
            consent: { type: "boolean" },
            website: { type: "string", maxLength: 200 },
          },
        },
      },
    },
    async (req) => {
      if (config.patientContact === "off") throw new HttpError(404, "contact_off", "Cette page n'est pas disponible.");
      const b = req.body;
      if (b.consent !== true) throw new HttpError(400, "consent_required", "Merci de cocher la case d'accord pour envoyer votre message.");
      const email = trimOrNull(b.email);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "invalid_email", "Adresse e-mail invalide.");
      if (!b.message.trim()) throw new HttpError(400, "invalid_request", "Requête invalide.");

      if (b.website && b.website.trim()) return { ok: true };

      const { rows } = await pool.query<{ id: number }>(
        `INSERT INTO patient_messages (body, contact_name, contact_phone, contact_email, consent_at, is_test)
         VALUES ($1, $2, $3, $4, now(), $5) RETURNING id`,
        [b.message.trim(), trimOrNull(b.name), trimOrNull(b.phone), email, config.patientContact === "test"],
      );
      const id = rows[0]!.id;
      await logActivity(pool, { userId: null, action: "patient_message_received", details: { messageId: id } });

      const { rows: to } = await pool.query<{ email: string }>(
        `SELECT email FROM users WHERE active AND notify_new_reviews AND role IN ('writer', 'validator', 'admin')`,
      );
      const link = `${config.appUrl}/messages`;
      for (const u of to) {
        await mailer.send(newPatientMessageMail(u.email, link)).catch(() => req.log.warn("patient message alert not sent"));
      }
      return { ok: true };
    },
  );

  app.get<{ Querystring: { status?: "new" | "handled" } }>(
    "/api/patient-messages",
    {
      preHandler: requireRole("writer"),
      schema: { querystring: { type: "object", properties: { status: { type: "string", enum: ["new", "handled"] } } } },
    },
    async (req) => {
      const { rows } = await pool.query(
        `SELECT m.id, m.body, m.contact_name, m.contact_phone, m.contact_email, m.is_test, m.status,
                m.handled_at, u.name AS handled_name, m.created_at
           FROM patient_messages m LEFT JOIN users u ON u.id = m.handled_by
          WHERE ($1::text IS NULL OR m.status = $1)
          ORDER BY m.created_at DESC LIMIT 500`,
        [req.query.status ?? null],
      );
      const { rows: c } = await pool.query<{ new: number; handled: number }>(
        `SELECT count(*) FILTER (WHERE status = 'new')::int AS new, count(*) FILTER (WHERE status = 'handled')::int AS handled
           FROM patient_messages`,
      );
      return { items: rows, counts: c[0], retentionDays: config.patientMessageRetentionDays, mode: config.patientContact };
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/patient-messages/:id/handled",
    { preHandler: requireRole("writer"), schema: { params: idParam } },
    async (req) => {
      const user = currentUser(req);
      const { rowCount } = await pool.query(
        "UPDATE patient_messages SET status = 'handled', handled_by = $2, handled_at = now() WHERE id = $1 AND status = 'new'",
        [req.params.id, user.id],
      );
      if (!rowCount) throw notFound();
      await logActivity(pool, { userId: user.id, action: "patient_message_handled", details: { messageId: req.params.id } });
      return { ok: true };
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/patient-messages/:id/reopen",
    { preHandler: requireRole("writer"), schema: { params: idParam } },
    async (req) => {
      const user = currentUser(req);
      const { rowCount } = await pool.query(
        "UPDATE patient_messages SET status = 'new', handled_by = NULL, handled_at = NULL WHERE id = $1 AND status = 'handled'",
        [req.params.id],
      );
      if (!rowCount) throw notFound();
      await logActivity(pool, { userId: user.id, action: "patient_message_reopened", details: { messageId: req.params.id } });
      return { ok: true };
    },
  );
}
