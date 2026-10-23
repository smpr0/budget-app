# Add account: connect or add manually

Prepared October 23, 2026. Planning only. Each phase below is a separate branch and pull request, small enough to hand to a
smaller model one at a time. Do them in order: later phases build on earlier ones.

**Status (October 23, 2026):** Phases 1, 2, 3a, 4 and 5 (company, grants and the Manage equity dialog) are built on this
branch and verified in the browser (desktop and 375px) against a local database. Not built: Phase 3b (an
investments & loans Link flow; needs Plaid Investments/Liabilities access, so those tiles currently open the same Link as
banking), the vesting chart (5b), phone UI for equity, and the new screenshots under `docs/screenshots/`.

Reference: the three supplied screenshots (Add an account home, Company equity form, Add Manual Account picker) and
Monarch's help article "Connect or Manually Add Accounts". Build our own UI from shadcn/ui; don't copy their bank logos or
wording one to one.

## Where we are today

- **Add account** on the Accounts page (`apps/web/src/components/accounts/accounts-view.tsx:125`) opens
  `account-dialog.tsx`: one form with Name, Type (8 types), Institution, Starting balance, Credit limit.
- **Connect a bank** lives only in Settings (`apps/web/src/components/settings/bank-connections-card.tsx`), through
  Plaid Link (`react-plaid-link`) and `bank.linkToken` / `bank.exchange` in `packages/api/src/routers/bank.ts`. Link token
  asks for `Products.Transactions` only (`packages/api/src/plaid.ts:88`).
- **Account types** (`packages/core/src/accounts.ts`): checking, savings, cash, credit_card, loan, investment,
  real_estate, other. Postgres enum `account_type` (`packages/db/src/schema/finance.ts:34`). Groups: `ACCOUNT_GROUPS`.
- **CSV import** of transactions exists at `/transactions/import`.
- No vehicles, valuables, mortgage, other-liability types; no company equity; no balance-history import.

## Target experience

```
Add an account (dialog)
├─ [Search institutions…]          → opens Plaid Link (its first screen is institution search)
├─ Banks & credit cards   N added  → Plaid Link (banking)
├─ Investments & loans    N added  → Plaid Link (investments & loans; Phase 3b)
├─ Real estate, crypto, and more   → Manual picker, preset to the "more" kinds
├─ Company equity  [New]  N added  → Company equity form (Phase 5)
├─ Import transaction & balance history → /transactions/import
└─ (Add manual account)            → Manual picker
      Asset:     Cash · Investments · Real estate · Vehicles · Valuables · Other assets
      Liability: Credit card · Mortgage · Loans · Other liabilities
      → the account form, type preset, fields for that kind
```

The dialog is one component with a back arrow between steps (like the screenshots). On phones it fills the screen width
(375px) with no horizontal scroll.

### Out of scope (say no, don't stub)

- **Zillow / automatic home value.** No data source. Real estate stays a manual value.
- **Manual holdings with live prices, crypto prices.** Holdings are deferred beyond V1
  (`docs/INVESTMENTS-IMPLEMENTATION-PLAN.md`). "Crypto" is a manual balance (Other assets).
- **Grant document upload and auto-fill.** That is AI, which the project skips on purpose.
- **Choosing a data provider.** Plaid is the only one.
- **Balance-history import.** Balances are derived (opening + transactions), there is no table for balance snapshots.
  The import tile goes to the existing transactions import. Revisit when balance snapshots exist.
- **Bank logos.** No third-party logos (trademarks; the CSP blocks external images). Use lucide icons.

---

## Phase 1: new account types (branch `feat/account-types-more`)

Goal: the types the Manual picker needs exist everywhere (web, phone, reports).

