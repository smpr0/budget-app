"use client";

import { authClient } from "@budget/auth/client";
import { normalizeRecoveryCode, normalizeTotpCode } from "@budget/validators";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Only allow same-site relative redirects. */
function safeNext(next: string | null) {
  return next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

/** The second step of signing in: a 6-digit code from the authenticator app, or a one-time recovery code. */
export function TwoFactorForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const typed = String(form.get("code") ?? "");
    const trustDevice = form.get("trust") === "on";

    const code = useRecovery ? normalizeRecoveryCode(typed) : normalizeTotpCode(typed);
    if (!code) {
      setError(useRecovery ? "Enter one of your recovery codes." : "Enter the 6-digit code from your authenticator app.");
      return;
    }

    setPending(true);
    const { error } = useRecovery
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice });
    if (error) {
      setError(
        error.code === "INVALID_TWO_FACTOR_COOKIE"
          ? "Your sign-in timed out. Go back and sign in again."
          : (error.message ?? "That code didn't work. Try again."),
      );
      setPending(false);
      return;
    }
    router.replace(safeNext(searchParams.get("next")));
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Two-factor sign-in</CardTitle>
        <CardDescription>
          {useRecovery ? "Enter one of your one-time recovery codes. It can only be used once." : "Enter the 6-digit code from your authenticator app."}
        </CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit}>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="code">{useRecovery ? "Recovery code" : "Code"}</Label>
            <Input
              key={useRecovery ? "recovery" : "totp"}
              id="code"
              name="code"
              autoComplete="one-time-code"
              inputMode={useRecovery ? "text" : "numeric"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              autoFocus
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="trust" className="mt-0.5 size-4" />
            <span>
              Trust this device for 30 days
              <span className="block text-xs text-muted-foreground">Only on a device that is yours.</span>
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6 flex flex-col gap-4">
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? "Checking…" : "Verify"}
          </Button>
          <div className="flex w-full justify-between text-sm">
            <button
              type="button"
              className="text-muted-foreground underline-offset-4 hover:underline"
              onClick={() => {
                setUseRecovery((current) => !current);
                setError(null);
              }}
            >
              {useRecovery ? "Use the authenticator app" : "Use a recovery code"}
            </button>
            <Link href="/sign-in" className="text-muted-foreground underline-offset-4 hover:underline">
              Back to sign in
            </Link>
          </div>
        </CardFooter>
      </form>
    </Card>
  );
}
