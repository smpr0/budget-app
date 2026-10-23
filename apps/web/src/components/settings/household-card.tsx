"use client";

import { formatDateString, toLocalDateString } from "@budget/core";
import { householdRenameInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckIcon, CopyIcon, MoreHorizontalIcon, PencilIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

const day = (value: Date) => formatDateString(toLocalDateString(new Date(value)));

type Member = { userId: string; name: string };
type Confirm = { kind: "leave" } | { kind: "remove"; member: Member } | { kind: "handover"; member: Member };

/** Who shares this household, and (for the owner) the invite links that bring someone in. */
export function HouseholdCard() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const household = useQuery(trpc.household.get.queryOptions());
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  // The link is only known right after it is created (the server keeps just a hash), so it is held here until dismissed.
  const [fresh, setFresh] = useState<{ url: string; expiresAt: Date } | null>(null);
  const [copied, setCopied] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");

  const done = (message: string) => () => {
    refresh();
    toast.success(message);
    setConfirm(null);
  };
  const failed = (e: { message: string }) => toast.error(e.message);

  const createInvite = useMutation(
    trpc.household.createInvite.mutationOptions({
      onSuccess: (invite, sent) => {
        refresh();
        setCopied(false);
        setFresh({ url: `${window.location.origin}/join/${invite.token}`, expiresAt: invite.expiresAt });
        if (sent?.email) {
          if (invite.emailed) toast.success(`Invitation emailed to ${sent.email}`);
          else toast.warning("Couldn't send the email. Copy the link and send it yourself.");
          setInviteEmail("");
        }
      },
      onError: failed,
    }),
  );
  const revoke = useMutation(trpc.household.revokeInvite.mutationOptions({ onSuccess: done("Invite link revoked"), onError: failed }));
  const leave = useMutation(trpc.household.leave.mutationOptions({ onSuccess: done("You left the household. Your own accounts came with you."), onError: failed }));
  const remove = useMutation(trpc.household.removeMember.mutationOptions({ onSuccess: done("Removed from the household"), onError: failed }));
  const handover = useMutation(trpc.household.transferOwnership.mutationOptions({ onSuccess: done("Ownership handed over"), onError: failed }));

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  }

  if (household.isPending) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Household</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-24" />
        </CardContent>
      </Card>
    );
  }
  if (household.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Household</CardTitle>
          <CardDescription>Couldn&apos;t load your household. Try refreshing the page.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const data = household.data;
  const alone = data.members.length === 1;
  const full = data.members.length >= data.maxMembers;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {data.name}
          {data.isOwner && (
            <Button variant="ghost" size="icon-sm" aria-label="Rename household" onClick={() => setRenaming(true)}>
              <PencilIcon />
            </Button>
          )}
        </CardTitle>
        <CardDescription>
          {alone
            ? "Invite your partner to share accounts, budgets and goals. You can keep any account private."
            : "Everyone here sees and manages the same accounts, transactions, budgets and goals, except accounts marked private."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <ul className="flex flex-col divide-y">
          {data.members.map((member) => (
            <li key={member.userId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  <span className="truncate">{member.name}</span>
                  {member.role === "owner" && <Badge variant="secondary">Owner</Badge>}
                  {member.isYou && <Badge variant="outline">You</Badge>}
                </span>
                <span className="text-xs text-muted-foreground">Joined {day(member.joinedAt)}</span>
              </div>
              {data.isOwner && !member.isYou && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${member.name}`} />}>
                    <MoreHorizontalIcon />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onClick={() => setConfirm({ kind: "handover", member })}>Make owner</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => setConfirm({ kind: "remove", member })}>
                      Remove from household
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </li>
          ))}
        </ul>

        {data.isOwner && (
          <div className="flex flex-col gap-3">
            {fresh && (
              <div className="flex flex-col gap-2 rounded-lg border p-3">
                <Label htmlFor="invite-link">Invite link</Label>
                <div className="flex gap-2">
                  <Input id="invite-link" readOnly value={fresh.url} onFocus={(event) => event.currentTarget.select()} />
                  <Button variant="outline" onClick={() => void copy(fresh.url)}>
                    {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Send it to the one person you want to invite. It works once, until {day(fresh.expiresAt)}, and is shown only now.
                  They need a new account with nothing in it, so nothing has to be merged.
                </p>
                <div>
                  <Button variant="ghost" size="sm" onClick={() => setFresh(null)}>
                    Done
                  </Button>
                </div>
              </div>
            )}

            {data.invites.length > 0 && (
              <ul className="flex flex-col divide-y text-sm">
                {data.invites.map((invite) => (
                  <li key={invite.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="text-muted-foreground">
                      Open invite link · created {day(invite.createdAt)} · expires {day(invite.expiresAt)}
                    </span>
                    <Button variant="outline" size="sm" disabled={revoke.isPending} onClick={() => revoke.mutate({ id: invite.id })}>
                      Revoke
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {full ? (
              <p className="text-sm text-muted-foreground">The household is full ({data.maxMembers} people).</p>
            ) : (
              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  createInvite.mutate(inviteEmail.trim() ? { email: inviteEmail.trim() } : undefined);
                }}
              >
                <Label htmlFor="invite-email">Email it to (optional)</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="invite-email"
                    type="email"
                    autoComplete="off"
                    placeholder="partner@example.com"
                    value={inviteEmail}
                    onChange={(event) => setInviteEmail(event.target.value)}
                  />
                  <Button type="submit" variant="outline" disabled={createInvite.isPending}>
                    {createInvite.isPending ? "Creating…" : inviteEmail.trim() ? "Email invite link" : "Create invite link"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}

        {!data.isOwner && (
          <div>
            <Button variant="outline" onClick={() => setConfirm({ kind: "leave" })}>
              Leave household
            </Button>
          </div>
        )}
      </CardContent>

      {renaming && <RenameDialog current={data.name} onClose={() => setRenaming(false)} onSaved={refresh} />}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={
          confirm?.kind === "leave"
            ? "Leave this household?"
            : confirm?.kind === "remove"
              ? `Remove ${confirm.member.name}?`
              : confirm?.kind === "handover"
                ? `Make ${confirm.member.name} the owner?`
                : ""
        }
        description={
          confirm?.kind === "leave"
            ? "You keep the accounts you own and their transactions, in a household of your own. Shared budgets, goals and rules stay with the others."
            : confirm?.kind === "remove"
              ? "They keep the accounts they own and their transactions, in a household of their own. Shared budgets, goals and rules stay here."
              : "They will be able to invite and remove people. You become a regular member and can leave later."
        }
        confirmLabel={confirm?.kind === "leave" ? "Leave" : confirm?.kind === "remove" ? "Remove" : "Make owner"}
        pendingLabel="Working…"
        pending={leave.isPending || remove.isPending || handover.isPending}
        onConfirm={() => {
          if (confirm?.kind === "leave") leave.mutate();
          else if (confirm?.kind === "remove") remove.mutate({ userId: confirm.member.userId });
          else if (confirm?.kind === "handover") handover.mutate({ userId: confirm.member.userId });
        }}
      />
    </Card>
  );
}

function RenameDialog({ current, onClose, onSaved }: { current: string; onClose: () => void; onSaved: () => void }) {
  const trpc = useTRPC();
  const [error, setError] = useState<string | null>(null);
  const rename = useMutation(
    trpc.household.rename.mutationOptions({
      onSuccess: () => {
        onSaved();
        toast.success("Household renamed");
        onClose();
      },
      onError: (e) => setError(e.message),
    }),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !rename.isPending && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Rename household</DialogTitle>
          <DialogDescription>Everyone in the household sees this name.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            const parsed = householdRenameInput.safeParse({ name: new FormData(event.currentTarget).get("name") });
            if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Enter a name");
            rename.mutate(parsed.data);
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="household-name">Name</Label>
            <Input id="household-name" name="name" defaultValue={current} maxLength={60} required autoFocus />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={rename.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={rename.isPending}>
              {rename.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
