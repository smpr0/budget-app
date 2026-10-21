"use client";

import { useQuery } from "@tanstack/react-query";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTRPC } from "@/trpc/react";

export function ProfileCard() {
  const trpc = useTRPC();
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
            <dd className="truncate">{me.email}</dd>
            <dt className="text-muted-foreground">Member since</dt>
            <dd>{me.createdAt.toLocaleDateString()}</dd>
          </dl>
        )}
      </CardContent>
    </Card>
  );
}
