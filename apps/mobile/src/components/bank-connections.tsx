import { formatDateString, toLocalDateString } from "@budget/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { Card, Muted, QueryState, SectionTitle } from "@/components/data";
import { ErrorText, PrimaryButton } from "@/components/ui";
import { useTRPC } from "@/lib/trpc";

const STATUS_TEXT = { ok: "Connected", login_required: "Sign-in needed", error: "Problem" } as const;

/**
 * The phone shows the banks linked on the web and can run Sync now. Linking a bank needs Plaid's native screen, which
 * isn't available in Expo Go, so connecting and signing in again happen on the web app.
 */
export function BankConnections() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useQuery(trpc.bank.status.queryOptions());
  const connections = useQuery(trpc.bank.list.queryOptions());
  const [syncing, setSyncing] = useState<string | null>(null);
  const [message, setMessage] = useState<{ itemId: string; text: string; error: boolean } | null>(null);

  const sync = useMutation(
    trpc.bank.sync.mutationOptions({
      onSuccess: (result, { id }) => {
        setMessage({ itemId: id, error: false, text: `Synced: ${result.added} new, ${result.modified} updated, ${result.removed} removed` });
      },
      onError: (error, { id }) => setMessage({ itemId: id, error: true, text: error.message }),
      onSettled: () => {
        setSyncing(null);
        // New transactions change balances, totals and budgets everywhere, and a failed sync can change the status.
        void queryClient.invalidateQueries();
      },
    }),
  );

  return (
    <Card>
      <SectionTitle>Bank connections</SectionTitle>
      <QueryState
        query={{
          isPending: status.isPending || connections.isPending,
          isError: status.isError || connections.isError,
          isRefetching: status.isRefetching || connections.isRefetching,
          refetch: () => Promise.all([status.refetch(), connections.refetch()]),
        }}
        what="your bank connections"
      >
        {status.data && connections.data ? (
          <>
            {!status.data.configured ? <Muted>Bank sync isn&apos;t set up on the server.</Muted> : null}
            {connections.data.length === 0 ? (
              <Muted>No banks connected. Connect one on the web app: Settings, then Bank connections.</Muted>
            ) : (
              connections.data.map((connection) => (
                <View key={connection.id} className="gap-2 border-t border-border pt-3 dark:border-dark-border">
                  <View className="flex-row items-center justify-between gap-3">
                    <Text className="flex-1 text-base font-medium text-foreground dark:text-dark-foreground" numberOfLines={1}>
                      {connection.institutionName ?? "Bank"}
                    </Text>
                    <Text
                      className={`text-sm font-medium ${
                        connection.status === "ok" ? "text-muted-foreground dark:text-dark-muted-foreground" : "text-red-700 dark:text-red-400"
                      }`}
                    >
                      {STATUS_TEXT[connection.status]}
                    </Text>
                  </View>
                  <Muted>
                    {connection.accounts.length} {connection.accounts.length === 1 ? "account" : "accounts"} ·{" "}
                    {connection.lastSyncedAt ? `last synced ${formatDateString(toLocalDateString(connection.lastSyncedAt))}` : "not synced yet"}
                  </Muted>

                  {connection.status === "login_required" ? (
                    <ErrorText>Your bank needs you to sign in again. Do that on the web app: Settings, then Bank connections.</ErrorText>
                  ) : (
                    <PrimaryButton
                      title={syncing === connection.id ? "Syncing…" : "Sync now"}
                      secondary
                      pending={sync.isPending || !status.data.configured}
                      onPress={() => {
                        setMessage(null);
                        setSyncing(connection.id);
                        sync.mutate({ id: connection.id });
                      }}
                    />
                  )}

                  {message?.itemId === connection.id ? (
                    message.error ? <ErrorText>{message.text}</ErrorText> : <Muted>{message.text}</Muted>
                  ) : null}
                </View>
              ))
            )}
          </>
        ) : null}
      </QueryState>
    </Card>
  );
}
