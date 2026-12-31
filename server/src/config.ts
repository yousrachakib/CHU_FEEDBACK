function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function optional(name: string): string | undefined {
  return process.env[name] || undefined;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === "") return fallback;
  return v === "true" || v === "1";
}

export type Config = ReturnType<typeof loadConfig>;

function contactMode(v: string): "off" | "test" | "live" {
  if (v !== "off" && v !== "test" && v !== "live") throw new Error(`PATIENT_CONTACT must be "off", "test" or "live", got "${v}"`);
  return v;
}

export function loadConfig() {
  const provider = process.env.REVIEW_PROVIDER ?? "fake";
  if (provider !== "fake" && provider !== "google") {
    throw new Error(`REVIEW_PROVIDER must be "fake" or "google", got "${provider}"`);
  }
  const isProduction = process.env.NODE_ENV === "production";

  return {
    isProduction,
    databaseUrl: required("DATABASE_URL"),
    port: Number(process.env.PORT ?? 3001),
    host: process.env.HOST ?? "127.0.0.1",
    logLevel: process.env.LOG_LEVEL ?? "info",

    appUrl: (process.env.APP_URL ?? "http://localhost:5180").replace(/\/$/, ""),
    cookieSecure: bool("COOKIE_SECURE", isProduction),

    trustProxy: optional("TRUST_PROXY"),
    sessionHours: Number(process.env.SESSION_HOURS ?? 12),

    allowSelfValidation: bool("ALLOW_SELF_VALIDATION", true),

    smtpUrl: process.env.SMTP_URL ?? "smtp://127.0.0.1:1026",
    mailFrom: process.env.MAIL_FROM ?? "Avis Google UM6P <no-reply@avis.test>",

    syncIntervalMinutes: Number(process.env.SYNC_INTERVAL_MINUTES ?? 15),
    reviewProvider: provider as "fake" | "google",
    fakeGoogleFile: process.env.FAKE_GOOGLE_FILE ?? new URL("../.fake-google.json", import.meta.url).pathname,

    google: {
      clientId: optional("GOOGLE_CLIENT_ID"),
      clientSecret: optional("GOOGLE_CLIENT_SECRET"),
      redirectUri: optional("GOOGLE_REDIRECT_URI"),
      accountId: optional("GOOGLE_ACCOUNT_ID"),
      locationId: optional("GOOGLE_LOCATION_ID"),
    },

    microsoft: {
      tenantId: optional("MICROSOFT_TENANT_ID"),
      clientId: optional("MICROSOFT_CLIENT_ID"),
      clientSecret: optional("MICROSOFT_CLIENT_SECRET"),

      redirectUri: optional("MICROSOFT_REDIRECT_URI") ?? `${(process.env.APP_URL ?? "http://localhost:5180").replace(/\/$/, "")}/connexion/microsoft`,

      authority: (process.env.MICROSOFT_AUTHORITY ?? "https://login.microsoftonline.com").replace(/\/$/, ""),
    },

    tokenEncryptionKey: optional("TOKEN_ENCRYPTION_KEY"),

    patientContact: contactMode(process.env.PATIENT_CONTACT ?? (isProduction ? "off" : "test")),
    patientMessageRetentionDays: Number(process.env.PATIENT_MESSAGE_RETENTION_DAYS ?? 90),

    referralLinkDays: Number(process.env.REFERRAL_LINK_DAYS ?? 14),

    googleReviewUrl: optional("GOOGLE_REVIEW_URL"),

    webDistDir: optional("WEB_DIST_DIR"),
  };
}
