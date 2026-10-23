import { Link } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { TwoFactorStep } from "@/components/two-factor-step";
import { ErrorText, PrimaryButton, Screen, TextField } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { type AuthMode, validateCredentials } from "@/lib/validate-auth";

const copy = {
  "sign-in": {
    title: "Welcome back",
    subtitle: "Sign in to FIRE and keep building your freedom.",
    submit: "Sign in",
    switchText: "Don't have an account?",
    switchLabel: "Sign up",
    switchHref: "/sign-up",
  },
  "sign-up": {
    title: "Create your account",
    subtitle: "Build your freedom, one money decision at a time.",
    submit: "Create account",
    switchText: "Already have an account?",
    switchLabel: "Sign in",
    switchHref: "/sign-in",
  },
} as const;

export function AuthForm({ mode }: { mode: AuthMode }) {
  const text = copy[mode];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);

  async function submit() {
    const problem = validateCredentials({ mode, name, email, password });
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setPending(true);
    try {
      const result =
        mode === "sign-up"
          ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
          : await authClient.signIn.email({ email: email.trim(), password });
      // On success the session changes and the app moves to the signed-in screens by itself.
      if (result.error) setError(result.error.message ?? "Something went wrong. Please try again.");
      // The password was right but two-factor is on: there is no session until the code is checked.
      else if (result.data && "twoFactorRedirect" in result.data && result.data.twoFactorRedirect) setNeedsCode(true);
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (needsCode) {
    return (
      <TwoFactorStep
        onBack={() => {
          setNeedsCode(false);
          setPassword("");
        }}
      />
    );
  }

  return (
    <Screen>
      <Text className="mt-8 text-3xl font-bold text-foreground dark:text-dark-foreground">{text.title}</Text>
      <Text className="text-base text-muted-foreground dark:text-dark-muted-foreground">{text.subtitle}</Text>

      {mode === "sign-up" && (
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
        />
      )}
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
        textContentType={mode === "sign-up" ? "newPassword" : "password"}
        onSubmitEditing={submit}
      />

      {error && <ErrorText>{error}</ErrorText>}
      <PrimaryButton title={text.submit} onPress={submit} pending={pending} />

      <Text className="text-center text-sm text-muted-foreground dark:text-dark-muted-foreground">
        {text.switchText}{" "}
        <Link href={text.switchHref} className="font-semibold text-primary dark:text-dark-primary">
          {text.switchLabel}
        </Link>
      </Text>
    </Screen>
  );
}
