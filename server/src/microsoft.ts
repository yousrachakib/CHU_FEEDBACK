import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Config } from "./config.js";
import { randomToken } from "./crypto.js";

type MicrosoftConfig = Config["microsoft"];

export function microsoftEnabled(c: MicrosoftConfig): boolean {
  return Boolean(c.tenantId && c.clientId && c.clientSecret);
}

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

const discoveries = new Map<string, Promise<Discovery>>();
const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

async function discover(c: MicrosoftConfig): Promise<Discovery> {
  const url = `${c.authority}/${c.tenantId}/v2.0/.well-known/openid-configuration`;
  let d = discoveries.get(url);
  if (!d) {
    d = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`Microsoft discovery failed: ${res.status}`);
      return (await res.json()) as Discovery;
    });
    d.catch(() => discoveries.delete(url));
    discoveries.set(url, d);
  }
  return d;
}

function keySet(jwksUri: string) {
  let k = keySets.get(jwksUri);
  if (!k) {
    k = createRemoteJWKSet(new URL(jwksUri));
    keySets.set(jwksUri, k);
  }
  return k;
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export interface PendingLogin {
  state: string;
  nonce: string;
  codeVerifier: string;
}

export function newPendingLogin(): PendingLogin {
  return { state: randomToken(), nonce: randomToken(), codeVerifier: randomToken() };
}

export async function microsoftAuthUrl(c: MicrosoftConfig, p: PendingLogin): Promise<string> {
  const d = await discover(c);
  const challenge = b64url(createHash("sha256").update(p.codeVerifier).digest());
  const url = new URL(d.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: c.clientId!,
    response_type: "code",
    response_mode: "query",
    redirect_uri: c.redirectUri,
    scope: "openid profile email",
    state: p.state,
    nonce: p.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return url.toString();
}

export interface MicrosoftIdentity {
  oid: string;
  tid: string;
  email: string | null;
  name: string | null;
}

export class MicrosoftLoginError extends Error {}

export async function redeemCode(c: MicrosoftConfig, code: string, p: PendingLogin): Promise<MicrosoftIdentity> {
  const d = await discover(c);
  const res = await fetch(d.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: c.redirectUri,
      client_id: c.clientId!,
      client_secret: c.clientSecret!,
      code_verifier: p.codeVerifier,
      scope: "openid profile email",
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !body.id_token) throw new MicrosoftLoginError(`token endpoint: ${res.status} ${body.error ?? ""}`.trim());

  let payload;
  try {
    ({ payload } = await jwtVerify(body.id_token, keySet(d.jwks_uri), {
      issuer: d.issuer.replace("{tenantid}", c.tenantId!),
      audience: c.clientId!,
      algorithms: ["RS256"],
      clockTolerance: 60,
    }));
  } catch (err) {
    throw new MicrosoftLoginError(`id token rejected: ${(err as Error).message}`);
  }
  if (payload.tid !== c.tenantId) throw new MicrosoftLoginError("wrong tenant");
  if (payload.nonce !== p.nonce) throw new MicrosoftLoginError("nonce mismatch");
  if (typeof payload.oid !== "string") throw new MicrosoftLoginError("no oid claim");

  const email = (typeof payload.preferred_username === "string" && payload.preferred_username.includes("@")
    ? payload.preferred_username
    : typeof payload.email === "string" ? payload.email : null);
  return {
    oid: payload.oid,
    tid: payload.tid as string,
    email: email ? email.trim().toLowerCase() : null,
    name: typeof payload.name === "string" ? payload.name : null,
  };
}
