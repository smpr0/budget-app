import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useColorScheme } from "react-native";

const TABS = [
  { name: "index", title: "Home", icon: "home" },
  { name: "accounts", title: "Accounts", icon: "wallet" },
  { name: "transactions", title: "Activity", icon: "list" },
  { name: "budget", title: "Budget", icon: "pie-chart" },
  { name: "more", title: "More", icon: "ellipsis-horizontal-circle" },
] as const;

export default function TabsLayout() {
  const dark = useColorScheme() === "dark";
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: dark ? "#60a5fa" : "#2563eb",
        tabBarInactiveTintColor: dark ? "#a3a3a3" : "#737373",
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        tabBarStyle: { backgroundColor: dark ? "#0a0a0a" : "#ffffff" },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} size={size} color={String(color)} />,
          }}
        />
      ))}
    </Tabs>
  );
}
