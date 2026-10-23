import { ACCOUNT_GROUPS, ACCOUNT_TYPE_LABELS, accountGroupOf, type AccountType, isLiability } from "./accounts";
import { money, toCsv } from "./csv-write";
import type { Cents } from "./money";

// ---------- Sorting ----------

export const ACCOUNT_SORTS = [
  { id: "balance_desc", label: "Balance, high to low" },
  { id: "balance_asc", label: "Balance, low to high" },
  { id: "name_asc", label: "Name, A to Z" },
  { id: "updated_desc", label: "Most recently updated" },
] as const;

export type AccountSortId = (typeof ACCOUNT_SORTS)[number]["id"];

export function isAccountSortId(value: unknown): value is AccountSortId {
  return ACCOUNT_SORTS.some((sort) => sort.id === value);
}

export type SortableAccount = {
  name: string;
  type: AccountType;
  balanceCents: Cents;
  /** When a bank last synced it (ISO text or Date), if it came from a bank. */
  lastSyncedAt?: string | Date | null;
  /** The date ("YYYY-MM-DD") of its latest transaction. */
  lastTransactionDate?: string | null;
};

/** When the account last changed: the later of its last bank sync and its last transaction. 0 if neither. */
export function updatedAtMs(account: Pick<SortableAccount, "lastSyncedAt" | "lastTransactionDate">): number {
  const synced = account.lastSyncedAt ? new Date(account.lastSyncedAt).getTime() : 0;
  const transaction = account.lastTransactionDate ? Date.parse(`${account.lastTransactionDate}T00:00:00Z`) : 0;
  return Math.max(Number.isNaN(synced) ? 0 : synced, Number.isNaN(transaction) ? 0 : transaction);
}

/**
 * A sorted copy. Balances are compared as shown: for debts (credit cards, loans) that is the amount owed, so "high to
 * low" puts the biggest debt first. Ties fall back to the name, so the order is stable.
 */
export function sortAccounts<T extends SortableAccount>(accounts: readonly T[], sort: AccountSortId): T[] {
  const shown = (account: T) => (isLiability(account.type) ? -account.balanceCents : account.balanceCents);
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  const compare: Record<AccountSortId, (a: T, b: T) => number> = {
    balance_desc: (a, b) => shown(b) - shown(a),
    balance_asc: (a, b) => shown(a) - shown(b),
    name_asc: byName,
    updated_desc: (a, b) => updatedAtMs(b) - updatedAtMs(a),
  };
  return [...accounts].sort((a, b) => compare[sort](a, b) || byName(a, b));
}

// ---------- Filter tree ----------

export type FilterAccount = {
  id: string;
  name: string;
  type: AccountType;
  institution: string | null;
  mask: string | null;
};

export type FilterNode = {
  /** Unique within the tree. */
  key: string;
  label: string;
  kind: "all" | "side" | "group" | "account";
  /** Every account at or below this node (a leaf has just itself). */
  accountIds: string[];
  children: FilterNode[];
  /** Muted text next to an account: its institution or type, and last four digits where known. */
  detail?: string;
};

export type CheckState = "checked" | "unchecked" | "indeterminate";

const accountDetail = (account: FilterAccount) =>
  [account.institution ?? ACCOUNT_TYPE_LABELS[account.type], account.mask ? `••${account.mask}` : null].filter(Boolean).join(" ");

/** Whether an account matches typed search text: any word-part of its name, institution, type or last four digits. */
export function accountMatchesSearch(account: FilterAccount, search: string): boolean {
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [account.name, account.institution ?? "", ACCOUNT_TYPE_LABELS[account.type], account.mask ?? ""].join(" ").toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

/**
 * "Select all", then Assets and Liabilities, then each group (Cash, Investments, Real estate, Other; Loans, Credit
 * cards), then the accounts in it. Only accounts matching `search` appear, and groups and sides with none are left out.
 */
export function buildFilterTree(accounts: readonly FilterAccount[], search = ""): FilterNode {
  const visible = accounts.filter((account) => accountMatchesSearch(account, search));
  const sides = (["asset", "liability"] as const).flatMap((side): FilterNode[] => {
    const groups = ACCOUNT_GROUPS.filter((group) => group.side === side).flatMap((group): FilterNode[] => {
      const members = visible.filter((account) => accountGroupOf(account.type).key === group.key);
      if (members.length === 0) return [];
      return [
        {
          key: `group:${group.key}`,
          label: group.label,
          kind: "group",
          accountIds: members.map((account) => account.id),
          children: members.map((account) => ({
            key: `account:${account.id}`,
            label: account.name,
            kind: "account",
            accountIds: [account.id],
            children: [],
            detail: accountDetail(account),
          })),
        },
      ];
    });
    if (groups.length === 0) return [];
    return [
      {
        key: `side:${side}`,
        label: side === "asset" ? "Assets" : "Liabilities",
        kind: "side",
        accountIds: groups.flatMap((group) => group.accountIds),
        children: groups,
      },
    ];
  });
  return { key: "all", label: "Select all", kind: "all", accountIds: sides.flatMap((side) => side.accountIds), children: sides };
}

/** Checked when every account below is selected, unchecked when none is, indeterminate when only some are. */
export function checkState(node: Pick<FilterNode, "accountIds">, selected: ReadonlySet<string>): CheckState {
  if (node.accountIds.length === 0) return "unchecked";
  const count = node.accountIds.filter((id) => selected.has(id)).length;
  if (count === 0) return "unchecked";
  return count === node.accountIds.length ? "checked" : "indeterminate";
}

/** Ticking a node selects everything below it; a ticked or half-ticked node clears it. Returns a new set. */
export function toggleNode(node: Pick<FilterNode, "accountIds">, selected: ReadonlySet<string>): Set<string> {
  const next = new Set(selected);
  const clear = checkState(node, selected) === "checked";
  for (const id of node.accountIds) {
    if (clear) next.delete(id);
    else next.add(id);
  }
  return next;
}

export type CsvAccount = { name: string; type: AccountType; institution: string | null; balanceCents: Cents };

/** The accounts as CSV text: name, group, type, institution, balance (liabilities negative, as stored). */
export function accountsCsv(accounts: readonly CsvAccount[]): string {
  return toCsv(
    ["Name", "Group", "Type", "Institution", "Balance"],
    accounts.map((a) => [a.name, accountGroupOf(a.type).label, ACCOUNT_TYPE_LABELS[a.type], a.institution, money(a.balanceCents)]),
  );
}

export const filterCountLabel = (count: number) => `${count} ${count === 1 ? "filter" : "filters"} selected`;

/**
 * The accounts a page should show for an applied filter: only the chosen ones, or all of them when nothing is chosen
 * (no filter). Ids that match no account are ignored.
 */
export function applyAccountFilter<T extends { id: string }>(accounts: readonly T[], selected: ReadonlySet<string>): T[] {
  if (selected.size === 0) return [...accounts];
  return accounts.filter((account) => selected.has(account.id));
}
