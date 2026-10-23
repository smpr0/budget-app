"use client";

import type { RouterOutputs } from "@budget/api";
import {
  FREQUENCY_LABELS,
  formatCentsForInput,
  parseAmountToCents,
  RECURRING_FREQUENCIES,
  type RecurringFrequency,
  type RecurringKind,
  toLocalDateString,
} from "@budget/core";
import { recurringInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

export type RecurringRow = RouterOutputs["recurring"]["list"][number];

/** What a new item starts with (a merchant picked in the search, or "Add recurring income"). */
export type RecurringDefaults = Partial<{ merchant: string; kind: RecurringKind; frequency: RecurringFrequency; amountCents: number; nextDate: string }>;

const NONE = "none";

const kindItems: { value: RecurringKind; label: string }[] = [
  { value: "expense", label: "Bill or subscription (money out)" },
  { value: "income", label: "Income (money in)" },
];
const frequencyItems = RECURRING_FREQUENCIES.map((value) => ({ value, label: FREQUENCY_LABELS[value] }));

/** Pass `item` to edit; omit it to add one by hand. The form mounts only while the dialog is open. */
export function RecurringDialog({
  open,
  onOpenChange,
  item,
  defaults,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item?: RecurringRow;
  defaults?: RecurringDefaults;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? "Edit recurring item" : "Add a recurring item"}</DialogTitle>
          <DialogDescription>
            {item ? "Change what is expected." : "A bill, subscription or paycheck that repeats, like a yearly renewal."}
          </DialogDescription>
        </DialogHeader>
        <RecurringForm item={item} defaults={defaults} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function RecurringForm({ item, defaults, onDone }: { item?: RecurringRow; defaults?: RecurringDefaults; onDone: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [kind, setKind] = useState<RecurringKind>(item?.kind ?? defaults?.kind ?? "expense");
  const [frequency, setFrequency] = useState<RecurringFrequency>(item?.frequency ?? defaults?.frequency ?? "monthly");
  const [variable, setVariable] = useState(item?.variable ?? false);
  const [nextDate] = useState(() => item?.nextDate ?? defaults?.nextDate ?? toLocalDateString(new Date()));
  const [accountId, setAccountId] = useState<string>(item?.accountId ?? NONE);
  const [categoryId, setCategoryId] = useState<string>(item?.categoryId ?? NONE);
  const accounts = useQuery(trpc.account.list.queryOptions());
  const categories = useQuery(trpc.category.list.queryOptions());
  const accountItems = [{ value: NONE, label: "No account" }, ...(accounts.data?.items ?? []).map((a) => ({ value: a.id, label: a.name }))];
  const categoryItems = [{ value: NONE, label: "No category" }, ...(categories.data ?? []).flatMap((g) => g.categories).map((c) => ({ value: c.id, label: c.name }))];
  const [error, setError] = useState<string | null>(null);

  const onSuccess = () => {
    refresh();
    toast.success(item ? "Updated" : "Added");
    onDone();
  };
  const create = useMutation(trpc.recurring.create.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const update = useMutation(trpc.recurring.update.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const pending = create.isPending || update.isPending;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);

    const cents = parseAmountToCents(String(form.get("amount") ?? ""));
    if (cents === null) {
      setError("Enter the amount as a number, like 15.49");
      return;
    }
    const parsed = recurringInput.safeParse({
      merchant: form.get("merchant"),
      kind,
      frequency,
      // Typed without a sign: the kind decides the direction.
      amountCents: Math.abs(cents),
      nextDate: form.get("nextDate"),
      accountId: accountId === NONE ? null : accountId,
      categoryId: categoryId === NONE ? null : categoryId,
      variable,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      return;
    }
    if (item) update.mutate({ id: item.id, ...parsed.data });
    else create.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="rec-merchant">Name</Label>
        <Input id="rec-merchant" name="merchant" defaultValue={item?.merchant ?? defaults?.merchant} placeholder="e.g. Netflix" required autoFocus />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="rec-kind">Type</Label>
        <Select items={kindItems} value={kind} onValueChange={(value) => value && setKind(value as RecurringKind)}>
          <SelectTrigger id="rec-kind" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {kindItems.map((entry) => (
              <SelectItem key={entry.value} value={entry.value}>
                {entry.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="rec-amount">Amount</Label>
          <Input
            id="rec-amount"
            name="amount"
            inputMode="decimal"
            defaultValue={item ? formatCentsForInput(Math.abs(item.expectedAmountCents)) : defaults?.amountCents ? formatCentsForInput(defaults.amountCents) : ""}
            placeholder="0.00"
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="rec-frequency">Repeats</Label>
          <Select items={frequencyItems} value={frequency} onValueChange={(value) => value && setFrequency(value as RecurringFrequency)}>
            <SelectTrigger id="rec-frequency" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {frequencyItems.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="rec-next">{item ? "Next one expected" : "Start date (first or next one)"}</Label>
        <Input id="rec-next" name="nextDate" type="date" defaultValue={nextDate} required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="rec-account">Payment account</Label>
          <Select items={accountItems} value={accountId} onValueChange={(value) => value && setAccountId(value)}>
            <SelectTrigger id="rec-account" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {accountItems.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="rec-category">Category</Label>
          <Select items={categoryItems} value={categoryId} onValueChange={(value) => value && setCategoryId(value)}>
            <SelectTrigger id="rec-category" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categoryItems.map((entry) => (
                <SelectItem key={entry.value} value={entry.value}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4" checked={variable} onChange={(event) => setVariable(event.target.checked)} />
        <span>
          The amount changes each time
          <span className="block text-xs text-muted-foreground">Like a utility bill: the expected amount is an average and price changes aren&apos;t flagged.</span>
        </span>
      </label>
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
          {pending ? "Saving…" : item ? "Save changes" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  );
}
