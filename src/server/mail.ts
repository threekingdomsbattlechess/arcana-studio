/** Envoi d'e-mails (réinitialisation du mot de passe) par SMTP. Aucun identifiant n'est codé en dur. */
import "server-only";
import nodemailer from "nodemailer";

/** SMTP_URL (ex. smtps://utilisateur:motdepasse@smtp.exemple.fr:465), MAIL_FROM et APP_URL sont tous requis. */
export function mailConfig(): { smtpUrl: string; from: string; appUrl: string } | null {
  const smtpUrl = process.env.SMTP_URL?.trim();
  const from = process.env.MAIL_FROM?.trim();
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (!smtpUrl || !from || !appUrl) return null;
  return { smtpUrl, from, appUrl };
}

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  const cfg = mailConfig();
  if (!cfg) throw new Error("E-mail non configuré");
  const transport = nodemailer.createTransport(cfg.smtpUrl);
  try {
    await transport.sendMail({ from: cfg.from, to, subject, text });
  } finally {
    transport.close();
  }
}
