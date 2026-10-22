import { formatDateString } from "@budget/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Money, Muted, QueryState, Title } from "@/components/data";
import { useTRPC } from "@/lib/trpc";

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`Show ${label}`}
      onPress={onPress}
      className={`h-9 justify-center rounded-full px-4 ${
        selected ? "bg-blue-600" : "bg-neutral-200 dark:bg-neutral-800"
      }`}
    >
      <Text className={`text-sm font-medium ${selected ? "text-white" : "text-neutral-900 dark:text-neutral-50"}`}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function TransactionsScreen() {
  const trpc = useTRPC();
  const [accountId, setAccountId] = useState<string | undefined>(undefined);
  const accounts = useQuery(trpc.account.list.queryOptions());
  const list = useInfiniteQuery(
    trpc.transaction.list.infiniteQueryOptions(
      { accountId },
      { getNextPageParam: (lastPage) => lastPage.nextCursor },
    ),
  );
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-white dark:bg-neutral-950">
      <View className="gap-3 px-5 pb-2">
        <Title>Activity</Title>
        {accounts.data && accounts.data.items.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
            <Chip label="All accounts" selected={accountId === undefined} onPress={() => setAccountId(undefined)} />
            {accounts.data.items.map((account) => (
              <Chip
                key={account.id}
                label={account.name}
                selected={accountId === account.id}
                onPress={() => setAccountId(account.id)}
              />
            ))}
          </ScrollView>
        ) : null}
      </View>

      <QueryState query={list} what="your transactions">
        <FlatList
          data={items}
          keyExtractor={(tx) => tx.id}
          refreshing={list.isRefetching && !list.isFetchingNextPage}
          onRefresh={() => list.refetch()}
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          contentContainerClassName="px-5 pb-6"
          ListEmptyComponent={<Muted>No transactions to show.</Muted>}
          ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator className="py-4" /> : undefined}
          renderItem={({ item: tx }) => (
            <View className="flex-row items-center justify-between gap-3 border-b border-neutral-200 py-3 dark:border-neutral-800">
              <View className="flex-1">
                <Text className="text-base text-neutral-900 dark:text-neutral-50" numberOfLines={1}>
                  {tx.merchant}
                </Text>
                <Muted>
                  {formatDateString(tx.date)} · {tx.transferId ? "Transfer" : tx.splitCount > 0 ? "Split" : (tx.categoryName ?? "Uncategorized")}
                </Muted>
              </View>
              <Money cents={tx.amountCents} tone className="text-base font-medium" />
            </View>
          )}
        />
      </QueryState>
    </SafeAreaView>
  );
}
