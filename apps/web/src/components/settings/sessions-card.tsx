"use client";

import { authClient } from "@budget/auth/client";
import { describeAge, describeDevice, formatDateString, toLocalDateString } from "@budget/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LaptopIcon, SmartphoneIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const SESSIONS_KEY = ["auth", "sessions"] as const;

/** Where you are signed in: this device and any others, each with a way to sign it out. */
export function SessionsCard() {
  const queryClient = useQueryClient();
  const current = authClient.useSession();
  const [confirmingAll, setConfirmingAll] = useState(false);

  const sessions = useQuery({
    queryKey: SESSIONS_KEY,
    queryFn: async () => {
      const { data, error } = await authClient.listSessions();
      if (error || !data) throw new Error(error?.message ?? "Couldn't load your devices");
      return data;
    },
  });

  const refresh = () => void queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
  const revoke = useMutation({
    mutationFn: async (token: string) => {
      const { error } = await authClient.revokeSession({ token });
      if (error) throw new Error(error.message ?? "Couldn't sign that device out");
    },
    onSuccess: () => {
      toast.success("Signed out");
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });
  const revokeOthers = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.revokeOtherSessions();
      if (error) throw new Error(error.message ?? "Couldn't sign out your other devices");
    },
    onSuccess: () => {
      toast.success("Your other devices were signed out");
      setConfirmingAll(false);
      refresh();
    },
    onError: (e) => toast.error(e.message),
  });

  // "5 minutes ago" is measured from when the list was fetched (no clock read during render).
  const now = sessions.dataUpdatedAt;
  const list = sessions.data ?? [];
  const currentToken = current.data?.session.token;
  const ordered = [...list].sort((a, b) => Number(b.token === currentToken) - Number(a.token === currentToken) || +new Date(b.updatedAt) - +new Date(a.updatedAt));
  const others = list.filter((session) => session.token !== currentToken).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Where you&apos;re signed in</CardTitle>
        <CardDescription>Sign out any device you don&apos;t recognise. Signing out a device ends its session immediately.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {sessions.isPending ? (
          <Skeleton className="h-24" />
        ) : sessions.isError ? (
          <p className="text-sm text-destructive">Couldn&apos;t load your devices. Try refreshing the page.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {ordered.map((session) => {
              const device = describeDevice(session.userAgent);
              const isThis = session.token === currentToken;
              const phone = /iPhone|iPad|Android|Phone app/.test(device);
              const Icon = phone ? SmartphoneIcon : LaptopIcon;
              return (
                <li key={session.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2 font-medium">
                      {device}
                      {isThis && <Badge variant="secondary">This device</Badge>}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {session.ipAddress ? `${session.ipAddress} · ` : ""}
                      signed in {formatDateString(toLocalDateString(new Date(session.createdAt)))}
                      {!isThis && ` · active ${describeAge(now - +new Date(session.updatedAt)).toLowerCase()}`}
                    </span>
                  </div>
                  {!isThis && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(session.token)}
                      aria-label={`Sign out ${device}`}
                    >
                      Sign out
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {others > 0 && (
          <div>
            <Button variant="outline" onClick={() => setConfirmingAll(true)}>
              Sign out all other devices ({others})
            </Button>
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmingAll}
        onOpenChange={setConfirmingAll}
        title="Sign out all other devices?"
        description="Every device except this one is signed out right away and will need your password (and a code, if two-factor is on) to sign in again."
        confirmLabel="Sign them out"
        pendingLabel="Signing out…"
        pending={revokeOthers.isPending}
        onConfirm={() => revokeOthers.mutate()}
      />
    </Card>
  );
}
