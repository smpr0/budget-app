"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { toast } from "sonner";

import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

/** What Plaid Link is being opened for: a new bank, or signing in again to an existing connection. */
type LinkRequest = { token: string; itemId: string | null };

/**
 * Opens Plaid Link as soon as it is ready, then reports how it ended. It exists as its own component because the Plaid
 * hook needs the link token when it starts: this only mounts after a token has been fetched.
 */
function PlaidLauncher({
  token,
  onSuccess,
  onClose,
}: {
  token: string;
  onSuccess: (publicToken: string) => void;
  onClose: () => void;
}) {
  const { open, ready } = usePlaidLink({
    token,
    // A missing public token means Link finished without connecting anything: treat it like closing the window.
    onSuccess: (publicToken) => (publicToken ? onSuccess(publicToken) : onClose()),
    onExit: onClose,
  });
  useEffect(() => {
    if (ready) open();
  }, [ready, open]);
  return null;
}

/**
 * The one place the web app starts a bank connection (Settings and the Add account dialog both use it). `start()` fetches
 * a link token and opens Plaid Link; render `launcher` somewhere in the tree. A new bank is exchanged and synced here;
 * signing in again to an existing connection (`start(itemId)`) calls `onReconnected` so the caller can sync it.
 */
export function usePlaidConnect({
  onReconnected,
  onConnected,
}: {
  onReconnected?: (itemId: string) => void;
  /** Called after a new bank was saved, whether or not its first sync finished. */
  onConnected?: () => void;
} = {}) {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const [link, setLink] = useState<LinkRequest | null>(null);

  const linkToken = useMutation(trpc.bank.linkToken.mutationOptions({ onError: (e) => toast.error(e.message) }));
  const exchange = useMutation(
    trpc.bank.exchange.mutationOptions({
      onSuccess: (result) => {
        refresh();
        if (result.synced) toast.success("Bank connected");
        else toast.warning("Bank connected, but the first sync didn't finish. Press Sync now to try again.");
        onConnected?.();
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  function start(itemId: string | null = null) {
    linkToken.mutate(itemId ? { itemId } : undefined, {
      onSuccess: ({ linkToken: token }) => setLink({ token, itemId }),
    });
  }

  function onLinkSuccess(publicToken: string) {
    const request = link;
    setLink(null);
    // Signing in again to an existing connection: there is no new token to store, just pick up where it left off.
    if (request?.itemId) onReconnected?.(request.itemId);
    else exchange.mutate({ publicToken });
  }

  const launcher = link ? <PlaidLauncher token={link.token} onSuccess={onLinkSuccess} onClose={() => setLink(null)} /> : null;

  return {
    start,
    launcher,
    /** Fetching a token or saving the connection: disable the buttons that start another one. */
    connecting: linkToken.isPending || exchange.isPending,
    busy: linkToken.isPending || exchange.isPending || link !== null,
  };
}
