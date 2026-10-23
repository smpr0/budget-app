"use client";
import { forecastCash, forecastStartingBalances, formatCents, parseAmountToCents } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/trpc/react";

export function ForecastView() {
  const trpc = useTRPC();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const [income, setIncome] = useState(""); const [expenses, setExpenses] = useState("");
  const [years, setYears] = useState("10"); const [rate, setRate] = useState("0");
  const items = accounts.data?.items ?? [];
  const { cashCents, otherAssetsCents, liabilitiesCents } = forecastStartingBalances(items);
  const monthlyIncomeCents = parseAmountToCents(income); const monthlyExpensesCents = parseAmountToCents(expenses);
  let rows: ReturnType<typeof forecastCash> = [];
  let error = "";
  if (income && expenses) { try {
    if (monthlyIncomeCents === null || monthlyExpensesCents === null || monthlyIncomeCents < 0 || monthlyExpensesCents < 0) throw new Error("Enter nonnegative income and expenses.");
    rows = forecastCash({ cashCents, otherAssetsCents, liabilitiesCents, monthlyIncomeCents, monthlyExpensesCents, annualGrowthBps: Number(rate) * 100, months: Number(years) * 12 });
  } catch { error = "Check amounts, whole years (1–50) and cash growth (0–20%)."; } }
  return <><PageHeader title="Forecasting" description="Explore how your cash flow could change your financial position." />
    <Card><CardHeader><CardTitle>Cash-flow scenario</CardTitle></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
      <div><Label htmlFor="forecast-income">Monthly take-home income</Label><Input id="forecast-income" inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="5000.00" /></div>
      <div><Label htmlFor="forecast-expenses">Monthly expenses, including debt payments</Label><Input id="forecast-expenses" inputMode="decimal" value={expenses} onChange={(e) => setExpenses(e.target.value)} placeholder="3000.00" /></div>
      <div><Label htmlFor="forecast-years">Years ahead (1–50)</Label><Input id="forecast-years" type="number" min={1} max={50} value={years} onChange={(e) => setYears(e.target.value)} /></div>
      <div><Label htmlFor="forecast-rate">Annual cash interest assumption (%)</Label><Input id="forecast-rate" type="number" min={0} max={20} value={rate} onChange={(e) => setRate(e.target.value)} /></div>
      <p className="text-sm text-muted-foreground sm:col-span-2">This is a nominal cash-flow estimate, starting from your visible account balances. Investment/property values and liabilities stay fixed; debt payoff, inflation, taxes and life events are not modeled. A negative cash result is an uncovered funding gap, not an actual overdraft. Assumptions are temporary and do not change your accounts.</p>
    </CardContent></Card>
    {accounts.isPending ? <p>Loading starting balances…</p> : accounts.isError ? <p role="alert">Could not load accounts.</p> : <Card><CardHeader><CardTitle>Projection</CardTitle></CardHeader><CardContent>
      <p className="mb-3">Starting cash: {formatCents(cashCents)} · Other assets: {formatCents(otherAssetsCents)} · Liabilities: {formatCents(liabilitiesCents)}</p>
      {error ? <p role="alert">{error}</p> : rows.length === 0 ? <p>Enter income and expenses to explore your scenario.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Years ahead</th><th>Projected cash</th><th>Modeled net position</th><th>Funding gap</th></tr></thead><tbody>{rows.filter((row) => row.month % 12 === 0).map((row) => <tr key={row.month}><td className="py-3">{row.month / 12}</td><td>{formatCents(row.cashCents)}</td><td>{formatCents(row.netWorthCents)}</td><td>{formatCents(row.shortfallCents)}</td></tr>)}</tbody></table></div>}
    </CardContent></Card>}
  </>;
}