1. `packages/core/src/accounts.ts`
   - Add to `ACCOUNT_TYPES` (append at the end, order matters for the Postgres enum): `vehicle`, `valuables`,
     `mortgage`, `other_liability`.
   - Labels: Vehicle, Valuables, Mortgage, Other liability. Change `other` label to "Other asset".
   - `isLiability`: true for `credit_card`, `loan`, `mortgage`, `other_liability`.
   - `ACCOUNT_GROUPS`: `mortgage` joins `loans`; `vehicle` and `valuables` join `other` (relabel the group "Other
     assets"); add `{ key: "other_liabilities", label: "Other liabilities", types: ["other_liability"], side: "liability" }`
     and add `"other_liabilities"` to `AccountGroupKey`.
2. Grep every use of `AccountGroupKey`, `ACCOUNT_GROUPS`, `ACCOUNT_TYPE_LABELS`, `accountGroupOf` and any
   `switch` / `Record<AccountType, …>` (TypeScript will flag the Records). Known places: `account-overview.ts`,
   `account-list.ts`, `net-worth-chart.ts`, `accounts-view.tsx`, `net-worth-card.tsx`, `filters-panel.tsx`,
   `recurring-filters.tsx`, `apps/mobile/src/app/(app)/account-form.tsx`, `apps/mobile/src/app/(app)/(tabs)/accounts.tsx`.
   The Accounts page hides the "Other" tab when empty; do the same for "Other liabilities".
3. Colour token `--viz-other-liabilities` in `apps/web/src/app/globals.css` (light and dark), next to the other
   `--viz-*` account-group tokens. Pick a muted colour distinct from loans and credit cards.
4. `packages/core/src/plaid.ts` `mapPlaidAccountType`: `loan` with subtype `mortgage` → `mortgage`; keep other loans
   → `loan`.
5. Schema: the enum reads `ACCOUNT_TYPES`, so just run `pnpm db:generate --name more-account-types` (should produce
   `0021_more-account-types.sql` with `ALTER TYPE "account_type" ADD VALUE …`) and `pnpm db:migrate`. Commit the SQL.
6. `account.create/update` keep clearing `credit_limit_cents` for anything but credit cards (already true; add a test
   for `mortgage`).
7. Tests (core): `isLiability` for the new types; every `ACCOUNT_TYPES` entry is in exactly one group; `summarizeNetWorth`
   with a mortgage and a vehicle; `mapPlaidAccountType("loan","mortgage")`. Update `account-overview.test.ts` snapshots
   for the new group.
8. Docs: BRD (accounts requirement: new types), FEATURES, ARCHITECTURE (the type list), screenshots of the Accounts page
   if the tabs changed.

Done when: an account of each new type can be added through the existing form (web and phone), shows in the right group
and sign on the Accounts page and in net worth.

## Phase 2: the Add account dialog and Manual picker (branch `feat/add-account-dialog`)

Goal: screenshots 1 and 3 work, minus Plaid and equity (those tiles open what exists today).

1. **Core** (`packages/core/src/add-account.ts`, with tests):
   - `MANUAL_ACCOUNT_KINDS`: ordered list of `{ key, label, side: "asset" | "liability", types: AccountType[] }`:
     cash → [checking, savings, cash]; investments → [investment]; real_estate → [real_estate]; vehicles → [vehicle];
     valuables → [valuables]; other_assets → [other]; credit_card → [credit_card]; mortgage → [mortgage];
     loans → [loan]; other_liabilities → [other_liability]. Test: every `ACCOUNT_TYPES` entry appears exactly once and
     `side` matches `isLiability`.
   - `addAccountCounts(accounts: { type; plaidItemId: string | null }[])` → `{ banking, investmentsLoans, more }`:
     banking = connected checking/savings/cash/credit_card; investmentsLoans = connected investment/loan/mortgage;
     more = manual real_estate/vehicle/valuables/other/other_liability. Check what `account.list` returns for the
     "connected" flag (`plaidItemId` or similar) and use that; add the field to the list output if missing.
2. **Split the form.** Move `AccountForm` out of `account-dialog.tsx` into `apps/web/src/components/accounts/account-form.tsx`
   and export it. New optional prop `typeChoices?: AccountType[]`: when it has one entry, hide the Type select; when
   several, show only those (Cash → Checking/Savings/Cash). `AccountDialog` (edit) keeps using it unchanged.
   Per-kind wording for the balance field: vehicle "Estimated value", valuables "Estimated value", mortgage/loan/other
   liability "Amount owed". Put the label/help-text choice in core (`balanceFieldText(type)`, tested) instead of the
   nested ternaries.
3. **New dialog** `apps/web/src/components/accounts/add-account/add-account-dialog.tsx` (client). State
   `step: "home" | "manual" | { form: ManualKindKey }`. Header: title, back arrow when not on home, close.
   - `home-step.tsx`: search input (disabled placeholder until Phase 3), tiles (`TileButton`: title, "N added" line,
     lucide icon cluster, chevron). Tiles for Plaid show only when `bank.status.configured`; otherwise one muted line
     "Bank connections aren't set up on this server". Company equity tile hidden until Phase 5. Import tile is a
     `Link` to `/transactions/import`. "Add manual account" is an outline button at the bottom.
   - `manual-step.tsx`: two labelled sections (Asset, Liability) of rows with a lucide icon each (Banknote, TrendingUp,
     Home, Car, Gem, ArrowUp, CreditCard, Home, FileText, ArrowDown), from `MANUAL_ACCOUNT_KINDS`.
   - Form step renders `AccountForm` with `typeChoices` from the kind; on save, close the dialog.
   - "Real estate, crypto, and more" opens the manual step (scroll/focus not needed).
4. `accounts-view.tsx`: both "Add account" buttons open `AddAccountDialog`; a group tab's "+ add" still opens the form
   directly with that type (skip the picker). Keep `AccountDialog` for editing.
5. Accessibility: tiles and rows are `<button>`s with visible focus; the dialog title changes per step; Escape closes.
6. Docs: BRD 4.x accounts (new acceptance criteria) and 8.3 screen map; screenshots `accounts-add-home(.png/-mobile)`,
   `accounts-add-manual(-mobile)`; `docs/flows.md` "Add an account" flow with Mermaid; FEATURES.

Done when: on desktop and at 375px you can reach every manual kind, add it, and land back on the Accounts page with it
listed. No Plaid change yet.

## Phase 3: connect banks from the dialog (branch `feat/add-account-plaid`)

### 3a. Reuse the existing Link flow (required)

1. Extract the Link logic from `bank-connections-card.tsx` into `apps/web/src/components/bank/use-plaid-connect.tsx`:
   a hook `usePlaidConnect()` returning `{ start(itemId?: string), busy, launcher }` where `launcher` is the
   `<PlaidLauncher>` element to render. It owns `bank.linkToken`, `bank.exchange`, the toasts and `useRefreshData`.
   Settings card switches to the hook (no behaviour change; its tests/screens stay the same).
2. Home step: "Banks & credit cards", "Investments & loans" and the search box all call `start()`. The search box is a
   button-like input ("Search 13,000+ institutions…"): click or Enter opens Link, whose first screen is Plaid's own
   institution search. Don't pass the typed text (Plaid Link can't take it). Close our dialog while Link is open; on
   success toast as today and leave the dialog closed.
