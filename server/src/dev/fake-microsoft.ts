import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

export interface FakeAccount {
  email: string;
  name: string;
}

export const FAKE_TENANT_ID = "00000000-0000-4000-8000-00000000f4ce";

export const FAKE_ACCOUNTS: FakeAccount[] = [
  { email: "admin@hopital.test", name: "Amina Admin" },
  { email: "validateur@hopital.test", name: "Victor Validateur" },
  { email: "redacteur@hopital.test", name: "Rachid Rédacteur" },
  { email: "nouvelle.personne@hopital.test", name: "Nouvelle Personne (sans accès)" },
];

export function fakeOid(email: string): string {
  const h = createHash("sha256").update(`fake-oid:${email.toLowerCase()}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export interface FakeMicrosoftOptions {
  port?: number;
  clientId: string;
  clientSecret: string;

  tokenTenantId?: string;

  oidFor?: (email: string) => string;
  accounts?: FakeAccount[];
}

interface Grant {
  email: string;
  name: string;
  clientId: string;
  redirectUri: string;
  nonce: string;
  challenge: string;
  used: boolean;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function readBody(req: IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

export async function startFakeMicrosoft(opts: FakeMicrosoftOptions): Promise<{ authority: string; close: () => Promise<void> }> {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "fake-key-1", use: "sig", alg: "RS256" };
  const grants = new Map<string, Grant>();
  const accounts = opts.accounts ?? FAKE_ACCOUNTS;
  let base = "";

  const server: Server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", base);
      const m = url.pathname.match(/^\/([^/]+)\/(.+)$/);
      if (!m) return void res.writeHead(404).end();
      const [, tenant, rest] = m;
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };

      if (rest === "v2.0/.well-known/openid-configuration") {
        return send(200, {
          issuer: `${base}/${tenant}/v2.0`,
          authorization_endpoint: `${base}/${tenant}/oauth2/v2.0/authorize`,
          token_endpoint: `${base}/${tenant}/oauth2/v2.0/token`,
          jwks_uri: `${base}/${tenant}/discovery/v2.0/keys`,
        });
      }
      if (rest === "discovery/v2.0/keys") return send(200, { keys: [jwk] });

      if (rest === "oauth2/v2.0/authorize" && req.method === "GET") {
        const q = url.searchParams;
        const redirectUri = q.get("redirect_uri") ?? "";
        if (q.get("client_id") !== opts.clientId || !redirectUri) return send(400, { error: "invalid_client" });
        if (q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) return send(400, { error: "pkce_required" });
        const back = new URL(redirectUri);
        if (q.get("cancel")) {
          back.search = new URLSearchParams({ error: "access_denied", error_description: "cancelled", state: q.get("state") ?? "" }).toString();
          return void res.writeHead(302, { location: back.toString() }).end();
        }
        const chosen = accounts.find((a) => a.email === q.get("login_hint"));
        if (chosen) {
          const code = randomBytes(24).toString("base64url");
          grants.set(code, {
            email: chosen.email,
            name: chosen.name,
            clientId: opts.clientId,
            redirectUri,
            nonce: q.get("nonce") ?? "",
            challenge: q.get("code_challenge")!,
            used: false,
          });
          back.search = new URLSearchParams({ code, state: q.get("state") ?? "" }).toString();
          return void res.writeHead(302, { location: back.toString() }).end();
        }

        const link = (extra: Record<string, string>) => {
          const u = new URL(url);
          for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
          return esc(u.pathname + u.search);
        };
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return void res.end(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Simulation locale de connexion Microsoft</title>
<style>body{font:15px system-ui,sans-serif;background:#f4f4f5;margin:0;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border:1px solid #ddd;border-radius:12px;padding:28px;width:min(420px,90vw)}
.tag{display:inline-block;background:#fef3c7;color:#92400e;border-radius:6px;padding:2px 8px;font-size:12px;font-weight:600}
h1{font-size:18px;margin:12px 0 4px}p{color:#555;margin:0 0 16px;font-size:13px}
a.acc{display:block;padding:10px 12px;border:1px solid #e4e4e7;border-radius:8px;margin-bottom:8px;color:#111;text-decoration:none}
a.acc:hover{background:#f4f4f5}a.acc small{display:block;color:#666}a.cancel{color:#555;font-size:13px}</style>
<main><span class="tag">SIMULATION LOCALE · comptes inventés</span>
<h1>Choisir un compte</h1><p>Remplace la page Microsoft pendant le développement. Aucun vrai compte n'est utilisé.</p>
${accounts.map((a) => `<a class="acc" href="${link({ login_hint: a.email })}">${esc(a.name)}<small>${esc(a.email)}</small></a>`).join("")}
<a class="cancel" href="${link({ cancel: "1" })}">Annuler</a></main></html>`);
      }

      if (rest === "oauth2/v2.0/token" && req.method === "POST") {
        const b = await readBody(req);
        if (b.get("client_id") !== opts.clientId || b.get("client_secret") !== opts.clientSecret) return send(401, { error: "invalid_client" });
        const g = grants.get(b.get("code") ?? "");
        if (!g || g.used || g.redirectUri !== b.get("redirect_uri")) return send(400, { error: "invalid_grant" });
        const verifier = b.get("code_verifier") ?? "";
        if (createHash("sha256").update(verifier).digest("base64url") !== g.challenge) return send(400, { error: "invalid_grant", error_description: "PKCE" });
        g.used = true;
        const tid = opts.tokenTenantId ?? FAKE_TENANT_ID;
        const oid = (opts.oidFor ?? fakeOid)(g.email);
        const idToken = await new SignJWT({ tid, oid, preferred_username: g.email, email: g.email, name: g.name, nonce: g.nonce, ver: "2.0" })
          .setProtectedHeader({ alg: "RS256", kid: jwk.kid })
          .setIssuer(`${base}/${tid}/v2.0`)
          .setAudience(g.clientId)
          .setSubject(createHash("sha256").update(`${oid}:${g.clientId}`).digest("base64url"))
          .setIssuedAt()
          .setExpirationTime("1h")
          .sign(privateKey);
        return send(200, { token_type: "Bearer", id_token: idToken, expires_in: 3600 });
      }
      send(404, { error: "not_found" });
    } catch (err) {
      res.writeHead(500).end(String(err));
    }
  });

  await new Promise<void>((resolve) => server.listen(opts.port ?? 0, "127.0.0.1", resolve));
  const addr = server.address();
  base = `http://localhost:${typeof addr === "object" && addr ? addr.port : opts.port}`;
  return { authority: base, close: () => new Promise((r) => server.close(() => r())) };
}
