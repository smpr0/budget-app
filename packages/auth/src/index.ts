import { expo } from "@better-auth/expo";
import { db, seedDefaultCategories } from "@budget/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { env } from "./env";

/** The deep-link scheme of the phone app. Must match "scheme" in apps/mobile/app.json. */
const MOBILE_APP_SCHEME = "budgetapp";

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, { provider: "pg" }),
  // Lets the phone app sign in: it keeps the session cookie in secure storage and sends it as a header.
  plugins: [expo()],
  trustedOrigins: [
    `${MOBILE_APP_SCHEME}://`,
    // Expo Go (development only) identifies itself as exp://<your PC's address>:8081.
    ...(process.env.NODE_ENV === "production" ? [] : ["exp://**"]),
  ],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh daily
  },
  databaseHooks: {
    user: {
      create: {
        // Every new user starts with the default categories.
        after: async (newUser) => {
          await seedDefaultCategories(db, newUser.id);
        },
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
