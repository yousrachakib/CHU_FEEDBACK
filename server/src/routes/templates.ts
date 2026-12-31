import type { FastifyInstance } from "fastify";
import { logActivity } from "../activity.js";
import { type AppDeps, currentUser, idParam, notFound, requireRole } from "../http.js";
import { hasRole } from "../roles.js";

const templateBody = {
  type: "object",
  required: ["title", "body"],
  properties: {
    title: { type: "string", minLength: 1, maxLength: 200 },
    body: { type: "string", minLength: 1, maxLength: 4096 },
    active: { type: "boolean" },
  },
} as const;

type TemplateInput = { title: string; body: string; active?: boolean };

export async function templateRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool } = deps;

  app.get("/api/templates", { preHandler: requireRole("writer") }, async (req) => {
    const all = hasRole(currentUser(req).role, "admin");
    const { rows } = await pool.query(
      `SELECT id, title, body, active, updated_at FROM reply_templates
        ${all ? "" : "WHERE active"} ORDER BY active DESC, title`,
    );
    return { items: rows };
  });

  app.post<{ Body: TemplateInput }>(
    "/api/templates",
    { preHandler: requireRole("admin"), schema: { body: templateBody } },
    async (req) => {
      const user = currentUser(req);
      const { rows } = await pool.query<{ id: number }>(
        "INSERT INTO reply_templates (title, body, active, created_by) VALUES ($1, $2, $3, $4) RETURNING id",
        [req.body.title.trim(), req.body.body.trim(), req.body.active ?? true, user.id],
      );
      await logActivity(pool, { userId: user.id, action: "template_created", details: { templateId: rows[0]!.id } });
      return { id: rows[0]!.id };
    },
  );

  app.put<{ Params: { id: number }; Body: TemplateInput }>(
    "/api/templates/:id",
    { preHandler: requireRole("admin"), schema: { params: idParam, body: templateBody } },
    async (req) => {
      const user = currentUser(req);
      const { rowCount } = await pool.query(
        "UPDATE reply_templates SET title = $2, body = $3, active = $4, updated_at = now() WHERE id = $1",
        [req.params.id, req.body.title.trim(), req.body.body.trim(), req.body.active ?? true],
      );
      if (!rowCount) throw notFound();
      await logActivity(pool, { userId: user.id, action: "template_updated", details: { templateId: req.params.id } });
      return { ok: true };
    },
  );
}
