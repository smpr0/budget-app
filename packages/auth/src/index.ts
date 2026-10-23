import { expo } from "@better-auth/expo";
import { db, getScope, seedDefaultCategories } from "@budget/db";
import { MIN_PASSWORD_LENGTH } from "@budget/validators";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { haveIBeenPwned, twoFactor } from "better-auth/plugins";

import { env } from "./env";

/** The deep-link scheme of the phone app. Must match "scheme" in apps/mobile/app.json. */
const MOBILE_APP_SCHEME = "budgetapp";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Attempts per minute for each rule. Production is strict. Development is loose on purpose: the tests and the opt-in
 * integration test create several accounts in a row from one address.
 */
const perMinute = (production: number) => ({ window: 60, max: isProduction ? production : 1000 });

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, { provider: "pg" }),
  plugins: [
    // Lets the phone app sign in: it keeps the session cookie in secure storage and sends it as a header.
    expo(),
    // Two-factor sign-in with an authenticator app (6-digit codes) and 10 one-time recovery codes. No SMS. After 10
    // failed second-step attempts in a row the account is locked for 15 minutes (the plugin's default). A device the
    // person chooses to trust skips the code for 30 days.
    twoFactor({
      issuer: "Budget App",
      backupCodeOptions: { amount: 10 },
      trustDeviceMaxAge: 60 * 60 * 24 * 30,
    }),
    // New passwords are checked against known breaches, without sending the password anywhere (only the first five
    // characters of its hash). Production only, so local test accounts with predictable passwords still work.
    ...(isProduction
      ? [haveIBeenPwned({ customPasswordCompromisedMessage: "That password has appeared in a known data breach. Choose a different one." })]
      : []),
  ],
  trustedOrigins: [
    `${MOBILE_APP_SCHEME}://`,
    // Expo Go (development only) identifies itself as exp://<your PC's address>:8081.
    ...(isProduction ? [] : ["exp://**"]),
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
  },
  // Throttles guessing. It counts in this server's memory (see rate-limit.ts in packages/api for what that means on
  // serverless hosting); a shared store is a later step.
  rateLimit: {
    enabled: true,
    ...perMinute(100),
    customRules: {
      "/sign-in/email": perMinute(5),
      "/sign-up/email": perMinute(5),
      "/change-password": perMinute(5),
      "/forget-password": perMinute(3),
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh daily
  },
  databaseHooks: {
    user: {
      create: {
        // Every new user starts in a household of their own, with the default categories.
        after: async (newUser) => {
          await seedDefaultCategories(db, await getScope(db, newUser.id));
        },
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
