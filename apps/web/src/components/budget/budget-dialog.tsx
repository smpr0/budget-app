"use client";

import { formatCentsForInput, parseAmountToCents } from "@budget/core";
import { budgetSetInput } from "@budget/validators";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import { formatMonth } from "./month";

export type BudgetCategory = {
  categoryId: string;
  name: string;
  setThisMonth: boolean;
  progress: { budgetCents: number; rollover: boolean } | null;
};

export function BudgetDialog({
  open,
  onOpenChange,
  category,
  month,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: BudgetCategory | null;
  month: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{category ? `${category.name} budget` : "Budget"}</DialogTitle>
          <DialogDescription>
            Applies from {formatMonth(month)} onward, until you change it in a later month.
          </DialogDescription>
        </DialogHeader>
        {category && <BudgetForm category={category} month={month} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function BudgetForm({ category, month, onDone }: { category: BudgetCategory; month: string; onDone: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [rollover, setRollover] = useState(category.progress?.rollover ?? false);
  const [error, setError] = useState<string | null>(null);

  const onSuccess = (message: string) => () => {
    refresh();
    toast.success(message);
    onDone();
  };
  const set = useMutation(trpc.budget.set.mutationOptions({ onSuccess: onSuccess("Budget saved"), onError: (e) => setError(e.message) }));
  const clear = useMutation(
    trpc.budget.clear.mutationOptions({ onSuccess: onSuccess("Reverted to the earlier budget"), onError: (e) => setError(e.message) }),
  );
  const pending = set.isPending || clear.isPending;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const text = String(new FormData(event.currentTarget).get("amount") ?? "").trim();
    const cents = text === "" ? 0 : parseAmountToCents(text);
    if (cents === null || cents < 0) {
      setError("Enter an amount like 250 or 250.00");
      return;
    }
    const parsed = budgetSetInput.safeParse({ categoryId: category.categoryId, month, amountCents: cents, rollover });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
    set.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="budget-amount">Monthly budget</Label>
        <Input
          id="budget-amount"
          name="amount"
          inputMode="decimal"
          placeholder="0.00"
          defaultValue={category.progress ? formatCentsForInput(category.progress.budgetCents) : ""}
          autoFocus
        />
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4" checked={rollover} onChange={(e) => setRollover(e.target.checked)} />
        <span>
          Roll over
          <span className="block text-xs text-muted-foreground">Carry what&apos;s left (or overspent) into the next month.</span>
        </span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter className="sm:justify-between">
        {category.setThisMonth ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => clear.mutate({ categoryId: category.categoryId, month })}
          >
            Undo this month&apos;s change
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}
