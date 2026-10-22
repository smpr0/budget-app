import { Text } from "react-native";

import { Screen } from "@/components/ui";

/** Shown instead of the app when the API address isn't configured, so the problem is obvious and fixable. */
export function ConfigError({ message }: { message: string }) {
  return (
    <Screen>
      <Text className="mt-8 text-2xl font-bold text-neutral-900 dark:text-neutral-50">Setup needed</Text>
      <Text className="text-base text-red-700 dark:text-red-400">{message}</Text>
      <Text className="text-base text-neutral-600 dark:text-neutral-300">
        Create apps/mobile/.env.local with the address of your web app, for example:
      </Text>
      <Text selectable className="rounded-lg bg-neutral-100 p-3 font-mono text-sm text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50">
        EXPO_PUBLIC_API_URL=http://192.168.0.28:3000
      </Text>
      <Text className="text-sm text-neutral-500 dark:text-neutral-400">
        Use your computer&apos;s Wi-Fi address, not localhost: a phone can&apos;t reach localhost on your computer. Then
        restart the Expo server.
      </Text>
    </Screen>
  );
}
