import { billStatusLabel, FREQUENCY_LABELS, formatDateString, priceChangeLabel } from "@budget/core";
import type { RouterOutputs } from "@budget/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Text, View } from "react-native";

import { BackLink, Card, Money, Muted, QueryState, SectionTitle, Title } from "@/components/data";
import { PrimaryButton, Screen } from "@/components/ui";
import { useTRPC } from "@/lib/trpc";

type Item = RouterOutputs["recurring"]["list"][number];

function Row({
  item,
  busy,
  onTrack,
  onDismiss,
  onAcknowledge,
}: {
  item: Item;
  busy: boolean;
  onTrack: () => void;
  onDismiss: () => void;
  onAcknowledge: () => void;
}) {
  const status = item.status === "confirmed" ? billStatusLabel(item) : `Next expected ${formatDateString(item.nextDate)}`;
  const price = item.status === "confirmed" ? priceChangeLabel(item.previousAmountCents, item.expectedAmountCents) : null;
  return (
    <View className="gap-2 border-t border-neutral-200 pt-3 first:border-t-0 first:pt-0 dark:border-neutral-800">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text className="text-base font-medium text-neutral-900 dark:text-neutral-50" numberOfLines={1}>
            {item.merchant}
          </Text>
          <Muted>
            {FREQUENCY_LABELS[item.frequency]}
            {status ? ` · ${status}` : ""}
          </Muted>
          {item.possiblyCancelled ? <Text className="text-sm font-medium text-red-700 dark:text-red-400">Possibly cancelled</Text> : null}
        </View>
        <Money cents={item.expectedAmountCents} tone className="text-base font-medium" />
      </View>
      {item.status === "suggested" ? (
        <View className="flex-row gap-2">
          <PrimaryButton small title="Track" label={`Track ${item.merchant}`} pending={busy} onPress={onTrack} />
          <PrimaryButton small secondary title="Dismiss" label={`Dismiss ${item.merchant}`} pending={busy} onPress={onDismiss} />
        </View>
      ) : null}
      {price ? (
        <View className="flex-row items-center gap-2 rounded-lg bg-neutral-100 p-2 dark:bg-neutral-800">
          <Text className="flex-1 text-sm text-neutral-900 dark:text-neutral-50">{price}</Text>
          <PrimaryButton small secondary title="Got it" label={`Got it, ${item.merchant}`} pending={busy} onPress={onAcknowledge} />
        </View>
      ) : null}
    </View>
  );
}

export default function RecurringScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const list = useQuery(trpc.recurring.list.queryOptions());
  const refreshAll = () => void queryClient.invalidateQueries();

  // Look for new suggestions and move tracked bills forward whenever the screen opens, and on pull to refresh.
  const scan = useMutation(trpc.recurring.scan.mutationOptions({ onSettled: refreshAll }));
  const { mutate: runScan } = scan;
  const scanned = useRef(false);
  useEffect(() => {
    if (scanned.current) return;
    scanned.current = true;
    runScan();
  }, [runScan]);

  const confirm = useMutation(trpc.recurring.confirm.mutationOptions({ onSettled: refreshAll }));
  const dismiss = useMutation(trpc.recurring.dismiss.mutationOptions({ onSettled: refreshAll }));
  const acknowledge = useMutation(trpc.recurring.acknowledgePrice.mutationOptions({ onSettled: refreshAll }));
  const busy = confirm.isPending || dismiss.isPending || acknowledge.isPending;

  const items = list.data ?? [];
  const suggested = items.filter((item) => item.status === "suggested");
  const bills = items.filter((item) => item.status === "confirmed" && item.kind === "expense");
  const income = items.filter((item) => item.status === "confirmed" && item.kind === "income");

  const row = (item: Item) => (
    <Row
      key={item.id}
      item={item}
      busy={busy}
      onTrack={() => confirm.mutate({ id: item.id })}
      onDismiss={() => dismiss.mutate({ id: item.id })}
      onAcknowledge={() => acknowledge.mutate({ id: item.id })}
    />
  );

  return (
    <Screen edges={["top"]} onRefresh={() => runScan()} refreshing={scan.isPending || list.isRefetching}>
      <BackLink label="More" />
      <Title>Recurring</Title>
      <QueryState query={list} what="your recurring bills">
        {items.length === 0 ? (
          <Card>
            <Muted>
              Nothing recurring found yet. A bill or subscription shows up here once it has been charged 3 times at a regular interval. Add your own on the web app.
            </Muted>
          </Card>
        ) : (
          <>
            {suggested.length > 0 ? (
              <Card>
                <SectionTitle>Found for you</SectionTitle>
                <Muted>Keep the ones you want to track. Dismissed ones are never suggested again.</Muted>
                {suggested.map(row)}
              </Card>
            ) : null}
            <Card>
              <SectionTitle>Bills and subscriptions</SectionTitle>
              {bills.length === 0 ? <Muted>No bills tracked yet.</Muted> : bills.map(row)}
            </Card>
            {income.length > 0 ? (
              <Card>
                <SectionTitle>Income</SectionTitle>
                {income.map(row)}
              </Card>
            ) : null}
            <Muted>Editing, adding by hand and bringing back dismissed items are on the web app.</Muted>
          </>
        )}
      </QueryState>
    </Screen>
  );
}
