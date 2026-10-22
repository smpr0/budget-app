# Security

What protects your data, what was checked, what was fixed, and what is still open. Reviewed in Phase 9.1; update it when something changes. Architecture is in [`ARCHITECTURE.md`](ARCHITECTURE.md), working rules in [`CLAUDE.md`](../CLAUDE.md).

## The checks that run on every change

| Check | Where | What it catches |
| --- | --- | --- |
| Every API procedure rejects a signed-out caller | `packages/api/src/security.test.ts` | A new procedure added as public by accident. The list of public procedures is empty on purpose; adding one needs a person to edit the test and decide. |
| Every table of user data has a `user_id` that is removed with the user | same file | A new table that forgot to be scoped to a person (and would leave data behind when someone deletes their account). |
| No `console.log`, and `console.error` only in one reviewed place | same file | Logging data or secrets by accident. |
| Safe error log lines | `packages/api/src/error-log.ts` + test | See finding 1. |
| Rate limits | `packages/api/src/rate-limit.test.ts` | Expensive calls running in a loop. |
| Cross-user tests in every router's test file | `packages/api/src/*.test.ts` | One person reading or changing another's rows. |
| `pnpm audit --prod --audit-level=high` | CI, and every Monday | Known vulnerabilities in shipped packages. Two advisories in Expo's command-line tools are ignored (they are absent from the app; see CLAUDE.md). |
| `pnpm security:bundles` | run by hand after a build (see the script header) | Secrets or server-only code in what browsers and phones download. It looks for the real values of your secrets (read from `.env.local`, never printed) and for server-only names. |

## Findings of the Phase 9.1 review

1. **Error logs could contain data (fixed).** The API logged `error.message` and the underlying error in development. A database error's message holds the SQL text and its parameters (amounts, merchants, account ids), and errors from the bank library can carry tokens, so this broke the rule "never log transaction data or tokens". Now only unexpected failures are logged, as one line: the procedure, the error type and the database error code, never the message (`describeApiError`). Production used to log nothing; it now logs that safe line. Seeing the full error while debugging is opt-in on your own machine (`DEBUG_API_ERRORS=1`, development only).
2. **No limit on expensive calls (fixed).** `recurring.scan` (30 a minute) and the bank calls (`linkToken`, `exchange`, `sync`, `syncAll`; 10 a minute) are now limited per user (`limitedProcedure`).
3. **No security headers (fixed).** Every response now carries a Content-Security-Policy (only this site, plus Plaid Link's script and frames), `X-Content-Type-Options`, `X-Frame-Options: DENY` plus `frame-ancestors 'none'`, a referrer policy, a permissions policy and, in production, HSTS. `X-Powered-By` is removed. Checked on the running app: Plaid Link still loads with no policy violations, and the production build sends HSTS and no `unsafe-eval`.
4. **Sign-in was not throttled and passwords were weak-ish (fixed).** Better Auth's rate limiter is on: in production, 5 attempts a minute for sign-in, sign-up and change password, 3 for forgot password, 100 for everything else (checked on a production build: the sixth wrong sign-in gets 429). New passwords must be at least 10 characters (was 8; signing in has no length rule, so older passwords still work) and are checked against known breaches in production (Have I Been Pwned, k-anonymity: only the first five characters of the password's hash leave the server). Development skips the breach check so local test accounts with predictable passwords still work.
5. **Checked and fine:** every procedure requires a session; every table of user data is scoped and cascades from the user; Plaid access tokens are encrypted at rest (AES-256-GCM) and never returned or logged; the web and iOS bundles contain no secrets and no server code (the name `BETTER_AUTH_SECRET` appears in the better-auth library's own environment reader, which is only a name); session cookies are managed by Better Auth with its defaults (httpOnly, same-site, and `Secure` when the base URL is https; the flags were not independently inspected on a deployed site, so check them after the deploy); the phone's session cookie lives in the iOS Keychain; trusted origins are the app's own URL, the `budgetapp://` scheme, and Expo Go only outside production; environment variables are validated at startup.

## Still open (known, accepted for now)

- **`'unsafe-inline'` in the CSP for scripts and styles.** Next.js writes small inline scripts itself. A per-request nonce would remove it but turns off static rendering, so it is a later step.
- **Limiters count in memory.** On serverless hosting each instance counts separately and a restart forgets. They slow a runaway loop; they are not a defence against a determined attacker. A shared store (for example Redis or the database) is the next step, together with the deploy.
- **No email service.** There is no password reset or email verification, no new-device email code, no alerts, and household invites are links the owner sends. **To-do: add the email service after the deploy: Resend was chosen (free tier of about 3,000 emails a month; it needs a domain you own for the sender address)**, built behind a small sender interface so the provider can be swapped, and use it for these.
- **Two-factor sign-in is built (Phase 9.2):** authenticator app codes and 10 one-time recovery codes (no SMS), a second sign-in step on web and phone, turning it on and off with the password, and the plugin's account lockout (10 wrong codes in a row locks the account for 15 minutes). A device can be trusted for 30 days. 
- **Sessions and password (Phase 9.3):** Settings lists every signed-in device (browser and system from the user agent, IP, sign-in date, last active), signs out one device or all others, and changes the password (current password required, minimum 10 characters, other devices signed out by default). Last-active is refreshed by Better Auth at most once a day, so it is approximate; the current device shows no age. Not yet: data export and account deletion (9.4); owners requiring 2FA for a household; and recovery when the phone and the recovery codes are both lost (needs the email service and a support process).
- **No households yet** (Phase 9.5 to 9.7): everything is still scoped to a single user.
- **Encryption key handling.** `PLAID_TOKEN_ENCRYPTION_KEY` lives in the environment; losing it makes linked banks unreadable and there is no rotation process yet. Database encryption at rest and backups are the database host's job (Neon).
- **Bank data is read-only.** The app can read accounts and transactions but never moves money; Plaid's products used are Transactions only.
- **Not done:** an external penetration test, SOC 2, and a data-processing agreement with each vendor. Do these before storing other people's real data.
