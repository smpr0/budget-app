import type { Metadata } from "next";

import { CashFlowView } from "@/components/cash-flow/cash-flow-view";

export const metadata: Metadata = { title: "Cash Flow" };

export default function CashFlowPage() {
  return <CashFlowView />;
}
