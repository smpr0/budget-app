"use client";

import { ACCOUNT_GROUPS, ACCOUNT_TYPE_LABELS } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { EyeIcon, EyeOffIcon, LandmarkIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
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
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import { AccountDialog, type AccountRow } from "./account-dialog";

export function AccountsView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const { data, isPending, isError } = useQuery(trpc.account.list.queryOptions());

  const [dialog, setDialog] = useState<{ open: boolean; account?: AccountRow }>({ open: false });
  const [deleting, setDeleting] = useState<AccountRow | null>(null);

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

  return (
    <>
      <PageHeader title="Accounts" description="Checking, savings, credit cards, loans and investments.">
        <Button onClick={() => setDialog({ open: true })}>
          <PlusIcon data-icon="inline-start" />
          Add account
        </Button>
      </PageHeader>

      {isPending ? (
        <AccountsSkeleton />
      ) : isError ? (
        <p className="text-sm text-destructive">Couldn&apos;t load your accounts. Try refreshing the page.</p>
      ) : data.items.length === 0 ? (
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryCard label="Assets" cents={data.summary.assetsCents} />
            <SummaryCard label="Liabilities" cents={data.summary.liabilitiesCents} />
            <SummaryCard label="Net worth" cents={data.summary.netWorthCents} />
          </div>
          <HiddenAccountsNote count={data.hiddenAccountCount} />

          {ACCOUNT_GROUPS.map((group) => {
            const rows = data.items.filter((account) => group.types.includes(account.type));
            if (rows.length === 0) return null;
            return (
              <Card key={group.label}>
                <CardHeader>
                  <CardTitle>{group.label}</CardTitle>
                  <CardDescription>
                    {rows.length} {rows.length === 1 ? "account" : "accounts"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col divide-y">
                  {rows.map((account) => (
                    <div key={account.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate font-medium">{account.name}</span>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Badge variant="secondary">{ACCOUNT_TYPE_LABELS[account.type]}</Badge>
                          {account.isPrivate && <Badge variant="outline">Private</Badge>}
                          {account.plaidItemId && <Badge variant="outline">Synced</Badge>}
                          {!account.isMine && account.ownerName && <span className="truncate">Owned by {account.ownerName}</span>}
                          {account.institution && <span className="truncate">{account.institution}</span>}
                        </div>
                      </div>
                      <Money cents={account.balanceCents} className="font-medium" />
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={<Button variant="ghost" size="icon" aria-label={`Actions for ${account.name}`} />}
                        >
                          <MoreHorizontalIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem onClick={() => setDialog({ open: true, account })}>
                            <PencilIcon />
                            Edit
                          </DropdownMenuItem>
                          {account.isMine && (
                            <DropdownMenuItem onClick={() => setPrivate.mutate({ id: account.id, isPrivate: !account.isPrivate })}>
                              {account.isPrivate ? <EyeIcon /> : <EyeOffIcon />}
                              {account.isPrivate ? "Share with household" : "Make private"}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(account)}>
                            <Trash2Icon />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ))}
                </CardContent>
              </Card>
            );
          })}
        </>
      )}

      <AccountDialog
        key={dialog.account?.id ?? "new"}
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        account={dialog.account}
      />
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

function SummaryCard({ label, cents }: { label: string; cents: number }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-xl">
          <Money cents={cents} />
        </CardTitle>
      </CardHeader>
    </Card>
  );
}

function AccountsSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
      <Skeleton className="h-40" />
    </div>
  );
}
