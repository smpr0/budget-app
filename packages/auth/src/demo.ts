import { env } from "./env";

/** Emails of demo users end with this, so they can never be mistaken for (or collide with) a real address. */
export const DEMO_EMAIL_DOMAIN = "demo.budget-app.test";

/** Whether the "Try the demo" button and the anonymous sign-in work. `DEMO_MODE` decides; unset means on except in production. */
export function isDemoEnabled(): boolean {
  if (env.DEMO_MODE) return env.DEMO_MODE === "on";
  return process.env.NODE_ENV !== "production";
}
