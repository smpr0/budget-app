"use client";

import {
  applyTransactionView,
  bulkDeleteMessage,
  currentTransactionView,
  EMPTY_TRANSACTION_FILTERS,
  formatDateString,
  formatTransactionAmount,
  groupTransactionsByDate,
  hasAnyFilter,
  isDateSort,
  toTransactionQuery,
  TRANSACTION_COLUMNS,
  TRANSACTION_SORTS,
  TRANSACTION_VIEWS,
  type TransactionColumn,
  type TransactionFilterState,
  type TransactionSort,
  type TransactionView,
} from "@budget/core";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRightIcon,
  ArrowRightLeftIcon,
  ArrowUpDownIcon,
  CheckIcon,
  Columns3Icon,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

import { BulkEditPanel } from "./bulk-edit-panel";
import { DateRangePopover } from "./date-range-popover";
import { TransactionDetailPanel } from "./detail-panel";
import { FiltersPanel } from "./filters-panel";
import { SplitDialog } from "./split-dialog";
import { TransactionDialog, type TransactionRow } from "./transaction-dialog";
import { rowGridTemplate, TransactionListRow } from "./transaction-row";
import { useDebounced } from "./transaction-filters";
import { TransferDialog } from "./transfer-dialog";
import { useTransactionColumns } from "./use-transaction-columns";
import { useUpdateTransaction } from "./use-update-transaction";

/** `transaction.bulkUpdate` and `bulkDelete` accept this many ids at once. */
const MAX_BULK = 200;

