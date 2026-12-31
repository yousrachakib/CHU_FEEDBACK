# Avis Google – UM6P Hospitals

Plateforme interne pour lire, suivre et répondre aux avis Google de l'hôpital.

- `server/`: Fastify + TypeScript API, PostgreSQL, SQL migrations in `server/migrations/`
- `web/`: React + Vite + Tailwind. Theme, fonts and base components copied from pulse.

## Run locally

```sh
cp .env.example .env              # then set TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32)
npm install
npm run db:up                     # Postgres (127.0.0.1:5442) + Mailpit (http://localhost:8026)
npm run db:migrate
npm run seed:dev                  # 4 invented users (one per role) + reply templates
npm run seed:demo -w server       # optional: a year of invented activity for the Rapports page (fake provider only)
npm run dev:server                # terminal 1, http://127.0.0.1:3001
npm run dev:web                   # terminal 2, http://localhost:5180
```

Log in with `admin@hopital.test`, `validateur@hopital.test`, `redacteur@hopital.test` (dev seed). Roles: writer, validator, admin.
Locally, sign in with Microsoft through the stand-in (`npm run fake:microsoft -w server`) and pick an account.

```sh
npm test                          # 20 tests, on the separate avis_test database
npm run fake -w server -- new     # simulate a new review (alert email at the next sync)
npm run fake -w server -- remove fake-004
npm run fake -w server -- reset
npm run user:create -w server -- prenom.nom@hopital.ma "Prénom Nom" admin
```

## Sign-in

- **Microsoft (UM6P's Microsoft 365)**: OpenID Connect with Entra ID, single tenant, code flow with PKCE.
  The server checks the ID token's signature, issuer, audience, tenant, expiry and nonce.
  Only people an admin added can enter: the first Microsoft sign-in links the account created for that
  address to the person's immutable Microsoft ID (`oid`); afterwards the `oid` decides, never the email
  (Microsoft's guidance). Admins can undo a wrong link on the Utilisateurs page ("Délier").
- Microsoft is the only way in: no passwords and no email links. If the three `MICROSOFT_*` IDs are
  missing, the login page says Microsoft sign-in is not set up.

What to ask UM6P IT: an **App registration** in their Entra ID, "Accounts in this organizational
directory only", platform **Web**, redirect URI `https://<app address>/connexion/microsoft`, a client
secret; then send `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`. No API
permission beyond the default `User.Read` / sign-in is needed.

Locally, `npm run fake:microsoft -w server` runs a stand-in with invented accounts (see `.env.example`).

## Languages

The interface is in French, English and Arabic (right to left), chosen at the bottom of the sidebar
or on the login page and remembered by the browser. Texts live in `web/src/lib/i18n/` (fr.ts is the
source; TypeScript refuses a missing English or Arabic key). The server answers in the same language
(error messages, privacy warnings: `server/src/messages.ts`, checked by a test). Not translated: emails
(French), reply templates and review texts (written in the language of the reply).

## Roles

| Role | Can |
|---|---|
| writer (Rédacteur) | read reviews and patient messages, assign, add notes, write drafts, send for validation |
| validator (Validateur) | + approve and publish, send back, close/reopen, global history |
| admin (Administrateur) | + users, roles (page "Rôles et accès"), templates, sync, Google connection, remove a published reply |

## Rules enforced by the server (and the database)

- A reply is published only through `POST /api/reviews/:id/approve`, by a validator, after an explicit privacy confirmation.
  The DB refuses `published_at` without `validated_at`.
- If Google refuses the reply, the whole transaction is rolled back: nothing is marked published.
- `ALLOW_SELF_VALIDATION=false` forces a second person to validate.
- Logs record method + path only. Emails contain no review text, reviewer name or reply text. `activity_log` stores ids only and is append-only.
- `review_content` (Google's content) is refreshed at every sync and deleted after 30 days without refresh, or when the review disappears from Google. Our data is never deleted with it.

## Reports (Rapports)

Validators and admins see `/rapports` and can export it as a PDF (the browser's print, A4, always light).
Figures come **only from our own workflow data**: reviews received, response rate, time to first reply
(target 48 h, in `server/src/routes/reports.ts`), validation time, send-backs, backlog, work per person,
month by month. Google's API policy forbids aggregating stored review content, so the report never
counts or averages ratings or text. The average rating shown is Google's own `averageRating` and
`totalReviewCount`, displayed as returned and deleted after 30 days without a refresh.
Times are counted from the review's arrival on the platform (at most one sync interval after Google).

## Switching to Google (step 8)

1. The Business Profile is verified and active for 60+ days, and the website is listed on it.
2. Google Cloud project, then request "Basic API Access" through the GBP API contact form (quota 300 QPM = approved).
3. Enable the "Google My Business API", create an OAuth client (web), and register `GOOGLE_REDIRECT_URI`.
4. Fill in `GOOGLE_*`, `TOKEN_ENCRYPTION_KEY` and `REVIEW_PROVIDER=google`, then restart.
5. Admin → "Google et synchronisation" → "Connecter le compte Google", then "Synchroniser maintenant".
   The first import sends no alert emails. Reviews that already have a reply start as "Répondu".

## Patient contact page (QR code)

`/contact` is public (no account). It shows two equal choices to everyone: leave a Google review
(`GOOGLE_REVIEW_URL`, once the profile is verified) or send a private message to patient relations.
No "satisfied? go to Google" filtering: Google forbids review gating.

- Messages land in "Messages patients", visible to signed-in staff only.
- Message text and contact details are never logged, never emailed (alerts say only "new message") and never in the history.
- Sending requires the consent box; messages are deleted after `PATIENT_MESSAGE_RETENTION_DAYS` (90).
- 5 messages per hour per address, plus a hidden honeypot field against robots.
- `PATIENT_CONTACT=test` shows a "test version" banner and marks messages "test". In production the page is off unless set.

Before `PATIENT_CONTACT=live`: have the consent text checked by UM6P's legal team or DPO (law 09-08, CNDP),
name the person who answers and their response time, and print the QR code with the production address.
Behind a reverse proxy, the rate limit needs Fastify's `trustProxy` so it sees the visitor's address.

## Production

`npm run build`, then start the server with `NODE_ENV=production` and `WEB_DIST_DIR=<absolute path>/web/dist`:
one process serves the API and the interface. Put it behind HTTPS (cookies are `Secure` in production).

## Sending a feedback to a department

The comms team handles feedback; when the issue belongs to another department (Radiology, Billing…), open the review or the patient message and use **Send to a department**.

- Admins keep the list of departments and their email addresses under **Administration › Services**.
- The department gets an email with **no feedback text and no patient detail**, only a personal link (valid `REFERRAL_LINK_DAYS`, 14 by default). The link page shows the feedback like a screenshot, read-only; a patient's name, phone and email are never shown.
- The department **replies to the email** (Reply-To is the person who sent it). That person pastes the answer into the platform with **Record the answer received**, so it stays with the feedback and in the history.
- A link can be cancelled; the platform shows when it was opened. The history stores ids only, never text.
