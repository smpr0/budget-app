"use client";

import { formatDateString } from "@budget/core";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeftRightIcon, ArrowRightLeftIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, SplitIcon, Trash2Icon, UploadIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell/page-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import { TransactionDialog, type TransactionRow } from "./transaction-dialog";
import { SplitDialog } from "./split-dialog";
import { TransferDialog } from "./transfer-dialog";
import {
  EMPTY_FILTERS,
  hasActiveFilters,
  toListInput,
  TransactionFiltersBar,
  useDebounced,
  type TransactionFilters,
} from "./transaction-filters";

const NO_CATEGORY = "none";

export function TransactionsView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [filters, setFilters] = useState<TransactionFilters>(EMPTY_FILTERS);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const debouncedFilters = useDebounced(filters);
  const listInput = toListInput(debouncedFilters);
  const [dialog, setDialog] = useState<{ open: boolean; transaction?: TransactionRow }>({ open: false });
  const [deleting, setDeleting] = useState<TransactionRow | null>(null);
  const [splitting, setSplitting] = useState<TransactionRow | null>(null);
  const [transferDialog, setTransferDialog] = useState<{ open: boolean; transfer?: TransactionRow }>({ open: false });

  const accounts = useQuery(trpc.account.list.queryOptions());
  const categories = useQuery(trpc.category.list.queryOptions());
  const list = useInfiniteQuery(
    trpc.transaction.list.infiniteQueryOptions(
      listInput,
      { getNextPageParam: (lastPage) => lastPage.nextCursor },
    ),
  );

  const removeTransfer = useMutation(
    trpc.transfer.delete.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Transfer deleted");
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
        setDeleting(null);
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  const bulkCategory = useMutation(
    trpc.transaction.bulkSetCategory.mutationOptions({
      onSuccess: ({ count }) => {
        refresh();
        toast.success(`Updated ${count} transaction${count === 1 ? "" : "s"}`);
        setSelected(new Set());
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  const bulkRemove = useMutation(
    trpc.transaction.bulkDelete.mutationOptions({
      onSuccess: ({ count }) => {
        refresh();
        toast.success(`Deleted ${count} transaction${count === 1 ? "" : "s"}`);
        setSelected(new Set());
        setBulkDeleting(false);
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  const categoryItems = [
    { value: NO_CATEGORY, label: "Uncategorized" },
    ...(categories.data ?? []).flatMap((group) => group.categories.map((c) => ({ value: c.id, label: c.name }))),
  ];
  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
  const noAccounts = accounts.data?.items.length === 0;
  const selectable = rows.filter((row) => row.transferId === null);
  const allSelected = selectable.length > 0 && selectable.every((row) => selected.has(row.id));
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const changeFilters = (next: TransactionFilters) => {
    setFilters(next);
    setSelected(new Set());
  };

  return (
    <>
      <PageHeader title="Transactions" description="Every dollar in and out.">
        <Link href="/transactions/import" className={buttonVariants({ variant: "outline" })}>
          <UploadIcon data-icon="inline-start" />
          Import CSV
        </Link>
        <Button variant="outline" onClick={() => setTransferDialog({ open: true })} disabled={noAccounts}>
          <ArrowRightLeftIcon data-icon="inline-start" />
          Add transfer
        </Button>
        <Button onClick={() => setDialog({ open: true })} disabled={noAccounts}>
          <PlusIcon data-icon="inline-start" />
          Add transaction
        </Button>
      </PageHeader>

      {noAccounts ? (
        <EmptyState text="Add an account first, then record your transactions here.">
          <Link href="/accounts" className={buttonVariants()}>
            Go to Accounts
          </Link>
        </EmptyState>
      ) : (
        <>
          <TransactionFiltersBar filters={filters} onChange={changeFilters} />

          {list.isPending ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : list.isError ? (
            <p className="text-sm text-destructive">Couldn&apos;t load transactions. Try refreshing the page.</p>
          ) : rows.length === 0 ? (
            hasActiveFilters(filters) ? (
              <EmptyState text="No transactions match these filters.">
                <Button variant="outline" onClick={() => changeFilters(EMPTY_FILTERS)}>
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
              <CardContent className="flex flex-col divide-y">
                <div className="flex min-h-9 flex-wrap items-center gap-2 pb-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={allSelected}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((r) => r.id)))}
                    />
                    {selected.size > 0 ? `${selected.size} selected` : "Select all"}
                  </label>
                  {selected.size > 0 && (
                    <div className="ml-auto flex items-center gap-2">
                      <Select
                        items={categoryItems}
                        value={null}
                        onValueChange={(value) =>
                          value &&
                          bulkCategory.mutate({
                            ids: [...selected],
                            categoryId: value === NO_CATEGORY ? null : value,
                          })
                        }
                      >
                        <SelectTrigger className="w-44" aria-label="Set category for selected" disabled={bulkCategory.isPending}>
                          <SelectValue placeholder="Set category…" />
                        </SelectTrigger>
                        <SelectContent>
                          {categoryItems.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button variant="destructive" size="sm" onClick={() => setBulkDeleting(true)}>
                        <Trash2Icon data-icon="inline-start" />
                        Delete
                      </Button>
                    </div>
                  )}
                </div>
                {rows.map((transaction) => (
                  <div key={transaction.id} className="flex items-center gap-3 py-3 last:pb-0">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0"
                      aria-label={`Select ${transaction.merchant}`}
                      checked={selected.has(transaction.id)}
                      disabled={transaction.transferId !== null}
                      onChange={() => toggle(transaction.id)}
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate font-medium">{transaction.merchant}</span>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>{formatDateString(transaction.date)}</span>
                        <span aria-hidden>·</span>
                        <span className="truncate">{transaction.accountName}</span>
                        {transaction.transferId ? (
                          <Badge variant="outline">Transfer</Badge>
                        ) : transaction.splitCount > 0 ? (
                          <Badge variant="outline">Split · {transaction.splitCount}</Badge>
                        ) : (
                          transaction.categoryName && <Badge variant="secondary">{transaction.categoryName}</Badge>
                        )}
                      </div>
                    </div>
                    <Money cents={transaction.amountCents} signed className="font-medium" />
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon" aria-label={`Actions for ${transaction.merchant}`} />}
                      >
                        <MoreHorizontalIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem
                          onClick={() =>
                            transaction.transferId
                              ? setTransferDialog({ open: true, transfer: transaction })
                              : setDialog({ open: true, transaction })
                          }
                        >
                          <PencilIcon />
                          Edit
                        </DropdownMenuItem>
                        {!transaction.transferId && (
                          <DropdownMenuItem onClick={() => setSplitting(transaction)}>
                            <SplitIcon />
                            {transaction.splitCount > 0 ? "Edit split" : "Split"}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem variant="destructive" onClick={() => setDeleting(transaction)}>
                          <Trash2Icon />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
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
        defaultAccountId={listInput.accountId}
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
      <ConfirmDialog
        open={bulkDeleting}
        onOpenChange={setBulkDeleting}
        title={`Delete ${selected.size} transaction${selected.size === 1 ? "" : "s"}?`}
        description="This can't be undone."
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
              : `${deleting.merchant} on ${formatDateString(deleting.date)}. This can't be undone.`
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
