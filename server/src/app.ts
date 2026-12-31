import { requestLang, translate } from "./messages.js";
import { existsSync } from "node:fs";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { type AppDeps, HttpError } from "./http.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes, loadSessionUser } from "./routes/auth.js";
import { patientMessageRoutes } from "./routes/patient-messages.js";
import { referralRoutes } from "./routes/referrals.js";
import { reportRoutes } from "./routes/reports.js";
import { reviewRoutes } from "./routes/reviews.js";
import { templateRoutes } from "./routes/templates.js";
import { userRoutes } from "./routes/users.js";

export async function buildApp(deps: AppDeps) {
  const app = Fastify({
    trustProxy: deps.config.trustProxy ?? false,
    logger: {
      level: deps.config.logLevel,

      serializers: {
        req: (req) => ({ method: req.method, url: req.url.split("?")[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    },
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.decorateRequest("user", null);
  app.addHook("onRequest", async (req) => {
    if (req.url.startsWith("/api/")) req.user = await loadSessionUser(deps, req);
  });

  app.setErrorHandler((err, req, reply) => {
    const lang = requestLang(req);
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: err.code, message: translate(lang, err.message) });
    }
    const e = err as { validation?: unknown; statusCode?: number; message: string };
    if (e.validation) {
      return reply.status(400).send({ error: "invalid_request", message: translate(lang, "Requête invalide.") });
    }
    if (e.statusCode === 429) {
      return reply.status(429).send({ error: "rate_limited", message: translate(lang, "Trop de tentatives. Réessayez dans quelques minutes.") });
    }
    req.log.error({ err: e.message }, "unhandled error");
    return reply.status(500).send({ error: "server_error", message: translate(lang, "Erreur interne du serveur.") });
  });

  app.get("/api/health", async () => {
    const { rows } = await deps.pool.query<{ count: number }>("SELECT count(*)::int AS count FROM schema_migrations");
    return { status: "ok", migrations: rows[0]?.count ?? 0 };
  });

  await authRoutes(app, deps);
  await reviewRoutes(app, deps);
  await templateRoutes(app, deps);
  await userRoutes(app, deps);
  await adminRoutes(app, deps);
  await reportRoutes(app, deps);
  await patientMessageRoutes(app, deps);
  await referralRoutes(app, deps);

  const dist = deps.config.webDistDir;
  if (dist && existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) return reply.status(404).send({ error: "not_found", message: "Introuvable." });
      return reply.sendFile("index.html");
    });
  }

  return app;
}
