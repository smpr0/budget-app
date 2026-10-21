import { accounts, and, asc, categories, eq, inArray, isNull, sql, transactionSplits, transactions, type Database } from "@budget/db";
import {
  idInput,
  transactionBulkCategoryInput,
  transactionBulkIdsInput,
  transactionImportInput,
  transactionSplitsInput,
  transactionPreviewImportInput,
  transactionInput,
  type TransactionInput,
  transactionListInput,
  transactionUpdateInput,
} from "@budget/validators";
import { validateSplitAmounts } from "@budget/core";
import { TRPCError } from "@trpc/server";

import { categoryFromRules, flagExistingDuplicates, hasSplits, listTransactions, loadRules } from "../queries";
import { createTRPCRouter, protectedProcedure } from "../trpc";

/** The account and category must both belong to the signed-in user. */
async function assertOwnership(
  db: Database,
  userId: string,
  input: Pick<TransactionInput, "accountId" | "categoryId">,
) {
  const [account] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, input.accountId), eq(accounts.userId, userId)));
  if (!account) throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });

  if (input.categoryId) {
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, input.categoryId), eq(categories.userId, userId)));
    if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
  }
}

export const transactionRouter = createTRPCRouter({
  list: protectedProcedure
    .input(transactionListInput)
    .query(({ ctx, input }) => listTransactions(ctx.db, ctx.session.user.id, input)),

  create: protectedProcedure.input(transactionInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    await assertOwnership(ctx.db, userId, input);
    // Rules only fill in a missing category; a category chosen by the user always wins.
    const categoryId = input.categoryId ?? categoryFromRules(await loadRules(ctx.db, userId), input);
    const [transaction] = await ctx.db
      .insert(transactions)
      .values({ ...input, categoryId, userId })
      .returning();
    return transaction!;
  }),

  update: protectedProcedure.input(transactionUpdateInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    const { id, ...values } = input;
    await assertOwnership(ctx.db, userId, values);
    // Splits add up to the old amount, so a new amount invalidates them. A transaction that stays split has no
    // category of its own (its parts carry the categories).
    const [current] = await ctx.db
      .select({ amountCents: transactions.amountCents })
      .from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
    if (current && current.amountCents !== values.amountCents) {
      await ctx.db.delete(transactionSplits).where(and(eq(transactionSplits.transactionId, id), eq(transactionSplits.userId, userId)));
    } else if (current) {
      const [split] = await ctx.db
        .select({ id: transactionSplits.id })
        .from(transactionSplits)
        .where(and(eq(transactionSplits.transactionId, id), eq(transactionSplits.userId, userId)))
        .limit(1);
      if (split) values.categoryId = null;
    }
    const [transaction] = await ctx.db
      .update(transactions)
      .set(values)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId), isNull(transactions.transferId)))
      .returning();
    if (!transaction) throw new TRPCError({ code: "NOT_FOUND", message: "Transaction not found (transfers are edited as transfers)" });
    return transaction;
  }),

  delete: protectedProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(transactions)
      .where(
        and(eq(transactions.id, input.id), eq(transactions.userId, ctx.session.user.id), isNull(transactions.transferId)),
      )
      .returning({ id: transactions.id });
    if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "Transaction not found (transfers are deleted as transfers)" });
    return { id: input.id };
  }),

  /** Sets (or clears) the category on many transactions at once. */
  bulkSetCategory: protectedProcedure.input(transactionBulkCategoryInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    if (input.categoryId) {
      const [category] = await ctx.db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, input.categoryId), eq(categories.userId, userId)));
      if (!category) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
    }
    const updated = await ctx.db
      .update(transactions)
      .set({ categoryId: input.categoryId })
      .where(
        and(
          inArray(transactions.id, input.ids),
          eq(transactions.userId, userId),
          isNull(transactions.transferId),
          sql`not ${hasSplits}`,
        ),
      )
      .returning({ id: transactions.id });
    return { count: updated.length };
  }),

  bulkDelete: protectedProcedure.input(transactionBulkIdsInput).mutation(async ({ ctx, input }) => {
    const deleted = await ctx.db
      .delete(transactions)
      .where(
        and(inArray(transactions.id, input.ids), eq(transactions.userId, ctx.session.user.id), isNull(transactions.transferId)),
      )
      .returning({ id: transactions.id });
    return { count: deleted.length };
  }),

  /** Which of the rows about to be imported already exist in the account. */
  previewImport: protectedProcedure.input(transactionPreviewImportInput).query(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    await assertOwnership(ctx.db, userId, { accountId: input.accountId, categoryId: null });
    return { duplicates: await flagExistingDuplicates(ctx.db, userId, input.accountId, input.rows) };
  }),

  import: protectedProcedure.input(transactionImportInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    await assertOwnership(ctx.db, userId, { accountId: input.accountId, categoryId: null });
    const duplicates = input.skipDuplicates
      ? await flagExistingDuplicates(ctx.db, userId, input.accountId, input.rows)
      : input.rows.map(() => false);
    const userRules = await loadRules(ctx.db, userId);
    const toInsert = input.rows
      .filter((_, i) => !duplicates[i])
      .map((row) => ({
        ...row,
        userId,
        accountId: input.accountId,
        categoryId: categoryFromRules(userRules, row),
      }));
    if (toInsert.length > 0) await ctx.db.insert(transactions).values(toInsert);
    return { imported: toInsert.length, skipped: input.rows.length - toInsert.length };
  }),

  /** The parts of a split transaction, in order. Empty if it isn't split. */
  getSplits: protectedProcedure.input(idInput).query(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    const [owned] = await ctx.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.id, input.id), eq(transactions.userId, userId)));
    if (!owned) throw new TRPCError({ code: "NOT_FOUND" });
    return ctx.db
      .select({
        id: transactionSplits.id,
        categoryId: transactionSplits.categoryId,
        amountCents: transactionSplits.amountCents,
        notes: transactionSplits.notes,
      })
      .from(transactionSplits)
      .where(and(eq(transactionSplits.transactionId, input.id), eq(transactionSplits.userId, userId)))
      .orderBy(asc(transactionSplits.sortOrder), asc(transactionSplits.id));
  }),

  /**
   * Replaces the split of a transaction (an empty list removes it). Parts must be in the transaction's direction
   * and add up to its amount. While split, the transaction itself has no category.
   */
  setSplits: protectedProcedure.input(transactionSplitsInput).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id;
    const [transaction] = await ctx.db
      .select({ id: transactions.id, amountCents: transactions.amountCents })
      .from(transactions)
      .where(and(eq(transactions.id, input.transactionId), eq(transactions.userId, userId), isNull(transactions.transferId)));
    if (!transaction) throw new TRPCError({ code: "NOT_FOUND", message: "Transaction not found (transfers can't be split)" });

    if (input.parts.length > 0) {
      const problem = validateSplitAmounts(transaction.amountCents, input.parts.map((part) => part.amountCents));
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });

      const categoryIds = [...new Set(input.parts.flatMap((part) => (part.categoryId ? [part.categoryId] : [])))];
      if (categoryIds.length > 0) {
        const owned = await ctx.db
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.userId, userId), inArray(categories.id, categoryIds)));
        if (owned.length !== categoryIds.length) throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
      }
    }

    await ctx.db.delete(transactionSplits).where(and(eq(transactionSplits.transactionId, transaction.id), eq(transactionSplits.userId, userId)));
    if (input.parts.length > 0) {
      await ctx.db.insert(transactionSplits).values(
        input.parts.map((part, index) => ({ ...part, userId, transactionId: transaction.id, sortOrder: index })),
      );
      await ctx.db.update(transactions).set({ categoryId: null }).where(eq(transactions.id, transaction.id));
    }
    return { count: input.parts.length };
  }),
});
