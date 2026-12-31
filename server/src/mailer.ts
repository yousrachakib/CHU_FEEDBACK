import nodemailer from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export function createSmtpMailer(smtpUrl: string, from: string): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(mail) {
      await transport.sendMail({ from, ...mail });
    },
  };
}

export function referralMail(to: string[], replyTo: string, department: string, kind: "review" | "message", link: string, days: number): Mail {
  const what = kind === "review" ? "un avis Google" : "un message privé d'un patient";
  return {
    to: to.join(", "),
    replyTo,
    subject: `UM6P Hospitals – votre avis est demandé (${department})`,
    text: [
      "Bonjour,",
      "",
      `L'équipe communication d'UM6P Hospitals a besoin de votre retour sur ${what} qui concerne le service ${department}.`,
      "",
      `Pour le lire (lien personnel, valable ${days} jours) :`,
      link,
      "",
      "Répondez directement à cet e-mail avec vos éléments : ce qui s'est passé, ce qui a été fait ou sera fait.",
      "Votre réponse sera reprise par l'équipe communication. Merci de ne pas transférer ce lien.",
    ].join("\n"),
  };
}

export function newPatientMessageMail(to: string, link: string): Mail {
  return {
    to,
    subject: "Nouveau message d'un patient",
    text: [
      "Bonjour,",
      "",
      "Un nouveau message privé est arrivé depuis la page de contact (QR code).",
      "Pour le lire, connectez-vous à la plateforme :",
      link,
    ].join("\n"),
  };
}

export function newReviewMail(to: string, rating: number | null, link: string): Mail {
  const stars = rating ? `${rating}/5` : "sans note";
  return {
    to,
    subject: `Nouvel avis Google (${stars})`,
    text: [
      "Bonjour,",
      "",
      `Un nouvel avis Google (${stars}) vient d'arriver sur la fiche d'UM6P Hospitals.`,
      "Pour le lire, connectez-vous à la plateforme :",
      link,
    ].join("\n"),
  };
}
