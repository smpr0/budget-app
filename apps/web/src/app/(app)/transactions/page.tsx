import type { Metadata } from "next";
import { Suspense } from "react";

import { TransactionsView } from "@/components/transactions/transactions-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage({ searchParams }: { searchParams: Promise<{ search?: string | string[] }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <WithSearch searchParams={searchParams} />
    </Suspense>
  );
}

/** `?search=Netflix` opens the list searched for that text. */
async function WithSearch({ searchParams }: { searchParams: Promise<{ search?: string | string[] }> }) {
  const { search } = await searchParams;
  return <TransactionsView initialSearch={typeof search === "string" ? search.slice(0, 100) : ""} />;
}