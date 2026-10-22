import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// The sign-in session (a cookie) is kept in secure storage: the iOS Keychain or Android Keystore.
// SecureStore doesn't exist in a browser, so the web preview used during development falls back to localStorage.
const memory = new Map<string, string>();
const hasLocalStorage = () => typeof localStorage !== "undefined";

const read = (key: string) => (hasLocalStorage() ? localStorage.getItem(key) : (memory.get(key) ?? null));
const write = (key: string, value: string) => {
  if (hasLocalStorage()) localStorage.setItem(key, value);
  else memory.set(key, value);
};

/** Same shape as the SecureStore functions the auth client uses (it needs both the sync and async forms). */
const webStorage: Pick<typeof SecureStore, "getItem" | "getItemAsync" | "setItem" | "setItemAsync"> = {
  getItem: (key) => read(key),
  getItemAsync: async (key) => read(key),
  setItem: (key, value) => write(key, value),
  setItemAsync: async (key, value) => write(key, value),
};

export const secureStorage = Platform.OS === "web" ? webStorage : SecureStore;
