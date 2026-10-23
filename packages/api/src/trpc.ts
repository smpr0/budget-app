import { auth } from "@budget/auth";
import { db, getScope } from "@budget/db";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z, ZodError } from "zod";

import { getPlaidConfig } from "./plaid";
import { apiLimiter } from "./rate-limit";
import { getEmailSender, type EmailSender } from "@budget/email";

import { createReauth, type Reauth } from "./reauth";

/**
 * Built per request by each adapter (Next.js route handler, RSC caller, later Expo).
 * Auth comes from request headers: cookies on web, a bearer token on mobile.
 * `plaid` is null when bank sync isn't configured. `reauth` asks for the password again before sensitive actions.
 * `email` sends mail (an outbox in development and tests, Resend when a key is set).
 */
export async function createTRPCContext(opts: { headers: Headers }) {
  const session = await auth.api.getSession({ headers: opts.headers });
  const reauth: Reauth = createReauth(opts.headers, session?.user ?? {});
  const email: EmailSender = getEmailSender();
  return { db, session, plaid: getPlaidConfig(), reauth, email };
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

/**
 * Requires a signed-in user; `ctx.session` is non-null inside. `ctx.scope` says whose data this is: shared rows are
 * filtered by `scope.householdId`, and rows are created with both ids. Both come from the session, never from input.
 */
export const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.session) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  const scope = await getScope(ctx.db, ctx.session.user.id);
  return next({ ctx: { ...ctx, session: ctx.session, scope } });
});

/** A demo user is a throwaway "Try the demo" visitor (`user.isAnonymous`); see the demo router. */
export const isDemoUser = (session: { user: { isAnonymous?: boolean | null } }) => session.user.isAnonymous === true;

/**
 * Signed in and not a demo user. Use it for anything that reaches outside the demo's own sample data: banks, email,
 * export, deleting the account, households with other people. A new procedure like that must not use plain
 * `protectedProcedure`.
 */
export const nonDemoProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (isDemoUser(ctx.session)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Not available in the demo. Create your own account to use this." });
  }
  return next();
});

const limited = (base: typeof protectedProcedure) => (name: string, limit: { max: number; windowMs: number }) =>
  base.use(({ ctx, next }) => {
    const { allowed, retryAfterMs } = apiLimiter.check(`${name}:${ctx.session.user.id}`, limit);
    if (!allowed) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: `Too many requests. Try again in ${Math.ceil(retryAfterMs / 1000)} seconds.` });
    }
    return next();
  });

/**
 * A signed-in procedure that one user can only call `max` times per `windowMs`: for expensive work (scanning,
 * talking to the bank). `name` keeps the counters of different procedures apart.
 */
export const limitedProcedure = limited(protectedProcedure);

/** Like `limitedProcedure`, and refuses demo users (see `nonDemoProcedure`). */
export const limitedNonDemoProcedure = limited(nonDemoProcedure);
