"use client";

import {
  ACCOUNT_GROUPS,
  ACCOUNT_TYPE_LABELS,
  type AccountType,
  applyAccountFilter,
  creditUtilization,
  formatCents,
  formatDateString,
  formatTimeAgo,
  groupChange,
  overallUtilization,
  sortAccounts,
  type AccountGroupKey,
} from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  EyeIcon,
  EyeOffIcon,
  LandmarkIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PieChartIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import { AccountDialog, type AccountRow } from "./account-dialog";
import { AddAccountDialog } from "./add-account/add-account-dialog";
import { AccountsSummary } from "./accounts-summary";
import { BalanceSparkline } from "./balance-sparkline";
import { FiltersButton, RefreshAllButton, SortMenu, useAccountSort } from "./accounts-toolbar";
import { CreditLimitDialog, type CreditLimitTarget } from "./credit-limit-dialog";
import { EquityDialog } from "./equity-dialog";
import { NetWorthCard } from "./net-worth-card";
import { UtilizationBar, UtilizationLegend } from "./credit-utilization";

type TabValue = "all" | AccountGroupKey;
type Trend = { balanceMonthAgoCents: number; points: { date: string; cents: number }[] };

export function AccountsView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const { data, isPending, isError, dataUpdatedAt } = useQuery(trpc.account.list.queryOptions());
  const trends = useQuery(trpc.account.trends.queryOptions());

  // Reading the equity list brings each equity account's balance up to date with vesting; reload balances when it did.
  const equity = useQuery(trpc.equity.list.queryOptions());
  const balancesUpdated = equity.data?.balancesUpdated ?? false;
  useEffect(() => {
    if (balancesUpdated) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balancesUpdated]);
  const [equityAccountId, setEquityAccountId] = useState<string | null>(null);

  const [tab, setTab] = useState<TabValue>("all");
  const [dialog, setDialog] = useState<{ open: boolean; account?: AccountRow; type?: AccountType }>({ open: false });
  const [deleting, setDeleting] = useState<AccountRow | null>(null);
  const [limitFor, setLimitFor] = useState<CreditLimitTarget | null>(null);
  const [filter, setFilter] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useAccountSort();

  const remove = useMutation(
    trpc.account.delete.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Account deleted");
        setDeleting(null);
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  const setPrivate = useMutation(
    trpc.account.setPrivate.mutationOptions({
      onSuccess: (account) => {
        refresh();
        toast.success(account.isPrivate ? "Only you can see this account now" : "Everyone in your household can see this account");
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  const trendById = new Map<string, Trend>((trends.data?.accounts ?? []).map((row) => [row.id, row]));
  const companies = equity.data?.companies ?? [];
  const actions: RowActions = {
    manageEquity: setEquityAccountId,
    hasEquity: (accountId) => companies.some((company) => company.accountId === accountId),
    edit: (account) => setDialog({ open: true, account }),
    togglePrivate: (account) => setPrivate.mutate({ id: account.id, isPrivate: !account.isPrivate }),
    remove: setDeleting,
    setLimit: setLimitFor,
  };

  const allItems = data?.items ?? [];
  // A filter only counts for accounts that still exist; with none left, nothing is filtered.
  const effectiveFilter = new Set(allItems.filter((a) => filter.has(a.id)).map((a) => a.id));
  const items = applyAccountFilter(allItems, effectiveFilter);
  const groups = ACCOUNT_GROUPS.map((group) => ({
    ...group,
    rows: sortAccounts(
      items.filter((a) => group.types.includes(a.type)),
      sort,
    ),
  }));
  // "Other" only gets a tab when something is in it; everything else always has one.
  const tabs = groups.filter((group) => group.key !== "other" || group.rows.length > 0);
  const activeTab: TabValue = tab === "all" || tabs.some((t) => t.key === tab) ? tab : "all";

  return (
    <>
      <PageHeader title="Accounts" description="Credit cards, cash, loans, investments and real estate.">
        <SortMenu value={sort} onChange={setSort} />
        <FiltersButton accounts={allItems} applied={effectiveFilter} onApply={setFilter} />
        <RefreshAllButton />
        <Button onClick={() => setDialog({ open: true })}>
          <PlusIcon data-icon="inline-start" />
          Add account
        </Button>
      </PageHeader>

      {isPending ? (
        <AccountsSkeleton />
      ) : isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your accounts. Try refreshing the page.</p>
      ) : allItems.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <LandmarkIcon className="size-6 text-muted-foreground" />
            </div>
            <p className="max-w-sm text-sm text-muted-foreground">
              Add your first account to start tracking balances and transactions.
            </p>
            <Button onClick={() => setDialog({ open: true })}>Add account</Button>
          </CardContent>
        </Card>
      ) : (
        <>
        <NetWorthCard accountIds={effectiveFilter.size > 0 ? [...effectiveFilter] : undefined} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
            <Tabs value={activeTab} onValueChange={(value) => setTab(value as TabValue)}>
              <div className="max-w-full overflow-x-auto pb-1">
                <TabsList className="h-auto min-w-max">
                  <TabsTrigger value="all" className="px-3 py-1.5">
                    All
                  </TabsTrigger>
                  {tabs.map((group) => (
                    <TabsTrigger key={group.key} value={group.key} className="px-3 py-1.5">
                      {group.label}
                      <span className="text-xs text-muted-foreground tabular-nums">{group.rows.length}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
              <HiddenAccountsNote count={data.hiddenAccountCount} />

              <TabsContent value="all" className="flex flex-col gap-4">
                {groups
                  .filter((group) => group.rows.length > 0)
                  .map((group) => (
                    <GroupCard key={group.key} group={group} trendById={trendById} trendsReady={!!trends.data} now={dataUpdatedAt} actions={actions} />
                  ))}
              </TabsContent>
              {tabs.map((group) => (
                <TabsContent key={group.key} value={group.key} className="flex flex-col gap-4">
                  <GroupCard
                    group={group}
                    trendById={trendById}
                    trendsReady={!!trends.data}
                    now={dataUpdatedAt}
                    actions={actions}
                    onAdd={() => setDialog({ open: true, type: group.types[0] })}
                  />
                </TabsContent>
              ))}
            </Tabs>
          </div>
          <AccountsSummary accounts={items} />
        </div>
        </>
      )}

      <AddAccountDialog open={dialog.open && !dialog.account && !dialog.type} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} />
      <AccountDialog
        key={dialog.account?.id ?? `new-${dialog.type ?? ""}`}
        open={dialog.open && (!!dialog.account || !!dialog.type)}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        account={dialog.account}
        defaultType={dialog.type}
      />
      <EquityDialog company={companies.find((company) => company.accountId === equityAccountId) ?? null} onClose={() => setEquityAccountId(null)} />
      <CreditLimitDialog card={limitFor} onClose={() => setLimitFor(null)} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "account"}?`}
        description={
          deleting && deleting.transactionCount > 0
            ? `This also permanently deletes its ${deleting.transactionCount} ${deleting.transactionCount === 1 ? "transaction" : "transactions"}. This can't be undone.`
            : "This can't be undone."
        }
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
      />
    </>
  );
}

type RowActions = {
  /** Opens the company equity dialog for an account that has a company (see `equity.list`). */
  manageEquity: (accountId: string) => void;
  hasEquity: (accountId: string) => boolean;
  edit: (account: AccountRow) => void;
  togglePrivate: (account: AccountRow) => void;
  remove: (account: AccountRow) => void;
  setLimit: (card: CreditLimitTarget) => void;
};

type Group = (typeof ACCOUNT_GROUPS)[number] & { rows: AccountRow[] };

function GroupCard({
  group,
  trendById,
  trendsReady,
  now,
  actions,
  onAdd,
}: {
  group: Group;
  trendById: Map<string, Trend>;
  trendsReady: boolean;
  now: number;
  actions: RowActions;
  onAdd?: () => void;
}) {
  const total = groupChange(
    group.side,
    group.rows.map((account) => ({
      currentCents: account.balanceCents,
      // Until the trends arrive (or for an account they don't cover) there is no change to show.
      previousCents: trendById.get(account.id)?.balanceMonthAgoCents ?? account.balanceCents,
    })),
  );
  const cards = group.key === "credit_cards" ? overallUtilization(group.rows) : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>{group.label}</CardTitle>
            <CardDescription>
              {group.rows.length} {group.rows.length === 1 ? "account" : "accounts"}
            </CardDescription>
          </div>
          <div className="flex flex-col items-end gap-0.5 text-right">
            <Money cents={total.currentCents} className="text-lg font-semibold" />
            {trendsReady && <ChangeLine change={total} />}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {group.key === "credit_cards" && group.rows.length > 0 && (
          <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-sm font-medium">Credit utilization</span>
              {cards ? (
                <UtilizationBar utilization={cards} />
              ) : (
                <span className="text-sm text-muted-foreground">Set a credit limit on a card to see it</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {cards
                ? `${formatCents(cards.owedCents)} owed of ${formatCents(cards.limitCents)} in limits across ${cards.counted} ${cards.counted === 1 ? "card" : "cards"}.${
                    cards.skipped > 0 ? ` ${cards.skipped} ${cards.skipped === 1 ? "card has" : "cards have"} no limit set and ${cards.skipped === 1 ? "is" : "are"} left out.` : ""
                  }`
                : "Utilization is the amount owed divided by the limit; cards without a limit are left out."}
            </p>
            <UtilizationLegend />
          </div>
        )}
        {group.rows.length === 0 ? (
          <div className="flex flex-col items-start gap-2 py-4 text-sm text-muted-foreground">
            <p>No {group.label.toLowerCase()} accounts yet.</p>
            {onAdd && (
              <Button variant="outline" size="sm" onClick={onAdd}>
                <PlusIcon data-icon="inline-start" />
                Add {group.key === "real_estate" ? "a property" : "an account"}
              </Button>
            )}
          </div>
        ) : (
          <ul className="flex flex-col divide-y">
            {group.rows.map((account) => (
              <AccountListRow key={account.id} account={account} trend={trendById.get(account.id)} now={now} actions={actions} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ChangeLine({ change }: { change: ReturnType<typeof groupChange> }) {
  if (change.changeCents === 0) return <span className="text-xs text-muted-foreground">No change in 1 month</span>;
  const Arrow = change.changeCents > 0 ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <span
      className={cn(
        "flex items-center gap-1 text-xs tabular-nums",
        change.favourable ? "text-success" : "text-red-700 dark:text-red-400",
      )}
    >
      <Arrow className="size-3.5" aria-hidden />
      <span>
        {change.changeCents > 0 ? "+" : "−"}
        {formatCents(Math.abs(change.changeCents))}
        {change.percent !== null && ` (${change.percent > 0 ? "+" : "−"}${Math.abs(change.percent)}%)`}
      </span>
      <span className="text-muted-foreground">1 month change</span>
    </span>
  );
}

function AccountListRow({ account, trend, now, actions }: { account: AccountRow; trend: Trend | undefined; now: number; actions: RowActions }) {
  const utilization = account.type === "credit_card" ? creditUtilization(account.balanceCents, account.creditLimitCents) : null;
  const updated = account.lastSyncedAt
    ? `Synced ${formatTimeAgo(new Date(account.lastSyncedAt).getTime(), now)}`
    : account.lastTransactionDate
      ? `Last transaction ${formatDateString(account.lastTransactionDate)}`
      : "No transactions yet";

  return (
    <li className="@container flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-medium">{account.name}</span>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Badge variant="secondary">{ACCOUNT_TYPE_LABELS[account.type]}</Badge>
            {account.isPrivate && <Badge variant="outline">Private</Badge>}
            {account.plaidItemId && <Badge variant="outline">Synced</Badge>}
            {!account.isMine && account.ownerName && <span className="truncate">Owned by {account.ownerName}</span>}
            {account.institution && <span className="truncate">{account.institution}</span>}
          </div>
          <span className="text-xs text-muted-foreground">{updated}</span>
        </div>
        {trend && (
          <span className="hidden @md:block">
            <BalanceSparkline points={trend.points} />
          </span>
        )}
        <Money cents={account.balanceCents} className="font-medium whitespace-nowrap" />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${account.name}`} />}>
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={() => actions.edit(account)}>
              <PencilIcon />
              Edit
            </DropdownMenuItem>
            {actions.hasEquity(account.id) && (
              <DropdownMenuItem onClick={() => actions.manageEquity(account.id)}>
                <PieChartIcon />
                Manage equity
              </DropdownMenuItem>
            )}
            {account.type === "credit_card" && (
              <DropdownMenuItem onClick={() => actions.setLimit(account)}>
                <LandmarkIcon />
                {account.creditLimitCents === null ? "Set credit limit" : "Change credit limit"}
              </DropdownMenuItem>
            )}
            {account.isMine && (
              <DropdownMenuItem onClick={() => actions.togglePrivate(account)}>
                {account.isPrivate ? <EyeIcon /> : <EyeOffIcon />}
                {account.isPrivate ? "Share with household" : "Make private"}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => actions.remove(account)}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {(account.type === "credit_card" || trend) && (
        <div className="flex items-center gap-3">
          {account.type === "credit_card" &&
            (utilization ? (
              <UtilizationBar utilization={utilization} />
            ) : (
              <Button variant="link" size="sm" className="h-auto w-fit p-0" onClick={() => actions.setLimit(account)}>
                Set credit limit
              </Button>
            ))}
          {trend && (
            <span className="ml-auto @md:hidden">
              <BalanceSparkline points={trend.points} />
            </span>
          )}
        </div>
      )}
    </li>
  );
}

function AccountsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-full max-w-md" />
        <Skeleton className="h-64" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
