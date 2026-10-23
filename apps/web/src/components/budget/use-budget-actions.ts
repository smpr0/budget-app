"use client";

import type { BudgetScope, FlexBucket } from "@budget/core";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

/** The edits the Budget page can make, each refreshing the data afterwards and reporting errors as a toast. */
export function useBudgetActions(month: string) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const options = (success?: string) => ({
    onSuccess: () => {
      refresh();
      if (success) toast.success(success);
    },
    onError: (error: { message: string }) => toast.error(error.message),
  });

  const set = useMutation(trpc.budget.set.mutationOptions(options()));
  const setFlexible = useMutation(trpc.budget.setFlexible.mutationOptions(options()));
  const setBucket = useMutation(trpc.budget.setBucket.mutationOptions(options("Category moved")));

  return {
    setCategory: (categoryId: string, amountCents: number, rollover: boolean, scope?: BudgetScope) =>
      set.mutate({ categoryId, month, amountCents, rollover, scope }),
    setFlexible: (amountCents: number, rollover: boolean, scope?: BudgetScope) => setFlexible.mutate({ month, amountCents, rollover, scope }),
    moveToBucket: (categoryId: string, bucket: FlexBucket) => setBucket.mutate({ categoryId, bucket }),
    pending: set.isPending || setFlexible.isPending || setBucket.isPending,
  };
}
