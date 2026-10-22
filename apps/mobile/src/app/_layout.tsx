import "../global.css";

import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";

import { ConfigError } from "@/components/config-error";
import { authClient } from "@/lib/auth-client";
import { apiConfig } from "@/lib/env";
import { TRPCReactProvider } from "@/lib/trpc";

// Keep the splash screen up until we know whether someone is signed in, so the wrong screen never flashes.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  if (!apiConfig.ok) return <ConfigError message={apiConfig.error} />;

  return (
    <TRPCReactProvider>
      <StatusBar style="auto" />
      <RootNavigator />
    </TRPCReactProvider>
  );
}

function RootNavigator() {
  const { data: session, isPending } = authClient.useSession();
  const signedIn = Boolean(session);

  useEffect(() => {
    if (!isPending) SplashScreen.hide();
  }, [isPending]);

  // Each group is only reachable in its own state: signing in or out moves the app between them. `redirectTo` is
  // where someone lands when they aren't allowed into a group (the (auth) group has no home screen of its own).
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}
