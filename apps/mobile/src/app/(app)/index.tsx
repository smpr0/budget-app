import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";

import { ErrorText, PrimaryButton, Screen } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { useTRPC } from "@/lib/trpc";

/** Placeholder home: proves the whole chain works (session cookie, API call, database) until the real tabs arrive. */
export default function HomeScreen() {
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
    <Screen>
      {me.isPending ? (
        <View className="items-center py-10">
          <ActivityIndicator />
        </View>
      ) : me.isError ? (
        <>
          <ErrorText>Couldn&apos;t load your account. Check that your computer&apos;s server is running.</ErrorText>
          <PrimaryButton title="Try again" onPress={() => me.refetch()} pending={me.isRefetching} />
        </>
      ) : (
        <>
          <Text className="mt-4 text-3xl font-bold text-neutral-900 dark:text-neutral-50">
            Hi, {me.data.name.split(" ")[0]}
          </Text>
          <Text className="text-base text-neutral-500 dark:text-neutral-400">{me.data.email}</Text>
          <View className="rounded-2xl bg-blue-600 p-4">
            <Text className="text-base font-semibold text-white">Connected</Text>
            <Text className="text-sm text-blue-100">
              Signed in, and reading your account from the server. Your accounts and budgets arrive in the next step.
            </Text>
          </View>
        </>
      )}
      <PrimaryButton title="Sign out" onPress={signOut} pending={signingOut} secondary />
    </Screen>
  );
}
