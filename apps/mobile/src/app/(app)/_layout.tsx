import { Stack } from "expo-router";

// Becomes the tab bar (Dashboard, Accounts, Transactions, Budget, More) in the next step.
export default function AppLayout() {
  return <Stack screenOptions={{ headerTitle: "Budget App" }} />;
}
