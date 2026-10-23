import { monthRange, money, monthEndBalances, toCsv, toUtcDateString, type Cell } from "@budget/core";
import {
  accounts,
  and,
  asc,
  budgets,
  categories,
  categoryGroups,
  desc,
  eq,
  goalAccounts,
  goalAllocations,
  debtSettings,
  goals,
  plaidItems,
  recurringItems,
  rules,
  transactionSplits,
  transactions,
  type Database,
  type Scope,
} from "@budget/db";
import { strToU8, zipSync } from "fflate";

import { accountBalanceHistory, inVisibleAccount, listAccountsWithBalances } from "./queries";

const README = `Your FIRE data

Every file is a CSV you can open in Excel, Numbers or Google Sheets.

- Amounts are in dollars with a minus sign for money out (and, for credit cards and loans, a negative balance means you owe that much).
- Dates are YYYY-MM-DD.
- Text that a spreadsheet could run as a formula (it starts with = + - or @) has a ' in front of it so it shows as text.
- Bank connections list only the bank's name and status. Access tokens and other credentials are never exported.
`;

const yesNo = (value: boolean) => (value ? "yes" : "no");
const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

/**
 * Everything in the user's household as CSV files. Bank credentials are never read: bank connections
 * are exported by name and status.
 */
export async function buildExportFiles(db: Database, scope: Scope, now: Date): Promise<{ name: string; content: string }[]> {
  const today = toUtcDateString(now);
  const allocationRows = await db.select().from(goalAllocations).where(eq(goalAllocations.householdId, scope.householdId));
  const debtRows = await db.select().from(debtSettings).where(eq(debtSettings.householdId, scope.householdId));

  const [accountList, transactionRows, splitRows, groupRows, categoryRows, ruleRows, budgetRows, goalRows, goalLinkRows, recurringRows, bankRows] =
    await Promise.all([
      listAccountsWithBalances(db, scope),
      db.select().from(transactions).where(and(eq(transactions.householdId, scope.householdId), inVisibleAccount(scope))).orderBy(desc(transactions.date), desc(transactions.createdAt)),
      db.select().from(transactionSplits).where(eq(transactionSplits.householdId, scope.householdId)).orderBy(asc(transactionSplits.sortOrder)),
      db.select().from(categoryGroups).where(eq(categoryGroups.householdId, scope.householdId)),
      db.select().from(categories).where(eq(categories.householdId, scope.householdId)),
      db.select().from(rules).where(eq(rules.householdId, scope.householdId)).orderBy(asc(rules.sortOrder)),
      db.select().from(budgets).where(eq(budgets.householdId, scope.householdId)).orderBy(desc(budgets.month)),
      db.select().from(goals).where(eq(goals.householdId, scope.householdId)).orderBy(asc(goals.createdAt)),
      db.select().from(goalAccounts).where(eq(goalAccounts.householdId, scope.householdId)),
      db.select().from(recurringItems).where(eq(recurringItems.householdId, scope.householdId)).orderBy(asc(recurringItems.merchant)),
      // Never the token or the cursor: just what the person would recognise.
      db
        .select({
          institutionName: plaidItems.institutionName,
          status: plaidItems.status,
          lastSyncedAt: plaidItems.lastSyncedAt,
          createdAt: plaidItems.createdAt,
        })
        .from(plaidItems)
        .where(eq(plaidItems.userId, scope.userId))
        .orderBy(asc(plaidItems.createdAt)),
    ]);

  const accountName = new Map(accountList.items.map((account) => [account.id, account.name]));
  const groupById = new Map(groupRows.map((group) => [group.id, group]));
  const categoryName = new Map(categoryRows.map((category) => [category.id, category.name]));
  const goalName = new Map(goalRows.map((goal) => [goal.id, goal.name]));
  const nameOf = (id: string | null, names: Map<string, string>) => (id ? (names.get(id) ?? null) : null);
  const transactionById = new Map(transactionRows.map((transaction) => [transaction.id, transaction]));
  // Other people's private accounts are left out of everything: their transactions, splits, goal links and bills.
  const visibleSplits = splitRows.filter((split) => transactionById.has(split.transactionId));
  const splitParents = new Set(visibleSplits.map((split) => split.transactionId));
  const visibleLinks = goalLinkRows.filter((link) => accountName.has(link.accountId));
  const visibleRecurring = recurringRows.filter((item) => item.accountId === null || accountName.has(item.accountId));

  // Month-end balances from the first transaction to today.
  const earliest = transactionRows.reduce<string>((min, transaction) => (transaction.date < min ? transaction.date : min), today);
  const months = monthRange(earliest.slice(0, 7), today.slice(0, 7));
  const history = await accountBalanceHistory(db, scope, { from: `${earliest.slice(0, 7)}-01`, to: today });
  const balanceRows: Cell[][] = history.flatMap((account) => {
    const balances = monthEndBalances(account.balanceBeforeCents, account.changeByMonth, months);
    return months.map((month, i) => [month, nameOf(account.id, accountName), money(balances[i]!)]);
  });

  const files: { name: string; header: string[]; rows: Cell[][] }[] = [
    {
      name: "accounts.csv",
      header: ["Name", "Type", "Institution", "Last four", "Currency", "Opening balance", "Current balance", "Linked to a bank", "Created", "Credit limit"],
      rows: accountList.items.map((a) => [
        a.name,
        a.type,
        a.institution,
        a.mask,
        a.currency,
        money(a.openingBalanceCents),
        money(a.balanceCents),
        yesNo(a.plaidAccountId !== null),
        day(a.createdAt),
        a.creditLimitCents === null ? "" : money(a.creditLimitCents),
      ]),
    },
    { name: "balance-history.csv", header: ["Month", "Account", "Balance at month end"], rows: balanceRows },
    {
      name: "transactions.csv",
      header: ["Date", "Account", "Merchant", "Amount", "Category", "Notes", "Transfer", "Split", "From a bank"],
      rows: transactionRows.map((t) => [
        t.date,
        nameOf(t.accountId, accountName),
        t.merchant,
        money(t.amountCents),
        nameOf(t.categoryId, categoryName),
        t.notes,
        yesNo(t.transferId !== null),
        yesNo(splitParents.has(t.id)),
        yesNo(t.plaidTransactionId !== null),
      ]),
    },
    {
      name: "splits.csv",
      header: ["Date", "Account", "Merchant", "Category", "Amount", "Notes"],
      rows: visibleSplits.map((s) => {
        const parent = transactionById.get(s.transactionId);
        return [parent?.date, parent ? nameOf(parent.accountId, accountName) : null, parent?.merchant, nameOf(s.categoryId, categoryName), money(s.amountCents), s.notes];
      }),
    },
    {
      name: "categories.csv",
      header: ["Group", "Kind", "Category"],
      rows: categoryRows.map((c) => [groupById.get(c.groupId)?.name, groupById.get(c.groupId)?.kind, c.name]),
    },
    {
      name: "rules.csv",
      header: ["Order", "Merchant matches", "Merchant text", "Direction", "Minimum amount", "Maximum amount", "Category"],
      rows: ruleRows.map((r, i) => [
        i + 1,
        r.merchantMatch,
        r.merchantValue,
        r.direction,
        r.minAmountCents === null ? null : money(r.minAmountCents),
        r.maxAmountCents === null ? null : money(r.maxAmountCents),
        nameOf(r.categoryId, categoryName),
      ]),
    },
    {
      name: "budgets.csv",
      header: ["Month", "Category", "Amount", "Rolls over"],
      rows: budgetRows.map((b) => [b.month, nameOf(b.categoryId, categoryName), money(b.amountCents), yesNo(b.rollover)]),
    },
    {
      name: "goals.csv",
      header: ["Name", "Type", "Target", "Target date", "Planned per month", "Saved outside accounts", "Status", "Completed on", "Created"],
      rows: goalRows.map((g) => [
        g.name,
        g.type,
        g.targetCents === null ? null : money(g.targetCents),
        g.targetDate,
        g.plannedMonthlyCents === null ? null : money(g.plannedMonthlyCents),
        money(g.manualCents),
        g.status,
        g.completedOn,
        day(g.createdAt),
      ]),
    },
    {
      name: "goal-accounts.csv",
      header: ["Goal", "Account", "Share of balance (%)"],
      rows: visibleLinks.map((link) => [nameOf(link.goalId, goalName), nameOf(link.accountId, accountName), link.shareBps / 100]),
    },
    {
      name: "goal-allocations.csv",
      header: ["Goal", "Account", "Amount", "Date", "Note"],
      rows: allocationRows.filter((row) => accountName.has(row.accountId)).map((row) => [nameOf(row.goalId, goalName), nameOf(row.accountId, accountName), money(row.amountCents), row.date, row.note]),
    },
    {
      name: "debt-settings.csv",
      header: ["Account", "APR (%)", "Monthly payment", "Included"],
      rows: debtRows.filter((row) => accountName.has(row.accountId)).map((row) => [nameOf(row.accountId, accountName), row.aprBps / 100, money(row.paymentCents), yesNo(row.included)]),
    },
    {
      name: "recurring.csv",
      header: ["Merchant", "Kind", "How often", "Expected amount", "Varies", "Last date", "Next date", "Account", "Category", "Status", "Found by"],
      rows: visibleRecurring.map((r) => [
        r.merchant,
        r.kind,
        r.frequency,
        money(r.expectedAmountCents),
        yesNo(r.variable),
        r.lastDate,
        r.nextDate,
        nameOf(r.accountId, accountName),
        nameOf(r.categoryId, categoryName),
        r.status,
        r.source,
      ]),
    },
    {
      name: "bank-connections.csv",
      header: ["Bank", "Status", "Last synced", "Connected"],
      rows: bankRows.map((b) => [b.institutionName, b.status, day(b.lastSyncedAt), day(b.createdAt)]),
    },
  ];

  return [...files.map((file) => ({ name: file.name, content: toCsv(file.header, file.rows) })), { name: "README.txt", content: README }];
}

/** The export as one ZIP file (bytes). */
export async function buildExportZip(db: Database, scope: Scope, now: Date): Promise<Uint8Array> {
  const files = await buildExportFiles(db, scope, now);
  return zipSync(Object.fromEntries(files.map((file) => [file.name, strToU8(file.content)])));
}
