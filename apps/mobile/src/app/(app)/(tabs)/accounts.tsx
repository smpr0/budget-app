import { ACCOUNT_GROUPS, ACCOUNT_TYPE_LABELS } from "@budget/core";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Card, Money, Muted, QueryState, SectionTitle, Stat, Title } from "@/components/data";
import { PrimaryButton, Screen } from "@/components/ui";
import { useTRPC } from "@/lib/trpc";

export default function AccountsScreen() {
  const trpc = useTRPC();
  const accounts = useQuery(trpc.account.list.queryOptions());
  const data = accounts.data;

  return (
    <Screen edges={["top"]} onRefresh={() => accounts.refetch()} refreshing={accounts.isRefetching}>
      <Title>Accounts</Title>
      <PrimaryButton title="Add account" onPress={() => router.push("/account-form")} />
      <QueryState query={accounts} what="your accounts">
        {data ? (
          data.items.length === 0 ? (
            <Card>
              <Muted>No accounts yet. Add your first one above.</Muted>
            </Card>
          ) : (
            <>
              <Card>
                <Muted>Net worth</Muted>
                <Money cents={data.summary.netWorthCents} className="text-3xl font-bold" />
                <View className="flex-row gap-4 border-t border-neutral-200 pt-3 dark:border-neutral-800">
                  <Stat label="Assets" cents={data.summary.assetsCents} />
                  <Stat label="Liabilities" cents={data.summary.liabilitiesCents} />
                </View>
              </Card>

              {ACCOUNT_GROUPS.map((group) => {
                const items = data.items.filter((account) => group.types.includes(account.type));
                if (items.length === 0) return null;
                return (
                  <Card key={group.label}>
                    <SectionTitle>{group.label}</SectionTitle>
                    {items.map((account) => (
                      <Pressable
                        key={account.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${account.name}`}
                        onPress={() =>
                          router.push({
                            pathname: "/account-form",
                            params: {
                              id: account.id,
                              name: account.name,
                              type: account.type,
                              institution: account.institution ?? "",
                              openingBalanceCents: String(account.openingBalanceCents),
                            },
                          })
                        }
                        className="flex-row items-center justify-between gap-3 active:opacity-60"
                      >
                        <View className="flex-1">
                          <Text className="text-base text-neutral-900 dark:text-neutral-50" numberOfLines={1}>
                            {account.name}
                          </Text>
                          <Muted>{ACCOUNT_TYPE_LABELS[account.type]}</Muted>
                        </View>
                        <Money cents={account.balanceCents} className="text-base font-medium" />
                      </Pressable>
                    ))}
                  </Card>
                );
              })}
            </>
          )
        ) : null}
      </QueryState>
    </Screen>
  );
}
