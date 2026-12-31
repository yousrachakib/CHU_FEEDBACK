import type { ProviderReview } from "./types.js";

const d = (iso: string) => new Date(iso);

export const FAKE_REVIEWS: ProviderReview[] = [
  {
    googleReviewId: "fake-001",
    reviewerName: "Karim B.",
    rating: 1,
    comment:
      "Trois heures d'attente aux urgences un dimanche soir sans aucune information. Personne à l'accueil pour nous dire combien de temps il restait.",
    createTime: d("2026-11-18T21:40:00Z"),
    updateTime: d("2026-11-18T21:40:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-002",
    reviewerName: "Salma E.",
    rating: 5,
    comment:
      "Bâtiment très propre et moderne, personnel souriant. Le parking est facile d'accès. Je recommande.",
    createTime: d("2026-11-20T10:05:00Z"),
    updateTime: d("2026-11-20T10:05:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-003",
    reviewerName: "يوسف م.",
    rating: 2,
    comment:
      "صعب جدا الحصول على موعد عبر الهاتف، اتصلت عدة مرات ولم يجب أحد. المكان جميل لكن التنظيم يحتاج إلى تحسين.",
    createTime: d("2026-11-22T08:30:00Z"),
    updateTime: d("2026-11-22T08:30:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-004",
    reviewerName: "Nadia R.",
    rating: 4,

    comment:
      "Mon père a été opéré du genou la semaine dernière, l'équipe a été très attentive. Seul bémol : les repas.",
    createTime: d("2026-11-25T16:12:00Z"),
    updateTime: d("2026-11-25T16:12:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-005",
    reviewerName: "فاطمة الزهراء ك.",
    rating: 5,
    comment: "شكرا لكل الطاقم على حسن الاستقبال والمعاملة الطيبة. مستشفى في المستوى.",
    createTime: d("2026-11-27T12:00:00Z"),
    updateTime: d("2026-11-27T12:00:00Z"),
    reply: {
      body: "Merci pour votre message, toute l'équipe d'UM6P Hospitals y est très sensible.",
      updateTime: d("2026-11-28T09:00:00Z"),
      state: "APPROVED",
    },
  },
  {
    googleReviewId: "fake-006",
    reviewerName: "Omar T.",
    rating: 3,
    comment: null,
    createTime: d("2026-11-29T19:45:00Z"),
    updateTime: d("2026-11-29T19:45:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-007",
    reviewerName: "Imane H.",
    rating: 1,
    comment:
      "Facturation incompréhensible, on m'a demandé de repasser trois fois à la caisse. Aucune explication claire.",
    createTime: d("2026-12-02T11:20:00Z"),
    updateTime: d("2026-12-02T11:20:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-008",
    reviewerName: "حمزة ع.",
    rating: 4,
    comment: "الأطباء أكفاء والمستشفى نظيف، لكن اللافتات داخل المبنى غير واضحة ويصعب إيجاد القسم المطلوب.",
    createTime: d("2026-12-05T14:00:00Z"),
    updateTime: d("2026-12-05T14:00:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-009",
    reviewerName: "Leila A.",
    rating: 2,
    comment:
      "Rendez-vous reporté deux fois par SMS la veille. Dommage, car l'accueil sur place est agréable.",
    createTime: d("2026-12-09T09:10:00Z"),
    updateTime: d("2026-12-09T09:10:00Z"),
    reply: null,
  },
  {
    googleReviewId: "fake-010",
    reviewerName: "Mehdi S.",
    rating: 5,
    comment: "Service de radiologie rapide et efficace, résultats disponibles le jour même. Bravo.",
    createTime: d("2026-12-12T17:30:00Z"),
    updateTime: d("2026-12-12T17:30:00Z"),
    reply: null,
  },
];

export const EXTRA_FAKE_COMMENTS: { name: string; rating: 1 | 2 | 3 | 4 | 5; comment: string | null }[] = [
  { name: "Sara L.", rating: 2, comment: "La signalisation pour la cafétéria est inexistante." },
  { name: "رشيد ب.", rating: 5, comment: "تجربة ممتازة، شكرا." },
  { name: "Youssef N.", rating: 3, comment: "Correct, mais le wifi ne fonctionnait pas dans la salle d'attente." },
  { name: "Hajar M.", rating: 1, comment: null },
  { name: "Amine K.", rating: 4, comment: "Prise de rendez-vous en ligne simple." },
];
