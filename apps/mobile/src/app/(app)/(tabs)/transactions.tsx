import { formatDateString } from "@budget/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Money, Muted, QueryState, Title } from "@/components/data";
import { Chip, PrimaryButton } from "@/components/ui";
import { useTRPC } from "@/lib/trpc";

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
    <SafeAreaView edges={["top"]} className="flex-1 bg-background dark:bg-dark-background">
      <View className="gap-3 px-5 pb-2">
        <Title>Activity</Title>
        <PrimaryButton title="Add transaction" onPress={() => router.push("/transaction-form")} />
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
            <Pressable
              // Transfers are edited on the web app.
              disabled={Boolean(tx.transferId)}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${tx.merchant}`}
              onPress={() =>
                router.push({
                  pathname: "/transaction-form",
                  params: {
                    id: tx.id,
                    accountId: tx.accountId,
                    categoryId: tx.categoryId ?? "",
                    date: tx.date,
                    amountCents: String(tx.amountCents),
                    merchant: tx.merchant,
                    notes: tx.notes ?? "",
                  },
                })
              }
              className="flex-row items-center justify-between gap-3 border-b border-border py-3 active:opacity-60 dark:border-dark-border"
            >
              <View className="flex-1">
                <Text className="text-base text-foreground dark:text-dark-foreground" numberOfLines={1}>
                  {tx.merchant}
                </Text>
                <Muted>
                  {formatDateString(tx.date)} · {tx.transferId ? "Transfer" : tx.splitCount > 0 ? "Split" : (tx.categoryName ?? "Uncategorized")}
                </Muted>
              </View>
              <Money cents={tx.amountCents} tone className="text-base font-medium" />
            </Pressable>
          )}
        />
      </QueryState>
    </SafeAreaView>
  );
}
