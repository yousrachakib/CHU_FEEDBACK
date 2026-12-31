import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { logActivity } from "../activity.js";
import { randomToken, sha256 } from "../crypto.js";
import { withTx } from "../db.js";
import { type AppDeps, HttpError, type SessionUser } from "../http.js";
import { type MicrosoftIdentity, MicrosoftLoginError, microsoftAuthUrl, microsoftEnabled, newPendingLogin, redeemCode } from "../microsoft.js";

export const SESSION_COOKIE = "avis_session";
const MS_COOKIE = "avis_ms_login";
const MS_MINUTES = 10;

export async function loadSessionUser(deps: AppDeps, req: FastifyRequest): Promise<SessionUser | null> {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return null;
  const { rows } = await deps.pool.query<SessionUser>(
    `SELECT u.id, u.email, u.name, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.active`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function authRoutes(app: FastifyInstance, deps: AppDeps) {
  const { pool, config } = deps;

  app.get("/api/auth/methods", async () => ({
    microsoft: microsoftEnabled(config.microsoft),
  }));

  app.post(
    "/api/auth/microsoft/start",
    { config: { rateLimit: { max: 20, timeWindow: "15 minutes" } } },
    async (_req, reply) => {
      if (!microsoftEnabled(config.microsoft)) throw new HttpError(404, "microsoft_disabled", "La connexion Microsoft n'est pas configurée.");
      const pending = newPendingLogin();
      const browser = randomToken();
      let url: string;
      try {
        url = await microsoftAuthUrl(config.microsoft, pending);
      } catch (err) {
        _req.log.error({ err: (err as Error).message }, "microsoft discovery failed");
        throw new HttpError(503, "microsoft_unavailable", "Microsoft ne répond pas. Réessayez dans un instant.");
      }
      await pool.query(
        `INSERT INTO oidc_logins (state_hash, browser_hash, nonce, code_verifier, expires_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
        [sha256(pending.state), sha256(browser), pending.nonce, pending.codeVerifier, MS_MINUTES],
      );
      await pool.query("DELETE FROM oidc_logins WHERE expires_at < now() - interval '1 day'");
      reply.setCookie(MS_COOKIE, browser, {
        path: "/api/auth/microsoft",
        httpOnly: true,
        sameSite: "strict",
        secure: config.cookieSecure,
        maxAge: MS_MINUTES * 60,
      });
      return { url };
    },
  );

  app.post<{ Body: { code: string; state: string } }>(
    "/api/auth/microsoft/callback",
    {
      config: { rateLimit: { max: 20, timeWindow: "15 minutes" } },
      schema: {
        body: {
          type: "object",
          required: ["code", "state"],
          properties: { code: { type: "string", minLength: 1, maxLength: 4000 }, state: { type: "string", minLength: 10, maxLength: 200 } },
        },
      },
    },
    async (req, reply) => {
      if (!microsoftEnabled(config.microsoft)) throw new HttpError(404, "microsoft_disabled", "La connexion Microsoft n'est pas configurée.");
      const browser = req.cookies[MS_COOKIE];
      reply.clearCookie(MS_COOKIE, { path: "/api/auth/microsoft" });
      const expired = new HttpError(400, "login_expired", "La connexion a expiré ou a déjà été utilisée. Recommencez.");
      if (!browser) throw expired;

      const { rows } = await pool.query<{ nonce: string; code_verifier: string }>(
        `UPDATE oidc_logins SET used_at = now()
          WHERE state_hash = $1 AND browser_hash = $2 AND used_at IS NULL AND expires_at > now()
          RETURNING nonce, code_verifier`,
        [sha256(req.body.state), sha256(browser)],
      );
      const pending = rows[0];
      if (!pending) throw expired;

      let identity: MicrosoftIdentity;
      try {
        identity = await redeemCode(config.microsoft, req.body.code, {
          state: req.body.state,
          nonce: pending.nonce,
          codeVerifier: pending.code_verifier,
        });
      } catch (err) {
        req.log.warn({ err: (err as Error).message }, "microsoft sign-in rejected");
        if (err instanceof MicrosoftLoginError) throw new HttpError(401, "microsoft_rejected", "Microsoft n'a pas confirmé votre identité. Recommencez.");
        throw new HttpError(503, "microsoft_unavailable", "Microsoft ne répond pas. Réessayez dans un instant.");
      }

      const sessionToken = randomToken();
      const result = await withTx(pool, async (db) => {

        let { rows: found } = await db.query<SessionUser & { active: boolean }>(
          "SELECT id, email, name, role, active FROM users WHERE microsoft_oid = $1",
          [identity.oid],
        );
        let linked = false;

        if (!found[0] && identity.email) {
          ({ rows: found } = await db.query<SessionUser & { active: boolean; microsoft_oid: string | null }>(
            "SELECT id, email, name, role, active, microsoft_oid FROM users WHERE lower(email) = $1 FOR UPDATE",
            [identity.email],
          ));
          const candidate = found[0] as (SessionUser & { active: boolean; microsoft_oid: string | null }) | undefined;
          if (candidate?.microsoft_oid) return { error: "account_conflict" as const };
          if (candidate?.active) {
            await db.query("UPDATE users SET microsoft_oid = $2, updated_at = now() WHERE id = $1", [candidate.id, identity.oid]);
            linked = true;
          }
        }
        const u = found[0];
        if (!u) return { error: "not_registered" as const };
        if (!u.active) return { error: "inactive" as const };
        await db.query(
          `INSERT INTO sessions (token_hash, user_id, expires_at)
           VALUES ($1, $2, now() + make_interval(hours => $3))`,
          [sha256(sessionToken), u.id, config.sessionHours],
        );
        if (linked) await logActivity(db, { userId: u.id, action: "microsoft_linked" });
        await logActivity(db, { userId: u.id, action: "login", details: { method: "microsoft" } });
        return { user: { id: u.id, email: u.email, name: u.name, role: u.role } };
      });

      if (result.error) {
        const messages: Record<typeof result.error, string> = {
          not_registered: "Votre compte Microsoft n'a pas encore accès à la plateforme. Demandez à un administrateur de vous ajouter.",
          inactive: "Votre accès à la plateforme a été désactivé. Contactez un administrateur.",
          account_conflict: "Cette adresse est déjà liée à un autre compte Microsoft. Contactez un administrateur.",
        };
        throw new HttpError(403, result.error, messages[result.error]);
      }
      setSessionCookie(reply, sessionToken, config.sessionHours, config.cookieSecure);
      return { user: result.user! };
    },
  );

  app.post("/api/auth/logout", async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) {
      await pool.query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
      if (req.user) await logActivity(pool, { userId: req.user.id, action: "logout" });
    }
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/api/me", async (req) => {
    if (!req.user) throw new HttpError(401, "unauthenticated", "Veuillez vous connecter.");
    return { user: req.user, provider: deps.provider.name };
  });
}

function setSessionCookie(reply: FastifyReply, token: string, hours: number, secure: boolean) {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure,
    maxAge: hours * 3600,
  });
}
