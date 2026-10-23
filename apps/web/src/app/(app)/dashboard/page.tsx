import { addMonths, formatCents, formatDateString, formatMonthShort, monthOf, toUtcDateString } from "@budget/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { HiddenAccountsNote } from "@/components/hidden-accounts-note";
import { Money } from "@/components/money";
import { UpcomingBillsCard } from "@/components/recurring/upcoming-bills-card";
import { Delta } from "@/components/reports/delta";
import { NetWorthSparkline } from "@/components/reports/net-worth-chart";
import { SpendingBars } from "@/components/reports/spending-chart";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getApi } from "@/trpc/server";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const api = await getApi();
  // "This month" is the UTC month, matching the dashboard totals. Reading the clock is fine here: the request
  // headers were already awaited, so this component only ever renders per request.
  const month = monthOf(toUtcDateString(new Date()));
  const [me, summary, netWorth, spending] = await Promise.all([
    api.user.me(),
    api.dashboard.summary(),
    api.report.netWorth({ from: addMonths(month, -11), to: month }),
    api.report.spendingByCategory({ from: month, to: month }),
  ]);

  const firstPoint = netWorth.points[0];
  const stats = [
    { label: "Spent this month", cents: summary.spentCents },
    { label: "Income this month", cents: summary.incomeCents },
    { label: "Cash flow this month", cents: summary.cashFlowCents },
  ];

  return (
    <>
      <PageHeader title={`Hi, ${me.name.split(" ")[0]}`} description="Here's where your money stands." />
      <HiddenAccountsNote count={summary.hiddenAccountCount} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
        <Card size="sm" className="col-span-2 sm:col-span-3 lg:col-span-1">
          <CardHeader>
            <CardDescription>Net worth</CardDescription>
            <CardTitle className="text-xl sm:text-2xl">
              <Money cents={summary.netWorthCents} />
            </CardTitle>
            {firstPoint && summary.accountCount > 0 && (
              <Delta cents={summary.netWorthCents - firstPoint.netWorthCents} since={`end of ${formatMonthShort(firstPoint.month)}`} />
            )}
          </CardHeader>
          {summary.accountCount > 0 && (
            <CardContent>
              <NetWorthSparkline points={netWorth.points} />
            </CardContent>
          )}
        </Card>
        {stats.map((stat, i) => (
          // The last tile spans the row on phones so three tiles never leave an orphan.
          <Card key={stat.label} size="sm" className={i === stats.length - 1 ? "col-span-2 sm:col-span-1" : undefined}>
            <CardHeader>
              <CardDescription>{stat.label}</CardDescription>
              <CardTitle className="text-xl sm:text-2xl">
                <Money cents={stat.cents} />
              </CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>

      {summary.accountCount === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Get started</CardTitle>
            <CardDescription>Add your first account to start tracking balances and spending.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/accounts" className={buttonVariants()}>
              Add an account
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Top spending this month</CardTitle>
              <CardDescription>
                {formatCents(spending.totalSpentCents)} spent.{" "}
                <Link href="/reports" className="underline-offset-4 hover:underline">
                  All reports
                </Link>
              </CardDescription>
            </CardHeader>
            <CardContent>
              <SpendingBars items={spending.items.slice(0, 5)} totalCents={spending.totalSpentCents} maxItems={5} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Recent transactions</CardTitle>
              <CardDescription>
                <Link href="/transactions" className="underline-offset-4 hover:underline">
                  View all
                </Link>
              </CardDescription>
            </CardHeader>
            <CardContent>
              {summary.recent.length === 0 ? (
                <p className="text-sm text-muted-foreground">No transactions yet.</p>
              ) : (
                <div className="flex flex-col divide-y">
                  {summary.recent.map((transaction) => (
                    <div key={transaction.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate font-medium">{transaction.merchant}</span>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>{formatDateString(transaction.date)}</span>
                          {transaction.categoryName && <Badge variant="secondary">{transaction.categoryName}</Badge>}
                        </div>
                      </div>
                      <Money cents={transaction.amountCents} signed className="font-medium" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
          <UpcomingBillsCard className="lg:col-span-2" />
        </div>
      )}
    </>
  );
}

function DashboardSkeleton() {
  return (
    <>
      <Skeleton className="h-12 w-56" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-48" />
    </>
  );
}
