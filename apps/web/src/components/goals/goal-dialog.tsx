"use client";

import type { RouterOutputs } from "@budget/api";
import { FULL_SHARE_BPS, formatCents, formatCentsForInput, isLiability, parseAmountToCents } from "@budget/core";
import { goalInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

export type GoalRow = RouterOutputs["goal"]["list"][number];

/** Pass `goal` to edit; omit it to create. `otherGoals` are the other goals, to show how much of each account is free. */
export function GoalDialog({
  open,
  onOpenChange,
  goal,
  otherGoals,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: GoalRow;
  otherGoals: GoalRow[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "New savings goal"}</DialogTitle>
          <DialogDescription>
            {goal ? "Change the target, the date or which accounts count." : "Save toward something, like a house down payment or an emergency fund."}
          </DialogDescription>
        </DialogHeader>
        <GoalForm goal={goal} otherGoals={otherGoals} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function GoalForm({ goal, otherGoals, onDone }: { goal?: GoalRow; otherGoals: GoalRow[]; onDone: () => void }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const funds = useQuery(trpc.goal.funds.queryOptions());
  // The linked accounts as typed: account id to a percent (text), present when the account is ticked.
  const [shares, setShares] = useState<Record<string, string>>(() =>
    Object.fromEntries((goal?.links ?? []).map((link) => [link.accountId, String(link.shareBps / 100)])),
  );
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(goal?.name ?? "");

  const onSuccess = () => {
    refresh();
    toast.success(goal ? "Goal updated" : "Goal created");
    onDone();
  };
  const create = useMutation(trpc.goal.create.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const update = useMutation(trpc.goal.update.mutationOptions({ onSuccess, onError: (e) => setError(e.message) }));
  const pending = create.isPending || update.isPending;

  const assetAccounts = (accounts.data?.items ?? []).filter((account) => !isLiability(account.type));
  /** What other active goals have already taken of an account, in basis points. */
  const takenBps = (accountId: string) =>
    otherGoals
      .filter((other) => other.status === "active" && other.id !== goal?.id)
      .flatMap((other) => other.links)
      .filter((link) => link.accountId === accountId)
      .reduce((sum, link) => sum + link.shareBps, 0);

  function amountOrNull(text: string, label: string): number | null | undefined {
    if (text.trim() === "") return null;
    const cents = parseAmountToCents(text);
    if (cents === null) {
      setError(`Enter ${label} as a number, like 1500.00`);
      return undefined;
    }
    return cents;
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);

    const target = amountOrNull(String(form.get("target") ?? ""), "the target");
    const planned = amountOrNull(String(form.get("planned") ?? ""), "the monthly amount");
    const saved = amountOrNull(String(form.get("saved") ?? ""), "the saved amount");
    if (target === undefined || planned === undefined || saved === undefined) return;

    const links = Object.entries(shares).map(([accountId, percent]) => ({ accountId, shareBps: Math.round(Number(percent) * 100) }));
    if (links.some((link) => !Number.isFinite(link.shareBps) || link.shareBps < 1 || link.shareBps > FULL_SHARE_BPS)) {
      setError("Enter a share between 1% and 100% for each ticked account");
      return;
    }

    const date = String(form.get("date") ?? "");
    const parsed = goalInput.safeParse({
      name: form.get("name"),
      targetCents: target,
      targetDate: date === "" ? null : date,
      plannedMonthlyCents: planned,
      manualCents: saved ?? 0,
      links,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      return;
    }
    if (goal) update.mutate({ id: goal.id, ...parsed.data });
    else create.mutate(parsed.data);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {!goal && <div className="flex flex-col gap-2"><Label htmlFor="goal-template">Start with an idea</Label><select id="goal-template" className="h-10 rounded-md border bg-background px-2" defaultValue="" onChange={(event) => setName(event.target.value)}><option value="">Custom goal</option>{["Emergency fund", "Home down payment", "Car", "Vacation", "Wedding", "Education", "Retirement"].map((template) => <option key={template}>{template}</option>)}</select></div>}
      <div className="flex flex-col gap-2">
        <Label htmlFor="goal-name">Name</Label>
        <Input id="goal-name" name="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. House down payment" required autoFocus />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="goal-target">Target amount (optional)</Label>
          <Input id="goal-target" name="target" inputMode="decimal" defaultValue={goal?.targetCents != null ? formatCentsForInput(goal.targetCents) : ""} placeholder="No target" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="goal-date">Target date (optional)</Label>
          <Input id="goal-date" name="date" type="date" defaultValue={goal?.targetDate ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="goal-planned">Monthly amount (optional)</Label>
          <Input id="goal-planned" name="planned" inputMode="decimal" defaultValue={goal?.plannedMonthlyCents != null ? formatCentsForInput(goal.plannedMonthlyCents) : ""} placeholder="What's needed" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="goal-saved">Already saved (optional)</Label>
          <Input id="goal-saved" name="saved" inputMode="decimal" defaultValue={goal && goal.manualCents > 0 ? formatCentsForInput(goal.manualCents) : ""} placeholder="0.00" />
        </div>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">
        The monthly amount is what you plan to set aside; leave it empty to use what is needed to hit the date. It shows as a line in your budget.
      </p>

      <p className="text-xs text-muted-foreground">Create your goal, then assign a dollar amount from your accounts on the Goals page. Or choose percentage tracking below.</p>
      <details><summary className="cursor-pointer text-sm font-medium">Track a percentage of an account (optional)</summary>
      <fieldset className="mt-3 flex flex-col gap-2">
        <legend className="pb-1 text-sm font-medium">Accounts that count toward it</legend>
        {accounts.isPending ? (
          <p className="text-sm text-muted-foreground">Loading accounts…</p>
        ) : assetAccounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No savings or checking accounts yet. You can still track progress with the saved amount.</p>
        ) : (
          assetAccounts.map((account) => {
            const ticked = account.id in shares;
            const free = Math.max(0, FULL_SHARE_BPS - takenBps(account.id));
            const dollarAssigned = (funds.data?.find((row) => row.id === account.id)?.allocatedCents ?? 0) > 0;
            return (
              <div key={account.id} className="flex items-center gap-3 rounded-lg border p-2">
                <input
                  id={`goal-acc-${account.id}`}
                  type="checkbox"
                  className="size-4"
                  checked={ticked}
                  disabled={(free === 0 || dollarAssigned || funds.isPending) && !ticked}
                  onChange={(event) =>
                    setShares((current) => {
                      const next = { ...current };
                      if (event.target.checked) next[account.id] = String(free / 100);
                      else delete next[account.id];
                      return next;
                    })
                  }
                />
                <label htmlFor={`goal-acc-${account.id}`} className="flex min-w-0 flex-1 flex-col text-sm">
                  <span className="truncate font-medium">{account.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatCents(account.balanceCents)} · {dollarAssigned ? "uses dollar assignments" : free === 0 ? "fully used by other goals" : free < FULL_SHARE_BPS ? `${free / 100}% free` : "all free"}
                  </span>
                </label>
                {ticked && (
                  <div className="flex items-center gap-1">
                    <Input
                      aria-label={`Share of ${account.name}`}
                      className="w-16"
                      inputMode="decimal"
                      value={shares[account.id]}
                      onChange={(event) => setShares((current) => ({ ...current, [account.id]: event.target.value }))}
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </fieldset>
      </details>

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
          {pending ? "Saving…" : goal ? "Save changes" : "Create goal"}
        </Button>
      </DialogFooter>
    </form>
  );
}
