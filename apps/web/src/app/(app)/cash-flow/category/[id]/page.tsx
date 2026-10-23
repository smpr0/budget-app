import type { Metadata } from "next";
import { Suspense } from "react";

import { DrillView } from "@/components/cash-flow/drill-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Cash Flow: Category" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-72" />}>
      <Drill params={params} />
    </Suspense>
  );
}

async function Drill({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DrillView target={{ kind: "category", id: decodeURIComponent(id) }} />;
}
