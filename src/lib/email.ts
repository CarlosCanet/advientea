import { Resend } from "resend";

const EMAIL_FROM_ADDRESS = "gerente@adviente.carlosca.net";
const EMAIL_FROM_NAME = "GerenTés de AdvienTé";
const EMAIL_FROM = `${EMAIL_FROM_NAME} <${EMAIL_FROM_ADDRESS}>`;

const DEFAULT_MAILPIT_PORT = "8025";

// Staging is a copy of production, so a preview would otherwise mail real users.
export const PREVIEW_ALLOWED_EMAIL_DOMAINS = ["carlosca.net"] as const;

const BARE_ADDRESS = /^[^\s@<>,;"]+@([^\s@<>,;"]+)$/;

export type EmailDelivery = "mailpit" | "resend" | "skip";

export interface EmailMessage {
  html: string;
  subject: string;
  text: string;
  to: string;
}

export function isPreviewAllowedRecipient(address: string): boolean {
  const match = BARE_ADDRESS.exec(address.trim().toLowerCase());
  if (!match) {
    return false;
  }
  return (PREVIEW_ALLOWED_EMAIL_DOMAINS as readonly string[]).includes(match[1]);
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const delivery = toEmailDelivery(process.env.VERCEL_ENV, message.to);
  if (delivery === "skip") {
    // Neither the address nor the content: the logs outlive the preview and the content carries tokens.
    console.warn("[sendEmail] skipped: recipient outside the preview allowlist");
    return;
  }
  if (delivery === "mailpit") {
    await sendThroughMailpit(message);
    return;
  }
  await sendThroughResend(message);
}

export function toEmailDelivery(vercelEnv: string | undefined, to: string): EmailDelivery {
  if (vercelEnv === "production") {
    return "resend";
  }
  if (vercelEnv === "preview") {
    return isPreviewAllowedRecipient(to) ? "resend" : "skip";
  }
  return "mailpit";
}

async function sendThroughMailpit(message: EmailMessage): Promise<void> {
  const replyTo = process.env.EMAIL_REPLY_TO?.trim();
  let response: Response;
  try {
    response = await fetch(toMailpitSendUrl(process.env.MAILPIT_PORT), {
      body: JSON.stringify({
        From: { Email: EMAIL_FROM_ADDRESS, Name: EMAIL_FROM_NAME },
        HTML: message.html,
        Subject: message.subject,
        Text: message.text,
        To: [{ Email: message.to }],
        ...(replyTo ? { ReplyTo: [{ Email: replyTo }] } : {}),
      }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
  } catch (error) {
    throw new Error("Mailpit could not send the email: is it running? (pnpm docker:up)", { cause: error });
  }
  if (!response.ok) {
    throw new Error(`Mailpit could not send the email: ${response.status}`);
  }
}

async function sendThroughResend(message: EmailMessage): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not set: the email cannot be sent.");
  }
  // Built per call: the constructor throws without a key, which would break any import where the variable is unset.
  const resend = new Resend(apiKey);
  // The sending domain has no MX, so replies must go to a mailbox elsewhere.
  const replyTo = process.env.EMAIL_REPLY_TO?.trim();
  const { error } = await resend.emails.send({
    from: EMAIL_FROM,
    html: message.html,
    subject: message.subject,
    text: message.text,
    to: message.to,
    ...(replyTo ? { replyTo } : {}),
  });
  // Resend reports API failures in the result instead of throwing. The message leaves the email out: it carries the
  // reset token.
  if (error) {
    throw new Error(`Resend could not send the email: ${error.name}: ${error.message}`);
  }
}

function toMailpitSendUrl(port: string | undefined): string {
  const mailpitPort = port && /^\d+$/.test(port) ? port : DEFAULT_MAILPIT_PORT;
  return `http://127.0.0.1:${mailpitPort}/api/v1/send`;
}
