import pg from "pg";

const USERS = [
  ["admin@hopital.test", "Amina Admin", "admin"],
  ["validateur@hopital.test", "Victor Validateur", "validator"],
  ["redacteur@hopital.test", "Rachid Rédacteur", "writer"],
] as const;

const TEMPLATES = [
  {
    title: "Remerciement (avis positif)",
    body: "Merci pour votre avis et pour vos mots encourageants. Nous les partagerons avec nos équipes. Au plaisir de vous accueillir à nouveau chez UM6P Hospitals.",
  },
  {
    title: "Avis négatif – contact privé",
    body: "Merci d'avoir pris le temps de nous écrire. Nous sommes désolés que votre expérience n'ait pas été à la hauteur de vos attentes. Afin d'examiner votre situation en toute confidentialité, nous vous invitons à contacter notre service Relations Patients : [CONTACT].",
  },
  {
    title: "Attente / organisation",
    body: "Merci pour votre retour. Nous travaillons à améliorer l'organisation et l'information sur les délais d'attente. Pour nous en dire plus en toute confidentialité, vous pouvez écrire à notre service Relations Patients : [CONTACT].",
  },
  {
    title: "رد بالعربية – تواصل خاص",
    body: "شكرا لكم على مشاركة رأيكم. نأسف لأن تجربتكم لم تكن في مستوى تطلعاتكم. للتواصل معنا بشكل سري، يرجى مراسلة مصلحة العلاقات مع المرضى: [CONTACT].",
  },
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  for (const [email, name, role] of USERS) {
    await client.query(
      `INSERT INTO users (email, name, role) VALUES ($1, $2, $3)
       ON CONFLICT ((lower(email))) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, active = true`,
      [email, name, role],
    );
  }
  const { rows } = await client.query<{ n: number }>("SELECT count(*)::int AS n FROM reply_templates");
  if (rows[0]!.n === 0) {
    for (const t of TEMPLATES) {
      await client.query("INSERT INTO reply_templates (title, body) VALUES ($1, $2)", [t.title, t.body]);
    }
  }
  console.log("Dev users:");
  for (const [email, , role] of USERS) console.log(`  ${role.padEnd(10)} ${email}`);
  console.log("Login emails arrive in Mailpit: http://localhost:8026");
} finally {
  await client.end();
}
