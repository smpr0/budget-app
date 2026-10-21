import { ChartPieIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <>
      <PageHeader title="Reports" description="Cash flow, spending trends and net worth over time." />
      <ComingSoon icon={ChartPieIcon} phase={5} text="Charts for spending by category, cash flow and net worth." />
    </>
  );
}
