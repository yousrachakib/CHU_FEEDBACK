import type { FastifyInstance } from "fastify";
import { logActivity } from "../activity.js";
import { randomToken } from "../crypto.js";
import { type AppDeps, currentUser, HttpError, requireRole } from "../http.js";
import { googleAuthUrl, storeGoogleAuthorization } from "../providers/google.js";
import { ProviderError } from "../providers/types.js";
import { syncReviews } from "../sync.js";

const OAUTH_STATE_COOKIE = "avis_google_state";

export async function adminRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool, config } = deps;

  app.get<{ Querystring: { userId?: number; action?: string; limit?: number } }>(
    "/api/activity",
    {
      preHandler: requireRole("validator"),
      schema: {
        querystring: {
          type: "object",
          properties: {
            userId: { type: "integer", minimum: 1 },
            action: { type: "string", maxLength: 50 },
            limit: { type: "integer", minimum: 1, maximum: 500, default: 200 },
          },
        },
      },
    },
    async (req) => {
      const params: unknown[] = [];
      const where: string[] = [];
      if (req.query.userId) {
        params.push(req.query.userId);
        where.push(`a.user_id = $${params.length}`);
      }
      if (req.query.action) {
        params.push(req.query.action);
        where.push(`a.action = $${params.length}`);
      }
      params.push(req.query.limit ?? 200);
      const { rows } = await pool.query(
        `SELECT a.id, a.action, a.details, a.created_at, a.review_id, u.name AS user_name
           FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
          ${where.length ? "WHERE " + where.join(" AND ") : ""}
          ORDER BY a.created_at DESC, a.id DESC LIMIT $${params.length}`,
        params,
      );
      return { items: rows };
    },
  );

  app.post("/api/sync", { preHandler: requireRole("admin") }, async (req) => {
    try {
      return await syncReviews({ ...deps, appUrl: config.appUrl, log: req.log });
    } catch (err) {
      if (err instanceof ProviderError) {
        await logActivity(pool, { userId: currentUser(req).id, action: "sync_failed", details: { status: err.status ?? null } });
        throw new HttpError(502, "sync_failed", "La récupération des avis a échoué.");
      }
      throw err;
    }
  });

  app.get("/api/google/status", { preHandler: requireRole("admin") }, async () => {
    const { rows } = await pool.query(
      `SELECT g.connected_at, u.name AS connected_by_name
         FROM google_credentials g LEFT JOIN users u ON u.id = g.connected_by WHERE g.id = 1`,
    );
    const { rows: last } = await pool.query(
      "SELECT created_at, details FROM activity_log WHERE action = 'sync_completed' ORDER BY id DESC LIMIT 1",
    );
    const g = config.google;
    return {
      provider: deps.provider.name,
      configured: Boolean(g.clientId && g.clientSecret && g.redirectUri && g.accountId && g.locationId && config.tokenEncryptionKey),
      connection: rows[0] ?? null,
      lastSync: last[0] ?? null,
    };
  });

  app.post("/api/google/connect-url", { preHandler: requireRole("admin") }, async (_req, reply) => {
    const state = randomToken();
    reply.setCookie(OAUTH_STATE_COOKIE, state, {
      path: "/api/google",
      httpOnly: true,
      sameSite: "strict",
      secure: config.cookieSecure,
      maxAge: 600,
    });
    try {
      return { url: googleAuthUrl(config.google, state) };
    } catch {
      throw new HttpError(400, "google_not_configured", "Les paramètres Google ne sont pas encore configurés sur le serveur.");
    }
  });

  app.post<{ Body: { code: string; state: string } }>(
    "/api/google/callback",
    {
      preHandler: requireRole("admin"),
      schema: {
        body: {
          type: "object",
          required: ["code", "state"],
          properties: { code: { type: "string", maxLength: 2000 }, state: { type: "string", maxLength: 200 } },
        },
      },
    },
    async (req, reply) => {
      const user = currentUser(req);
      const expected = req.cookies[OAUTH_STATE_COOKIE];
      reply.clearCookie(OAUTH_STATE_COOKIE, { path: "/api/google" });
      if (!expected || expected !== req.body.state) {
        throw new HttpError(400, "invalid_state", "La demande de connexion Google a expiré. Recommencez.");
      }
      try {
        await storeGoogleAuthorization({
          pool,
          settings: config.google,
          encryptionKey: config.tokenEncryptionKey,
          code: req.body.code,
          userId: user.id,
        });
      } catch (err) {
        req.log.error({ err: (err as Error).message }, "google authorization failed");
        throw new HttpError(502, "google_auth_failed", "La connexion au compte Google a échoué.");
      }
      await logActivity(pool, { userId: user.id, action: "google_connected" });
      return { ok: true };
    },
  );
}
