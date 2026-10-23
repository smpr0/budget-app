"use client";

import type { RouterOutputs } from "@budget/api";
import { formatCentsForInput, formatDateString, parseAmountToCents, toLocalDateString } from "@budget/core";
import { transactionInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

export type TransactionRow = RouterOutputs["transaction"]["list"]["items"][number];

const NO_CATEGORY = "none";

/** Pass `transaction` to edit; omit it to create. The form mounts only while the dialog is open. */
export function TransactionDialog({
  open,
  onOpenChange,
  transaction,
  defaultAccountId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transaction?: TransactionRow;
  defaultAccountId?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{transaction ? "Edit transaction" : "Add transaction"}</DialogTitle>
          <DialogDescription>
            {transaction ? "Update this transaction." : "Record money you spent or received."}
          </DialogDescription>
        </DialogHeader>
        {transaction?.editedByName && (
          <p className="text-xs text-muted-foreground">
            Last edited by {transaction.editedByName} on {formatDateString(toLocalDateString(new Date(transaction.updatedAt)))}
          </p>
        )}
        <TransactionForm
          transaction={transaction}
          defaultAccountId={defaultAccountId}
          onDone={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function TransactionForm({
  transaction,
  defaultAccountId,
  onDone,
}: {
  transaction?: TransactionRow;
  defaultAccountId?: string;
  onDone: () => void;
}) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const categories = useQuery(trpc.category.list.queryOptions());

  const [kind, setKind] = useState<"expense" | "income">(
    transaction && transaction.amountCents > 0 ? "income" : "expense",
  );
  const [accountId, setAccountId] = useState(transaction?.accountId ?? defaultAccountId ?? "");
  const [categoryId, setCategoryId] = useState(transaction?.categoryId ?? NO_CATEGORY);
  const [date] = useState(() => transaction?.date ?? toLocalDateString(new Date()));
  const [error, setError] = useState<string | null>(null);

  const onSuccess = () => {
    refresh();
    toast.success(transaction ? "Transaction updated" : "Transaction added");
    onDone();
  };
  const create = useMutation(trpc.transaction.create.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const update = useMutation(trpc.transaction.update.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const pending = create.isPending || update.isPending;

  if (accounts.isPending || categories.isPending) return <Skeleton className="h-72" />;

  if (accounts.isError || categories.isError) {
    return <p className="text-sm text-destructive">Couldn&apos;t load your accounts and categories. Close this and try again.</p>;
  }

  if (accounts.data.items.length === 0) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">You need an account before you can add transactions.</p>
        <Link href="/accounts" className={buttonVariants()} onClick={onDone}>
          Go to Accounts
        </Link>
      </div>
    );
  }

  const accountItems = accounts.data.items.map((account) => ({ value: account.id, label: account.name }));
  const categoryItems = [
    { value: NO_CATEGORY, label: "Uncategorized" },
    ...categories.data.flatMap((group) => group.categories.map((category) => ({ value: category.id, label: category.name }))),
  ];
  // Fall back to the first account when none is chosen yet.
  const selectedAccountId = accountId || accountItems[0]!.value;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);

    const cents = parseAmountToCents(String(form.get("amount") ?? ""));
    if (cents === null || cents === 0) {
      setError("Enter an amount greater than zero, like 12.50");
      return;
    }

    const parsed = transactionInput.safeParse({
      accountId: selectedAccountId,
      categoryId: categoryId === NO_CATEGORY ? null : categoryId,
      date: form.get("date"),
      amountCents: kind === "expense" ? -Math.abs(cents) : Math.abs(cents),
      merchant: form.get("merchant"),
      notes: form.get("notes"),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      return;
    }

    if (transaction) update.mutate({ id: transaction.id, ...parsed.data });
    else create.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div role="group" aria-label="Transaction type" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(["expense", "income"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
            className={cn(
              "h-8 rounded-md text-sm font-medium capitalize transition-colors",
              kind === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {value}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="tx-amount">Amount</Label>
          <Input
            id="tx-amount"
            name="amount"
            inputMode="decimal"
            placeholder="0.00"
            defaultValue={transaction ? formatCentsForInput(Math.abs(transaction.amountCents)) : ""}
            required
            autoFocus
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="tx-date">Date</Label>
          <Input id="tx-date" name="date" type="date" defaultValue={date} required />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="tx-merchant">Merchant or description</Label>
        <Input id="tx-merchant" name="merchant" defaultValue={transaction?.merchant} placeholder="e.g. Trader Joe's" required />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="tx-account">Account</Label>
        <Select items={accountItems} value={selectedAccountId} onValueChange={(value) => value && setAccountId(value)}>
          <SelectTrigger id="tx-account" className="w-full">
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
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="tx-category">Category</Label>
        <Select items={categoryItems} value={categoryId} onValueChange={(value) => value && setCategoryId(value)}>
          <SelectTrigger id="tx-category" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CATEGORY}>Uncategorized</SelectItem>
            {categories.data.map((group) => (
              <SelectGroup key={group.id}>
                <SelectLabel>{group.name}</SelectLabel>
                {group.categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="tx-notes">Notes (optional)</Label>
        <Textarea id="tx-notes" name="notes" rows={2} defaultValue={transaction?.notes ?? ""} />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : transaction ? "Save changes" : "Add transaction"}
        </Button>
      </DialogFooter>
    </form>
  );
}
