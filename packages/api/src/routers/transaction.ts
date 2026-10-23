import { accounts, and, asc, categories, eq, inArray, isNull, sql, transactionSplits, transactions, type Database, type Scope } from "@budget/db";
import {
  idInput,
  transactionBulkCategoryInput,
  transactionBulkIdsInput,
  transactionBulkUpdateInput,
  transactionCategoryUsageInput,
  transactionImportInput,
  transactionSplitsInput,
  transactionPreviewImportInput,
  transactionInput,
  type TransactionInput,
  transactionListInput,
  transactionMerchantsInput,
  transactionUpdateInput,
} from "@budget/validators";
import { validateSplitAmounts } from "@budget/core";
import { TRPCError } from "@trpc/server";

import { categoryFromRules, categoryUsage, flagExistingDuplicates, hasSplits, inVisibleAccount, listMerchants, listTransactions, loadRules, visibleAccount } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

/** The account and category must both belong to the signed-in user's household. */
async function assertOwnership(
  db: Database,
  scope: Scope,
  input: Pick<TransactionInput, "accountId" | "categoryId">,
) {
  const [account] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, input.accountId), visibleAccount(scope)));
  if (!account) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });

  if (input.categoryId) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, input.categoryId), eq(categories.householdId, scope.householdId)));
    if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
  }
}

