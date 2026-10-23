# Plan: "Try the demo" (demo mode without signing up)

> **Status: implemented on `feat/demo-mode`.** Where the code differs from this plan: the migration is `0021_demo_users`;
> `deleteExpiredDemoUsers` and the `demo:cleanup` script live in `@budget/db` (not `@budget/api`); no `onLinkAccount`
> hook is needed because the household cascades from the user; "Exit demo" uses Better Auth's `deleteAnonymousUser`.
> The current behaviour is described in `docs/FEATURES.md` ("Demo mode") and `docs/flows.md` (flow 19).

A **Try the demo** button on the landing page (and the sign-in page) opens the app straight away, signed in as a
throwaway demo user whose household is filled with realistic sample data, so every page (Dashboard, Accounts,
Transactions, Budget, Cash flow, Reports, Recurring, Goals, Forecasting) has something to show. A banner inside the app
says it is a demo and offers "Create your own account" and "Exit demo".

This file is written so each step can be run by a cheaper model in its own session. **How to run a step:** start a new
session in this repository and paste:

> Read `docs/plans/demo-mode.md` and `CLAUDE.md`. Do **Step N** only, exactly as written. Run the checks listed under
> that step, fix failures, then commit with the message given. Don't start the next step.

Recommended model per step is given (Haiku = cheapest, Sonnet = middle). Use a stronger model only for the final review.

---

## Decisions (already made, don't revisit)

1. **One fresh demo user per visitor**, not a shared demo account. Each visitor gets their own household, so they can
   add, edit and delete freely and never see another visitor's changes. No "read-only" mode is needed.
2. **Better Auth's `anonymous` plugin** (`better-auth/plugins`, present in the installed 1.7.12) creates the user and the
   session cookie. It adds an `isAnonymous` boolean to the `user` table. "Demo user" means `session.user.isAnonymous`.
3. **Sample data is built by pure code in `@budget/core`** (`buildDemoData(today)`, deterministic, no clock, no
   `Math.random`) and written by `@budget/api` (`seedDemoHousehold`). After writing, the API runs the real
   `scanRecurring` so recurring bills are detected the same way as for real users.
4. **Demo users can't**: link a bank, export data, invite or join a household, change password / 2FA / email, or receive
   any email. Everything else works.
5. **Demo users expire after 24 hours** and are deleted (user row cascades; household deleted like `data.deleteAccount`).
   "Exit demo" signs out; the leftover user is deleted by the same cleanup.
6. **No data carry-over** to a real account: "Create your own account" signs out and goes to `/sign-up`.
7. **On/off switch**: optional env var `DEMO_MODE` (`on` | `off`). Default: `on` outside production, `off` in
   production unless set to `on`. When off, the button is hidden and `/sign-in/anonymous` + `demo.start` refuse.
8. **Web only.** The phone app is out of scope.

## Flow (target)

```mermaid
sequenceDiagram
  participant V as Visitor
  participant W as Web (landing page)
  participant A as Better Auth
  participant T as tRPC demo.start
  V->>W: Click "Try the demo"
  W->>A: authClient.signIn.anonymous()
  A-->>W: Session cookie (user.isAnonymous = true)
  W->>T: demo.start()
  T->>T: delete expired demo users, seedDemoHousehold(scope, today), scanRecurring
  T-->>W: { ok: true }
  W->>V: router.push("/dashboard") with demo banner
```

---

## Step 0. Branch and install (Haiku)

- `git switch -c feat/demo-mode` from an up-to-date `main`.
- `pnpm install` (this worktree has no `node_modules` yet).
- Confirm the plugin exists: `packages/auth/node_modules/better-auth/dist/plugins/anonymous` (or search
  `node_modules/.pnpm/better-auth@1.7.12*`). If it is missing, **stop and report**; don't pick another approach.
- Done when: `pnpm typecheck` passes on the untouched branch. No commit.

