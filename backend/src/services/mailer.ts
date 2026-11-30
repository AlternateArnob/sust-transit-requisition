import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

// Two ways to send mail, chosen by `MAIL_DRIVER`:
//   smtp  - Nodemailer over SMTP (development with Mailhog, or any SMTP relay).
//   brevo - Brevo's transactional HTTPS API. Free hosting such as Render blocks outgoing SMTP, so
//           production uses this one; it needs only outbound HTTPS.

let transport: Transporter | undefined;

function createTransport(): Transporter {
  // Tests never open a socket; the message is only rendered to JSON.
  if (env.NODE_ENV === "test") return nodemailer.createTransport({ jsonTransport: true });
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
  });
}

/** Replaces the SMTP transport (tests inject a stub; pass undefined to reset). */
export function setMailTransport(next: Transporter | undefined): void {
  transport = next;
}

export interface Mailbox {
  name?: string;
  email: string;
}

const NAMED_MAILBOX = /^\s*(?:"?([^"<>]*?)"?\s*)?<\s*([^\s<>@]+@[^\s<>@]+)\s*>\s*$/;
const BARE_MAILBOX = /^\s*([^\s<>@]+@[^\s<>@]+)\s*$/;

/** `"SUST Transport <no-reply@sust.edu>"` (or a bare address) -> `{ name, email }`. */
export function parseMailbox(value: string): Mailbox {
  const named = NAMED_MAILBOX.exec(value);
  if (named?.[2]) {
    const name = named[1]?.trim();
    return name ? { name, email: named[2] } : { email: named[2] };
  }
  const bare = BARE_MAILBOX.exec(value);
  if (bare?.[1]) return { email: bare[1] };
  throw new Error(`MAIL_FROM is not a valid sender: ${value}`);
}

interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
}

export const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";
const BREVO_TIMEOUT_MS = 10_000;

async function sendWithBrevo(message: OutgoingMail): Promise<void> {
  const response = await fetch(BREVO_SEND_URL, {
    method: "POST",
    headers: {
      "api-key": env.BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: parseMailbox(env.MAIL_FROM),
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
    }),
    signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
  });

  if (!response.ok) {
    // Brevo answers with a short JSON `{ code, message }`; the API key is never part of it.
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    throw new Error(`Brevo rejected the email (HTTP ${response.status}): ${detail}`);
  }
}

async function deliver(message: OutgoingMail): Promise<void> {
  if (env.MAIL_DRIVER === "brevo") {
    await sendWithBrevo(message);
    return;
  }
  transport ??= createTransport();
  await transport.sendMail({ from: env.MAIL_FROM, ...message });
}

export interface OtpEmailOptions {
  /** Minutes the code stays valid, used in the text only. */
  ttlMinutes?: number;
}

/** Sends the one-time code. Rejects when the mail service cannot be reached or refuses the message. */
export async function sendOtpEmail(
  email: string,
  code: string,
  options: OtpEmailOptions = {},
): Promise<void> {
  const ttl = options.ttlMinutes ?? env.OTP_TTL_MINUTES;

  if (env.NODE_ENV === "development") {
    // Convenience for local work without a mail catcher. Never in production or test.
    console.info(`[mail] OTP for ${email}: ${code}`);
  }

  await deliver({
    to: email,
    subject: "Your SUST Transport verification code",
    text:
      `Your verification code is ${code}.\n\n` +
      `It expires in ${ttl} minutes. If you did not request it, you can ignore this email.`,
  });
  logger.info({ to: email, driver: env.MAIL_DRIVER }, "OTP email sent");
}
