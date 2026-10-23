"use client";

import { authClient } from "@budget/auth/client";
import { MIN_PASSWORD_LENGTH } from "@budget/validators";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "sign-in" | "sign-up";

const copy = {
  "sign-in": {
    title: "Welcome back",
    description: "Sign in to your account",
    submit: "Sign in",
    switchText: "Don't have an account?",
    switchLink: { href: "/sign-up", label: "Sign up" },
  },
  "sign-up": {
    title: "Create your account",
    description: "Start tracking your money in minutes",
    submit: "Create account",
    switchText: "Already have an account?",
    switchLink: { href: "/sign-in", label: "Sign in" },
  },
} as const;

/** Only allow same-site relative redirects. */
function safeNext(next: string | null) {
  return next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const text = copy[mode];
  // Carry the page they were heading to (an invite link, say) across to the other form.
  const next = searchParams.get("next");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));

    const { data, error } =
      mode === "sign-up"
        ? await authClient.signUp.email({ name: String(form.get("name")), email, password })
        : await authClient.signIn.email({ email, password });

    if (error) {
      setError(error.message ?? "Something went wrong. Please try again.");
      setPending(false);
      return;
    }

    // Two-factor is on for this account: the password was right, but there is no session until the code is checked.
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) {
      router.replace(`/two-factor?next=${encodeURIComponent(safeNext(searchParams.get("next")))}`);
      return;
    }

    router.replace(safeNext(searchParams.get("next")));
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{text.title}</CardTitle>
        <CardDescription>{text.description}</CardDescription>
      </CardHeader>
      <form onSubmit={onSubmit}>
        <CardContent className="flex flex-col gap-4">
          {mode === "sign-up" && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" autoComplete="name" required />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
              // Only creating a password has a length rule: an older, shorter password must still sign in.
              minLength={mode === "sign-up" ? MIN_PASSWORD_LENGTH : undefined}
              required
            />
            {mode === "sign-up" && <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters.</p>}
            {mode === "sign-in" && (
              <Link href="/forgot-password" className="text-xs text-muted-foreground underline-offset-4 hover:underline">
                Forgot your password?
              </Link>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6 flex flex-col gap-4">
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? "Please wait…" : text.submit}
          </Button>
          <p className="text-sm text-muted-foreground">
            {text.switchText}{" "}
            <Link href={next ? `${text.switchLink.href}?next=${encodeURIComponent(next)}` : text.switchLink.href} className="font-medium text-foreground underline-offset-4 hover:underline">
              {text.switchLink.label}
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}
