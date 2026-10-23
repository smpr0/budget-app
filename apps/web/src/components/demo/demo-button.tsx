"use client";

import { authClient } from "@budget/auth/client";
import { useMutation } from "@tanstack/react-query";
import { Loader2Icon, PlayIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTRPC } from "@/trpc/react";

/** Better Auth refuses a second anonymous sign-in; the person already has a demo session, which is fine here. */
const ALREADY_IN_DEMO = "ANONYMOUS_USERS_CANNOT_SIGN_IN_AGAIN_ANONYMOUSLY";

/**
 * "Try the demo": signs in as a throwaway demo user (no sign-up), has the server fill their household with sample
 * data, and opens the dashboard. Render it only when the demo is switched on (`isDemoEnabled()`, passed down by the page).
 */
export function DemoButton({
  children = "Try the demo",
  fullWidthOnPhone = false,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "disabled"> & { fullWidthOnPhone?: boolean }) {
  const router = useRouter();
  const trpc = useTRPC();
  const start = useMutation(trpc.demo.start.mutationOptions());
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  async function open() {
    setError(null);
    setWorking(true);
    try {
      const { error: signInError } = await authClient.signIn.anonymous();
      if (signInError && signInError.code !== ALREADY_IN_DEMO) throw new Error(signInError.message);
      await start.mutateAsync();
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Couldn't start the demo. Please try again.");
      setWorking(false);
    }
  }

  return (
    <span className={cn("inline-flex flex-col items-center gap-1", fullWidthOnPhone && "max-sm:flex max-sm:w-full")}>
      <Button {...props} className={cn(fullWidthOnPhone && "max-sm:w-full", className)} onClick={open} disabled={working}>
        {working ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
        {working ? "Setting up your demo…" : children}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
