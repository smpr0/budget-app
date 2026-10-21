import { PiggyBankIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Budget" };

export default function BudgetPage() {
  return (
    <>
      <PageHeader title="Budget" description="Plan each month and see what's left to spend." />
      <ComingSoon icon={PiggyBankIcon} phase={4} text="Set monthly budgets by category and track planned vs. actual." />
    </>
  );
}
