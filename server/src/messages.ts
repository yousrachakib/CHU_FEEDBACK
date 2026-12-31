import type { FastifyRequest } from "fastify";

export type Lang = "fr" | "en" | "ar";

export function requestLang(req: FastifyRequest): Lang {
  const tag = String(req.headers["accept-language"] ?? "").trim().slice(0, 2).toLowerCase();
  return tag === "en" || tag === "ar" ? tag : "fr";
}

const T: Record<string, { en: string; ar: string }> = {

  "Requête invalide.": { en: "Invalid request.", ar: "طلب غير صالح." },
  "Trop de tentatives. Réessayez dans quelques minutes.": { en: "Too many attempts. Try again in a few minutes.", ar: "محاولات كثيرة جدًا. أعيدوا المحاولة بعد بضع دقائق." },
  "Erreur interne du serveur.": { en: "Internal server error.", ar: "خطأ داخلي في الخادم." },
  "Élément introuvable.": { en: "Item not found.", ar: "العنصر غير موجود." },
  "Veuillez vous connecter.": { en: "Please sign in.", ar: "يرجى تسجيل الدخول." },
  "Vous n'avez pas les droits pour cette action.": { en: "You are not allowed to do this.", ar: "ليست لديكم صلاحية القيام بهذا الإجراء." },

  "Ce service existe déjà.": { en: "This department already exists.", ar: "هذه المصلحة موجودة مسبقًا." },
  "Service inconnu ou désactivé.": { en: "Unknown or turned-off department.", ar: "مصلحة غير معروفة أو معطّلة." },
  "L'envoi de l'e-mail a échoué. Réessayez plus tard.": { en: "The email could not be sent. Try again later.", ar: "تعذّر إرسال البريد الإلكتروني. أعيدوا المحاولة لاحقًا." },
  "Ce lien a expiré ou a été annulé. Demandez un nouveau lien à l'équipe communication.": {
    en: "This link has expired or was cancelled. Ask the communications team for a new one.",
    ar: "انتهت صلاحية هذا الرابط أو تم إلغاؤه. اطلبوا رابطًا جديدًا من فريق التواصل.",
  },

  "Cette page n'est pas disponible.": { en: "This page is not available.", ar: "هذه الصفحة غير متاحة." },
  "Merci de cocher la case d'accord pour envoyer votre message.": { en: "Please tick the consent box to send your message.", ar: "يرجى تحديد خانة الموافقة لإرسال رسالتكم." },
  "Adresse e-mail invalide.": { en: "Invalid email address.", ar: "عنوان البريد الإلكتروني غير صالح." },

  "La connexion Microsoft n'est pas configurée.": { en: "Microsoft sign-in is not set up.", ar: "تسجيل الدخول عبر Microsoft غير مُعَدّ." },
  "Microsoft ne répond pas. Réessayez dans un instant.": { en: "Microsoft is not responding. Try again in a moment.", ar: "لا تستجيب Microsoft. أعيدوا المحاولة بعد لحظة." },
  "La connexion a expiré ou a déjà été utilisée. Recommencez.": { en: "This sign-in has expired or was already used. Start again.", ar: "انتهت صلاحية عملية تسجيل الدخول أو سبق استخدامها. أعيدوا المحاولة." },
  "Microsoft n'a pas confirmé votre identité. Recommencez.": { en: "Microsoft did not confirm your identity. Start again.", ar: "لم تؤكد Microsoft هويتكم. أعيدوا المحاولة." },
  "Votre compte Microsoft n'a pas encore accès à la plateforme. Demandez à un administrateur de vous ajouter.": {
    en: "Your Microsoft account does not have access to the platform yet. Ask an administrator to add you.",
    ar: "لا يملك حساب Microsoft الخاص بكم صلاحية الوصول إلى المنصة بعد. اطلبوا من أحد المسؤولين إضافتكم.",
  },
  "Votre accès à la plateforme a été désactivé. Contactez un administrateur.": {
    en: "Your access to the platform has been turned off. Contact an administrator.",
    ar: "تم تعطيل وصولكم إلى المنصة. تواصلوا مع أحد المسؤولين.",
  },
  "Cette adresse est déjà liée à un autre compte Microsoft. Contactez un administrateur.": {
    en: "This address is already linked to another Microsoft account. Contact an administrator.",
    ar: "هذا العنوان مرتبط مسبقًا بحساب Microsoft آخر. تواصلوا مع أحد المسؤولين.",
  },

  "Cette personne ne peut pas recevoir d'avis.": { en: "This person cannot be assigned reviews.", ar: "لا يمكن إسناد المراجعات إلى هذا الشخص." },
  "La note est vide.": { en: "The note is empty.", ar: "الملاحظة فارغة." },
  "La réponse est vide.": { en: "The reply is empty.", ar: "الرد فارغ." },
  "Réponse trop longue pour Google (4096 octets maximum).": { en: "Reply too long for Google (4096 bytes maximum).", ar: "الرد طويل جدًا بالنسبة إلى Google (4096 بايت كحد أقصى)." },
  "La réponse est en attente de validation : elle ne peut plus être modifiée.": {
    en: "The reply is awaiting approval: it can no longer be edited.",
    ar: "الرد في انتظار المصادقة: لم يعد بالإمكان تعديله.",
  },
  "Cet avis est déjà traité : rouvrez-le d'abord.": { en: "This review is already handled: reopen it first.", ar: "تمت معالجة هذه المراجعة: أعيدوا فتحها أولًا." },
  "Une réponse est en attente de validation.": { en: "A reply is awaiting approval.", ar: "هناك رد في انتظار المصادقة." },
  "Validez ou refusez d'abord la réponse en attente.": { en: "Approve or send back the pending reply first.", ar: "صادقوا على الرد المعلّق أو أعيدوه أولًا." },
  "Seul un avis assigné peut être envoyé en validation.": { en: "Only an assigned review can be sent for approval.", ar: "لا يمكن إرسال مراجعة للمصادقة إلا إذا كانت مُسندة." },
  "Rédigez une réponse avant de l'envoyer en validation.": { en: "Write a reply before sending it for approval.", ar: "اكتبوا ردًا قبل إرساله للمصادقة." },
  "Aucune réponse en attente de validation.": { en: "No reply is awaiting approval.", ar: "لا يوجد رد في انتظار المصادقة." },
  "Indiquez la raison du refus.": { en: "Give the reason for sending it back.", ar: "اذكروا سبب الإرجاع." },
  "Confirmez que la réponse ne révèle aucune information de santé.": {
    en: "Confirm that the reply reveals no health information.",
    ar: "أكّدوا أن الرد لا يكشف أي معلومة صحية.",
  },
  "Une autre personne doit valider votre propre réponse.": { en: "Someone else must approve your own reply.", ar: "يجب أن يصادق شخص آخر على ردكم." },
  "Cet avis n'existe plus sur Google.": { en: "This review no longer exists on Google.", ar: "هذه المراجعة لم تعد موجودة على Google." },
  "Google a refusé la publication. Réessayez plus tard.": { en: "Google refused to publish. Try again later.", ar: "رفضت Google النشر. أعيدوا المحاولة لاحقًا." },
  "Google a refusé la suppression. Réessayez plus tard.": { en: "Google refused the removal. Try again later.", ar: "رفضت Google الحذف. أعيدوا المحاولة لاحقًا." },
  "Cet avis est déjà clôturé.": { en: "This review is already closed.", ar: "هذه المراجعة مغلقة بالفعل." },
  "Cet avis est déjà ouvert.": { en: "This review is already open.", ar: "هذه المراجعة مفتوحة بالفعل." },
  "Cet avis n'a pas de réponse publiée.": { en: "This review has no published reply.", ar: "لا يوجد رد منشور على هذه المراجعة." },

  "Un compte existe déjà avec cette adresse.": { en: "An account already exists with this address.", ar: "يوجد حساب بهذا العنوان بالفعل." },
  "Vous ne pouvez pas retirer vos propres droits d'administration.": { en: "You cannot remove your own administrator rights.", ar: "لا يمكنكم سحب صلاحيات الإدارة الخاصة بكم." },
  "La date de début doit précéder la date de fin.": { en: "The start date must come before the end date.", ar: "يجب أن يسبق تاريخُ البداية تاريخَ النهاية." },
  "La récupération des avis a échoué.": { en: "Fetching the reviews failed.", ar: "فشل جلب المراجعات." },
  "Les paramètres Google ne sont pas encore configurés sur le serveur.": { en: "Google settings are not configured on the server yet.", ar: "إعدادات Google غير مهيّأة على الخادم بعد." },
  "La demande de connexion Google a expiré. Recommencez.": { en: "The Google connection request expired. Start again.", ar: "انتهت صلاحية طلب الربط بـ Google. أعيدوا المحاولة." },
  "La connexion au compte Google a échoué.": { en: "Connecting the Google account failed.", ar: "فشل ربط حساب Google." },

  "Évoque les soins de la personne": { en: "Mentions the person's care", ar: "يشير إلى علاج الشخص" },
  "Évoque l'équipe soignante de la personne": { en: "Mentions the person's care team", ar: "يشير إلى الفريق الطبي المعالج للشخص" },
  "Confirme la venue de la personne": { en: "Confirms the person's visit", ar: "يؤكد زيارة الشخص" },
  "Évoque une prise en charge": { en: "Mentions treatment", ar: "يشير إلى تكفّل طبي" },
  "Confirme que la personne est patiente": { en: "Confirms that the person is a patient", ar: "يؤكد أن الشخص مريض" },
  "Évoque un acte de soin": { en: "Mentions a medical procedure", ar: "يشير إلى إجراء طبي" },
  "Évoque les soins de la personne (arabe)": { en: "Mentions the person's care (Arabic)", ar: "يشير إلى علاج الشخص (بالعربية)" },
};

export function translate(lang: Lang, french: string): string {
  if (lang === "fr") return french;
  return T[french]?.[lang] ?? french;
}

export const TRANSLATED_MESSAGES = new Set(Object.keys(T));
