"use client";
import { debtPayoff, formatCents, parseAmountToCents, type DebtStrategy } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/trpc/react";
import { useRefreshData } from "@/lib/use-refresh-data";

export function DebtView() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const debts = useQuery(trpc.goal.debts.queryOptions());
  const [strategy, setStrategy] = useState<DebtStrategy>("planned");
  const [extra, setExtra] = useState("");
  const [once, setOnce] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation(trpc.goal.saveDebt.mutationOptions({ onSuccess: () => { refresh(); setError(null); }, onError: (e) => setError(e.message) }));
  const included = (debts.data ?? []).filter((debt) => debt.included && debt.paymentCents > 0);
  let result: ReturnType<typeof debtPayoff> | null = null;
  try { result = debtPayoff(included, strategy, Math.max(0, parseAmountToCents(extra) ?? 0), Math.max(0, parseAmountToCents(once) ?? 0)); } catch { /* Large unsupported projections are explained below. */ }
  return <div className="flex flex-col gap-4">
    <Card><CardHeader><CardTitle>Plan your debt payoff</CardTitle><p className="text-sm text-muted-foreground">Compare payment strategies using your current liability balances. Estimates assume no new charges and monthly interest.</p></CardHeader><CardContent className="flex flex-col gap-3">
      <Label htmlFor="debt-strategy">Payment strategy</Label><select id="debt-strategy" className="h-10 rounded-md border bg-background px-2" value={strategy} onChange={(e) => setStrategy(e.target.value as DebtStrategy)}><option value="planned">Planned payments</option><option value="avalanche">Avalanche · highest interest first</option><option value="snowball">Snowball · smallest balance first</option></select>
      {strategy !== "planned" && <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="debt-extra">Extra each month</Label><Input id="debt-extra" inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} /></div><div><Label htmlFor="debt-once">Extra first payment</Label><Input id="debt-once" inputMode="decimal" value={once} onChange={(e) => setOnce(e.target.value)} /></div></div>}
      {included.length > 0 && <p className="text-sm">{result ? result.months === null ? "No payoff within 100 years at these payments. Increase the payment to cover interest and principal." : `Estimated payoff in ${result.months} months · ${formatCents(result.interestCents)} total interest` : "These amounts exceed the supported projection range."}</p>}
      <p className="text-xs text-muted-foreground">Scenario changes do not change your budget or send payments. Accounts without a monthly payment are excluded from this estimate. Enter principal and interest only, excluding tax, insurance and escrow.</p>
    </CardContent></Card>
    {debts.isPending ? <p>Loading debts…</p> : debts.isError ? <p role="alert">Could not load debts. <Button onClick={() => debts.refetch()}>Retry</Button></p> : debts.data?.length === 0 ? <p>No outstanding liability accounts. Add a credit card or loan on Accounts to start planning.</p> : debts.data?.map((debt) => <Card key={debt.id}><CardHeader><CardTitle>{debt.name}</CardTitle><p>{formatCents(debt.principalCents)} owed</p></CardHeader><CardContent>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
        event.preventDefault(); const data = new FormData(event.currentTarget);
        const paymentCents = parseAmountToCents(String(data.get("payment")));
        const apr = String(data.get("apr"));
        if (!/^\d+(\.\d{1,2})?$/.test(apr) || paymentCents === null || paymentCents < 0) { setError("Enter a valid APR and monthly payment."); return; }
        save.mutate({ accountId: debt.id, aprBps: Math.round(Number(apr) * 100), paymentCents, included: data.get("included") === "on" });
      }}>
        <div><Label htmlFor={`apr-${debt.id}`}>APR (%)</Label><Input id={`apr-${debt.id}`} name="apr" inputMode="decimal" defaultValue={debt.aprBps / 100} required /></div>
        <div><Label htmlFor={`payment-${debt.id}`}>Monthly payment</Label><Input id={`payment-${debt.id}`} name="payment" inputMode="decimal" defaultValue={(debt.paymentCents / 100).toFixed(2)} required /></div>
        <label className="flex items-center gap-2 text-sm"><input name="included" type="checkbox" defaultChecked={debt.included} /> Include in payoff estimate</label><Button type="submit" disabled={save.isPending}>Save payment details</Button>
      </form>
    </CardContent></Card>)}
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {result && included.length > 0 && <Card><CardHeader><CardTitle>Payoff by account</CardTitle></CardHeader><CardContent><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Account</th><th>Months</th><th>Interest</th></tr></thead><tbody>{result.accounts.map((row) => <tr key={row.id}><td className="py-2">{included.find((debt) => debt.id === row.id)?.name}</td><td>{row.paidOffMonth ?? "Beyond estimate"}</td><td>{formatCents(row.interestCents)}</td></tr>)}</tbody></table></div></CardContent></Card>}
  </div>;
}
