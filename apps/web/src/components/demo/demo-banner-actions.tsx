"use client";

import { authClient } from "@budget/auth/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";

export function DemoBannerActions() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  /** Deletes the demo user and its sample data now (it would expire anyway), then goes back to the start page. */
  async function exitDemo() {
    setLeaving(true);
    const { error } = await authClient.deleteAnonymousUser();
    if (error) await authClient.signOut();
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      {/* The sign-up page keeps the demo session; signing up deletes the demo user (nothing is carried over). */}
      <Link href="/sign-up" className={buttonVariants({ size: "sm" })}>
        Create your own account
      </Link>
      <Button size="sm" variant="outline" onClick={exitDemo} disabled={leaving}>
        {leaving ? "Leaving…" : "Exit demo"}
      </Button>
    </div>
  );
}
