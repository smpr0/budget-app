import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  type TextInputProps,
  useColorScheme,
  View,
} from "react-native";
import { Brand } from "@/components/brand";
import { fireTheme } from "@/lib/theme";

import { type Edge, SafeAreaView } from "react-native-safe-area-context";

/**
 * A scrolling screen that stays clear of the notch, the home indicator and the keyboard. Pass `onRefresh` to add
 * pull to refresh. Screens inside the tab bar use `edges={["top"]}`: the tab bar already clears the bottom.
 */
export function Screen({
  children,
  edges,
  onRefresh,
  refreshing = false,
}: {
  children: ReactNode;
  edges?: Edge[];
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-background dark:bg-dark-background">
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="grow gap-4 p-5"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
        >
          <Brand />
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function TextField({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View className="gap-1.5">
      <Text className="text-sm font-medium text-foreground dark:text-dark-foreground">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#9ca3af"
        className="h-12 rounded-xl border border-border bg-card px-4 text-base text-foreground dark:border-dark-border dark:bg-dark-card dark:text-dark-foreground"
        {...props}
      />
    </View>
  );
}

export function PrimaryButton({
  title,
  onPress,
  pending = false,
  secondary = false,
  small = false,
  label,
}: {
  title: string;
  onPress: () => void;
  pending?: boolean;
  secondary?: boolean;
  /** A shorter button for actions inside a list row. */
  small?: boolean;
  /** What a screen reader says, when the title alone isn't enough (for example "Track Netflix"). */
  label?: string;
}) {
  const colors = fireTheme[useColorScheme() === "dark" ? "dark" : "light"];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: pending, busy: pending }}
      disabled={pending}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      className={`items-center justify-center rounded-xl ${small ? "h-10 flex-1 px-3" : "h-12"} ${
        secondary ? "bg-muted active:bg-neutral-300 dark:bg-dark-muted dark:active:bg-neutral-700" : "bg-primary active:bg-primary-hover dark:bg-dark-primary dark:active:bg-dark-primary-hover"
      } ${pending ? "opacity-60" : ""}`}
    >
      {pending ? (
        <ActivityIndicator color={secondary ? colors.foreground : colors.primaryForeground} />
      ) : (
        <Text className={`${small ? "text-sm" : "text-base"} font-semibold ${secondary ? "text-foreground dark:text-dark-foreground" : "text-primary-foreground dark:text-dark-primary-foreground"}`}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** A pill used for filters and single-choice pickers. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      className={`h-9 justify-center rounded-full px-4 ${selected ? "bg-primary dark:bg-dark-primary" : "bg-muted dark:bg-dark-muted"}`}
    >
      <Text className={`text-sm font-medium ${selected ? "text-primary-foreground dark:text-dark-primary-foreground" : "text-foreground dark:text-dark-foreground"}`}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="alert" className="text-sm text-red-700 dark:text-red-400">
      {children}
    </Text>
  );
}
