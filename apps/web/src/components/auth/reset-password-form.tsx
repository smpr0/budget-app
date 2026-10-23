"use client";

import { authClient } from "@budget/auth/client";
import { MIN_PASSWORD_LENGTH } from "@budget/validators";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** The page a reset link lands on (`/reset-password?token=...`): choose a new password. */
export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Password changed</CardTitle>
          <CardDescription>Your new password is set, and you were signed out everywhere. Sign in with it now.</CardDescription>
        </CardHeader>
        <CardFooter>
          <Link href="/sign-in" className={buttonVariants({ size: "lg" })}>
            Sign in
          </Link>
        </CardFooter>
      </Card>
    );
  }

  // The link was opened without a token, or Better Auth sent us back saying it was wrong or had expired.
  if (!token || searchParams.get("error")) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">This link doesn&apos;t work</CardTitle>
          <CardDescription>The reset link is invalid or has expired (it works for one hour, once). Ask for a new one.</CardDescription>
        </CardHeader>
        <CardFooter>
          <Link href="/forgot-password" className={buttonVariants({ size: "lg" })}>
            Send a new link
          </Link>
        </CardFooter>
      </Card>
    );
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (password !== String(form.get("confirm") ?? "")) return setError("The two passwords don't match.");

    setPending(true);
    const { error } = await authClient.resetPassword({ newPassword: password, token: token! });
    setPending(false);
    if (error) return setError(error.message ?? "That link didn't work. Ask for a new one.");
    setDone(true);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
        <CardDescription>You&apos;ll be signed out everywhere and asked to sign in again.</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit}>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">New password</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required autoFocus />
            <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters.</p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirm">New password again</Label>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6">
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? "Saving…" : "Change password"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
