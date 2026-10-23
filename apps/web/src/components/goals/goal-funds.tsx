"use client";

import { formatCents, parseAmountToCents } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/trpc/react";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useToday } from "@/lib/use-today";
import type { GoalRow } from "./goal-dialog";

export function GoalFunds({ goals }: { goals: GoalRow[] }) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const today = useToday();
  const funds = useQuery(trpc.goal.funds.queryOptions());
  const [goalId, setGoalId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const activity = useQuery(trpc.goal.activity.queryOptions({ id: goalId }, { enabled: Boolean(goalId) }));
  const allocation = useMutation(trpc.goal.allocate.mutationOptions({ onSuccess: () => { refresh(); setError(null); }, onError: (e) => setError(e.message) }));
  return <Card>
    <CardHeader><CardTitle>Assign your savings</CardTitle><p className="text-sm text-muted-foreground">Give money a purpose. Assignments track your plan; they do not move money at your bank.</p></CardHeader>
    <CardContent className="flex flex-col gap-4">
      {funds.isError && <p role="alert">Could not load accounts. <Button variant="link" onClick={() => funds.refetch()}>Retry</Button></p>}
      <details><summary className="cursor-pointer text-sm font-medium">{formatCents((funds.data ?? []).filter((account) => !account.percentageTracked).reduce((sum, account) => sum + Math.max(0, account.availableCents), 0))} available to assign · View accounts</summary><div className="mt-3 grid gap-2 sm:grid-cols-2">{funds.data?.map((account) => <div key={account.id} className="rounded-lg border p-3 text-sm"><p className="font-medium">{account.name}</p><p>{account.percentageTracked ? "Uses percentage tracking" : `${formatCents(account.availableCents)} available`}</p><p className="text-muted-foreground">{formatCents(account.allocatedCents)} assigned · {formatCents(account.balanceCents)} balance</p>{account.availableCents < 0 && <p className="text-destructive">Return {formatCents(-account.availableCents)} from goals to cover the shortfall.</p>}</div>)}</div></details>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const amount = parseAmountToCents(String(form.get("amount")));
        if (amount === null || amount <= 0) { setError("Enter an amount greater than zero."); return; }
        allocation.mutate({ goalId, accountId: String(form.get("account")), amountCents: form.get("action") === "return" ? -amount : amount, date: String(form.get("date")), note: String(form.get("note")) });
      }}>
        <div className="flex flex-col gap-1"><Label htmlFor="allocation-goal">Goal</Label><select id="allocation-goal" required className="h-10 rounded-md border bg-background px-2" value={goalId} onChange={(event) => setGoalId(event.target.value)}><option value="">Choose a goal</option>{goals.map((goal) => <option value={goal.id} key={goal.id}>{goal.name}{goal.status !== "active" ? ` (${goal.status})` : ""}</option>)}</select></div>
        <div className="flex flex-col gap-1"><Label htmlFor="allocation-account">Account</Label><select id="allocation-account" name="account" required className="h-10 rounded-md border bg-background px-2"><option value="">Choose an account</option>{funds.data?.filter((account) => !account.percentageTracked).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div>
        <div className="flex flex-col gap-1"><Label htmlFor="allocation-action">Action</Label><select id="allocation-action" name="action" className="h-10 rounded-md border bg-background px-2"><option value="assign">Assign to goal</option><option value="return">Return to available funds</option></select></div>
        <div className="flex flex-col gap-1"><Label htmlFor="allocation-amount">Amount</Label><Input id="allocation-amount" name="amount" inputMode="decimal" required placeholder="0.00" /></div>
        <div className="flex flex-col gap-1"><Label htmlFor="allocation-date">Date (today or earlier)</Label><Input key={today} id="allocation-date" name="date" type="date" defaultValue={today ?? ""} max={today ?? undefined} required /></div>
        <div className="flex flex-col gap-1"><Label htmlFor="allocation-note">Note (optional)</Label><Input id="allocation-note" name="note" maxLength={240} /></div>
        {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
        <Button type="submit" disabled={allocation.isPending || !goalId} className="justify-self-start">{allocation.isPending ? "Saving…" : "Save assignment"}</Button>
      </form>
      <p className="text-xs text-muted-foreground">Existing percentage-linked accounts keep their current behavior. Remove their percentage links before assigning dollars. Dollar assignments stay reserved when a goal is archived or completed; return them here when ready to reuse them.</p>
      {goalId && <section className="flex flex-col gap-2 border-t pt-3"><h3 className="font-medium">Assignment history</h3>{activity.isPending ? <p>Loading…</p> : activity.isError ? <p role="alert">Could not load activity.</p> : activity.data?.length === 0 ? <p className="text-sm text-muted-foreground">No dollar assignments yet.</p> : activity.data?.map((row) => <div key={row.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm"><div><p>{row.amountCents > 0 ? "Assigned" : "Returned"} · {row.accountName}</p><p className="text-muted-foreground">{row.date}{row.note ? ` · ${row.note}` : ""}</p></div><span>{formatCents(Math.abs(row.amountCents))}</span></div>)}</section>}
    </CardContent>
  </Card>;
}
