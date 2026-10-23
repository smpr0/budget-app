import type { Metadata } from "next";

import { BudgetWalkthrough } from "@/components/budget/budget-walkthrough";

export const metadata: Metadata = { title: "Budget setup" };

export default function BudgetSetupPage() {
  return <BudgetWalkthrough />;
}
