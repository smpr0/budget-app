import { normalizeRecoveryCode, normalizeTotpCode } from "@budget/validators";
import { useState } from "react";
import { Pressable, Text } from "react-native";

import { ErrorText, PrimaryButton, Screen, TextField } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

/**
 * The second step of signing in, shown after the password was right on an account with two-factor on: a 6-digit code
 * from the authenticator app, or a one-time recovery code. When it succeeds the session changes and the app moves to
 * the signed-in screens by itself.
 */
export function TwoFactorStep({ onBack }: { onBack: () => void }) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function verify() {
    const clean = useRecovery ? normalizeRecoveryCode(code) : normalizeTotpCode(code);
    if (!clean) {
      setError(useRecovery ? "Enter one of your recovery codes." : "Enter the 6-digit code from your authenticator app.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result = useRecovery ? await authClient.twoFactor.verifyBackupCode({ code: clean }) : await authClient.twoFactor.verifyTotp({ code: clean });
      if (result.error) {
        setError(
          result.error.code === "INVALID_TWO_FACTOR_COOKIE"
            ? "Your sign-in timed out. Go back and sign in again."
            : (result.error.message ?? "That code didn't work. Try again."),
        );
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen>
      <Text className="mt-8 text-3xl font-bold text-foreground dark:text-dark-foreground">Two-factor sign-in</Text>
      <Text className="text-base text-muted-foreground dark:text-dark-muted-foreground">
        {useRecovery ? "Enter one of your one-time recovery codes. It works once." : "Enter the 6-digit code from your authenticator app."}
      </Text>
      <TextField
        key={useRecovery ? "recovery" : "totp"}
        label={useRecovery ? "Recovery code" : "Code"}
        value={code}
        onChangeText={setCode}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        keyboardType={useRecovery ? "default" : "number-pad"}
        onSubmitEditing={verify}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <PrimaryButton title="Verify" onPress={verify} pending={pending} />
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setUseRecovery((current) => !current);
          setCode("");
          setError(null);
        }}
      >
        <Text className="text-center text-sm font-semibold text-primary dark:text-dark-primary">
          {useRecovery ? "Use the authenticator app" : "Use a recovery code"}
        </Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onBack}>
        <Text className="text-center text-sm text-muted-foreground dark:text-dark-muted-foreground">Back to sign in</Text>
      </Pressable>
    </Screen>
  );
}
