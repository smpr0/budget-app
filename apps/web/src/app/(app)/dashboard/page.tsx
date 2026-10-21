import { formatDateString } from "@budget/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { Money } from "@/components/money";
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
  const [me, summary] = await Promise.all([api.user.me(), api.dashboard.summary()]);

  const stats = [
    { label: "Net worth", cents: summary.netWorthCents },
    { label: "Spent this month", cents: summary.spentCents },
    { label: "Income this month", cents: summary.incomeCents },
    { label: "Cash flow this month", cents: summary.cashFlowCents },
  ];

  return (
    <>
      <PageHeader title={`Hi, ${me.name.split(" ")[0]}`} description="Here's where your money stands." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {stats.map((stat) => (
          <Card key={stat.label} size="sm">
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
