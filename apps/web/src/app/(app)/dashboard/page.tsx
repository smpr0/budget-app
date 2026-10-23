import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { DashboardView } from "@/components/dashboard/dashboard-view";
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
  const me = await api.user.me();
  // The widgets load their own data in the browser, so the page itself only needs the person's name.
  return <DashboardView firstName={me.name.split(" ")[0] ?? me.name} />;
}

function DashboardSkeleton() {
  return (
    <>
      <PageHeader title="Hi" description="Here's where your money stands." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </>
  );
}