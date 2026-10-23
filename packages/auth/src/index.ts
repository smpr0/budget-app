import { expo } from "@better-auth/expo";
import { db, getScope, seedDefaultCategories } from "@budget/db";
import { getEmailSender, passwordResetEmail, sendInBackground, verifyEmailEmail } from "@budget/email";
import { MIN_PASSWORD_LENGTH } from "@budget/validators";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { anonymous, haveIBeenPwned, twoFactor } from "better-auth/plugins";

import { DEMO_EMAIL_DOMAIN, isDemoEnabled } from "./demo";
import { noteSignIn } from "./devices";
import { env } from "./env";

export { DEMO_EMAIL_DOMAIN, isDemoEnabled };

/** The deep-link scheme of the phone app. Must match "scheme" in apps/mobile/app.json. */
const MOBILE_APP_SCHEME = "budgetapp";

const isProduction = process.env.NODE_ENV === "production";

// Mail goes out in the background: the answer to the person never waits on it, so it can't reveal whether an address has an account.
const email = getEmailSender();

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
    // "Try the demo": a throwaway user with no password (`user.isAnonymous`), filled with sample data by `demo.start`.
    // Always registered so the session type has `isAnonymous`; the hook below refuses the sign-in when DEMO_MODE is off.
    // Signing in or up to a real account afterwards deletes the demo user (nothing is carried over); the household and
    // all its rows go with it, because they cascade from the user.
    anonymous({ emailDomainName: DEMO_EMAIL_DOMAIN, generateName: () => "Demo user" }),
    // Two-factor sign-in with an authenticator app (6-digit codes) and 10 one-time recovery codes. No SMS. After 10
    // failed second-step attempts in a row the account is locked for 15 minutes (the plugin's default). A device the
    // person chooses to trust skips the code for 30 days.
    twoFactor({
      issuer: "FIRE",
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
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/anonymous" && !isDemoEnabled()) throw new APIError("NOT_FOUND", { message: "Not found" });
    }),
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    // "Forgot your password?": a link that works for one hour. Using it signs the account out everywhere.
    sendResetPassword: async ({ user, url }) => sendInBackground(email, passwordResetEmail({ to: user.email, name: user.name, url })),
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
  },
  // Verification is encouraged, not required: a link is sent at sign-up and can be sent again from Settings.
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60,
    sendVerificationEmail: async ({ user, url }) => sendInBackground(email, verifyEmailEmail({ to: user.email, name: user.name, url })),
  },
  // Throttles guessing. It counts in this server's memory (see rate-limit.ts in packages/api for what that means on
  // serverless hosting); a shared store is a later step.
  rateLimit: {
    enabled: true,
    ...perMinute(100),
    customRules: {
      "/sign-in/email": perMinute(5),
      "/sign-up/email": perMinute(5),
      "/sign-in/anonymous": perMinute(5),
      "/change-password": perMinute(5),
      "/forget-password": perMinute(3),
      "/request-password-reset": perMinute(3),
      "/reset-password": perMinute(5),
      "/send-verification-email": perMinute(3),
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh daily
  },
  databaseHooks: {
    session: {
      create: {
        // A sign-in from a kind of device this person hasn't used before sends them a notice.
        after: async (session) => {
          try {
            await noteSignIn(db, email, session);
          } catch {
            // Never let this stop a sign-in.
          }
        },
      },
    },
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
