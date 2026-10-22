"use client";

import type { RouterOutputs } from "@budget/api";
import { ACCOUNT_TYPE_LABELS } from "@budget/core";
import { useMutation, useQuery } from "@tanstack/react-query";
import { LandmarkIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

type Connection = RouterOutputs["bank"]["list"][number];

/** What Plaid Link is being opened for: a new bank, or signing in again to an existing connection. */
type LinkRequest = { token: string; itemId: string | null };

const formatWhen = (date: Date) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);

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

function StatusBadge({ status }: { status: Connection["status"] }) {
  if (status === "ok") return <Badge variant="secondary">Connected</Badge>;
  if (status === "login_required") return <Badge variant="destructive">Sign-in needed</Badge>;
  return <Badge variant="destructive">Problem</Badge>;
}

export function BankConnectionsCard() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const status = useQuery(trpc.bank.status.queryOptions());
  const connections = useQuery(trpc.bank.list.queryOptions());

  const [link, setLink] = useState<LinkRequest | null>(null);
  const [disconnecting, setDisconnecting] = useState<Connection | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const linkToken = useMutation(
    trpc.bank.linkToken.mutationOptions({
      onError: (e) => toast.error(e.message),
    }),
  );
  const exchange = useMutation(
    trpc.bank.exchange.mutationOptions({
      onSuccess: (result) => {
        refresh();
        if (result.synced) toast.success("Bank connected");
        else toast.warning("Bank connected, but the first sync didn't finish. Press Sync now to try again.");
      },
      onError: (e) => toast.error(e.message),
    }),
  );
  const sync = useMutation(
    trpc.bank.sync.mutationOptions({
      onSuccess: (result) => {
        refresh();
        toast.success(`Synced: ${result.added} new, ${result.modified} updated, ${result.removed} removed`);
      },
      onError: (e) => {
        refresh();
        toast.error(e.message);
      },
      onSettled: () => setSyncingId(null),
    }),
  );
  const remove = useMutation(
    trpc.bank.remove.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Bank disconnected. Its accounts and transactions were kept.");
        setDisconnecting(null);
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  function startLink(itemId: string | null) {
    linkToken.mutate(itemId ? { itemId } : undefined, {
      onSuccess: ({ linkToken: token }) => setLink({ token, itemId }),
    });
  }

  function onLinkSuccess(publicToken: string) {
    const request = link;
    setLink(null);
    if (request?.itemId) {
      // Signing in again to an existing connection: there is no new token to store, just pick up where it left off.
      sync.mutate({ id: request.itemId });
    } else {
      exchange.mutate({ publicToken });
    }
  }

  const busy = linkToken.isPending || exchange.isPending || link !== null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bank connections</CardTitle>
        <CardDescription>
          Link a bank to bring in its accounts and transactions automatically. Your bank password is never shared with this app.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {status.isPending || connections.isPending ? (
          <Skeleton className="h-24" />
        ) : status.isError || connections.isError ? (
          <p className="text-sm text-destructive">Couldn&apos;t load bank connections.</p>
        ) : (
          <>
            {!status.data.configured && (
              <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                Bank sync isn&apos;t set up on this server. Add your Plaid keys to <code>.env.local</code> and restart (see the README).
              </p>
            )}

            {connections.data.length > 0 && (
              <ul className="flex flex-col gap-3">
                {connections.data.map((connection) => (
                  <li key={connection.id} className="flex flex-col gap-3 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <LandmarkIcon className="size-4 text-muted-foreground" aria-hidden />
                      <span className="font-medium">{connection.institutionName ?? "Bank"}</span>
                      <StatusBadge status={connection.status} />
                    </div>

                    <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                      {connection.accounts.map((account) => (
                        <li key={account.id}>
                          {account.name}
                          {account.mask ? ` ••${account.mask}` : ""} · {ACCOUNT_TYPE_LABELS[account.type]}
                        </li>
                      ))}
                    </ul>

                    <p className="text-xs text-muted-foreground">
                      {connection.lastSyncedAt ? `Last synced ${formatWhen(connection.lastSyncedAt)}` : "Not synced yet"}
                    </p>

                    {connection.status === "login_required" && (
                      <p role="alert" className="text-sm text-destructive">
                        Your bank needs you to sign in again before it can sync.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {connection.status === "login_required" ? (
                        <Button size="sm" disabled={busy} onClick={() => startLink(connection.id)}>
                          Sign in again
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={sync.isPending || !status.data.configured}
                          onClick={() => {
                            setSyncingId(connection.id);
                            sync.mutate({ id: connection.id });
                          }}
                        >
                          <RefreshCwIcon data-icon="inline-start" className={syncingId === connection.id ? "animate-spin" : ""} />
                          {syncingId === connection.id ? "Syncing…" : "Sync now"}
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setDisconnecting(connection)}>
                        Disconnect
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div>
              <Button disabled={busy || !status.data.configured} onClick={() => startLink(null)}>
                {linkToken.isPending || exchange.isPending ? "Connecting…" : "Connect a bank"}
              </Button>
            </div>
          </>
        )}
      </CardContent>

      {link && <PlaidLauncher token={link.token} onSuccess={onLinkSuccess} onClose={() => setLink(null)} />}

      <ConfirmDialog
        open={disconnecting !== null}
        onOpenChange={(open) => !open && setDisconnecting(null)}
        title={`Disconnect ${disconnecting?.institutionName ?? "this bank"}?`}
        description="New transactions will stop arriving. The accounts and transactions already here are kept as ordinary ones you manage yourself."
        confirmLabel="Disconnect"
        pendingLabel="Disconnecting…"
        pending={remove.isPending}
        onConfirm={() => disconnecting && remove.mutate({ id: disconnecting.id })}
      />
    </Card>
  );
}
