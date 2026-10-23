import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { existsSync } from "node:fs";

import { env } from "./env";

export type EmailMessage = { to: string; subject: string; text: string; html: string };

/** Sends one email. It throws when the provider refuses, so callers decide whether that matters. */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

/** An address that can never receive mail (reserved names used by tests and documentation). */
const UNDELIVERABLE_DOMAIN = /(^|\.)(example(\.(com|org|net))?|test|invalid|localhost)$/i;

export function isDeliverable(address: string): boolean {
  const at = address.lastIndexOf("@");
  if (at < 1 || at === address.length - 1) return false;
  return !UNDELIVERABLE_DOMAIN.test(address.slice(at + 1).trim());
}

const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "Budget App <onboarding@resend.dev>";

/**
 * Resend over its HTTP API (no SDK needed). A failure becomes a plain error with the status and Resend's error name:
 * never the message, the address or the key.
 */
export function createResendSender(options: { apiKey: string; from?: string; fetchImpl?: typeof fetch }): EmailSender {
  const doFetch = options.fetchImpl ?? fetch;
  return {
    async send(message) {
      const response = await doFetch(RESEND_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: options.from ?? DEFAULT_FROM, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { name?: unknown } | null;
        const name = typeof body?.name === "string" ? body.name : "unknown_error";
        throw new Error(`Email provider refused the message (${response.status} ${name})`);
      }
    },
  };
}

/** The repo root (where `pnpm-workspace.yaml` is), so the development outbox is in the one `.data` folder. */
function repoRoot(from: string): string {
  let dir = resolve(from);
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    const parent = dirname(dir);
    if (parent === dir) return resolve(from);
    dir = parent;
  }
  return dir;
}

export type Outbox = EmailSender & { sent: EmailMessage[] };

/**
 * Keeps the mail instead of sending it: in memory (tests read `sent`) and, when `directory` is given, as a text file
 * per message so a developer can open the link.
 */
export function createOutbox(directory?: string): Outbox {
  const sent: EmailMessage[] = [];
  let counter = 0;
  return {
    sent,
    async send(message) {
      sent.push(message);
      if (!directory) return;
      mkdirSync(directory, { recursive: true });
      const name = `${new Date().toISOString().replaceAll(":", "-")}-${String(counter++).padStart(3, "0")}.txt`;
      writeFileSync(join(directory, name), `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`);
    },
  };
}

/** Wraps a sender so mail to addresses that can never deliver (tests, examples) is dropped instead of sent. */
export function skipUndeliverable(inner: EmailSender): EmailSender {
  return { send: (message) => (isDeliverable(message.to) ? inner.send(message) : Promise.resolve()) };
}

let cached: EmailSender | undefined;

/**
 * The sender the app uses: Resend when a key is set (unless `EMAIL_DELIVERY=outbox`), otherwise the development
 * outbox. Production without a key sends nothing and says nothing.
 */
export function getEmailSender(): EmailSender {
  if (cached) return cached;
  const useResend = env.RESEND_API_KEY && env.EMAIL_DELIVERY !== "outbox";
  // Only real sending skips addresses that can never deliver: the development outbox keeps everything, so test accounts work.
  cached = useResend
    ? skipUndeliverable(createResendSender({ apiKey: env.RESEND_API_KEY!, from: env.EMAIL_FROM }))
    : createOutbox(process.env.NODE_ENV === "production" ? undefined : join(repoRoot(process.cwd()), ".data", "outbox"));
  return cached;
}

/**
 * Sends without making the caller wait, and without an error reaching it. Used where the answer to the person must not
 * depend on the email (a reset request answers the same whether or not the address exists), so timing can't reveal it.
 */
export function sendInBackground(sender: EmailSender, message: EmailMessage): void {
  void sender.send(message).catch(() => undefined);
}
