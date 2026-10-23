// Sends one real test email through Resend, to prove the key and sender work:
//   pnpm --filter @budget/email send-test you@yourdomain.com
// Without a verified domain, Resend only delivers to the email address of your own Resend account.
import { createResendSender, passwordResetEmail } from "./index";

const to = process.argv[2];
const apiKey = process.env.RESEND_API_KEY;
if (!to || !apiKey) {
  process.stderr.write("Usage: send-test <address>  (RESEND_API_KEY must be set in .env.local)\n");
  process.exit(1);
}

const sender = createResendSender({ apiKey, from: process.env.EMAIL_FROM || undefined });
const mail = passwordResetEmail({ to, name: "there", url: "http://localhost:3000/reset-password?token=this-is-only-a-test" });
mail.subject = "Budget App test email";

sender
  .send(mail)
  .then(() => process.stdout.write("Sent. Check the inbox (and spam).\n"))
  .catch((error: Error) => {
    process.stderr.write(`Not sent: ${error.message}\n`);
    process.exit(1);
  });