export const transactionRouter = createTRPCRouter({
  list: protectedProcedure
    .input(transactionListInput)
    .query(({ ctx, input }) => listTransactions(ctx.db, ctx.scope, input)),

  merchants: protectedProcedure
    .input(transactionMerchantsInput)
    .query(({ ctx, input }) => listMerchants(ctx.db, ctx.scope, input)),

  categoryUsage: protectedProcedure
    .input(transactionCategoryUsageInput)
    .query(({ ctx, input }) => categoryUsage(ctx.db, ctx.scope, input.merchant)),

  create: protectedProcedure.input(transactionInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    await assertOwnership(ctx.db, ctx.scope, input);
    // Rules only fill in a missing category; a category chosen by the user always wins.
    const categoryId = input.categoryId ?? categoryFromRules(await loadRules(ctx.db, householdId), input);
    const [transaction] = await ctx.db
      .insert(transactions)
      .values({ ...input, categoryId, userId, householdId, updatedBy: userId, reviewedAt: new Date() })
      .returning();
    return transaction!;
  }),

  update: protectedProcedure.input(transactionUpdateInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    const { id, ...values } = input;
    await assertOwnership(ctx.db, ctx.scope, values);
    // Splits add up to the old amount, so a new amount invalidates them. A transaction that stays split has no
    // category of its own (its parts carry the categories).
    const [current] = await ctx.db
      .select({ amountCents: transactions.amountCents })
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope)));
    if (current && current.amountCents !== values.amountCents) {
      await ctx.db.delete(transactionSplits).where(and(eq(transactionSplits.transactionId, id), eq(transactionSplits.householdId, householdId)));
    } else if (current) {
      const [split] = await ctx.db
        .select({ id: transactionSplits.id })
        .from(transactionSplits)
        .where(and(eq(transactionSplits.transactionId, id), eq(transactionSplits.householdId, householdId)))
        .limit(1);
      if (split) values.categoryId = null;
    }
    const [transaction] = await ctx.db
      .update(transactions)
      .set({ ...values, updatedBy: ctx.scope.userId })
      .where(and(eq(transactions.id, id), eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope), isNull(transactions.transferId)))
      .returning();
    if (!transaction) throw new TRPCError({ code: "NOT_FOUND", message: "Transaction not found (transfers are edited as transfers)" });
    return transaction;
  }),

  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(transactions)
      .where(
        and(eq(transactions.id, input.id), eq(transactions.householdId, ctx.scope.householdId), inVisibleAccount(ctx.scope), isNull(transactions.transferId)),
      )
      .returning({ id: transactions.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Transaction not found (transfers are deleted as transfers)" });
    return { id: input.id };
  }),

  /** Sets (or clears) the category on many transactions at once. */
  bulkSetCategory: protectedProcedure.input(transactionBulkCategoryInput).mutation(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    if (input.categoryId) {
      const [category] = await ctx.db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, input.categoryId), eq(categories.householdId, householdId)));
      if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
    }
    const updated = await ctx.db
      .update(transactions)
      .set({ categoryId: input.categoryId, updatedBy: ctx.scope.userId })
      .where(
        and(
          inArray(transactions.id, input.ids),
          eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope),
          isNull(transactions.transferId),
          sql`not ${hasSplits}`,
        ),
      )
      .returning({ id: transactions.id });
    return { count: updated.length };
  }),

  /**
   * Edit multiple: changes only the fields given, on the household's visible, non-transfer transactions. Transfer legs
   * (and anything in another member's private account) are skipped; split transactions keep their parts' categories
   * but take the other changes. Rules are not re-run: what the person chose stands.
   */
  bulkUpdate: protectedProcedure.input(transactionBulkUpdateInput).mutation(async ({ ctx, input }) => {
    const { householdId, userId } = ctx.scope;
    if (input.categoryId) {
      const [category] = await ctx.db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, input.categoryId), eq(categories.householdId, householdId)));
      if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
    }
    const ids = [...new Set(input.ids)];
    const eligible = and(inArray(transactions.id, ids), eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope), isNull(transactions.transferId));
    const split = input.categoryId !== undefined
      ? new Set((await ctx.db.select({ id: transactions.id }).from(transactions).where(and(eligible, hasSplits))).map((row) => row.id))
      : new Set<string>();

    const common = {
      updatedBy: userId,
      ...(input.merchant !== undefined && { merchant: input.merchant }),
      ...(input.date !== undefined && { date: input.date }),
      ...(input.notes !== undefined && { notes: input.notes }),
      ...(input.reviewed !== undefined && { reviewedAt: input.reviewed ? new Date() : null }),
    };
    const onlyCategory = input.merchant === undefined && input.date === undefined && input.notes === undefined && input.reviewed === undefined;
    let changedIds: string[] = [];
    if (!onlyCategory) {
      changedIds = (await ctx.db.update(transactions).set(common).where(eligible).returning({ id: transactions.id })).map((row) => row.id);
    }
    if (input.categoryId !== undefined) {
      const plain = ids.filter((id) => !split.has(id));
      const updated = plain.length
        ? await ctx.db
            .update(transactions)
            .set({ categoryId: input.categoryId, updatedBy: userId })
            .where(and(eligible, inArray(transactions.id, plain)))
            .returning({ id: transactions.id })
        : [];
      if (onlyCategory) changedIds = updated.map((row) => row.id);
    }
    const eligibleCount = onlyCategory ? changedIds.length + split.size : changedIds.length;
    return {
      changed: changedIds.length,
      skipped: ids.length - eligibleCount,
      categorySkipped: input.categoryId !== undefined ? split.size : 0,
    };
  }),

  bulkDelete: protectedProcedure.input(transactionBulkIdsInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(transactions)
      .where(
        and(inArray(transactions.id, input.ids), eq(transactions.householdId, ctx.scope.householdId), inVisibleAccount(ctx.scope), isNull(transactions.transferId)),
      )
      .returning({ id: transactions.id });
    return { count: deleted.length, skipped: new Set(input.ids).size - deleted.length };
  }),

  /** Which of the rows about to be imported already exist in the account. */
  previewImport: protectedProcedure.input(transactionPreviewImportInput).query(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    await assertOwnership(ctx.db, ctx.scope, { accountId: input.accountId, categoryId: null });
    return { duplicates: await flagExistingDuplicates(ctx.db, ctx.scope, input.accountId, input.rows) };
  }),

  import: protectedProcedure.input(transactionImportInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    await assertOwnership(ctx.db, ctx.scope, { accountId: input.accountId, categoryId: null });
    const duplicates = input.skipDuplicates
      ? await flagExistingDuplicates(ctx.db, ctx.scope, input.accountId, input.rows)
      : input.rows.map(() => false);
    const userRules = await loadRules(ctx.db, householdId);
    const toInsert = input.rows
      .filter((_, i) => !duplicates[i])
      .map((row) => ({
        ...row,
        userId,
        householdId,
        updatedBy: userId,
        accountId: input.accountId,
        categoryId: categoryFromRules(userRules, row),
      }));
    if (toInsert.length > 0) await ctx.db.insert(transactions).values(toInsert);
    return { imported: toInsert.length, skipped: input.rows.length - toInsert.length };
  }),

  /** The parts of a split transaction, in order. Empty if it isn't split. */
  getSplits: protectedProcedure.input(idInput).query(async ({ ctx, input }) => {
    const { householdId } = ctx.scope;
    const [owned] = await ctx.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.id, input.id), eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope)));
    if (!owned) throw new TRPCError({ code: "NOT_FOUND" });
    return ctx.db
      .select({
        id: transactionSplits.id,
        categoryId: transactionSplits.categoryId,
        amountCents: transactionSplits.amountCents,
        notes: transactionSplits.notes,
      })
      .from(transactionSplits)
      .where(and(eq(transactionSplits.transactionId, input.id), eq(transactionSplits.householdId, householdId)))
      .orderBy(asc(transactionSplits.sortOrder), asc(transactionSplits.id));
  }),

  /**
   * Replaces the split of a transaction (an empty list removes it). Parts must be in the transaction's direction
   * and add up to its amount. While split, the transaction itself has no category.
   */
  setSplits: protectedProcedure.input(transactionSplitsInput).mutation(async ({ ctx, input }) => {
    const { userId, householdId } = ctx.scope;
    const [transaction] = await ctx.db
      .select({ id: transactions.id, amountCents: transactions.amountCents })
      .from(transactions)
      .where(and(eq(transactions.id, input.transactionId), eq(transactions.householdId, householdId), inVisibleAccount(ctx.scope), isNull(transactions.transferId)));
    if (!transaction) throw new TRPCError({ code: "NOT_FOUND", message: "Transaction not found (transfers can't be split)" });

    if (input.parts.length > 0) {
      const problem = validateSplitAmounts(transaction.amountCents, input.parts.map((part) => part.amountCents));
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });

      const categoryIds = [...new Set(input.parts.flatMap((part) => (part.categoryId ? [part.categoryId] : [])))];
      if (categoryIds.length > 0) {
        const owned = await ctx.db
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.householdId, householdId), inArray(categories.id, categoryIds)));
        if (owned.length !== categoryIds.length) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
      }
    }

    await ctx.db.delete(transactionSplits).where(and(eq(transactionSplits.transactionId, transaction.id), eq(transactionSplits.householdId, householdId)));
    if (input.parts.length > 0) {
      await ctx.db.insert(transactionSplits).values(
        input.parts.map((part, index) => ({ ...part, userId, householdId, transactionId: transaction.id, sortOrder: index })),
      );
      await ctx.db.update(transactions).set({ categoryId: null }).where(eq(transactions.id, transaction.id));
    }
    return { count: input.parts.length };
  }),
});