## Step 1. Demo data builder in core (Sonnet)

**File:** `packages/core/src/demo-data.ts` (+ `demo-data.test.ts`), exported from `packages/core/src/index.ts`.

`buildDemoData(today: string /* YYYY-MM-DD */): DemoData` returns plain objects only (no ids, no DB):

- `accounts`: each has a `key` (e.g. `"checking"`), `name`, `type` (from `ACCOUNT_TYPES`), `openingBalanceCents`,
  optional `creditLimitCents` (credit cards only). Cover every account group: checking, savings, 2 credit cards (with
  limits; one ~20% used, one ~45% so the utilization bands show), brokerage, 401(k), a house (`real_estate`), mortgage,
  car loan. Liabilities stored negative (use `startingBalanceToStored` if helpful).
- `transactions` for the **last 6 full months up to `today`** (never after today): `accountKey`, `date`, `amountCents`
  (signed, negative = out), `merchant`, `categoryName` (or null), optional `notes`.
  - Bi-weekly paycheck into checking; monthly rent/mortgage, utilities (variable amount), phone, internet, insurance,
    Netflix, Spotify, gym (same day each month, at least 3 charges each so `scanRecurring` detects them; include one
    price change > $1 and > 5% on a subscription in the latest month).
  - Groceries, dining, gas, coffee, shopping spread over the month with varied amounts. Use a small seeded PRNG
    (e.g. mulberry32 seeded from a constant) so output is identical for the same `today`. **No `Math.random`.**
  - A few uncategorized ones (so "Uncategorized" and rules have something to do).
- `transfers`: monthly checking → savings, monthly checking → each credit card (payment): `fromKey`, `toKey`, `date`,
  `amountCents` (positive).
- `splits`: 2 or 3 transactions (e.g. a "Costco" purchase) split across Groceries + Household; reference the
  transaction by index in `transactions`; parts sum exactly to the parent (check with `validateSplitAmounts`).
- `rules`: 2 or 3 (e.g. merchant contains "Starbucks" → Coffee). Use the same shape the `rule` router's input takes.
- `budgets`: for the current month, one amount per main expense and income category (`categoryName`, `amountCents`),
  rollover on 1 or 2. Make some categories over budget and some under.
- `goals`: "Emergency fund" linked to savings at 100% (`share_bps` 10000) with a target date ~1 year out; "Vacation"
  with a manual saved amount; match the `goal` router's create input.

