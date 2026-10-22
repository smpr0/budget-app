import { Tabs } from "expo-router";
import { useColorScheme } from "react-native";

const TABS = [
  { name: "index", title: "Home" },
  { name: "accounts", title: "Accounts" },
  { name: "transactions", title: "Activity" },
  { name: "budget", title: "Budget" },
  { name: "more", title: "More" },
] as const;

// Text-only tabs for now: icons need an icon font, which comes with the polish step.
export default function AppLayout() {
  const dark = useColorScheme() === "dark";
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: dark ? "#60a5fa" : "#2563eb",
        tabBarInactiveTintColor: dark ? "#a3a3a3" : "#737373",
        tabBarIconStyle: { display: "none" },
        tabBarLabelStyle: { fontSize: 13, fontWeight: "600", marginBottom: 12 },
        tabBarStyle: { backgroundColor: dark ? "#0a0a0a" : "#ffffff" },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
      ))}
    </Tabs>
  );
}
