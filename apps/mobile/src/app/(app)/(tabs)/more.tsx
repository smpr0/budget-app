import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { BankConnections } from "@/components/bank-connections";
import { Card, Muted, SectionTitle, Title } from "@/components/data";
import { PrimaryButton, Screen } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { useTRPC } from "@/lib/trpc";

function NavRow({ title, subtitle, onPress }: { title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      className="flex-row items-center justify-between gap-3 py-1 active:opacity-60"
    >
      <View className="flex-1">
        <Text className="text-base font-medium text-foreground dark:text-dark-foreground">{title}</Text>
        <Muted>{subtitle}</Muted>
      </View>
      <Text className="text-xl text-muted-foreground dark:text-dark-muted-foreground">›</Text>
    </Pressable>
  );
}

export default function MoreScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const me = useQuery(trpc.user.me.queryOptions());
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      // Another person may sign in next on this phone: never keep the previous person's data.
      queryClient.clear();
    }
  }

  return (
    <Screen edges={["top"]}>
      <Title>More</Title>
      <Card>
        <SectionTitle>{me.data?.name ?? "Your account"}</SectionTitle>
        <Muted>{me.data?.email ?? " "}</Muted>
      </Card>
      <Card>
        <SectionTitle>Plan</SectionTitle>
        <NavRow title="Recurring" subtitle="Bills, subscriptions and paychecks" onPress={() => router.push("/recurring")} />
        <NavRow title="Goals" subtitle="Savings targets and progress" onPress={() => router.push("/goals")} />
      </Card>
      <BankConnections />
      <Card>
        <SectionTitle>On the web app</SectionTitle>
        <Muted>Connecting banks, CSV import, rules, splits, transfers, categories and reports are on the web app for now.</Muted>
      </Card>
      <PrimaryButton title="Sign out" onPress={signOut} pending={signingOut} secondary />
    </Screen>
  );
}
