import pg from "pg";
import { ROLES, type Role } from "../src/roles.js";

const [email, name, role] = process.argv.slice(2);
if (!email || !name || !role || !ROLES.includes(role as Role)) {
  console.error(`Usage: npm run user:create -- <email> "<name>" <${ROLES.join("|")}>`);
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query(
    `INSERT INTO users (email, name, role) VALUES ($1, $2, $3)
     ON CONFLICT ((lower(email))) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, active = true
     RETURNING id`,
    [email.trim().toLowerCase(), name.trim(), role],
  );
  console.log(`User ${email} (${role}) ready, id ${rows[0].id}.`);
} finally {
  await client.end();
}
