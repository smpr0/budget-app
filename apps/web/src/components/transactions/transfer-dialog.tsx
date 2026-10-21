"use client";

import { formatCentsForInput, parseAmountToCents, toLocalDateString } from "@budget/core";
import { transferInput, transferUpdateInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import type { TransactionRow } from "./transaction-dialog";

/** Pass `transfer` (either leg) to edit amount, date and notes; omit it to create. */
export function TransferDialog({
  open,
  onOpenChange,
  transfer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transfer?: TransactionRow;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{transfer ? "Edit transfer" : "Add transfer"}</DialogTitle>
          <DialogDescription>
            {transfer
              ? `${transfer.merchant}. To change the accounts, delete this transfer and add a new one.`
              : "Move money between your accounts. It won't count as spending or income."}
          </DialogDescription>
        </DialogHeader>
        <TransferForm transfer={transfer} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function TransferForm({ transfer, onDone }: { transfer?: TransactionRow; onDone: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const accounts = useQuery(trpc.account.list.queryOptions());

  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [date] = useState(() => transfer?.date ?? toLocalDateString(new Date()));
  const [error, setError] = useState<string | null>(null);

  const onSuccess = () => {
    refresh();
    toast.success(transfer ? "Transfer updated" : "Transfer added");
    onDone();
  };
  const create = useMutation(trpc.transfer.create.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const update = useMutation(trpc.transfer.update.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const pending = create.isPending || update.isPending;

  if (accounts.isPending) return <Skeleton className="h-60" />;
  if (accounts.isError) return <p className="text-sm text-destructive">Couldn&apos;t load your accounts. Close this and try again.</p>;
  if (!transfer && accounts.data.items.length < 2) {
    return <p className="text-sm text-muted-foreground">You need at least two accounts to make a transfer.</p>;
  }

  const items = accounts.data.items.map((account) => ({ value: account.id, label: account.name }));
  const selectedFrom = fromId || items[0]!.value;
  const selectedTo = toId || items.find((item) => item.value !== selectedFrom)?.value || "";

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const cents = parseAmountToCents(String(form.get("amount") ?? ""));
    if (cents === null || cents <= 0) {
      setError("Enter an amount greater than zero, like 250.00");
      return;
    }

    if (transfer) {
      const parsed = transferUpdateInput.safeParse({
        transferId: transfer.transferId,
        date: form.get("date"),
        amountCents: cents,
        notes: form.get("notes"),
      });
      if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      update.mutate(parsed.data);
      return;
    }

    const parsed = transferInput.safeParse({
      fromAccountId: selectedFrom,
      toAccountId: selectedTo,
      date: form.get("date"),
      amountCents: cents,
      notes: form.get("notes"),
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
    create.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {!transfer && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AccountSelect id="transfer-from" label="From" items={items} value={selectedFrom} onChange={setFromId} />
          <AccountSelect id="transfer-to" label="To" items={items} value={selectedTo} onChange={setToId} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="transfer-amount">Amount</Label>
          <Input
            id="transfer-amount"
            name="amount"
            inputMode="decimal"
            placeholder="0.00"
            defaultValue={transfer ? formatCentsForInput(Math.abs(transfer.amountCents)) : ""}
            required
            autoFocus
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="transfer-date">Date</Label>
          <Input id="transfer-date" name="date" type="date" defaultValue={date} required />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="transfer-notes">Notes (optional)</Label>
        <Textarea id="transfer-notes" name="notes" rows={2} defaultValue={transfer?.notes ?? ""} />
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
          {pending ? "Saving…" : transfer ? "Save changes" : "Add transfer"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AccountSelect({
  id,
  label,
  items,
  value,
  onChange,
}: {
  id: string;
  label: string;
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Select items={items} value={value} onValueChange={(v) => v && onChange(v)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
