import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { JoinView } from "@/components/household/join-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Join a household" };

export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-48 max-w-lg" />}>
      <Join params={params} />
    </Suspense>
  );
}

async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <PageHeader title="Join a household" description="Share your accounts, budgets and goals with someone else." />
      <JoinView token={token} />
    </>
  );
}
