const w = (source: string) => new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, "iu");

const PATTERNS: { pattern: RegExp; reason: string }[] = [
  {
    pattern: w("(votre|ton|son|sa)\\s+(séjour|hospitalisation|opération|intervention|consultation|traitement|dossier|diagnostic|examen|accouchement|chirurgie|maladie)"),
    reason: "Évoque les soins de la personne",
  },
  { pattern: w("(votre|son|sa)\\s+(médecin|chirurgien|infirmière|infirmier)"), reason: "Évoque l'équipe soignante de la personne" },
  { pattern: w("(lors de|pendant|durant)\\s+(votre|son|sa)\\s+(venue|passage|visite)"), reason: "Confirme la venue de la personne" },
  { pattern: w("prise en charge"), reason: "Évoque une prise en charge" },

  {
    pattern: w("(en tant que|vous êtes|vous étiez|vous avez été|notre|votre statut de)\\s+(patient|patiente)"),
    reason: "Confirme que la personne est patiente",
  },
  { pattern: w("opéré|opérée|hospitalisé|hospitalisée|soigné|soignée"), reason: "Évoque un acte de soin" },
  { pattern: /(علاجك|ملفك|عمليتك|إقامتك|فحصك|طبيبك)/u, reason: "Évoque les soins de la personne (arabe)" },
];

export function privacyWarnings(text: string): string[] {
  const reasons = new Set<string>();
  for (const { pattern, reason } of PATTERNS) if (pattern.test(text)) reasons.add(reason);
  return [...reasons];
}
