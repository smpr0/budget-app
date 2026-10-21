import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Local PGlite can't safely serve overlapping queries: set this to 1 there.
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
});

export const env = schema.parse(process.env);
