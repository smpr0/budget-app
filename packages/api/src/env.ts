import { z } from "zod";

import { parseEncryptionKey } from "./crypto";

/** An env var that is left empty (as in .env.example) counts as not set. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

// Bank sync is optional: with these unset the app works as before and the Bank connections screen says so.
const schema = z.object({
  /** The public address of the web app, for links in emails (the same value the auth package reads). */
  BETTER_AUTH_URL: optional(z.url()),
  PLAID_CLIENT_ID: optional(z.string().min(1)),
  PLAID_SECRET: optional(z.string().min(1)),
  PLAID_ENV: optional(z.enum(["sandbox", "production"])),
  /** 32 random bytes, base64. Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" */
  PLAID_TOKEN_ENCRYPTION_KEY: optional(
    z.string().refine((value) => {
      try {
        parseEncryptionKey(value);
        return true;
      } catch {
        return false;
      }
    }, "PLAID_TOKEN_ENCRYPTION_KEY must be 32 random bytes, base64 encoded"),
  ),
});

export const env = schema.parse(process.env);