/** `initialSearch` opens the list already searched (the Recurring page's "View transactions" link uses it). */
export function TransactionsView({ initialSearch = "" }: { initialSearch?: string }) {
  const trpc = useTRPC();
  const router = useRouter();
  const refresh = useRefreshData();
  const [filters, setFilters] = useState<TransactionFilterState>({ ...EMPTY_TRANSACTION_FILTERS, search: initialSearch });
  const [sort, setSort] = useState<TransactionSort>("date_desc");
  const [searchOpen, setSearchOpen] = useState(initialSearch !== "");
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkPanel, setBulkPanel] = useState(false);
  const [panelId, setPanelId] = useState<string | null>(null);
  const [lastPanelRow, setLastPanelRow] = useState<TransactionRow | null>(null);
  const { update: updateTransaction } = useUpdateTransaction();
  const { columns, toggle: toggleColumn, reset: resetColumns, isDefault: columnsAreDefault } = useTransactionColumns();
  const debouncedSearch = useDebounced(filters.search);
  const listInput = toTransactionQuery({ ...filters, search: debouncedSearch }, sort);
  const [dialog, setDialog] = useState<{ open: boolean; transaction?: TransactionRow }>({ open: false });
  const [deleting, setDeleting] = useState<TransactionRow | null>(null);
  const [splitting, setSplitting] = useState<TransactionRow | null>(null);
  const [transferDialog, setTransferDialog] = useState<{ open: boolean; transfer?: TransactionRow }>({ open: false });

  const accounts = useQuery(trpc.account.list.queryOptions());
  const list =useInfiniteQuery(
    trpc.transaction.list.infiniteQueryOptions(listInput, { getNextPageParam: (lastPage) => lastPage.nextCursor }),
  );

  const removeTransfer = useMutation(
    trpc.transfer.delete.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Transfer deleted");
        afterDelete(deleting);
        setDeleting(null);
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const remove = useMutation(
    trpc.transaction.delete.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Transaction deleted");
        afterDelete(deleting);
        setDeleting(null);
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const bulkRemove = useMutation(
    trpc.transaction.bulkDelete.mutationOptions({
      onSuccess: (result) => {
        refresh();
        toast.success(bulkDeleteMessage(result));
        setSelected(new Set());
        setBulkDeleting(false);
        setBulkPanel(false);
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
  const found = panelId ? rows.find((row) => row.id === panelId) : undefined;
  // Keep the last known copy so the panel stays open when an edit moves the row out of the current filters.
  if (found && found !== lastPanelRow) setLastPanelRow(found);
  const panelRow = panelId ? (found ?? (lastPanelRow?.id === panelId ? lastPanelRow : null)) : null;
  const panelIndex = panelId ? rows.findIndex((row) => row.id === panelId) : -1;
  const prevRow = panelIndex > 0 ? rows[panelIndex - 1] : undefined;
  const nextRow = panelIndex >= 0 ? rows[panelIndex + 1] : undefined;
  const selectedRows = rows.filter((row) => selected.has(row.id));
  /** After a delete from the panel: step to the neighbouring row, or close if there is none. */
  function afterDelete(row: TransactionRow | null) {
    if (row && row.id === panelId) setPanelId((nextRow ?? prevRow)?.id ?? null);
  }
  const dayTotals = Object.assign({}, ...(list.data?.pages.map((page) => page.dayTotals) ?? []));
  const grouped = isDateSort(sort);
  // Without date headings, every row needs its own date.
  const shownColumns: TransactionColumn[] =
    grouped || columns.includes("date") ? columns : TRANSACTION_COLUMNS.map((c) => c.id).filter((id) => id === "date" || columns.includes(id));
  const groups = grouped ? groupTransactionsByDate(rows, dayTotals) : [{ date: "", label: "", totalCents: 0, rows }];
  const noAccounts = accounts.data?.items.length === 0;
  const selectable = rows.filter((row) => row.transferId === null);
  const allSelected = selectable.length > 0 && selectable.every((row) => selected.has(row.id));
  const view = currentTransactionView(filters);
  const filtered = hasAnyFilter(filters);
  const defaultAccountId = filters.accountIds.length === 1 ? filters.accountIds[0] : undefined;

  const toggleRow = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.delete(id)) return next;
      if (next.size >= MAX_BULK) {
        toast.error(`Select up to ${MAX_BULK} transactions at a time`);
        return current;
      }
      next.add(id);
      return next;
    });
  const toggleAllRows = () => {
    if (allSelected) return setSelected(new Set());
    if (selectable.length > MAX_BULK) toast.message(`Selected the first ${MAX_BULK}: that is the most you can change at once`);
    setSelected(new Set(selectable.slice(0, MAX_BULK).map((row) => row.id)));
  };
  const changeFilters = (next: TransactionFilterState) => {
    setFilters(next);
    setSelected(new Set());
  };
  const setSearch = (search: string) => setFilters((current) => ({ ...current, search }));
  const editRow = (row: TransactionRow) =>
    row.transferId ? setTransferDialog({ open: true, transfer: row }) : setDialog({ open: true, transaction: row });
  const closeSearch = () => {
    setSearch("");
    setSearchOpen(false);
  };
  const exitSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const viewItems = TRANSACTION_VIEWS.map((v) => ({ value: v.id, label: v.label }));

  return (
    <>
      <PageHeader title="Transactions">
        <Button
          variant="outline"
          aria-label="Search"
          aria-pressed={searchOpen}
          className={cn(filters.search.trim() && "border-primary/60")}
          onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
        >
          <SearchIcon data-icon="inline-start" />
          <span className="hidden sm:inline">Search</span>
        </Button>
        <DateRangePopover
          value={{ from: filters.dateFrom, to: filters.dateTo }}
          onApply={(range) => changeFilters({ ...filters, dateFrom: range.from, dateTo: range.to })}
        />
        <FiltersPanel value={filters} onApply={changeFilters} />
        <Button onClick={() => setDialog({ open: true })} disabled={noAccounts}>
          <PlusIcon data-icon="inline-start" />
          Add
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="icon" aria-label="More ways to add" />}>
            <MoreHorizontalIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem disabled={noAccounts} onClick={() => setTransferDialog({ open: true })}>
              <ArrowRightLeftIcon />
              Add transfer
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push("/transactions/import")}>
              <UploadIcon />
              Import CSV
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      {noAccounts ? (
        <EmptyState text="Add an account first, then record your transactions here.">
          <Link href="/accounts" className={buttonVariants()}>
            Go to Accounts
          </Link>
        </EmptyState>
      ) : (
        <>
          {searchOpen && (
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                value={filters.search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => event.key === "Escape" && closeSearch()}
                placeholder="Search merchant or notes"
                aria-label="Search transactions"
                className="px-8"
              />
              <button
                type="button"
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                onClick={closeSearch}
              >
                <XIcon className="size-4" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <Select
              items={viewItems}
              value={view}
              onValueChange={(value) => value && changeFilters(applyTransactionView(filters, value as TransactionView))}
            >
              <SelectTrigger className="w-44 min-w-0 flex-1 sm:flex-none" aria-label="View">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {viewItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="ml-auto flex items-center gap-2">
              {selectMode ? (
                <>
                  <Button variant="outline" onClick={exitSelectMode}>
                    Cancel
                  </Button>
                  <Button disabled={selected.size === 0} onClick={() => setBulkPanel(true)}>
                    Edit {selected.size}
                  </Button>
                </>
              ) : (
                <Button variant="outline" aria-label="Edit multiple" onClick={() => setSelectMode(true)}>
                  <CheckIcon data-icon="inline-start" />
                  <span className="hidden sm:inline">Edit multiple</span>
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" aria-label="Sort" />}>
                  <ArrowUpDownIcon data-icon="inline-start" />
                  <span className="hidden sm:inline">Sort</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuRadioGroup value={sort} onValueChange={(value) => setSort(value as TransactionSort)}>
                    {TRANSACTION_SORTS.map((option) => (
                      <DropdownMenuRadioItem key={option.id} value={option.id} title={option.id.startsWith("amount") ? "By size: money in and out are compared by amount" : undefined}>
                        {option.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="outline" aria-label="Columns" />}>
                  <Columns3Icon data-icon="inline-start" />
                  <span className="hidden sm:inline">Columns</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {TRANSACTION_COLUMNS.map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column.id}
                      checked={columns.includes(column.id)}
                      onCheckedChange={() => toggleColumn(column.id)}
                    >
                      {column.label}
                    </DropdownMenuCheckboxItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={columnsAreDefault} onClick={resetColumns}>
                    Reset to default
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {selectMode && (
            <div className="flex min-h-9 flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-1.5">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-primary" checked={allSelected} onChange={toggleAllRows} />
                {selected.size > 0 ? `${selected.size} selected` : "Select all"}
              </label>
            </div>
          )}

          {list.isPending ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : list.isError ? (
            <p className="text-sm text-destructive">Couldn&apos;t load transactions. Try refreshing the page.</p>
          ) : rows.length === 0 ? (
            filtered ? (
              <EmptyState text="No transactions match these filters.">
                <Button variant="outline" onClick={() => changeFilters(EMPTY_TRANSACTION_FILTERS)}>
                  Clear filters
                </Button>
              </EmptyState>
            ) : (
              <EmptyState text="No transactions yet. Add your first one to see it here.">
                <Button onClick={() => setDialog({ open: true })}>Add transaction</Button>
              </EmptyState>
            )
          ) : (
            <Card>
              <CardContent className="p-0">
                {columns.length > 0 && (
                  <div
                    aria-hidden
                    className="hidden items-center gap-x-3 border-b px-4 py-2 text-xs font-medium text-muted-foreground sm:grid"
                    style={{ gridTemplateColumns: rowGridTemplate(shownColumns, selectMode) }}
                  >
                    {selectMode && <span />}
                    {shownColumns.map((id) => (
                      <span key={id} className={cn("truncate", id === "amount" && "text-right")}>
                        {TRANSACTION_COLUMNS.find((c) => c.id === id)!.label}
                      </span>
                    ))}
                    <span />
                    <span />
                  </div>
                )}
                {groups.map((group) => (
                  <section key={group.date || "all"} aria-label={group.label || undefined}>
                    {grouped && (
                      <div className="flex items-center justify-between gap-3 border-b bg-muted/50 px-4 py-2 text-sm font-medium text-muted-foreground">
                        <h2 className="font-medium">{group.label}</h2>
                        <span
                          className={cn("tabular-nums", group.totalCents > 0 && "text-emerald-600 dark:text-emerald-400")}
                          aria-label={`Net for ${formatDateString(group.date)}`}
                        >
                          {formatTransactionAmount(group.totalCents)}
                        </span>
                      </div>
                    )}
                    {group.rows.map((row) => (
                      <TransactionListRow
                        key={row.id}
                        row={row}
                        columns={shownColumns}
                        selectMode={selectMode}
                        selected={selected.has(row.id)}
                        onToggleSelected={() => toggleRow(row.id)}
                        onOpen={() => setPanelId(row.id)}
                        onCategory={(categoryId) => updateTransaction(row, { categoryId })}
                        onSplit={() => setSplitting(row)}
                        onDelete={() => setDeleting(row)}
                      />
                    ))}
                  </section>
                ))}
              </CardContent>
            </Card>
          )}

          {list.hasNextPage && (
            <Button
              variant="outline"
              className="self-center"
              onClick={() => list.fetchNextPage()}
              disabled={list.isFetchingNextPage}
            >
              {list.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          )}
        </>
      )}

      <TransactionDialog
        key={dialog.transaction?.id ?? "new"}
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        transaction={dialog.transaction}
        defaultAccountId={defaultAccountId}
      />
      <SplitDialog
        key={splitting?.id ?? "no-split"}
        open={splitting !== null}
        onOpenChange={(open) => !open && setSplitting(null)}
        transaction={splitting}
      />
      <TransferDialog
        key={transferDialog.transfer?.transferId ?? "new-transfer"}
        open={transferDialog.open}
        onOpenChange={(open) => setTransferDialog((current) => ({ ...current, open }))}
        transfer={transferDialog.transfer}
      />
      <TransactionDetailPanel
        row={panelRow}
        onClose={() => setPanelId(null)}
        onPrev={prevRow ? () => setPanelId(prevRow.id) : undefined}
        onNext={nextRow ? () => setPanelId(nextRow.id) : undefined}
        onEditFull={editRow}
        onSplit={setSplitting}
        onDelete={setDeleting}
        onViewMerchant={(merchant) => {
          setPanelId(null);
          changeFilters({ ...filters, merchants: [merchant] });
        }}
      />
      <BulkEditPanel
        open={bulkPanel}
        onOpenChange={setBulkPanel}
        rows={selectedRows}
        onSaved={() => {
          setBulkPanel(false);
          setSelected(new Set());
        }}
        onDelete={() => setBulkDeleting(true)}
      />
      <ConfirmDialog
        open={bulkDeleting}
        onOpenChange={setBulkDeleting}
        title={`Delete ${selected.size} transaction${selected.size === 1 ? "" : "s"}?`}
        description="Transfers in the selection are skipped (delete a transfer on its own). This can't be undone."
        pending={bulkRemove.isPending}
        onConfirm={() => bulkRemove.mutate({ ids: [...selected] })}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting?.transferId ? "Delete this transfer?" : "Delete this transaction?"}
        description={
          deleting
            ? deleting.transferId
              ? `${deleting.merchant} on ${formatDateString(deleting.date)}. Both sides of the transfer are removed. This can't be undone.`
              : `${deleting.merchant} on ${formatDateString(deleting.date)}.${deleting.splitCount > 0 ? ` Its ${deleting.splitCount} split parts are deleted with it.` : ""} This can't be undone.`
            : ""
        }
        pending={remove.isPending || removeTransfer.isPending}
        onConfirm={() => {
          if (!deleting) return;
          if (deleting.transferId) removeTransfer.mutate({ transferId: deleting.transferId });
          else remove.mutate({ id: deleting.id });
        }}
      />
    </>
  );
}

function EmptyState({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <ArrowLeftRightIcon className="size-6 text-muted-foreground" />
        </div>
        <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
        {children}
      </CardContent>
    </Card>
  );
}
