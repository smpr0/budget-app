import { Image, Text, View } from "react-native";

export function Brand() {
  return (
    <View className="gap-1">
      <Image source={require("../../assets/images/fire-logo.png")} alt="FIRE"
        style={{ width: 111, height: 50 }} resizeMode="contain" />
      <Text className="text-xs text-muted-foreground dark:text-dark-muted-foreground">Financial Independence</Text>
    </View>
  );
}