**All category names must exist in `DEFAULT_CATEGORY_GROUPS`** (read it first; don't invent names).

**Tests** (Vitest, build `today` as a fixed date like `"2026-10-23"` *and* one run with today's real date):
same input → identical output; every date ≤ today and within 6 months; every `categoryName` exists in
`DEFAULT_CATEGORY_GROUPS`; all amounts are integers; split parts sum to parent; every `accountKey`/`fromKey`/`toKey`
exists; each recurring merchant has ≥ 3 charges; liabilities negative, credit limits only on credit cards.

Checks: `pnpm --filter @budget/core test`, `pnpm --filter @budget/core typecheck`, `pnpm lint`.
Commit: `Demo mode: deterministic sample data builder in core`.

## Step 2. Anonymous sign-in and the switch (Sonnet)

**Files:** `packages/auth/src/index.ts`, `packages/auth/src/env.ts`, `packages/auth/src/client.ts` (or wherever
`authClient` is built; search `createAuthClient`), `packages/db/src/schema/auth.ts` (regenerated), new migration,
`.env.example`, `turbo.json`.

1. Add `DEMO_MODE` (optional, `z.enum(["on","off"]).optional()`) to `packages/auth/src/env.ts`; export
   `isDemoEnabled()` = `DEMO_MODE === "on"` or (`DEMO_MODE` unset and `NODE_ENV !== "production"`). Add to
   `.env.example` (commented, with the default explained) and `turbo.json` `globalPassThroughEnv`. Optional var, so no CI
   placeholder needed.
2. Add `anonymous({ emailDomainName: "demo.budget-app.test" })` to `plugins` **only when `isDemoEnabled()`**. Read the
   plugin's options in `node_modules/better-auth/dist/plugins/anonymous` first. Leave `onLinkAccount` unset (no carry-over).
3. Rate limit: add `"/sign-in/anonymous": perMinute(5)` to `customRules`.
4. In `databaseHooks.session.create.after`, skip `noteSignIn` when the user is anonymous (look up `user.isAnonymous`
   or check the email domain). Make sure no verification email is sent for anonymous users (check `sendOnSignUp`
   doesn't fire for them; if it does, return early in `sendVerificationEmail` for the demo domain).
5. Client: add `anonymousClient()` to the browser `authClient` plugins.
6. Regenerate the auth schema (command in `CLAUDE.md`, "Two-factor" bullet: `pnpm dlx auth generate ...` with
   `.env.local` loaded and `DEMO_MODE` on so the plugin is included), then `pnpm db:generate --name demo_users` and
   `pnpm db:migrate`. **Check `git diff packages/db/src/schema/auth.ts`**: only an `is_anonymous` column should appear.
   If the generator rewrites other things, keep only that column.

Checks: `pnpm typecheck && pnpm --filter @budget/api test` (existing tests must still pass).
Commit: `Demo mode: Better Auth anonymous sign-in behind DEMO_MODE`.

## Step 3. API: seed, start, guard, cleanup (Sonnet)

**Files:** `packages/api/src/demo.ts`, `packages/api/src/routers/demo.ts`, `packages/api/src/root.ts`,
`packages/api/src/trpc.ts`, `packages/api/src/demo.test.ts`, plus guarded routers.

1. `trpc.ts`:
   - `isDemoUser(session)` = `session.user.isAnonymous === true`.
   - `nonDemoProcedure` = `protectedProcedure` that throws `FORBIDDEN` with message
     `"Not available in the demo. Create your own account to use this."` for demo users.
   - A variant for `limitedProcedure` (e.g. `limitedProcedure(name, limit, { noDemo: true })` or chain
     `.use(noDemo)`), whichever reads cleanest.
2. Switch these to the non-demo guard: `bank.linkToken`, `bank.exchange`, `bank.sync`, `bank.syncAll`, `bank.remove`,
   `data.export`, `data.deleteAccount`, `household.createInvite`, `household.previewInvite`, `household.join`,
   `household.leave`, `household.removeMember`, `household.transferOwnership`, `household.rename`. Any procedure that
   sends email: grep `ctx.email` in `packages/api/src` and guard those too.
3. `demo.ts`:
   - `seedDemoHousehold(db, scope, today)`: in one `db.transaction`. **No-op if the household already has an account**
     (idempotent; double-clicks are safe). Calls `seedDefaultCategories`, builds name → category id map, inserts
     accounts (key → id map), transactions (stamp `householdId`, `userId`, `updatedBy`), transfers (two legs sharing a
     `transfer_id`, same as `transfer.create` does; reuse its helper if there is one), splits, rules, budgets, goals +
     goal links. Afterwards (outside the transaction) run `scanRecurring({ db, scope, today })` and set every
     suggested item to `confirmed` except one left as "suggested" so the Suggested list has something.
     Prefer calling existing helpers over raw inserts where they exist; never duplicate a core rule.
   - `deleteExpiredDemoUsers(db, now)`: for each user with `isAnonymous = true` and `createdAt < now - 24h`: delete the
     user row, then their household (same order as `data.deleteAccount`). Returns the count.
4. `routers/demo.ts`, registered as `demo` in `root.ts`:
   - `demo.start`: `limitedProcedure("demo.start", { max: 3, windowMs: 60_000 })`; `FORBIDDEN` unless demo user and
     `isDemoEnabled()`; runs `deleteExpiredDemoUsers` (cheap housekeeping), then `seedDemoHousehold` with
     `toUtcDateString(new Date())`. Returns `{ ok: true }`.
   - `demo.status`: `protectedProcedure` query returning `{ isDemo: boolean }` (the web banner and Settings use it).
5. Script: `packages/api/src/demo-cleanup.ts` + `"demo:cleanup": "tsx src/demo-cleanup.ts"` in its `package.json`
   (loads env like the db scripts do). For the deploy later, this becomes a scheduled job; note it in docs.
6. `demo.test.ts` (use `test-utils.ts`; you may need a `createDemoUser` helper that inserts a user with
   `isAnonymous: true`):
   - `demo.start` fills a demo household: accounts, transactions, budgets, goals, confirmed recurring items exist, and
     `dashboard`, `budget.plan`, `report.netWorthPerformance`, `recurring.month`, `goal.list` all return non-empty.
   - Calling `demo.start` twice doesn't duplicate rows.
   - A normal user calling `demo.start` gets `FORBIDDEN`.
   - A demo user gets `FORBIDDEN` from each guarded procedure in point 2.
   - Two demo users can't see each other's rows (required by `CLAUDE.md`).
   - `deleteExpiredDemoUsers` deletes a 25-hour-old demo user and their household, and leaves a 1-hour-old demo user
     and a normal user untouched.
7. `security.test.ts` must still pass; if it lists every router/procedure, add `demo.*`.

Checks: `pnpm --filter @budget/api test`, `pnpm typecheck`, `pnpm lint`.
Commit: `Demo mode: demo.start seeds a sample household; demo users blocked from bank, export, households`.

## Step 4. Web: the "Try the demo" button (Sonnet or Haiku)

**Files:** `apps/web/src/components/demo/demo-button.tsx` (client), `apps/web/src/app/page.tsx`,
`apps/web/src/app/(auth)/sign-in/page.tsx`.

1. `DemoButton` (`"use client"`): on click → `authClient.signIn.anonymous()` → `demo.start` mutation via `useTRPC()` →
   `router.push("/dashboard")` and `router.refresh()`. Show "Setting up your demo…" with a spinner while working
   (seeding takes a second or two); disable the button meanwhile; on error show a toast/inline message
   ("Couldn't start the demo. Try again."). If the visitor already has a non-demo session, the sign-in call replaces it;
   that's fine on the landing page.
2. Landing page (`app/page.tsx`): add a slim top bar (Brand left; "Try the demo" + "Sign in" right) **and** a third
   hero button "Try the demo" next to "Get started". Render both only when `isDemoEnabled()` (import from
   `@budget/auth`... if that pulls server-only code into a client file, pass a boolean prop from the server page).
   Keep the page prerenderable: no session reads here.
3. Sign-in page: under the form, "Just looking? **Try the demo**" (same component, `variant="link"`), only when enabled.
4. Mobile-first: check at 375px that the top bar doesn't scroll horizontally (collapse to the button only).

Checks: `pnpm --filter @budget/web typecheck`, `pnpm lint`, then run `pnpm dev`, open http://localhost:3000, click the
button, land on a filled dashboard. Commit: `Demo mode: Try the demo button on the landing and sign-in pages`.

## Step 5. Web: demo banner and hiding blocked features (Sonnet or Haiku)

**Files:** `apps/web/src/components/demo/demo-banner.tsx`, `apps/web/src/app/(app)/layout.tsx`, settings cards in
`apps/web/src/components/settings/`, `apps/web/src/components/app-shell/nav-user.tsx` / `user-menu.tsx`, the bank-link
button(s) (grep `usePlaidLink`).

1. `DemoBanner` (server component reading the session via `getSession()`, rendered inside `<Suspense fallback={null}>`
   just above `{children}` in the `(app)` layout; never awaited at the top of the layout). Renders nothing for real
   users. For demo users: a full-width strip "You're exploring a demo with sample data. Changes are deleted after 24
   hours." with **Create your own account** (client: `authClient.signOut()` then `router.push("/sign-up")`) and
   **Exit demo** (`signOut()` then `router.push("/")`). Wraps nicely at 375px.
2. User menu: show "Demo user" instead of the generated email.
3. Settings: for demo users hide (or show disabled with "Not available in the demo") Password, Security (2FA), Sessions,
   Data (export / delete), Household invites, Bank connections, email verification prompts. Pass `isDemo` down from the
   server page; don't call a blocked procedure from the client.
4. Anywhere there's a "Connect a bank" button (Accounts page, empty states): hide for demo users.

Checks: typecheck, lint, then in the browser as a demo user: banner on every page, Settings shows no blocked cards,
Exit demo returns to `/` and `/dashboard` then redirects to sign-in.
Commit: `Demo mode: demo banner, demo user label, blocked settings hidden`.

## Step 6. Docs and screenshots (Haiku)

Required by the documentation rule in `CLAUDE.md`:

1. `docs/BRD.md`: new requirement in the right 4.x section ("Try the demo without an account"), status Done, acceptance
   criteria = Decisions 1 to 7 above; screen map / section 8 updated for the landing top bar and the banner; link the
   screenshots in 8.3.
2. `docs/screenshots/`: `demo-landing.png`, `demo-landing-mobile.png`, `demo-dashboard.png`,
   `demo-dashboard-mobile.png` (banner visible), `demo-settings.png`, `demo-settings-mobile.png`. Desktop and 375px.
   Demo data contains no private data, so take them as a demo user.
3. `docs/flows.md`: "Try the demo" flow as a numbered list plus the Mermaid diagram from this file.
4. `docs/FEATURES.md`: the feature, `demo.start` / `demo.status`, the blocked list, 24h expiry, `DEMO_MODE`,
   `pnpm --filter @budget/api demo:cleanup`.
5. `docs/ARCHITECTURE.md`: `user.is_anonymous`, why one user per visitor, where the sample data lives, cleanup needs a
   schedule after the deploy.
6. `CLAUDE.md` **and** `AGENTS.md` (keep identical): a short "Demo mode" bullet under Auth: anonymous plugin,
   `isDemoUser`, non-demo guard for anything touching banks, email, export or households, sample data in
   `buildDemoData` (keep it in sync when adding a feature so the demo shows it).
7. `docs/SECURITY.md`: new anonymous endpoint, its rate limit, and the guard list.

Commit: `Demo mode: docs, flows and screenshots`.

## Step 7. Final checks (Sonnet), then review (stronger model)

1. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`; fix any failure.
2. `DEMO_MODE=off pnpm build` and confirm the button is gone and `/api/auth/sign-in/anonymous` returns 404.
3. Manual pass at desktop and 375px: every nav page shows data as a demo user; adding / editing / deleting a
   transaction works; blocked actions are hidden.
4. Open the PR (`feat/demo-mode` → `main`), body ends with:
   `BRD updated: 4.x <requirement>, 8.x; screenshots: demo-*.png; flows: Try the demo`.
5. Run `/code-review high` on the PR with a stronger model (the guard list in Step 3 and the auth change in Step 2 are
   what to look at most closely).

## Risks to watch

- **Database growth on the public deploy:** each demo is a few hundred rows. Rate limits (5 anonymous sign-ins a minute
  per IP, 3 `demo.start` a minute per user) plus 24h cleanup keep it bounded; schedule `demo:cleanup` hourly after the
  deploy.
- **Missing a guard:** any future procedure that sends email, talks to Plaid or reaches outside the household must use
  the non-demo guard. The `CLAUDE.md` bullet in Step 6 is what keeps this from being forgotten.
- **Generated auth schema drift** in Step 2: only `is_anonymous` should change.
- **Dates:** demo data is relative to today, so it never looks stale; tests must not assume a fixed month.
