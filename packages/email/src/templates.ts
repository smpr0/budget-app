import type { EmailMessage } from "./sender";

export function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/** Only web links go into an email button: anything else (a `javascript:` URL, say) is refused. */
function safeUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Email links must be http or https");
  return parsed.toString();
}

type Parts = { subject: string; heading: string; paragraphs: string[]; button?: { label: string; url: string }; footer?: string };

/** One plain layout for every email: a heading, paragraphs, an optional button and a small print line. */
function render(to: string, parts: Parts): EmailMessage {
  const url = parts.button ? safeUrl(parts.button.url) : null;
  const text = [parts.heading, "", ...parts.paragraphs, ...(url && parts.button ? ["", `${parts.button.label}: ${url}`] : []), ...(parts.footer ? ["", parts.footer] : []), "", "FIRE — Financial Independence", "Build your freedom."].join("\n");
  const html = `<!doctype html>
<html><body style="margin:0;background:#FFF8EF;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#20242A">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFCF7;border-radius:12px;padding:28px">
<tr><td>
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(parts.heading)}</h1>
${parts.paragraphs.map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 14px">${escapeHtml(p)}</p>`).join("\n")}
${url && parts.button ? `<p style="margin:22px 0"><a href="${escapeHtml(url)}" style="background:#B84F28;color:#FFFFFF;text-decoration:none;padding:11px 18px;border-radius:8px;font-size:15px;display:inline-block">${escapeHtml(parts.button.label)}</a></p>
<p style="font-size:12px;color:#70665C;margin:0 0 14px;word-break:break-all">Or paste this link into your browser:<br>${escapeHtml(url)}</p>` : ""}
${parts.footer ? `<p style="font-size:12px;color:#70665C;line-height:1.5;margin:18px 0 0">${escapeHtml(parts.footer)}</p>` : ""}
</td></tr></table>
<p style="font-size:12px;color:#70665C;margin:14px 0 0"><strong>FIRE</strong> · Financial Independence<br>Build your freedom.</p>
</td></tr></table></body></html>`;
  return { to, subject: parts.subject, text, html };
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || "there";

export function passwordResetEmail(input: { to: string; name: string; url: string }): EmailMessage {
  return render(input.to, {
    subject: "Reset your FIRE password",
    heading: "Reset your password",
    paragraphs: [`Hi ${firstName(input.name)}, someone asked to reset the password for your FIRE account. The link works for one hour.`],
    button: { label: "Choose a new password", url: input.url },
    footer: "If you didn't ask for this, ignore this email: your password stays as it is.",
  });
}

export function verifyEmailEmail(input: { to: string; name: string; url: string }): EmailMessage {
  return render(input.to, {
    subject: "Confirm your email address",
    heading: "Confirm your email address",
    paragraphs: [`Hi ${firstName(input.name)}, confirm this address so you can get password resets and household invites here. The link works for one hour.`],
    button: { label: "Confirm my email", url: input.url },
    footer: "If you didn't create a FIRE account, ignore this email.",
  });
}

export function householdInviteEmail(input: { to: string; inviterName: string; householdName: string; url: string; expiresOn: string }): EmailMessage {
  return render(input.to, {
    subject: `${input.inviterName} invited you to ${input.householdName} on FIRE`,
    heading: `${input.inviterName} invited you to share ${input.householdName}`,
    paragraphs: [
      "Joining means you see and manage the same accounts, transactions, budgets and goals. You can hide any account of yours by marking it private, and you can leave whenever you like and keep what's yours.",
      `You need a new FIRE account with nothing in it (so nothing has to be merged). The link works once, until ${input.expiresOn}.`,
    ],
    button: { label: "Accept the invitation", url: input.url },
    footer: "If you weren't expecting this, ignore this email. Nothing happens unless you open the link and join.",
  });
}

export function newDeviceEmail(input: { to: string; name: string; device: string; ip: string | null; when: string }): EmailMessage {
  return render(input.to, {
    subject: "New sign-in to your FIRE account",
    heading: "New sign-in to your account",
    paragraphs: [
      `Hi ${firstName(input.name)}, your account was just signed in to from a device we haven't seen before.`,
      `Device: ${input.device}${input.ip ? ` · Address: ${input.ip}` : ""} · ${input.when}`,
      "If this was you, there is nothing to do.",
    ],
    footer: "If it wasn't you, change your password in Settings and sign out your other devices there.",
  });
}
