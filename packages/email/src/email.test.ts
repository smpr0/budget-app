import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { createOutbox, createResendSender, householdInviteEmail, isDeliverable, newDeviceEmail, passwordResetEmail, skipUndeliverable, verifyEmailEmail, escapeHtml } from "./index";

describe("isDeliverable", () => {
  it.each(["a@gmail.com", "someone@mail.example.co", "x@sub.domain.io"])("accepts %s", (address) => {
    expect(isDeliverable(address)).toBe(true);
  });

  it.each(["a@example.com", "a@example.org", "a@example.net", "a@mail.example", "dev@budget-app.test", "a@x.invalid", "a@localhost", "nope", "@x.com", "a@"])(
    "refuses %s",
    (address) => {
      expect(isDeliverable(address)).toBe(false);
    },
  );
});

describe("templates", () => {
  const url = "https://app.example/reset?token=abc&x=1";

  it("put the link in both the text and the HTML, escaped in the HTML", () => {
    const mail = passwordResetEmail({ to: "a@gmail.com", name: "Ann Lee", url });
    expect(mail.to).toBe("a@gmail.com");
    expect(mail.text).toContain(url);
    expect(mail.html).toContain("token=abc&amp;x=1");
    expect(mail.html).not.toContain("token=abc&x=1");
    expect(mail.subject).toBe("Reset your Budget App password");
    expect(mail.text).toContain("Hi Ann");
  });

  it("escape anything a person typed (names)", () => {
    const mail = householdInviteEmail({ to: "a@gmail.com", inviterName: '<script>alert("x")</script>', householdName: "A & B's <b>home</b>", url, expiresOn: "Oct 29, 2026" });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>home</b>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.html).toContain("A &amp; B&#39;s &lt;b&gt;home&lt;/b&gt;");
    // The subject is plain text: it carries the name as typed, not HTML.
    expect(mail.subject).toContain("<script>");
  });

  it("refuse links that aren't web links", () => {
    expect(() => verifyEmailEmail({ to: "a@gmail.com", name: "A", url: "javascript:alert(1)" })).toThrow();
    expect(() => verifyEmailEmail({ to: "a@gmail.com", name: "A", url: "not a url" })).toThrow();
  });

  it("describe a new sign-in without a link", () => {
    const mail = newDeviceEmail({ to: "a@gmail.com", name: "Ann", device: "Safari on iPhone", ip: "203.0.113.9", when: "Oct 22, 2026" });
    expect(mail.text).toContain("Safari on iPhone");
    expect(mail.text).toContain("203.0.113.9");
    expect(mail.text).toContain("change your password");
    expect(mail.html).not.toContain("<a ");
  });

  it("say what a household invite means and when it ends", () => {
    const mail = householdInviteEmail({ to: "a@gmail.com", inviterName: "Dev", householdName: "Dev's household", url, expiresOn: "Oct 29, 2026" });
    expect(mail.text).toContain("until Oct 29, 2026");
    expect(mail.text).toContain("new Budget App account with nothing in it");
  });

  it("escapeHtml handles the five characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});

describe("createResendSender", () => {
  const message = { to: "a@gmail.com", subject: "Hi", text: "text", html: "<p>html</p>" };

  it("posts the message to Resend with the key", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    await createResendSender({ apiKey: "re_secret", from: "Budget <noreply@x.dev>", fetchImpl }).send(message);

    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_secret");
    expect(JSON.parse(init.body as string)).toEqual({ from: "Budget <noreply@x.dev>", to: ["a@gmail.com"], subject: "Hi", html: "<p>html</p>", text: "text" });
  });

  it("fails with the status and Resend's error name, never the key, address or message", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ name: "validation_error", message: "a@gmail.com is not allowed" }), { status: 403 })) as unknown as typeof fetch;
    const error = await createResendSender({ apiKey: "re_secret", fetchImpl }).send(message).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("Email provider refused the message (403 validation_error)");
    expect((error as Error).message).not.toContain("re_secret");
    expect((error as Error).message).not.toContain("a@gmail.com");
  });

  it("copes with a reply that isn't JSON", async () => {
    const fetchImpl = vi.fn(async () => new Response("<html>bad gateway</html>", { status: 502 })) as unknown as typeof fetch;
    await expect(createResendSender({ apiKey: "k", fetchImpl }).send(message)).rejects.toThrow("(502 unknown_error)");
  });
});

describe("createOutbox and skipUndeliverable", () => {
  const message = { to: "a@gmail.com", subject: "Hello", text: "Open https://x.test/join/abc", html: "<p>x</p>" };

  it("remembers what was sent, and writes a readable file when given a folder", async () => {
    const folder = join(mkdtempSync(join(tmpdir(), "outbox-")), "mail");
    const outbox = createOutbox(folder);
    await outbox.send(message);
    expect(outbox.sent).toEqual([message]);
    expect(existsSync(folder)).toBe(true);
    const [file] = readdirSync(folder);
    expect(readFileSync(join(folder, file!), "utf8")).toBe("To: a@gmail.com\nSubject: Hello\n\nOpen https://x.test/join/abc\n");
  });

  it("drops mail to addresses that can never deliver, and passes the rest", async () => {
    const outbox = createOutbox();
    const sender = skipUndeliverable(outbox);
    await sender.send({ ...message, to: "dev@budget-app.test" });
    await sender.send(message);
    expect(outbox.sent.map((m) => m.to)).toEqual(["a@gmail.com"]);
  });
});
