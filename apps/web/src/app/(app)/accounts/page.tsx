import { LandmarkIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app-shell/coming-soon";
import { PageHeader } from "@/components/app-shell/page-header";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsPage() {
  return (
    <>
      <PageHeader title="Accounts" description="Checking, savings, credit cards, loans and investments." />
      <ComingSoon icon={LandmarkIcon} phase={2} text="Add accounts manually and see balances in one place." />
    </>
  );
}
