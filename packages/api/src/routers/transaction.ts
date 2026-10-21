import { accounts, and, categories, eq, inArray, isNull, transactions, type Database } from "@budget/db";
import {
  idInput,
  transactionBulkCategoryInput,
  transactionBulkIdsInput,
  transactionImportInput,
  transactionPreviewImportInput,
  transactionInput,
  type TransactionInput,
  transactionListInput,
  transactionUpdateInput,
} from "@budget/validators";
import { TRPCError } from "@trpc/server";

import { categoryFromRules, flagExistingDuplicates, listTransactions, loadRules } from "../queries";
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
      .where(and(inArray(transactions.id, input.ids), eq(transactions.userId, userId), isNull(transactions.transferId)))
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
});
