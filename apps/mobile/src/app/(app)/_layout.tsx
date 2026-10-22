import { Stack } from "expo-router";

// The tabs sit at the bottom of the stack; the add/edit forms slide up over them as modals.
export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="recurring" />
      <Stack.Screen name="goals" />
      <Stack.Screen name="transaction-form" options={{ presentation: "modal" }} />
      <Stack.Screen name="account-form" options={{ presentation: "modal" }} />
      <Stack.Screen name="budget-form" options={{ presentation: "modal" }} />
    </Stack>
  );
}
