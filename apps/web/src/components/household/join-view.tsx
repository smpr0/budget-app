"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

/** The page behind an invite link: who is inviting, what joining means, and a button to accept. */
export function JoinView({ token }: { token: string }) {
  const trpc = useTRPC();
  const router = useRouter();
  const refresh = useRefreshData();
  // A wrong or used link is an answer, not a glitch: don't retry it.
  const preview = useQuery(trpc.household.previewInvite.queryOptions({ token }, { retry: false }));
  const join = useMutation(
    trpc.household.join.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("You joined the household");
        router.replace("/dashboard");
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  if (preview.isPending) return <Skeleton className="h-48 max-w-lg" />;

  if (preview.isError) {
    return (
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle>This invite link doesn&apos;t work</CardTitle>
          <CardDescription>{preview.error.message}</CardDescription>
        </CardHeader>
        <CardFooter>
          <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
            Go to my dashboard
          </Link>
        </CardFooter>
      </Card>
    );
  }

  const { householdName, ownerName, canJoin, problems } = preview.data;

  return (
    <Card className="max-w-lg">
      <CardHeader>
        <CardTitle>
          {ownerName} invited you to {householdName}
        </CardTitle>
        <CardDescription>
          Joining means you see and manage the same accounts, transactions, budgets and goals. You can hide any account of yours
          by marking it private, and you can leave whenever you like and keep what&apos;s yours.
        </CardDescription>
      </CardHeader>
      {!canJoin && (
        <CardContent className="flex flex-col gap-2 text-sm">
          {problems.map((problem) => (
            <p key={problem} className="text-destructive">
              {problem}
            </p>
          ))}
          <p className="text-muted-foreground">
            To join, sign out and create a new account with this link, so nothing has to be merged.
          </p>
        </CardContent>
      )}
      <CardFooter className="gap-2">
        <Button disabled={!canJoin || join.isPending} onClick={() => join.mutate({ token })}>
          {join.isPending ? "Joining…" : "Join household"}
        </Button>
        <Link href="/dashboard" className={buttonVariants({ variant: "ghost" })}>
          Not now
        </Link>
      </CardFooter>
    </Card>
  );
}
