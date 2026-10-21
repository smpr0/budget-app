"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback } from "react";

/**
 * Call after any mutation: refetches every active client query and re-renders
 * server components (the dashboard reads data on the server).
 */
export function useRefreshData() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useCallback(() => {
    void queryClient.invalidateQueries();
    router.refresh();
  }, [queryClient, router]);
}
