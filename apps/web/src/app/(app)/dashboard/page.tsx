import { formatCents } from "@budget/core";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getApi } from "@/trpc/server";

export const metadata: Metadata = { title: "Dashboard" };

const stats = [
  { label: "Net worth", cents: 0 },
  { label: "Spent this month", cents: 0 },
  { label: "Income this month", cents: 0 },
  { label: "Budget remaining", cents: 0 },
];

async function Greeting() {
  const api = await getApi();
  const me = await api.user.me();
  const firstName = me.name.split(" ")[0];
  return <PageHeader title={`Hi, ${firstName}`} description="Here's where your money stands." />;
}

export default function DashboardPage() {
  return (
    <>
      <Suspense fallback={<Skeleton className="h-12 w-56" />}>
        <Greeting />
      </Suspense>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {stats.map((stat) => (
          <Card key={stat.label} size="sm">
            <CardHeader>
              <CardDescription>{stat.label}</CardDescription>
              <CardTitle className="text-xl tabular-nums sm:text-2xl">{formatCents(stat.cents)}</CardTitle>
            </CardHeader>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Get started</CardTitle>
          <CardDescription>
            Add your first account to start tracking balances and spending. Accounts arrive in Phase 2.
          </CardDescription>
        </CardHeader>
      </Card>
    </>
  );
}
