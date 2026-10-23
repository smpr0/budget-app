import { keysMatch, merchantKey, toUtcDateString } from "@budget/core";
import { and, eq, recurringItems, type Database, type Scope } from "@budget/db";
import { idInput, recurringInput, recurringListInput, recurringUpdateInput, type RecurringInput } from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { assertOwnsAccount, assertOwnsCategory } from "../ownership";
import { listRecurring, scanRecurring } from "../recurring";
import { createTRPCRouter, limitedProcedure, protectedProcedure } from "../trpc";

// "Today" is the UTC date until there is a per-user time zone, like "this month" elsewhere.
const today = () => toUtcDateString(new Date());

/** The columns an input sets: the amount is signed by the kind, and the merchant key is worked out from the name. */
const valuesOf = (input: RecurringInput) => ({
  merchant: input.merchant,
  merchantKey: merchantKey(input.merchant),
  kind: input.kind,
  frequency: input.frequency,
  expectedAmountCents: input.kind === "expense" ? -input.amountCents : input.amountCents,
  variable: input.variable,
  nextDate: input.nextDate,
  accountId: input.accountId,
  categoryId: input.categoryId,
});

export const recurringRouter = createTRPCRouter({
  /** Every item with its status for today: confirmed first (overdue, due, upcoming, paid), then suggestions. */
  list: protectedProcedure.input(recurringListInput).query(({ ctx, input }) =>
    listRecurring({ db: ctx.db, householdId: ctx.scope.householdId, today: today(), includeDismissed: input?.includeDismissed ?? false }),
  ),

  /** Finds new suggestions and moves confirmed items forward. Safe to run any time. */
  scan: limitedProcedure("recurring.scan", { max: 30, windowMs: 60_000 }).mutation(({ ctx }) => scanRecurring({ db: ctx.db, scope: ctx.scope, today: today() })),

  /** Keeps a suggestion (or brings back a dismissed one) as a tracked item. */
  confirm: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => setStatus(ctx, input.id, "confirmed")),

  /** Hides a suggestion for good: the merchant is not suggested again. */
  dismiss: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => setStatus(ctx, input.id, "dismissed")),

  /** Adds one by hand (a yearly bill, say). It is tracked straight away. */
  create: protectedProcedure.input(recurringInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    await assertOwnsAccount(ctx.db, householdId, input.accountId);
    await assertOwnsCategory(ctx.db, householdId, input.categoryId);

    const values = valuesOf(input);
    const items = await ctx.db.select().from(recurringItems).where(eq(recurringItems.householdId, householdId));
    const existing = items.find((item) => item.kind === values.kind && keysMatch(item.merchantKey, values.merchantKey));
    if (existing?.status === "confirmed") {
      throw new TRPCError({ code: "CONFLICT", message: `You already track “${existing.merchant}”.` });
    }

    if (existing) {
      // A suggestion or a dismissed one for the same merchant: take it over rather than keep two.
      const [updated] = await ctx.db
        .update(recurringItems)
        .set({ ...values, status: "confirmed", source: "manual", previousAmountCents: null })
        .where(and(eq(recurringItems.id, existing.id), eq(recurringItems.householdId, householdId)))
        .returning();
      return updated!;
    }
    const [created] = await ctx.db
      .insert(recurringItems)
      .values({ ...values, userId, householdId, status: "confirmed", source: "manual" })
      .returning();
    return created!;
  }),

  update: protectedProcedure.input(recurringUpdateInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    const { id, ...fields } = input;
    await assertOwnsAccount(ctx.db, householdId, fields.accountId);
    await assertOwnsCategory(ctx.db, householdId, fields.categoryId);

    const items = await ctx.db.select().from(recurringItems).where(eq(recurringItems.householdId, householdId));
    const current = items.find((item) => item.id === id);
    if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "Recurring item not found" });

    const values = valuesOf(fields);
    const clash = items.find((item) => item.id !== id && item.kind === values.kind && keysMatch(item.merchantKey, values.merchantKey));
    if (clash) throw new TRPCError({ code: "CONFLICT", message: `You already have “${clash.merchant}”.` });

    const [updated] = await ctx.db
      .update(recurringItems)
      .set({
        ...values,
        // Typing a new amount settles any price-change notice.
        previousAmountCents: values.expectedAmountCents === current.expectedAmountCents ? current.previousAmountCents : null,
      })
      .where(and(eq(recurringItems.id, id), eq(recurringItems.householdId, householdId)))
      .returning();
    return updated!;
  }),

  /** Dismisses the "price changed" notice on an item. */
  acknowledgePrice: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const [updated] = await ctx.db
      .update(recurringItems)
      .set({ previousAmountCents: null })
      .where(and(eq(recurringItems.id, input.id), eq(recurringItems.householdId, ctx.scope.householdId)))
      .returning({ id: recurringItems.id });
    if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "Recurring item not found" });
    return { id: updated.id };
  }),

  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(recurringItems)
      .where(and(eq(recurringItems.id, input.id), eq(recurringItems.householdId, ctx.scope.householdId)))
      .returning({ id: recurringItems.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Recurring item not found" });
    return { id: input.id };
  }),
});

async function setStatus(
  ctx: { db: Database; scope: Scope },
  id: string,
  status: "confirmed" | "dismissed",
) {
  const [updated] = await ctx.db
    .update(recurringItems)
    .set({ status })
    .where(and(eq(recurringItems.id, id), eq(recurringItems.householdId, ctx.scope.householdId)))
    .returning();
  if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "Recurring item not found" });
  return updated;
}
