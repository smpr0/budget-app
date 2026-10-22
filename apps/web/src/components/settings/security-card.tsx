"use client";

import { authClient } from "@budget/auth/client";
import { normalizeTotpCode } from "@budget/validators";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

type Flow = "enable" | "disable" | "codes";

export function SecurityCard() {
  const session = authClient.useSession();
  const [flow, setFlow] = useState<Flow | null>(null);

  const enabled = session.data?.user.twoFactorEnabled ?? false;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Two-factor sign-in
          {session.data && <Badge variant={enabled ? "secondary" : "outline"}>{enabled ? "On" : "Off"}</Badge>}
        </CardTitle>
        <CardDescription>
          Asks for a 6-digit code from an authenticator app (such as Google Authenticator, 1Password or Authy) after your password, so a stolen password isn&apos;t enough.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {session.isPending ? (
          <Skeleton className="h-9 w-40" />
        ) : enabled ? (
          <>
            <Button variant="outline" onClick={() => setFlow("codes")}>
              Get new recovery codes
            </Button>
            <Button variant="ghost" onClick={() => setFlow("disable")}>
              Turn off
            </Button>
          </>
        ) : (
          <Button onClick={() => setFlow("enable")}>Turn on two-factor</Button>
        )}
      </CardContent>

      {/* The dialog mounts only while open, so each flow starts from its first step. */}
      {flow && <TwoFactorDialog flow={flow} onClose={() => setFlow(null)} onChanged={() => void session.refetch()} />}
    </Card>
  );
}

function TwoFactorDialog({ flow, onClose, onChanged }: { flow: Flow; onClose: () => void; onChanged: () => void }) {
  type Step = "password" | "scan" | "codes";
  const [step, setStep] = useState<Step>("password");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[]>([]);

  const title = flow === "enable" ? "Turn on two-factor" : flow === "disable" ? "Turn off two-factor" : "New recovery codes";

  async function submitPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      if (flow === "enable") {
        const { data, error } = await authClient.twoFactor.enable({ password });
        if (error || !data || data.method !== "totp") return setError(error?.message ?? "Couldn't start. Check your password and try again.");
        setTotpUri(data.totpURI);
        setCodes(data.backupCodes);
        setStep("scan");
      } else if (flow === "disable") {
        const { error } = await authClient.twoFactor.disable({ password });
        if (error) return setError(error.message ?? "Couldn't turn it off. Check your password and try again.");
        toast.success("Two-factor sign-in is off");
        onChanged();
        onClose();
      } else {
        const { data, error } = await authClient.twoFactor.generateBackupCodes({ password });
        if (error || !data) return setError(error?.message ?? "Couldn't make new codes. Check your password and try again.");
        setCodes(data.backupCodes);
        setStep("codes");
      }
    } finally {
      setPending(false);
      setPassword("");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && step !== "codes" && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {step === "password" && (flow === "enable" ? "Confirm your password to begin." : flow === "disable" ? "Confirm your password to turn it off." : "Confirm your password. Your old codes stop working.")}
            {step === "scan" && "Scan this with your authenticator app, then enter the 6-digit code it shows."}
            {step === "codes" && "Save these one-time codes somewhere safe. Each works once if you lose your phone."}
          </DialogDescription>
        </DialogHeader>

        {step === "password" && (
          <form onSubmit={submitPassword} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="tf-password">Password</Label>
              <Input id="tf-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" variant={flow === "disable" ? "destructive" : "default"} disabled={pending || password === ""}>
                {pending ? "Checking…" : flow === "disable" ? "Turn off" : "Continue"}
              </Button>
            </DialogFooter>
          </form>
        )}

        {step === "scan" && totpUri && (
          <ScanStep
            totpUri={totpUri}
            onVerified={() => {
              onChanged();
              setStep("codes");
            }}
            onCancel={onClose}
          />
        )}

        {step === "codes" && <CodesStep codes={codes} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ScanStep({ totpUri, onVerified, onCancel }: { totpUri: string; onVerified: () => void; onCancel: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const secret = new URL(totpUri).searchParams.get("secret");

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(totpUri, { margin: 1, width: 192 }).then((url) => !cancelled && setQr(url));
    return () => {
      cancelled = true;
    };
  }, [totpUri]);

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const code = normalizeTotpCode(String(new FormData(event.currentTarget).get("code") ?? ""));
    if (!code) return setError("Enter the 6-digit code from your authenticator app.");
    setPending(true);
    const { error } = await authClient.twoFactor.verifyTotp({ code });
    setPending(false);
    if (error) return setError(error.message ?? "That code didn't work. Check the time on your phone and try again.");
    toast.success("Two-factor sign-in is on");
    onVerified();
  }

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      <div className="flex justify-center rounded-lg bg-white p-2">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL made in the browser, nothing to optimise
          <img src={qr} alt="QR code for your authenticator app" width={192} height={192} />
        ) : (
          <Skeleton className="size-48" />
        )}
      </div>
      {secret && (
        <p className="text-xs text-muted-foreground">
          Can&apos;t scan? Enter this key instead: <code className="break-all font-mono text-foreground">{secret}</code>
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="tf-code">6-digit code</Label>
        <Input id="tf-code" name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Checking…" : "Turn on"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function CodesStep({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const text = codes.join("\n");

  function download() {
    const url = URL.createObjectURL(new Blob([`Budget App recovery codes\nEach code works once.\n\n${text}\n`], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "budget-app-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-2 gap-2 rounded-lg border p-3 font-mono text-sm">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void navigator.clipboard.writeText(text).then(() => toast.success("Copied"));
          }}
        >
          Copy
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download}>
          Download
        </Button>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>I&apos;ve saved these codes. They won&apos;t be shown again.</span>
      </label>
      <DialogFooter>
        <Button type="button" onClick={onDone} disabled={!saved}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}