3. Optional upgrade, only if `PlaidEmbeddedLink` is exported by the installed `react-plaid-link` (check
   `apps/web/node_modules/react-plaid-link`) and Plaid's docs confirm Embedded Institution Search is enabled for the
   account: render it in the home step instead of the fake search box. Otherwise skip.

### 3b. Investments & loans products (optional, needs Plaid Dashboard access first)

Plaid Link hides institutions that don't support the requested products, so a Transactions-only token misses some
brokerages and loan servicers. Before coding, confirm in Plaid's docs and Dashboard that Investments and Liabilities
are enabled for the account (they cost extra on the Trial plan). Then:

1. `bankLinkTokenInput` (validators) gets `purpose: z.enum(["banking", "investments_loans"]).default("banking")`.
2. `PlaidGateway.createLinkToken(userId, accessToken, purpose)`: banking → `products: [Transactions]`;
   investments_loans → the product set Plaid's docs recommend for balance-only investment/loan linking (expected:
   `products: [Investments]` plus `required_if_supported_products: [Transactions]` or `optional_products`). Update mode
   (access token) stays as is.
3. `syncItem`: an item without the Transactions product must still refresh balances. Catch Plaid's
   "product not supported/not enabled" codes in the transactions part (same pattern as `PRODUCT_NOT_READY` in
   `sync.ts:51`), skip transactions, still re-match balances and save. Add the codes to the `PlaidApiError` mapping.
   Never fetch holdings (deferred).
4. Tests with the fake gateway: purpose reaches the gateway; an item whose transaction sync fails with the
   unsupported code still updates balances and ends `status: "ok"`; second user can't use another's item.

Docs: BRD bank-sync requirement, flows "Connect a bank" (now from Add account), screenshots of the home step with
Plaid on. ARCHITECTURE: `usePlaidConnect`, the purpose parameter.

## Phase 4: import tile wording (small, can ride with Phase 3)

The tile says "Import transactions" / "From a CSV file" (not "balance history" until it exists) and links to
`/transactions/import`. If the import page has an account picker, pass `?accountId=` only if it already supports it.

## Phase 5: company equity (branch `feat/company-equity`; the biggest phase, consider 5a/5b PRs)

