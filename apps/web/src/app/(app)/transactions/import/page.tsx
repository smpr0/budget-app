import type { Metadata } from "next";

import { ImportView } from "@/components/transactions/import-view";

export const metadata: Metadata = { title: "Import transactions" };

export default function ImportPage() {
  return <ImportView />;
}
