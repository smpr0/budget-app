"use client";

import { formatDateString } from "@budget/core";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeftRightIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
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

const ALL_ACCOUNTS = "all";

export function TransactionsView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [accountFilter, setAccountFilter] = useState(ALL_ACCOUNTS);
  const [dialog, setDialog] = useState<{ open: boolean; transaction?: TransactionRow }>({ open: false });
  const [deleting, setDeleting] = useState<TransactionRow | null>(null);

  const accounts = useQuery(trpc.account.list.queryOptions());
  const list = useInfiniteQuery(
    trpc.transaction.list.infiniteQueryOptions(
      { accountId: accountFilter === ALL_ACCOUNTS ? undefined : accountFilter },
      { getNextPageParam: (lastPage) => lastPage.nextCursor },
    ),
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

  const accountItems = [
    { value: ALL_ACCOUNTS, label: "All accounts" },
    ...(accounts.data?.items ?? []).map((account) => ({ value: account.id, label: account.name })),
  ];
  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
  const noAccounts = accounts.data?.items.length === 0;

  return (
    <>
      <PageHeader title="Transactions" description="Every dollar in and out.">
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
          {accountItems.length > 2 && (
            <Select
              items={accountItems}
              value={accountFilter}
              onValueChange={(value) => value && setAccountFilter(value)}
            >
              <SelectTrigger className="w-full sm:w-56" aria-label="Filter by account">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {accountItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {list.isPending ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : list.isError ? (
            <p className="text-sm text-destructive">Couldn&apos;t load transactions. Try refreshing the page.</p>
          ) : rows.length === 0 ? (
            <EmptyState text="No transactions yet. Add your first one to see it here.">
              <Button onClick={() => setDialog({ open: true })}>Add transaction</Button>
            </EmptyState>
          ) : (
            <Card>
              <CardContent className="flex flex-col divide-y">
                {rows.map((transaction) => (
                  <div key={transaction.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate font-medium">{transaction.merchant}</span>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>{formatDateString(transaction.date)}</span>
                        <span aria-hidden>·</span>
                        <span className="truncate">{transaction.accountName}</span>
                        {transaction.categoryName && <Badge variant="secondary">{transaction.categoryName}</Badge>}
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
                        <DropdownMenuItem onClick={() => setDialog({ open: true, transaction })}>
                          <PencilIcon />
                          Edit
                        </DropdownMenuItem>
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
        defaultAccountId={accountFilter === ALL_ACCOUNTS ? undefined : accountFilter}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this transaction?"
        description={deleting ? `${deleting.merchant} on ${formatDateString(deleting.date)}. This can't be undone.` : ""}
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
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
