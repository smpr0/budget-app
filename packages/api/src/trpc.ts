import { auth } from "@budget/auth";
import { db } from "@budget/db";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z, ZodError } from "zod";

import { getPlaidConfig } from "./plaid";
import { apiLimiter } from "./rate-limit";
import { createReauth, type Reauth } from "./reauth";

/**
 * Built per request by each adapter (Next.js route handler, RSC caller, later Expo).
 * Auth comes from request headers: cookies on web, a bearer token on mobile.
 * `plaid` is null when bank sync isn't configured. `reauth` asks for the password again before sensitive actions.
 */
export async function createTRPCContext(opts: { headers: Headers }) {
  const session = await auth.api.getSession({ headers: opts.headers });
  const reauth: Reauth = createReauth(opts.headers, session?.user ?? {});
  return { db, session, plaid: getPlaidConfig(), reauth };
}

type Context = Awaited<ReturnType<typeof createTRPCContext>>;

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  errorFormatter: ({ shape, error }) => ({
    ...shape,
    data: {
      ...shape.data,
      zodError:
        error.cause instanceof ZodError ? z.flattenError(error.cause) : null,
    },
  }),
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;

export const publicProcedure = t.procedure;

/** Requires a signed-in user; `ctx.session` is non-null inside. */
export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.session) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({ ctx: { ...ctx, session: ctx.session } });
});

/**
 * A signed-in procedure that one user can only call `max` times per `windowMs`: for expensive work (scanning,
 * talking to the bank). `name` keeps the counters of different procedures apart.
 */
export const limitedProcedure = (name: string, limit: { max: number; windowMs: number }) =>
  protectedProcedure.use(({ ctx, next }) => {
    const { allowed, retryAfterMs } = apiLimiter.check(`${name}:${ctx.session.user.id}`, limit);
    if (!allowed) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Too many requests. Try again in ${Math.ceil(retryAfterMs / 1000)} seconds.` });
    }
    return next();
  });
