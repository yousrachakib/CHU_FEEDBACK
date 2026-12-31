import { runMigrations } from "../src/migrate.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Missing environment variable: DATABASE_URL");
const count = await runMigrations(url);
console.log(count === 0 ? "Nothing to apply, database is up to date." : `${count} migration(s) applied.`);
