"use client";

import { authClient } from "@budget/auth/client";
import { MIN_PASSWORD_LENGTH } from "@budget/validators";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRefreshData } from "@/lib/use-refresh-data";

export function PasswordCard() {
  const [open, setOpen] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Password</CardTitle>
        <CardDescription>Change the password you sign in with. You need your current password.</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Change password
        </Button>
      </CardContent>
      {/* The form mounts only while the dialog is open, so it always starts empty. */}
      {open && <ChangePasswordDialog onClose={() => setOpen(false)} />}
    </Card>
  );
}

function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const refresh = useRefreshData();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get("current") ?? "");
    const newPassword = String(form.get("new") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    const signOutOthers = form.get("others") === "on";

    if (newPassword.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters for the new password.`);
    if (newPassword !== confirm) return setError("The two new passwords don't match.");
    if (newPassword === currentPassword) return setError("The new password is the same as the current one.");

    setPending(true);
    const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: signOutOthers });
    setPending(false);
    if (error) return setError(error.message ?? "Couldn't change the password. Check your current password and try again.");

    toast.success(signOutOthers ? "Password changed. Other devices were signed out." : "Password changed");
    refresh();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>Choose a password you don&apos;t use anywhere else.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="pw-current">Current password</Label>
            <Input id="pw-current" name="current" type="password" autoComplete="current-password" required autoFocus />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pw-new">New password</Label>
            <Input id="pw-new" name="new" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required />
            <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters.</p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pw-confirm">New password again</Label>
            <Input id="pw-confirm" name="confirm" type="password" autoComplete="new-password" required />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="others" defaultChecked className="mt-0.5 size-4" />
            <span>
              Sign out my other devices
              <span className="block text-xs text-muted-foreground">Recommended: anyone using the old password is signed out.</span>
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Change password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
