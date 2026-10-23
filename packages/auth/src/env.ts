import { z } from "zod";

const schema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  // "Try the demo" button. Unset means on outside production and off in production.
  DEMO_MODE: z.preprocess((value) => (value === "" ? undefined : value), z.enum(["on", "off"]).optional()),
});

export const env = schema.parse(process.env);
