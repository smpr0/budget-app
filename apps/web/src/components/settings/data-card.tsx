"use client";

import { authClient } from "@budget/auth/client";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/trpc/react";

/** Saves the bytes the server sent (base64) as a file, by clicking a temporary link. */
function download(base64: string, filename: string, type: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function DataCard() {
  const [open, setOpen] = useState<"export" | "delete" | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your data</CardTitle>
        <CardDescription>
          Download everything you&apos;ve put in the app, or delete your account. Both ask for your password again.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setOpen("export")}>
          Download my data
        </Button>
        <Button variant="destructive" onClick={() => setOpen("delete")}>
          Delete my account
        </Button>
      </CardContent>
      {/* The dialogs mount only while open, so their fields always start empty. */}
      {open === "export" && <ExportDialog onClose={() => setOpen(null)} />}
      {open === "delete" && <DeleteDialog onClose={() => setOpen(null)} />}
    </Card>
  );
}

/** Password, and the authenticator code when two-factor is on. */
function ProofFields({ twoFactor }: { twoFactor: boolean }) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="proof-password">Your password</Label>
        <Input id="proof-password" name="password" type="password" autoComplete="current-password" required autoFocus />
      </div>
      {twoFactor && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="proof-code">Authenticator code</Label>
          <Input id="proof-code" name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" required />
        </div>
      )}
    </>
  );
}

function proofFrom(form: FormData) {
  const code = String(form.get("code") ?? "").trim();
  return { password: String(form.get("password") ?? ""), ...(code ? { code } : {}) };
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const trpc = useTRPC();
  const twoFactor = authClient.useSession().data?.user.twoFactorEnabled ?? false;
  const [error, setError] = useState<string | null>(null);
  const exportData = useMutation(
    trpc.data.export.mutationOptions({
      onSuccess: (result) => {
        download(result.base64, result.filename, "application/zip");
        toast.success("Your data was downloaded");
        onClose();
      },
      onError: (e) => setError(e.message),
    }),
  );

  return (
    <Dialog open onOpenChange={(open) => !open && !exportData.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Download my data</DialogTitle>
          <DialogDescription>
            A ZIP file of spreadsheets (CSV): accounts, balance history, transactions, categories, rules, budgets, goals and bills. Bank
            logins and access tokens are never included.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            exportData.mutate(proofFrom(new FormData(event.currentTarget)));
          }}
        >
          <ProofFields twoFactor={twoFactor} />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={exportData.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={exportData.isPending}>
              {exportData.isPending ? "Preparing…" : "Download"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ onClose }: { onClose: () => void }) {
  const trpc = useTRPC();
  const router = useRouter();
  const session = authClient.useSession();
  const twoFactor = session.data?.user.twoFactorEnabled ?? false;
  const email = session.data?.user.email ?? "";
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const deleteAccount = useMutation(
    trpc.data.deleteAccount.mutationOptions({
      onSuccess: () => {
        // The account and its sessions are gone; this only clears the leftover cookie in the browser.
        void authClient.signOut().catch(() => undefined);
        router.replace("/sign-in");
        router.refresh();
      },
      onError: (e) => setError(e.message),
    }),
  );
  const matches = email !== "" && typed.trim().toLowerCase() === email.toLowerCase();

  return (
    <Dialog open onOpenChange={(open) => !open && !deleteAccount.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete my account</DialogTitle>
          <DialogDescription>
            This permanently deletes your account and all of your data, and disconnects your banks. It can&apos;t be undone. Download your
            data first if you want to keep a copy.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            deleteAccount.mutate({ ...proofFrom(new FormData(event.currentTarget)), confirmEmail: typed });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="delete-email">Type your email address ({email}) to confirm</Label>
            <Input id="delete-email" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" required />
          </div>
          <ProofFields twoFactor={twoFactor} />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={deleteAccount.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={!matches || deleteAccount.isPending}>
              {deleteAccount.isPending ? "Deleting…" : "Delete everything"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
