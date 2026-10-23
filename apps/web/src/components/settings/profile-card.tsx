"use client";

import { authClient } from "@budget/auth/client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTRPC } from "@/trpc/react";

export function ProfileCard() {
  const trpc = useTRPC();
  const session = authClient.useSession();
  const [sending, setSending] = useState(false);
  const verified = session.data?.user.emailVerified;
  const { data: me, isPending, isError } = useQuery(trpc.user.me.queryOptions());

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile</CardTitle>
        <CardDescription>Your account details.</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        ) : isError ? (
          <p className="text-sm text-destructive">Couldn&apos;t load your profile.</p>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="truncate">{me.name}</dd>
            <dt className="text-muted-foreground">Email</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate">{me.email}</span>
              {session.data && (verified ? <Badge variant="secondary">Verified</Badge> : <Badge variant="outline">Not verified</Badge>)}
            </dd>
            {session.data && !verified && (
              <>
                <dt className="text-muted-foreground" />
                <dd className="flex flex-col gap-2">
                  <p className="text-xs text-muted-foreground">
                    Confirm your address so password resets and household invites reach you.
                  </p>
                  <div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={sending}
                      onClick={async () => {
                        setSending(true);
                        const { error } = await authClient.sendVerificationEmail({ email: me.email, callbackURL: "/settings" });
                        setSending(false);
                        if (error) toast.error(error.status === 429 ? "Too many requests. Wait a minute and try again." : "Couldn't send the email. Try again later.");
                        else toast.success("Check your email for a confirmation link");
                      }}
                    >
                      {sending ? "Sending…" : "Send confirmation email"}
                    </Button>
                  </div>
                </dd>
              </>
            )}
            <dt className="text-muted-foreground">Member since</dt>
            <dd>{me.createdAt.toLocaleDateString()}</dd>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
