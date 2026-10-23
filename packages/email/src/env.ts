import { z } from "zod";

/** An env var that is left empty (as in .env.example) counts as not set. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

// Email is optional: with no key the app still works, and what would have been sent goes to the development outbox.
const schema = z.object({
  /** A Resend API key (resend.com, API Keys). Server only: it never goes in the app or in chat. */
  RESEND_API_KEY: optional(z.string().min(1)),
  /** The sender, for example `Budget App <noreply@yourdomain.com>`. Resend's `onboarding@resend.dev` only delivers to your own address. */
  EMAIL_FROM: optional(z.string().min(3)),
  /** `outbox` writes mail to .data/outbox instead of sending it, even when a key is set (handy while developing). */
  EMAIL_DELIVERY: optional(z.enum(["resend", "outbox"])),
});

export const env = schema.parse(process.env);