Goal: screenshot 2. Track a company's shares/options/RSUs and see their value in net worth.

### Data rules (decide in core, test them)

- Per-share prices can be fractions of a cent (409A of $0.0412). Store them as **integer micro-dollars**
  (`bigint`, 1 = $0.000001), never floats. Add `parsePriceToMicros` / `formatMicros` to core with tests (decimal text
  in, like `parseAmountToCents`; reject more than 6 decimals). Share counts are integers (`bigint` mode number).
- Value in cents = round(shares × price_micros / 10_000), done in integer math (BigInt inside the function if the
  product can exceed 2^53).
- Valuation method `fmv_409a | preferred | custom`, **fixed after creation** (the API refuses a change). The price for the
  chosen method can be updated any time.
- Grants (5b): `type: options | rsu | shares`, quantity, strike price (options only), grant date, vesting: cliff months,
  total months, frequency (monthly | quarterly | annually). `vestedQuantity(grant, today)` (core never reads the clock;
  callers pass today). Value of options = max(0, price − strike) × vested; RSUs and shares = price × vested (shares are
  all vested). Unvested value reported separately.

### Schema (`packages/db/src/schema/equity.ts`, household-scoped)

- `equity_companies`: id, household_id, user_id, account_id (FK accounts, cascade delete), name, status
  (`private | public`), employment_status (nullable enum: `current | former`), start_date (date, nullable),
  valuation_method, fmv_price_micros, preferred_price_micros, custom_price_micros (nullable each),
  latest_funding_round (nullable enum: pre_seed, seed, series_a … series_e_plus, ipo), fully_diluted_shares (nullable),
  created_at, updated_at.
- `equity_grants` (5b): id, household_id, user_id, company_id (cascade), type, quantity, strike_price_micros,
  grant_date, cliff_months, vesting_months, vesting_frequency.
- New account type `company_equity` (asset, group "Investments") added the Phase 1 way (append to `ACCOUNT_TYPES`,
  generate the enum migration). It is excluded from the Manual picker and the account form type list.
- Add both tables to `security.test.ts`'s household-scoped list.

### Balance

The account's balance is derived like every account (opening + transactions). Equity accounts have no transactions;
whenever the company or a grant changes, the API recomputes the vested value and writes it to the account's
`opening_balance_cents` (the same technique bank sync uses to re-match balances). "Associate with an existing account"
links the company to an existing asset account instead of creating one; then that account's balance is left alone and
the equity value is shown on the company only (say so in the form help text).

### API (`packages/api/src/routers/equity.ts`, register in `root.ts`)

`equity.list`, `equity.get`, `equity.createCompany` (creates the `company_equity` account unless linked),
`equity.updateCompany` (no method change), `equity.deleteCompany` (deletes the created account too, not a linked one),
and in 5b `equity.addGrant/updateGrant/deleteGrant`. Zod schemas in `packages/validators` (shared with the form).
Every query filters `ctx.scope.householdId`; respect `visibleAccount` for the linked account. Tests in
`packages/api/src/equity.test.ts`, including a second user who cannot read or change the first's company.

### Web

- `apps/web/src/components/accounts/add-account/equity-step.tsx`: the form in screenshot 2. Company name; status
  radio; employment status select; start date; valuation method radios with the fixed-method warning callout; price
  field under the chosen method; "Optional" section: associate account select (asset accounts only), preferred price,
  latest funding round, fully diluted shares. Submit "Add company".
- Home tile "Company equity" with a "New" badge and "N added" (count of companies).
- 5b: a company detail page or sheet from the account row: grants list, add grant form, a vesting chart (vested vs
  unvested over time) built with the charts rules (`ChartCard`, `--viz-*`, table twin, schedule maths in core).
- Phone: equity accounts show as investment balances; editing is web-only (like goals).

Docs: BRD new requirement (company equity), screenshots `accounts-add-equity(-mobile)`, flows "Add company equity",
FEATURES (API reference), ARCHITECTURE (tables, micro-dollar prices, balance write-through).

---

## For every phase

- Follow `CLAUDE.md`: logic in `@budget/core` with Vitest tests, data through tRPC, `protectedProcedure`, household
  scoping, cents/micros never floats, Server Components by default.
- Run `pnpm lint && pnpm typecheck && pnpm test && pnpm build` before calling a phase done.
- Check the UI in the browser preview at desktop width and 375px (light and dark).
- End the PR with: "BRD updated: …; screenshots: …; flows: …".
