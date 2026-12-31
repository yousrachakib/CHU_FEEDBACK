import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createPool } from "./db.js";
import { createSmtpMailer } from "./mailer.js";
import { createProvider } from "./providers/index.js";
import { purgePatientMessages } from "./routes/patient-messages.js";
import { syncReviews } from "./sync.js";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const provider = createProvider(config, pool);
const mailer = createSmtpMailer(config.smtpUrl, config.mailFrom);
const app = await buildApp({ config, pool, provider, mailer });

async function runSync() {
  try {
    const r = await syncReviews({ pool, provider, mailer, appUrl: config.appUrl, log: app.log });
    app.log.info({ ...r }, "sync done");
  } catch (err) {
    app.log.error({ err: (err as Error).message }, "sync failed");
  }
}

async function runPurge() {
  try {
    await purgePatientMessages(pool, config.patientMessageRetentionDays);
  } catch (err) {
    app.log.error({ err: (err as Error).message }, "patient message purge failed");
  }
}
const purgeTimer = setInterval(runPurge, 60 * 60_000);
void runPurge();

let timer: NodeJS.Timeout | undefined;
if (config.syncIntervalMinutes > 0) {
  timer = setInterval(runSync, config.syncIntervalMinutes * 60_000);
  void runSync();
}

app.addHook("onClose", async () => {
  clearInterval(timer);
  clearInterval(purgeTimer);
  await pool.end();
});

await app.listen({ port: config.port, host: config.host });
