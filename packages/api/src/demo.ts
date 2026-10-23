import { randomUUID } from "node:crypto";

import { buildDemoData, keysMatch, merchantKey, priceChange, transferLegNames } from "@budget/core";
import {
  and,
  budgets,
  categories,
  categoryGroups,
  eq,
  goalAccounts,
  goals,
  households,
  recurringItems,
  rules,
  seedDefaultCategories,
  transactionSplits,
  transactions,
  accounts,
  type Database,
  type Scope,
} from "@budget/db";

import { inTransaction } from "./households";
import { scanRecurring } from "./recurring";

/** The one bill left as a suggestion, so the Suggested list has something to confirm. */
const LEFT_SUGGESTED = "Planet Fitness";

/**
 * Fills an empty household with the sample data from `buildDemoData`, then runs the real recurring-bill scan on it.
 * Does nothing (returns false) when the household already has an account, so pressing the button twice, or two requests
 * at once, never doubles the data.
 */
export async function seedDemoHousehold(db: Database, scope: Scope, today: string): Promise<boolean> {
  const data = buildDemoData(today);
  const { userId, householdId } = scope;
  const now = new Date();

  const rowsByKey = await inTransaction(db, async (tx) => {
    // Two requests at once queue up on the household row, so the second sees the first one's accounts.
    await tx.select({ id: households.id }).from(households).where(eq(households.id, householdId)).for("update");
    const [existing] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.householdId, householdId)).limit(1);
    if (existing) return null;

    await seedDefaultCategories(tx, scope);
    const categoryRows = await tx
      .select({ id: categories.id, name: categories.name, kind: categoryGroups.kind })
      .from(categories)
      .innerJoin(categoryGroups, eq(categoryGroups.id, categories.groupId))
      .where(eq(categories.householdId, householdId));
    const categoryId = (name: string) => {
      const found = categoryRows.find((category) => category.name === name);
      if (!found) throw new Error(`Demo data names a category that doesn't exist: ${name}`);
      return found.id;
    };
    const transferCategoryId = categoryRows.find((category) => category.kind === "transfer")?.id ?? null;

    const accountRows = data.accounts.map((account) => ({
      id: randomUUID(),
      userId,
      householdId,
      name: account.name,
      type: account.type,
      institution: account.institution,
      openingBalanceCents: account.openingBalanceCents,
      creditLimitCents: account.creditLimitCents ?? null,
    }));
    await tx.insert(accounts).values(accountRows);
    const accountId = (key: string) => {
      const index = data.accounts.findIndex((account) => account.key === key);
      return accountRows[index]!.id;
    };

    const shared = { userId, householdId, updatedBy: userId, reviewedAt: now };
    const transactionRows = data.transactions.map((transaction) => ({
      ...shared,
      id: randomUUID(),
      accountId: accountId(transaction.accountKey),
      categoryId: transaction.categoryName ? categoryId(transaction.categoryName) : null,
      date: transaction.date,
      amountCents: transaction.amountCents,
      merchant: transaction.merchant,
      notes: transaction.notes ?? null,
    }));
    const accountName = (key: string) => data.accounts.find((account) => account.key === key)!.name;
    const transferRows = data.transfers.flatMap((transfer) => {
      const transferId = randomUUID();
      const names = transferLegNames(accountName(transfer.fromKey), accountName(transfer.toKey));
      const leg = { ...shared, transferId, date: transfer.date, categoryId: transferCategoryId };
      return [
        { ...leg, id: randomUUID(), accountId: accountId(transfer.fromKey), amountCents: -transfer.amountCents, merchant: names.out },
        { ...leg, id: randomUUID(), accountId: accountId(transfer.toKey), amountCents: transfer.amountCents, merchant: names.in },
      ];
    });
    await tx.insert(transactions).values([...transactionRows, ...transferRows]);

    const splitRows = data.splits.flatMap((split) =>
      split.parts.map((part, sortOrder) => ({
        userId,
        householdId,
        transactionId: transactionRows[split.transactionIndex]!.id,
        categoryId: categoryId(part.categoryName),
        amountCents: part.amountCents,
        sortOrder,
      })),
    );
    if (splitRows.length > 0) await tx.insert(transactionSplits).values(splitRows);

    await tx.insert(rules).values(
      data.rules.map((rule, sortOrder) => ({
        userId,
        householdId,
        merchantMatch: rule.merchantMatch,
        merchantValue: rule.merchantValue,
        categoryId: categoryId(rule.categoryName),
        sortOrder,
      })),
    );

    await tx.insert(budgets).values(
      data.budgets.map((budget) => ({
        userId,
        householdId,
        categoryId: categoryId(budget.categoryName),
        month: data.budgetMonth,
        amountCents: budget.amountCents,
        rollover: budget.rollover,
      })),
    );

    for (const goal of data.goals) {
      const goalId = randomUUID();
      await tx.insert(goals).values({
        id: goalId,
        userId,
        householdId,
        name: goal.name,
        targetCents: goal.targetCents,
        targetDate: goal.targetDate,
        plannedMonthlyCents: goal.plannedMonthlyCents,
        manualCents: goal.manualCents,
      });
      if (goal.links.length > 0) {
        await tx.insert(goalAccounts).values(goal.links.map((link) => ({ userId, householdId, goalId, accountId: accountId(link.accountKey), shareBps: link.shareBps })));
      }
    }

    return { transactions: data.transactions.map((transaction, index) => ({ merchant: transaction.merchant, date: transaction.date, amountCents: transaction.amountCents, accountId: transactionRows[index]!.accountId, categoryId: transactionRows[index]!.categoryId })) };
  });
  if (!rowsByKey) return false;

  // The same detection real users get. The bills it finds become tracked, linked to the account and category they are
  // paid from, except one that stays a suggestion.
  await scanRecurring({ db, scope, today });
  const items = await db.select().from(recurringItems).where(eq(recurringItems.householdId, householdId));
  for (const item of items) {
    if (keysMatch(item.merchantKey, merchantKey(LEFT_SUGGESTED))) continue;
    // Newest first: the account and category it is paid from.
    const payments = [...rowsByKey.transactions].reverse().filter((transaction) => keysMatch(item.merchantKey, merchantKey(transaction.merchant)));
    const source = payments[0];
    // A fixed-price bill whose latest charge was a rise: set it up as it would have been before that charge, so the
    // scan below follows the charge and records the price change itself.
    const [latest, before] = payments;
    const rewind = latest && before && priceChange(before.amountCents, latest.amountCents) !== null ? { expectedAmountCents: before.amountCents, variable: false, lastDate: before.date, nextDate: latest.date } : {};
    await db
      .update(recurringItems)
      .set({ status: "confirmed", accountId: source?.accountId ?? null, categoryId: source?.categoryId ?? null, ...rewind })
      .where(and(eq(recurringItems.id, item.id), eq(recurringItems.householdId, householdId)));
  }
  // Confirmed items follow their payments (last and next date, price change), like after any scan.
  await scanRecurring({ db, scope, today });
  return true;
}
