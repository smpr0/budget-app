"use client";

import { formatCents, formatCentsForInput, MAX_SPLITS, parseAmountToCents, splitRemainder, validateSplitAmounts } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import type { TransactionRow } from "./transaction-dialog";

const NO_CATEGORY = "none";

type Part = { key: number; categoryId: string; amount: string };

export function SplitDialog({
  open,
  onOpenChange,
  transaction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transaction: TransactionRow | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Split transaction</DialogTitle>
          <DialogDescription>
            {transaction
              ? `${transaction.merchant}, ${formatCents(Math.abs(transaction.amountCents))}. Divide it across categories; the parts must add up to the total.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {transaction && <SplitLoader transaction={transaction} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SplitLoader({ transaction, onDone }: { transaction: TransactionRow; onDone: () => void }) {
  const trpc = useTRPC();
  const splits = useQuery(trpc.transaction.getSplits.queryOptions({ id: transaction.id }));
  if (splits.isPending) return <Skeleton className="h-48" />;
  if (splits.isError) return <p className="text-sm text-destructive">Couldn&apos;t load this transaction&apos;s split. Close this and try again.</p>;
  return <SplitForm transaction={transaction} existing={splits.data} onDone={onDone} />;
}

function SplitForm({
  transaction,
  existing,
  onDone,
}: {
  transaction: TransactionRow;
  existing: { categoryId: string | null; amountCents: number }[];
  onDone: () => void;
}) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const categories = useQuery(trpc.category.list.queryOptions());

  const total = transaction.amountCents;
  const sign = total < 0 ? -1 : 1;
  const magnitude = Math.abs(total);

  const [nextKey, setNextKey] = useState(10);
  const [parts, setParts] = useState<Part[]>(() =>
    existing.length > 0
      ? existing.map((part, i) => ({ key: i, categoryId: part.categoryId ?? NO_CATEGORY, amount: formatCentsForInput(Math.abs(part.amountCents)) }))
      : [
          { key: 0, categoryId: transaction.categoryId ?? NO_CATEGORY, amount: formatCentsForInput(magnitude) },
          { key: 1, categoryId: NO_CATEGORY, amount: "" },
        ],
  );
  const [error, setError] = useState<string | null>(null);

  const done = () => {
    refresh();
    onDone();
  };
  const save = useMutation(
    trpc.transaction.setSplits.mutationOptions({
      onSuccess: ({ count }) => {
        toast.success(count === 0 ? "Split removed" : "Split saved");
        done();
      },
      onError: (e) => setError(e.message),
    }),
  );

  const amounts = parts.map((part) => (part.amount.trim() === "" ? 0 : parseAmountToCents(part.amount)));
  const hasBadAmount = amounts.some((amount) => amount === null);
  const signed = amounts.map((amount) => sign * Math.abs(amount ?? 0));
  const remainder = splitRemainder(total, signed);
  const problem = hasBadAmount ? "Enter amounts like 12.50" : validateSplitAmounts(total, signed);

  const update = (key: number, patch: Partial<Part>) => setParts((current) => current.map((part) => (part.key === key ? { ...part, ...patch } : part)));

  const categoryItems = [
    { value: NO_CATEGORY, label: "Uncategorized" },
    ...(categories.data ?? []).flatMap((group) => group.categories.map((c) => ({ value: c.id, label: c.name }))),
  ];

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (problem) return setError(problem);
    save.mutate({
      transactionId: transaction.id,
      parts: parts.map((part, i) => ({
        categoryId: part.categoryId === NO_CATEGORY ? null : part.categoryId,
        amountCents: signed[i]!,
        notes: null,
      })),
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {parts.map((part, index) => (
          <div key={part.key} className="flex items-center gap-2">
            <Select items={categoryItems} value={part.categoryId} onValueChange={(v) => v && update(part.key, { categoryId: v })}>
              <SelectTrigger className="min-w-0 flex-1" aria-label={`Category for part ${index + 1}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CATEGORY}>Uncategorized</SelectItem>
                {(categories.data ?? []).map((group) => (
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
            <Input
              className="w-28"
              inputMode="decimal"
              placeholder="0.00"
              aria-label={`Amount for part ${index + 1}`}
              value={part.amount}
              onChange={(e) => update(part.key, { amount: e.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove part ${index + 1}`}
              disabled={parts.length <= 2}
              onClick={() => setParts((current) => current.filter((p) => p.key !== part.key))}
            >
              <XIcon />
            </Button>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={parts.length >= MAX_SPLITS}
          onClick={() => {
            // A new part starts with whatever is still unassigned.
            const left = sign * remainder > 0 ? formatCentsForInput(Math.abs(remainder)) : "";
            setParts((current) => [...current, { key: nextKey, categoryId: NO_CATEGORY, amount: left }]);
            setNextKey((k) => k + 1);
          }}
        >
          <PlusIcon data-icon="inline-start" />
          Add part
        </Button>
        <p aria-live="polite" className={cn("text-sm", remainder === 0 && !hasBadAmount ? "text-green-600 dark:text-green-400" : "text-muted-foreground")}>
          {hasBadAmount
            ? "Check the amounts"
            : remainder === 0
              ? "All assigned"
              : sign * remainder > 0
                ? `${formatCents(Math.abs(remainder))} left to assign`
                : `${formatCents(Math.abs(remainder))} over`}
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter className="sm:justify-between">
        {existing.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            disabled={save.isPending}
            onClick={() => save.mutate({ transactionId: transaction.id, parts: [] })}
          >
            Remove split
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" disabled={save.isPending || problem !== null}>
            {save.isPending ? "Saving…" : "Save split"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
