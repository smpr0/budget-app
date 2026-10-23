import { Text } from "react-native";

import { Screen } from "@/components/ui";

/** Shown instead of the app when the API address isn't configured, so the problem is obvious and fixable. */
export function ConfigError({ message }: { message: string }) {
  return (
    <Screen>
      <Text className="mt-8 text-2xl font-bold text-foreground dark:text-dark-foreground">Setup needed</Text>
      <Text className="text-base text-red-700 dark:text-red-400">{message}</Text>
      <Text className="text-base text-muted-foreground dark:text-dark-muted-foreground">
        Create apps/mobile/.env.local with the address of your web app, for example:
      </Text>
      <Text selectable className="rounded-lg bg-muted p-3 font-mono text-sm text-foreground dark:bg-dark-muted dark:text-dark-foreground">
        EXPO_PUBLIC_API_URL=http://192.168.0.28:3000
      </Text>
      <Text className="text-sm text-muted-foreground dark:text-dark-muted-foreground">
        Use your computer&apos;s Wi-Fi address, not localhost: a phone can&apos;t reach localhost on your computer. Then
        restart the Expo server.
      </Text>
    </Screen>
  );
}
