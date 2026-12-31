import type { FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import type { Config } from "./config.js";
import type { Mailer } from "./mailer.js";
import type { ReviewProvider } from "./providers/types.js";
import { hasRole, type Role } from "./roles.js";

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: Role;
}

declare module "fastify" {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export interface AppDeps {
  config: Config;
  pool: pg.Pool;
  provider: ReviewProvider;
  mailer: Mailer;
}

export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = () => new HttpError(404, "not_found", "Élément introuvable.");

export function requireRole(minimum: Role) {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    if (!req.user) throw new HttpError(401, "unauthenticated", "Veuillez vous connecter.");
    if (!hasRole(req.user.role, minimum)) {
      throw new HttpError(403, "forbidden", "Vous n'avez pas les droits pour cette action.");
    }
  };
}

export function currentUser(req: FastifyRequest): SessionUser {
  if (!req.user) throw new HttpError(401, "unauthenticated", "Veuillez vous connecter.");
  return req.user;
}

export const idParam = {
  type: "object",
  required: ["id"],
  properties: { id: { type: "integer", minimum: 1 } },
} as const;
