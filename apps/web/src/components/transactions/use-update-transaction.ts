"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

import type { TransactionRow } from "./transaction-dialog";

type Patch = Partial<{ categoryId: string | null; merchant: string; date: string; notes: string | null }>;

/** Saves a change to one transaction with `transaction.update`, keeping every other field as it is. */
export function useUpdateTransaction() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const mutation = useMutation(
    trpc.transaction.update.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Transaction updated");
      },
      onError: (error) => toast.error(error.message),
    }),
  );
  return {
    pending: mutation.isPending,
    update: (row: TransactionRow, patch: Patch) =>
      mutation.mutate({
        id: row.id,
        accountId: row.accountId,
        categoryId: patch.categoryId !== undefined ? patch.categoryId : row.categoryId,
        date: patch.date ?? row.date,
        amountCents: row.amountCents,
        merchant: patch.merchant ?? row.merchant,
        notes: patch.notes !== undefined ? patch.notes : row.notes,
      }),
  };
}
