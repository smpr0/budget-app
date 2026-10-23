import type { Metadata } from "next";
import { Suspense } from "react";

import { ReportsShell } from "@/components/cash-flow/reports-shell";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  // The tab lives in the URL (?tab=spending), which needs a Suspense boundary.
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ReportsShell />
    </Suspense>
  );
}
