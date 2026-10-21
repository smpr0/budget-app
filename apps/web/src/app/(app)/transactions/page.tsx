import { ArrowLeftRightIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <>
      <PageHeader title="Transactions" description="Every dollar in and out, searchable and categorized." />
      <ComingSoon
        icon={ArrowLeftRightIcon}
        phase={3}
        text="Search, filter and categorize transactions, import CSVs and create rules."
      />
    </>
  );
}
