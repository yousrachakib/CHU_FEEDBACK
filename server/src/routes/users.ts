import type { FastifyInstance } from "fastify";
import { logActivity } from "../activity.js";
import { type AppDeps, currentUser, HttpError, idParam, notFound, requireRole } from "../http.js";
import { ROLES, type Role } from "../roles.js";

export async function userRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool } = deps;

  app.get("/api/users/assignable", { preHandler: requireRole("writer") }, async () => {
    const { rows } = await pool.query(
      `SELECT id, name, role FROM users WHERE active AND role IN ('writer', 'validator', 'admin') ORDER BY name`,
    );
    return { items: rows };
  });

  app.get("/api/users", { preHandler: requireRole("admin") }, async () => {
    const { rows } = await pool.query(
      "SELECT id, email, name, role, active, notify_new_reviews, (microsoft_oid IS NOT NULL) AS microsoft_linked, created_at FROM users ORDER BY active DESC, name",
    );
    return { items: rows };
  });

  app.post<{ Body: { email: string; name: string; role: Role } }>(
    "/api/users",
    {
      preHandler: requireRole("admin"),
      schema: {
        body: {
          type: "object",
          required: ["email", "name", "role"],
          properties: {
            email: { type: "string", format: "email", maxLength: 254 },
            name: { type: "string", minLength: 1, maxLength: 200 },
            role: { type: "string", enum: [...ROLES] },
          },
        },
      },
    },
    async (req) => {
      const admin = currentUser(req);
      try {
        const { rows } = await pool.query<{ id: number }>(
          "INSERT INTO users (email, name, role) VALUES ($1, $2, $3) RETURNING id",
          [req.body.email.trim().toLowerCase(), req.body.name.trim(), req.body.role],
        );
        await logActivity(pool, { userId: admin.id, action: "user_created", details: { targetUserId: rows[0]!.id, role: req.body.role } });
        return { id: rows[0]!.id };
      } catch (err) {
        if ((err as { code?: string }).code === "23505") {
          throw new HttpError(409, "email_taken", "Un compte existe déjà avec cette adresse.");
        }
        throw err;
      }
    },
  );

  app.patch<{ Params: { id: number }; Body: { name?: string; role?: Role; active?: boolean; notifyNewReviews?: boolean } }>(
    "/api/users/:id",
    {
      preHandler: requireRole("admin"),
      schema: {
        params: idParam,
        body: {
          type: "object",
          minProperties: 1,
          properties: {
            name: { type: "string", minLength: 1, maxLength: 200 },
            role: { type: "string", enum: [...ROLES] },
            active: { type: "boolean" },
            notifyNewReviews: { type: "boolean" },
          },
        },
      },
    },
    async (req) => {
      const admin = currentUser(req);
      const { name, role, active, notifyNewReviews } = req.body;
      if (req.params.id === admin.id && (active === false || (role && role !== "admin"))) {
        throw new HttpError(400, "self_lockout", "Vous ne pouvez pas retirer vos propres droits d'administration.");
      }
      const before = await pool.query<{ role: Role }>("SELECT role FROM users WHERE id = $1", [req.params.id]);
      const previousRole = before.rows[0]?.role;
      const { rowCount } = await pool.query(
        `UPDATE users SET name = coalesce($2, name), role = coalesce($3, role), active = coalesce($4, active),
                notify_new_reviews = coalesce($5, notify_new_reviews), updated_at = now()
          WHERE id = $1`,
        [req.params.id, name?.trim() ?? null, role ?? null, active ?? null, notifyNewReviews ?? null],
      );
      if (!rowCount) throw notFound();

      if (active === false) await pool.query("DELETE FROM sessions WHERE user_id = $1", [req.params.id]);
      await logActivity(pool, {
        userId: admin.id,
        action: "user_updated",
        details: {
          targetUserId: req.params.id,
          changed: Object.keys(req.body),
          role: role ?? undefined,
          previousRole: role && role !== previousRole ? previousRole : undefined,
          active,
        },
      });
      return { ok: true };
    },
  );

  app.post<{ Params: { id: number } }>(
    "/api/users/:id/microsoft-unlink",
    { preHandler: requireRole("admin"), schema: { params: idParam } },
    async (req) => {
      const admin = currentUser(req);
      const { rowCount } = await pool.query(
        "UPDATE users SET microsoft_oid = NULL, updated_at = now() WHERE id = $1 AND microsoft_oid IS NOT NULL",
        [req.params.id],
      );
      if (!rowCount) throw notFound();
      await pool.query("DELETE FROM sessions WHERE user_id = $1", [req.params.id]);
      await logActivity(pool, { userId: admin.id, action: "microsoft_unlinked", details: { targetUserId: req.params.id } });
      return { ok: true };
    },
  );
}
