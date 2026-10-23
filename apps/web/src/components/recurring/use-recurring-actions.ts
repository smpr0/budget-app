"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

/** The changes the Recurring page makes to an item or to one of its dates, each refreshing the page's data. */
export function useRecurringActions() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const onError = (error: { message: string }) => toast.error(error.message);

  const mark = useMutation(
    trpc.recurring.mark.mutationOptions({
      onSuccess: (_result, variables) => {
        refresh();
        toast.success(variables.kind === "paid" ? "Marked as paid" : "Skipped");
      },
      onError,
    }),
  );
  const unmark = useMutation(trpc.recurring.unmark.mutationOptions({ onSuccess: () => { refresh(); toast.success("Undone"); }, onError }));
  const confirm = useMutation(trpc.recurring.confirm.mutationOptions({ onSuccess: refresh, onError }));
  const dismiss = useMutation(
    trpc.recurring.dismiss.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Stopped tracking. It won't be suggested again.");
      },
      onError,
    }),
  );
  const acknowledge = useMutation(trpc.recurring.acknowledgePrice.mutationOptions({ onSuccess: refresh, onError }));
  const remove = useMutation(trpc.recurring.delete.mutationOptions({ onSuccess: () => { refresh(); toast.success("Removed"); }, onError }));

  return { mark, unmark, confirm, dismiss, acknowledge, remove };
}
