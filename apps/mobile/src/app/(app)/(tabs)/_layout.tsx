import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useColorScheme } from "react-native";

import { fireTheme } from "@/lib/theme";

const TABS = [
  { name: "index", title: "Home", icon: "home" },
  { name: "accounts", title: "Accounts", icon: "wallet" },
  { name: "transactions", title: "Activity", icon: "list" },
  { name: "budget", title: "Budget", icon: "pie-chart" },
  { name: "more", title: "More", icon: "ellipsis-horizontal-circle" },
] as const;

export default function TabsLayout() {
  const colors = fireTheme[useColorScheme() === "dark" ? "dark" : "light"];
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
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
