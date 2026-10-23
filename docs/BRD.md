# FIRE — Financial Independence: Business Requirements Document

Oct 21, 2026 (written before the build); status and FIRE brand updated Oct 23, 2026

## 1. Executive summary

This BRD specifies **FIRE — Financial Independence**, a personal-finance platform: one place to see every account, track spending, budget, plan goals and manage money with a partner, on web, iOS and Android.

FIRE makes five promises: **Track** (net worth, spending, cash flow), **Budget** (flexible budgets), **Collaborate** (a partner or advisor), **Plan** (goals and forecasts) and **Assist** (an AI assistant over the user's own data). Requirements below are grouped into 15 modules and prioritised MoSCoW (Must, Should, Could).

| Item | Value |
| --- | --- |
| Document type | Business Requirements Document (BRD) |
| Product | FIRE: responsive web first, then iOS and Android |
| Version | 0.3: FIRE brand and Green light/dark theme; existing functional scope retained |
| Sources | Product research and general product knowledge |
| Approvers | Product owner, engineering lead, security lead (to be named) |

**How to read this document now.** The requirements, user stories, rules and acceptance criteria were written before anything was built. Each module in section 4 now also has a **Status as built** table (Done, Partly, Not built, or Deliberately not built), a short **Acceptance criteria check** that says which criteria are verifiably met and where (a test file or a screenshot), and requirements for capabilities that were built but were not in the original list (marked "added after build"). The product is a web app first (Phases 0 to 9 built; see section 7); the iPhone app exists but has not been run on a real device. Two things were **deliberately not built**: the AI assistant and AI categorisation (module 4.13, CAT-5), and a credit score. Where the app differs from the original design, [`flows.md`](flows.md) and [`screenshots/`](screenshots/) show the built version; the images in [`brd-images/`](brd-images/) are the original design references and are kept. Rule for the future: every user-visible change updates this document, the screenshots and `flows.md` in the same branch (see [`CLAUDE.md`](../CLAUDE.md)).

## 2. Objectives, success metrics and scope

The business goal is a product people keep using: their whole financial picture appears within minutes, and they stay because the weekly review habit is easy.

| Objective | Metric | Target (proposed) |
| --- | --- | --- |
| Fast time to value | Median time from sign-up to first synced account | < 5 minutes |
| Retention | Users still active at 12 months | ≥ 70% |
| Data quality | Transactions auto-categorised correctly (no user change) | ≥ 85% |
| Connection health | Linked institutions syncing without error | ≥ 95% |
| Engagement | Weekly active / monthly active users | ≥ 50% |
| Couples adoption | Households with a second member invited | ≥ 25% |

Targets are proposals for discussion.

**In scope**

- Account aggregation for banks, cards, loans, investments, crypto, real estate and vehicles, plus manual accounts
- Transactions, categories, rules, splits, tags, attachments and review workflow
- Budgets (flex and category), cash flow, recurring bills and subscriptions, goals, forecasting
- Net worth, investments and reports; customisable dashboard
- Household collaboration (partner and advisor access)
- AI assistant and AI categorisation
- Web app, iOS and Android apps

**Out of scope**

- Moving money: payments, transfers, trading or bill pay (the product is read-only)
- Tax filing, credit scores and lending or product offers
- Business bookkeeping beyond simple personal tagging

## 3. Stakeholders and personas

Four personas drive the requirements; the couple is the primary design target because collaboration is a core differentiator.

| Persona | Who | Needs | Key modules |
| --- | --- | --- | --- |
| The couple (primary) | Two partners, 28–45, shared and separate accounts | One shared view, a joint budget, shared goals, without sharing logins | Collaboration, Budgets, Goals |
| The detail tracker | Former Mint or spreadsheet user, reviews every transaction | Precise categories, rules, splits, CSV import, reports | Transactions, Rules, Reports |
| The wealth builder | 35–60, brokerage, retirement, property, equity comp | Net worth, holdings, allocation, performance, forecasting | Investments, Net worth, Forecasting |
| The professional | Financial advisor or coach invited by a client | Read access to a client's picture, joint planning | Advisor access, Reports |

| Stakeholder | Interest |
| --- | --- |
| Product owner | Scope, priorities |
| Engineering | Aggregation, sync, platform delivery |
| Security and compliance | Data protection, SOC 2, privacy law (CCPA/GDPR) |
| Customer support | Connection issues, data fixes |
| Data aggregation partners | Institution coverage and connection reliability |

## 4. Functional requirements

The product needs 15 modules; aggregation, transactions, budgets and collaboration are Must for launch. Priority: M = Must, S = Should, C = Could. Each module lists its requirements, then user stories, business rules, acceptance criteria (given / when / then) and edge cases. Thresholds and limits in the business rules (days, percentages, dollar amounts) are proposed defaults to tune.

### 4.1 Onboarding

| ID | Requirement | Priority |
| --- | --- | --- |
| ONB-1 | Sign up with email and password, Google or Apple; email verification | M |
| ONB-2 | Guided setup: connect first account, choose budget style, invite partner (skippable) | M |
| ONB-3 | Import history from Mint, other apps or a spreadsheet via CSV | S |
| ONB-4 | Sign in, forgot and reset password, with the same generic answer for any address (added after build) | M |
| ONB-5 | "Try the demo": open the whole app as a throwaway user with sample data, with no sign-up (added after build) | S |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| ONB-1 | Partly | Email and password sign-up with a breached-password check in production; a confirmation email is sent and can be re-sent from Settings (encouraged, not required). | Google and Apple sign-in; making verification a gate. |
| ONB-2 | Partly | No wizard. A new user lands on the dashboard with empty states, and an optional "Getting started guide" widget (off by default) ticks off account, transactions, budget, recurring bill and goal. | Guided setup, budget-style choice, partner-invite step, resumable checklist on by default. |
| ONB-3 | Done | CSV import: delimiter detection, column mapping, date order and sign flip, preview with duplicate flags and unreadable rows listed. | Limit is 1000 rows and 2 MB (not 100,000); no Mint-specific mapping or tags column. |
| ONB-4 | Done | Sign-in (with `?next=`), forgot password, reset by emailed link (one hour, once, signs out everywhere), rate limits in production. | Shared rate-limit store after the deploy. |
| ONB-5 | Done | A **Try the demo** button in the landing page's top bar and hero, and under the sign-in form, signs in as a throwaway demo user (Better Auth's anonymous sign-in) and fills their own household with about six months of sample data: 8 accounts of every type, transactions, transfers, splits, rules, budgets, two goals, and bills found by the real recurring scan (one left as a suggestion, one with a price rise). A banner on every page says it is a demo, with **Create your own account** and **Exit demo**. Demo users can't link a bank, export, delete the account, change password or two-factor, or use households; none of these send email. Demo users and their data are deleted after 24 hours. `DEMO_MODE` switches it on or off (default: on in development, off in production). | Scheduled cleanup job after the deploy (`pnpm --filter @budget/db demo:cleanup` exists); a guided tour of the demo. |

**Acceptance criteria check.** AC-ONB-1: partly met (sign-up and email work; setup does not open at "Connect an account", it opens the dashboard). AC-ONB-2: met for CSV (preview with duplicates, mapped columns, a result with rows imported and skipped; covered in `packages/core/src/csv.test.ts` and `packages/api/src/api.test.ts`; categories are matched by the rules, not created from the file).

**Screens:** auth-sign-up: [desktop](screenshots/auth-sign-up.png) · [phone](screenshots/auth-sign-up-mobile.png); auth-sign-in: [desktop](screenshots/auth-sign-in.png) · [phone](screenshots/auth-sign-in-mobile.png); auth-forgot-password: [desktop](screenshots/auth-forgot-password.png) · [phone](screenshots/auth-forgot-password-mobile.png); auth-reset-password: [desktop](screenshots/auth-reset-password.png) · [phone](screenshots/auth-reset-password-mobile.png); transactions-import: [desktop](screenshots/transactions-import.png) · [phone](screenshots/transactions-import-mobile.png); dashboard-home: [desktop](screenshots/dashboard-home.png) · [phone](screenshots/dashboard-home-mobile.png). demo-landing: [desktop](screenshots/demo-landing.png) · [phone](screenshots/demo-landing-mobile.png); demo-dashboard (banner and sample data): [desktop](screenshots/demo-dashboard.png) · [phone](screenshots/demo-dashboard-mobile.png); demo-settings (cards a demo user doesn't get): [desktop](screenshots/demo-settings.png) · [phone](screenshots/demo-settings-mobile.png). Flows: [sign-up and first run](flows.md#1-sign-up-and-first-run), [forgot and reset password](flows.md#3-forgot-and-reset-password), [import a CSV](flows.md#7-import-a-csv), [try the demo](flows.md#19-try-the-demo).

**User stories**

- As a new user, I want to sign up with Apple or Google, so that I don't create another password.
- As a new user, I want to see my real accounts within minutes, so that I can judge the app quickly.
- As a former Mint user, I want to import my history, so that my reports start years back, not today.

**Business rules**

1. Setup steps can each be skipped and resumed from a checklist on the dashboard.
2. CSV import accepts date, description, amount and optional category, account and tags; up to 100,000 rows per file.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-ONB-1 | A visitor on the sign-up page | They sign up with email and verify it | The account is created, setup opens at "Connect an account" |
| AC-ONB-2 | A user with a Mint CSV export | They upload it and map columns | Transactions are created on the chosen account, categories are mapped or created, and a summary shows rows imported and skipped |
| AC-ONB-3 | A visitor on the landing or sign-in page, demo switched on | They press **Try the demo** | They land on a dashboard with sample data, with no sign-up; every page has data; a banner offers **Create your own account** and **Exit demo**; changing the sample data affects only their own demo |
| AC-ONB-4 | A demo user | They try to link a bank, export, delete the account, invite or join a household | The settings cards are not shown and the server refuses each with "Not available in the demo" |
| AC-ONB-5 | A demo user | They press **Exit demo**, sign up, or 24 hours pass | The demo user and all its data are deleted; nothing carries over to a real account |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Email already registered | Offer sign-in and password reset; never reveal whether the email exists beyond that screen |
| CSV with duplicates of synced rows | Flag likely duplicates (same account, date, amount) and let the user skip them |
| CSV in another date or decimal format | Let the user pick the format; preview the first 20 rows before import |
| User abandons setup | Resume from the dashboard checklist on next sign-in |

### 4.2 Accounts and data aggregation

| ID | Requirement | Priority |
| --- | --- | --- |
| ACC-1 | Connect 13,000+ institutions through several aggregators, falling back to another when one fails | M |
| ACC-2 | Account types: checking, savings, credit card, loan, mortgage, brokerage, retirement, crypto, other asset/liability | M |
| ACC-3 | Read-only connections; never store bank credentials | M |
| ACC-4 | Manual accounts with balance history and manual transactions | M |
| ACC-5 | Property value by address and vehicle value by make/model/VIN, refreshed automatically | S |
| ACC-6 | Connection health per account (last sync, error), one-tap reconnect, public status page of institutions | M |
| ACC-7 | Hide, close or exclude an account from budgets and net worth; keep history | M |
| ACC-8 | Balance history chart per account | S |
| ACC-9 | Multi-currency: accounts in their own currency, converted to the household's display currency at daily rates | C |
| ACC-10 | Credit limit per credit card and credit utilization (per card and overall) with Good / Watch / High bands (added after build) | S |
| ACC-11 | Accounts page: tabs by group with totals and 1-month change, 12-week sparklines, Summary card (assets and liabilities, totals or percent), sort, filter tree, Download CSV, Refresh all (added after build) | S |
| ACC-12 | Real estate accounts: an asset whose balance is its estimated value, entered by hand (added after build) | S |
| ACC-13 | Add account screen (added after build): one dialog with a bank search / "Banks & credit cards" / "Investments & loans" tiles (Plaid Link), "Real estate, crypto, and more", "Company equity", "Import transactions" (CSV) and "Add manual account"; each tile shows how many accounts it holds | S |
| ACC-14 | Manual account picker (added after build): Asset (Cash, Investments, Real estate, Vehicles, Valuables, Other assets) and Liability (Credit card, Mortgage, Loans, Other liabilities), each opening the account form with its type preset and wording | S |
| ACC-15 | Company equity (added after build): a company (private or public, valuation method 409a / preferred / custom fixed once set, prices to fractions of a cent, optional link to an existing account) with grants of options, RSUs or shares and a vesting schedule; the vested value is the account's balance and counts in net worth | C |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| ACC-1 | Partly | Plaid Link in Settings → Bank connections, tried against the Plaid **sandbox** only (accounts, balances, transactions, Sync now, sign in again, disconnect). | Real banks, a second aggregator with fallback, 13,000+ institutions, webhooks and scheduled sync (all after the deploy). |
| ACC-2 | Partly | Checking, savings, cash, credit card, loan, mortgage, investment, real estate, vehicle, valuables, other asset, other liability, company equity. Liabilities stored negative, entered as "amount owed". A Plaid loan with the mortgage subtype becomes a mortgage. | Separate retirement and crypto types (crypto is a manual balance under Other assets). |
| ACC-3 | Done | Plaid is read-only; the access token is encrypted (AES-256-GCM), never returned or logged; no bank credentials stored (`packages/api/src/crypto.test.ts`, `bank.test.ts`, `docs/SECURITY.md`). |  |
| ACC-4 | Done | Manual accounts with an opening balance plus manual and imported transactions; balance is never stored. | Entering a balance history. |
| ACC-5 | Not built | Real estate value is typed by hand (ACC-12). | Value by address, vehicles, monthly refresh. |
| ACC-6 | Partly | Each connection shows status and last sync, "Sync now", and "Sign in again"; accounts show "Synced 5 hours ago". | Public status page, 7-day error email and banner. |
| ACC-7 | Not built | Accounts can be deleted (cascades to transactions) or made private (COL-6). | Hide, close, or exclude from budgets and net worth while keeping history. |
| ACC-8 | Partly | 12-week sparkline per account; Net worth chart for the selection. | A full balance-history chart per account. |
| ACC-9 | Not built | US dollars only (non-USD Plaid accounts are skipped). | Multi-currency. |
| ACC-10 | Done | `credit_limit_cents` on credit cards only; utilization per card and overall; word plus colour (`packages/core/src/account-overview.test.ts`, `packages/api/src/account-overview.test.ts`). | Statement balance and due date. |
| ACC-11 | Done | Tabs, Summary, sort, filter tree and CSV (`packages/core/src/account-list.test.ts`, `account-overview.test.ts`). |  |
| ACC-12 | Done | `real_estate` account type in the Real estate group and Summary. | Valuation service (ACC-5). |
| ACC-13 | Done | `AddAccountDialog` (`apps/web/src/components/accounts/add-account/`): the bank tiles and the search box open Plaid Link through the shared `usePlaidConnect` hook; without Plaid keys they are replaced by a note. Counts per tile come from `addAccountCounts` (core, tested). The bank tiles don't yet request investment or loan products: they open the same Link as "Banks & credit cards". | A Link flow for investments & loans (needs Plaid Investments/Liabilities access); balance-history import (the import tile is the transactions CSV); no bank logos. |
| ACC-14 | Done | `MANUAL_ACCOUNT_KINDS` in core (every manual type once; tested); the form hides the Type field when the kind has one type. | |
| ACC-15 | Partly | `equity_companies` and `equity_grants` tables, `equity.*` procedures (tested incl. a second user), vesting and valuation in `packages/core/src/equity.ts` (tested), Add account → Company equity form, grant form, Manage equity dialog from the account's menu. Vested value is written to the account's balance whenever a grant changes and whenever the Accounts page is opened. | A vesting chart, grant document upload (AI, skipped), the phone (equity shows as an account balance; editing is web-only). |

**Acceptance criteria check.** AC-ACC-1 met in the sandbox (accounts and balances after Plaid Link, verified against Plaid's test bank, `bank.test.ts` with a fake gateway). AC-ACC-2 partly met: "Sign in again" reconnects the same bank without duplicates (tested), but the label says "Sign in again", not "Reconnect". AC-ACC-3 not met (no valuation service). AC-ACC-4 not met (no hide). AC-ACC-5 met in effect: disconnecting keeps accounts and transactions as ordinary ones (`bank.test.ts`).

**Screens:** accounts-all: [desktop](screenshots/accounts-all.png) · [phone](screenshots/accounts-all-mobile.png); accounts-credit-cards: [desktop](screenshots/accounts-credit-cards.png) · [phone](screenshots/accounts-credit-cards-mobile.png); accounts-cash: [desktop](screenshots/accounts-cash.png) · [phone](screenshots/accounts-cash-mobile.png); accounts-loans: [desktop](screenshots/accounts-loans.png) · [phone](screenshots/accounts-loans-mobile.png); accounts-investments: [desktop](screenshots/accounts-investments.png) · [phone](screenshots/accounts-investments-mobile.png); accounts-real-estate: [desktop](screenshots/accounts-real-estate.png) · [phone](screenshots/accounts-real-estate-mobile.png); accounts-filters: [desktop](screenshots/accounts-filters.png) · [phone](screenshots/accounts-filters-mobile.png); accounts-add: [desktop](screenshots/accounts-add.png) · [phone](screenshots/accounts-add-mobile.png) (the old single-form dialog; the new Add account screens, accounts-add-home / -manual / -equity, still need screenshots taken); accounts-net-worth-breakdown: [desktop](screenshots/accounts-net-worth-breakdown.png) · [phone](screenshots/accounts-net-worth-breakdown-mobile.png); settings-bank-connections: [desktop](screenshots/settings-bank-connections.png) · [phone](screenshots/settings-bank-connections-mobile.png). Flows: [connect a bank](flows.md#6-connect-a-bank-plaid).

**User stories**

- As a user, I want to search for my bank and connect it in one flow, so that my balances appear without typing.
- As a user, I want to know when a connection breaks and fix it in one tap, so that my numbers stay right.
- As a homeowner, I want my house's estimated value tracked, so that my net worth is realistic.
- As a user with a cash envelope or an unsupported bank, I want a manual account, so that nothing is left out.
- As a user, I want to hide an old closed account but keep its history, so that past reports stay accurate.

**Business rules**

1. Each institution is routed to the aggregator with the best recent success rate for it; the user can retry with another provider when one fails.
2. Connections are read-only; the app never asks for or stores bank credentials (the aggregator's hosted flow collects them).
3. On first connect, import up to 24 months of history where the provider offers it.
4. Sync runs at least daily per connection, plus on demand (limited to once per 15 minutes per connection).
5. Account balance = latest balance reported by the institution for synced accounts; for manual accounts, opening balance + manual transactions, or a balance the user enters.
6. Liabilities (credit card, loan, mortgage) are stored as negative balances and shown as "amount owed".
7. Property and vehicle values refresh monthly; the user can override with a manual value.
8. A connection in error for 7 days triggers an email and a dashboard banner; balances show "last updated \<date>".
9. Deleting a connection asks whether to keep the accounts (as manual, history kept) or delete them with their transactions.
10. An account can be excluded from net worth, from budgets and cash flow, or both, independently.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-ACC-1 | A user on "Add account" | They search "Chase", complete the provider flow and pick accounts | The chosen accounts appear with balances within 60 s and history imports in the background |
| AC-ACC-2 | A connection whose bank password changed | Sync fails with a login error | The account shows "Reconnect"; tapping it reopens the provider flow; on success sync resumes without duplicating transactions |
| AC-ACC-3 | A user adds property by address | The valuation returns | The asset shows the estimated value and updates monthly; a manual override replaces it |
| AC-ACC-4 | A user hides a closed account | They view a report for last year | That account's transactions still count in last year's report |
| AC-ACC-5 | A user deletes a connection and chooses "keep accounts" | Deletion completes | Accounts become manual, transactions and balance history are kept |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Same bank connected twice (e.g. by both partners) | Detect matching account numbers' last 4 digits and institution; offer to merge, never double-count |
| Provider sends a transaction then changes its id | Match on account, date, amount and description; update instead of duplicating |
| Pending transaction posts with a different amount (tip, hotel hold) | Replace the pending row with the posted one; keep the user's category and notes |
| Institution not supported by any provider | Offer a manual account and CSV import; let the user request the institution |
| Account currency differs from display currency | Show native amount and converted amount; net worth uses the day's rate (ACC-9) |
| Provider reports a balance that disagrees with the sum of transactions | Trust the reported balance; flag the gap for the user's review |

### 4.3 Transactions

| ID | Requirement | Priority |
| --- | --- | --- |
| TXN-1 | Single searchable list across accounts; filter by date, account, category, merchant, tag, amount | M |
| TXN-2 | Edit merchant name, category, date, amount (manual only), notes | M |
| TXN-3 | Review workflow: new transactions marked "needs review"; mark reviewed singly or in bulk | M |
| TXN-4 | Split one transaction across categories; amounts must sum exactly | M |
| TXN-5 | Tags (multiple per transaction) and file/receipt attachments | S |
| TXN-6 | Bulk edit: category, tags, hide, review status | M |
| TXN-7 | Detect transfers between own accounts and credit-card payments; exclude from spending | M |
| TXN-8 | Hide from reports/budgets; pending vs posted status | M |
| TXN-9 | Itemised retailer orders (e.g. Amazon) matched to card charges | C |
| TXN-10 | Export transactions to CSV | M |
| TXN-11 | Transactions toolbar: Search, Date panel (presets and range), Filters panel (categories, merchants, accounts, amount, other), view dropdown, Sort, Columns (added after build) | M |
| TXN-12 | Row detail panel: edit merchant, category, date and notes in place, mark as reviewed, previous and next, activity ("edited by"), delete (added after build) | M |
| TXN-13 | Edit multiple: bulk change of merchant, category, date, notes and review status, and bulk delete (added after build) | S |
| TXN-14 | Inline category picker with Recommended suggestions (added after build) | S |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| TXN-1 | Done | One list across accounts; filters by text (merchant or notes), date, accounts, categories, merchants, amount range, money in or out, and flags (has notes, split, transfer, from a bank). | Tag filter (no tags exist); search by amount. |
| TXN-2 | Done | Merchant, category, date, amount and notes editable. Amount and account are edited through the `...` menu. | Synced transactions' amount is not locked. |
| TXN-3 | Done | `reviewed_at`: typed and transfer rows start reviewed, imported and synced start unreviewed (dot on the row); Mark as reviewed toggles; Filters → Other has Reviewed and Needs review. | A dedicated review-queue screen; reviewing by editing the category. |
| TXN-4 | Done | 2 to 20 parts, same sign, exact sum; parent has no category (`packages/core/src/splits.test.ts`). |  |
| TXN-5 | Not built |  | Tags and receipt attachments. |
| TXN-6 | Done | Edit multiple (merchant, category, date, notes, review status; up to 200) and bulk delete (`packages/api/src/transaction-edit.test.ts`). | Tags and hide. |
| TXN-7 | Partly | Transfers are two linked transactions made by hand and excluded from spending and income (`transfers.test.ts`). | Auto-detecting transfer pairs and card payments. |
| TXN-8 | Partly | Pending bank transactions are skipped until they post. | Hide from reports; showing pending. |
| TXN-9 | Not built |  | Itemised retailer orders. |
| TXN-10 | Partly | Settings → Your data exports everything as a ZIP of CSVs; Accounts and the Reports tabs have Download CSV. | Exporting exactly the filtered Transactions list. |
| TXN-11 to TXN-14 | Done | As described in the added requirements; tests in `transaction-list.test.ts` and `transaction-edit.test.ts`. | Tags, goals and attachments sections of the filter panel. |

**Acceptance criteria check.** AC-TXN-1: met functionally (filters tested); the 500 ms target is not measured. AC-TXN-2: met (core test; Save is blocked with the amount left). AC-TXN-3: not met (no automatic proposal). AC-TXN-4: met (skipped counts are reported; `transaction-edit.test.ts`). AC-TXN-5: not met (no filtered export).

**Screens:** transactions-list: [desktop](screenshots/transactions-list.png) · [phone](screenshots/transactions-list-mobile.png); transactions-search: [desktop](screenshots/transactions-search.png) · [phone](screenshots/transactions-search-mobile.png); transactions-date-range: [desktop](screenshots/transactions-date-range.png) · [phone](screenshots/transactions-date-range-mobile.png); transactions-filters: [desktop](screenshots/transactions-filters.png) · [phone](screenshots/transactions-filters-mobile.png); transactions-columns: [desktop](screenshots/transactions-columns.png); transactions-sort: [desktop](screenshots/transactions-sort.png); transactions-add: [desktop](screenshots/transactions-add.png) · [phone](screenshots/transactions-add-mobile.png); transactions-detail-panel: [desktop](screenshots/transactions-detail-panel.png) · [phone](screenshots/transactions-detail-panel-mobile.png); transactions-edit-multiple: [desktop](screenshots/transactions-edit-multiple.png) · [phone](screenshots/transactions-edit-multiple-mobile.png); transactions-import: [desktop](screenshots/transactions-import.png) · [phone](screenshots/transactions-import-mobile.png). Columns and Sort live in the desktop toolbar only. Flows: [add and edit](flows.md#8-add-and-edit-a-transaction), [split](flows.md#9-split-a-transaction), [weekly review](flows.md#17-weekly-review).

**User stories**

- As a user, I want one list of every transaction across accounts, so that I don't log in to five banks.
- As a weekly reviewer, I want new transactions queued for review, so that I can check each one once and move on.
- As a user, I want to split a Costco charge into groceries and household, so that each budget is right.
- As a user, I want a payment from checking to my credit card not counted as spending, so that I don't count it twice.
- As a user, I want to attach a receipt and a note, so that I can find it at tax time.

**Business rules**

1. Amounts are signed integer cents: negative = money out, positive = money in. Never stored as floating point.
2. Synced transactions: date, amount and account are read-only; merchant, category, notes, tags, attachments and hidden flag are editable. Manual transactions: everything is editable.
3. Every new synced transaction starts "needs review"; editing its category marks it reviewed (configurable).
4. Split parts share the parent's sign, each has its own category, and sum exactly to the parent. The parent keeps its amount and has no category while split. Changing the parent amount (manual only) clears the splits after confirmation.
5. Transfers: two transactions in the user's own accounts with opposite amounts within 5 days are proposed as a transfer pair; the user can confirm, unlink or create one manually. Transfers are excluded from spending and income.
6. Hidden transactions stay in account balances but are excluded from budgets, cash flow and reports.
7. Pending transactions are shown greyed out and are excluded from budgets until they post.
8. Attachments: JPG, PNG, PDF up to 10 MB each, 10 per transaction, stored encrypted.
9. Search matches merchant, original description, notes and amount ("42.50" or ">100").

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-TXN-1 | 1,000 transactions across 4 accounts | The user filters to "Groceries" last month | Only matching rows show, with a total, in under 500 ms |
| AC-TXN-2 | A $120.00 charge | The user splits it $80.00 Groceries and $30.00 Household | Saving is blocked with "$10.00 left to assign" until parts sum to $120.00 |
| AC-TXN-3 | A −$500 checking debit and a +$500 credit-card credit 2 days apart | Sync completes | They are proposed as a transfer and, once confirmed, disappear from spending |
| AC-TXN-4 | 30 transactions selected | The user sets category "Dining" in bulk | All 30 change, transfer legs are skipped with a message saying how many |
| AC-TXN-5 | A filtered list | The user exports | A CSV downloads with date, merchant, category, account, amount, tags, notes for exactly the filtered rows |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Refund of an earlier purchase | Positive amount in the expense category reduces that category's spending, not counted as income |
| Transaction in a hidden or excluded account | Excluded from budgets; still searchable when the filter includes hidden accounts |
| Split transaction later re-synced with a new amount | Keep the splits only if amounts still sum; otherwise clear them and flag for review |
| Two identical charges same day (two coffees) | Keep both; never auto-merge identical synced rows with different provider ids |
| Transfer to an account not connected to the app | Category "Transfer" stays one-sided and is still excluded from spending |
| Bulk edit of 10,000 rows | Runs as a background job with progress; the list stays usable |

### 4.4 Categories, merchants and rules

| ID | Requirement | Priority |
| --- | --- | --- |
| CAT-1 | Default category groups (income, expense, transfer), editable, with icons; custom categories | M |
| CAT-2 | Merchant clean-up: normalised names and logos; rename a merchant everywhere | S |
| CAT-3 | Rules: if merchant/amount/account/description matches, then set category, merchant, tags, hide, or review status; ordered, first match wins | M |
| CAT-4 | Offer to create a rule when the user re-categorises; apply rule to past transactions | S |
| CAT-5 | AI auto-categorisation for transactions no rule matches | S |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| CAT-1 | Done | Default groups and categories seeded per household; add, rename and delete in Settings → Categories. | Icons, hiding a category, choosing a replacement on delete (its transactions become uncategorised). |
| CAT-2 | Not built | A transaction's merchant can be edited, singly or in bulk. | Normalised merchant names, logos, rename everywhere. |
| CAT-3 | Partly | Rules: merchant contains, starts with or is exactly, optional direction and amount range, then set a category; ordered, first match wins; fill missing categories only (`packages/core/src/rules.test.ts`). | Actions other than category; editing a rule in the UI (delete and re-add). |
| CAT-4 | Partly | "Apply to uncategorised" runs the rules over existing rows. | Offering a rule after the second re-categorisation; preview before applying. |
| CAT-5 | Deliberately not built | No AI categorisation, on purpose. | Not planned. |

**Acceptance criteria check.** AC-CAT-1 met (rules test, rows categorised on import and sync; the rule name is not shown on the detail). AC-CAT-2 met (rules never override a chosen category). AC-CAT-3 not met (deleting a category makes its transactions uncategorised and drops its budgets). AC-CAT-4 met (first match wins).

**Screens:** settings-categories: [desktop](screenshots/settings-categories.png) · [phone](screenshots/settings-categories-mobile.png); settings-rules: [desktop](screenshots/settings-rules.png) · [phone](screenshots/settings-rules-mobile.png).

**User stories**

- As a user, I want sensible default categories, so that I can start without setting anything up.
- As a user, I want "AMZN Mktp US\*2K4" shown as "Amazon" with its logo, so that my list is readable.
- As a user, I want to say "always put Shell in Gas" once, so that I never fix it again.
- As a detail tracker, I want rules to set tags and hide items too, so that reimbursable work costs sort themselves.

**Business rules**

1. Every category belongs to one group and one kind: income, expense or transfer. Kind decides how it counts in budgets and cash flow.
2. Default groups and categories are created at sign-up; users can rename, re-icon, hide, add and delete them.
3. Deleting a category asks for a replacement; its transactions, budgets and rules move to the replacement (or become uncategorised if none is chosen).
4. Merchants are normalised from the raw description; renaming a merchant applies to all its past and future transactions.
5. Rules have conditions (merchant, original description contains, amount equals or in a range, account, direction) joined by AND, and actions (set category, merchant, tags, hide, mark reviewed). Rules are ordered; the first match wins.
6. Rules run on new synced and imported transactions only. They never overwrite a category the user set by hand, and skip transfers and split transactions.
7. "Apply to past transactions" previews the rows it would change before applying.
8. When the user re-categorises a merchant twice the same way, offer to create a rule.
9. AI categorisation runs only when no rule matches; its result is marked "suggested" until the user reviews it.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-CAT-1 | A rule "merchant = Shell → Gas" | A new Shell transaction syncs | It is categorised Gas and the rule name shows on its detail |
| AC-CAT-2 | A transaction the user set to "Travel" | A rule that would set "Gas" is applied to past transactions | That transaction stays "Travel" |
| AC-CAT-3 | Category "Coffee" with 40 transactions and a budget | The user deletes it, choosing "Dining" | All 40 transactions and the budget move to Dining |
| AC-CAT-4 | Two rules match one transaction | It syncs | Only the higher-ordered rule's actions apply |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Rule edited after it ran | Changes apply going forward; offer "re-apply to past" with preview |
| Category deleted that a rule targets | Rule moves to the replacement category, or is disabled with a notice |
| Merchant name shared by two businesses ("Square \*") | Match on full original description, not the cleaned name |
| Amount condition on a refund | Conditions compare signed amounts; "amount between 10 and 20" excludes −10 to −20 unless the rule says "either direction" |
| User hides a default category in use | Existing transactions keep it; it is no longer offered for new choices |

### 4.5 Budgets

| ID | Requirement | Priority |
| --- | --- | --- |
| BUD-1 | Two styles: Flex budgeting (fixed, flexible and non-monthly buckets; the default) and category budgeting (limit per category) | M |
| BUD-2 | Monthly budget per category or group, carried forward until changed | M |
| BUD-3 | Rollover of unspent or overspent amounts to next month, per category | S |
| BUD-4 | Budget vs actual with remaining amount, progress bars and over-budget states | M |
| BUD-5 | Budget suggestions from past spending averages | S |
| BUD-6 | Planned income and left-to-budget | M |
| BUD-7 | Budget Settings: choose the system, whether edits apply to this month only or all future months, recalculate defaults from history, clear all values, start the setup walkthrough | M |
| BUD-8 | Setup walkthrough: confirm income, choose Flex or Category, review expenses with suggestions from history, see a summary | S |
| BUD-9 | Month, Year and Decade views of the planned budget (one column per month or per year) | S |
| BUD-10 | Move a category between the Fixed, Non-Monthly and Flexible buckets | M |

**Status (web, `feat/budget-flex`):** BUD-1 to BUD-10 are built on the web. The phone app keeps its category budget screen (with a Flexible budget card and flexible categories shown as "flexible" when the household uses Flex); setting up Flex, Settings, the walkthrough and the Year / Decade views are web-only for now. Not built yet: the accumulated balance for Non-monthly categories (rule 3 below: today the person types the monthly set-aside), "Add group" in the walkthrough, and the Flex rollover of a single bucket per category.

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| BUD-1 | Done (web) | Flex and Category systems with a switch in Budget Settings; Flex buckets Fixed / Flexible / Non-monthly (`packages/core/src/budget-plan.test.ts`, `packages/api/src/budget-flex.test.ts`). | Phone: setup and switching are web-only. |
| BUD-2 | Done | Monthly amount per category carried forward until a later month changes it; "this month only" or "all future months" (`packages/core/src/budgets.test.ts`). | Budget per group. |
| BUD-3 | Done | Per-category rollover; the flexible number can roll over too. | Flex rollover of a single bucket per category. |
| BUD-4 | Done | Progress, remaining, over-budget in words and colour; goals line. | |
| BUD-5 | Done (web) | Recalculate default budgets (last 3 full months, nearest $5) and suggestions in the walkthrough. | |
| BUD-6 | Done (web) | Planned income and Left to budget; "Over-allocated" when negative. | |
| BUD-7 to BUD-10 | Done (web) | Settings, walkthrough, Month / Year / Decade views, moving a category between buckets (added by the budget change; criteria AC-BUD-6 to AC-BUD-10 below). | Non-monthly accumulated balance (rule 3), "Add group" in the walkthrough. |

**Screens:** [month](screenshots/budget-month.png) · [month, phone](screenshots/budget-month-mobile.png), [settings](screenshots/budget-settings.png), walkthrough ([system](screenshots/budget-walkthrough-system.png), [income](screenshots/budget-walkthrough-income.png), [fixed](screenshots/budget-walkthrough-fixed.png), [summary](screenshots/budget-walkthrough-summary.png)), [year](screenshots/budget-year.png), [decade](screenshots/budget-decade.png) · [phone](screenshots/budget-decade-mobile.png). Flow: [budgeting](flows.md#10-budgeting).

**User stories**

- As a busy user, I want one number for flexible spending, so that I don't manage 30 category limits.
- As a detail tracker, I want a limit per category, so that I see exactly where I overspend.
- As a user with annual bills, I want car insurance saved for monthly, so that the renewal month doesn't look like a disaster.
- As a user, I want unspent grocery money to roll into next month, so that a frugal month is rewarded.
- As a new user, I want budgets suggested from my history, so that I start from realistic numbers.

**Business rules**

1. A household chooses Flex or Category budgeting; switching keeps all amounts.
2. Flex: every expense category is tagged Fixed, Flexible or Non-monthly. Fixed and Non-monthly have per-category amounts; Flexible has one shared amount.
3. Non-monthly categories budget a monthly set-aside (annual amount ÷ 12) and track the accumulated balance until the bill hits.
4. A budget amount set for a month stays in effect for later months until changed; changing a past month affects only that month.
5. Rollover is per category: remaining = budget + carried amount − spent; a positive or negative remaining carries into the next month. Turning rollover off resets the carry from that month.
6. Spent = sum of expense transactions and split parts in that category in the month, refunds netting off; transfers, hidden and pending items are excluded.
7. Left to budget = planned income − total budgeted expenses (and goal contributions).
8. Suggestions use the average of the last 3 full months, rounded up to the nearest $5.
9. Months are calendar months in the household's time zone.
10. A household with no setting yet uses the Category budget with "all future months". Each edit can override the default: "all future months" writes one row that stays in effect until changed; "this month only" writes that row plus a row for the next month that restores the amount in effect before (unless the next month already has its own row).
11. In Flex, planned expenses = Fixed + Non-monthly category amounts + the one flexible number; the flexible number covers every Flexible category, so those have no amount of their own. Left to budget = planned income − planned expenses (green when positive; negative reads "Over-allocated"). The flexible number can roll over like a category.
12. Default buckets come from the category name (rent, mortgage, loans, insurance, phone, internet and similar are Fixed; travel, gifts, donations, taxes, medical, maintenance and similar are Non-monthly; the rest Flexible); the person can move any expense category.
13. **Recalculate default budgets** (after a confirmation) replaces every amount from the current month on with each category's average of the last 3 full months, rounded to the nearest $5, and the flexible number with the average of all flexible categories; earlier months and rollover settings are kept. **Clear all budget values** (after a confirmation) deletes every planned amount in every month; settings and buckets are kept. Both use only data the person can see (transfers out, split parts under their category, other members' private accounts left out).
14. The Year view shows 12 monthly columns, the Decade view ten yearly columns from the selected year (a year adds up the planned amount in effect for each of its months, so a year where budgets started part-way is lower); both show planned amounts only, for Income and Expenses with totals, from one request.
15. The walkthrough saves nothing until its last step ("View my budget"); leaving earlier asks for confirmation if anything changed.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-BUD-1 | Groceries budget $600 with rollover, $550 spent in March | April starts | April shows $650 available ($600 + $50) |
| AC-BUD-2 | Dining budget $300, $340 spent | The user opens the budget | Dining shows $40 over in the warning colour and the total remaining drops by $40 |
| AC-BUD-3 | Flex budget, Flexible bucket $1,500 | $200 is spent across 5 flexible categories | The Flexible bucket shows $1,300 left; no per-category limit is shown |
| AC-BUD-4 | Car insurance $1,200/year marked Non-monthly | 6 months pass with no charge | The category shows $600 set aside |
| AC-BUD-5 | A $90 refund in Clothing | The month's budget recalculates | Clothing spent falls by $90 |
| AC-BUD-6 | Dining budget $300 since January; default is "all future months" | The user edits October to $400 choosing "This month only" | October shows $400; November shows $300 again |
| AC-BUD-7 | Flex budget: Rent $1,500 (Fixed), Insurance $120 (Fixed), Travel $100 (Non-monthly), flexible number $800, income $4,000 | The user opens the month | Planned expenses $2,520 and Left to budget $1,480 in green |
| AC-BUD-8 | Spending in the last 3 full months averaged $302 in Groceries | The user confirms Recalculate default budgets | Groceries is planned at $300 from this month on; earlier months are unchanged |
| AC-BUD-9 | A Paycheck planned at $4,000 from 1 October 2026 | The user opens the Decade view | 2026 shows $12,000, 2027 to 2035 show $48,000; the name column stays in place while the years scroll |
| AC-BUD-10 | The user leaves the walkthrough after changing an amount | They press Exit | The app asks to confirm and nothing is saved until they finish |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Transaction re-dated into a closed month | That month's spent and every later rollover recalculate |
| Category deleted mid-month | Its budget and spending move to the replacement category |
| Overspent category with rollover off | Overspend counts in this month's total only; next month starts at the budget |
| Split transaction across a budgeted and an unbudgeted category | Each part counts in its own category; unbudgeted parts appear under "Other spending" |
| Income arrives in two currencies | Planned income and actuals convert to display currency (ACC-9) |

### 4.6 Cash flow

| ID | Requirement | Priority |
| --- | --- | --- |
| CF-1 | Income vs expenses and savings rate by month, quarter, year | M |
| CF-2 | Breakdown by category, group or merchant; Sankey view of where income goes | S |
| CF-3 | Drill-down page for one category, group or merchant: bucketed chart, transactions, budget card, summary and CSV (added after build) | S |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| CF-1 | Done | `/cash-flow`: monthly, quarterly and yearly bars (income up, expenses down, net line, dashed while unfinished), selectable period, four tiles incl. savings rate ("No income" instead of a number when income is zero), paging back to the oldest transaction (`packages/api/src/cash-flow.test.ts`, `packages/core/src/cash-flow.test.ts`). | Custom ranges live on the Reports page. |
| CF-2 | Done | Bar-chart view (income and expenses lists by category, group or merchant) and Sankey with "Spent beyond income" when overspent; share menu; Table twin on each chart. |  |
| CF-3 | Done | `/cash-flow/category|group|merchant/<id>`: daily to yearly buckets, striped credits, average line, transactions card, budget card (expense categories), summary with Download CSV, Edit category (`drilldown.test.ts`). | Reset Rollover; Edit multiple inside the drill-down. |

**Acceptance criteria check.** AC-CF-1 met (net and rate computed from the same formula as the tiles). AC-CF-2 met (transfers never counted; tested). AC-CF-3 met (selecting a bar re-filters the lists). Note: income is the sum of positive amounts, so a refund counts as income on Cash Flow (the Spending tab nets refunds instead); this differs from the edge-case text above.

**Screens:** cash-flow-main: [desktop](screenshots/cash-flow-main.png) · [phone](screenshots/cash-flow-main-mobile.png); cash-flow-sankey: [desktop](screenshots/cash-flow-sankey.png) · [phone](screenshots/cash-flow-sankey-mobile.png); cash-flow-filters: [desktop](screenshots/cash-flow-filters.png) · [phone](screenshots/cash-flow-filters-mobile.png); cash-flow-drill-down: [desktop](screenshots/cash-flow-drill-down.png) · [phone](screenshots/cash-flow-drill-down-mobile.png).

**User stories**

- As a user, I want to see whether I earned more than I spent each month, so that I know if I'm saving.
- As a user, I want to see where my paycheck goes, so that I can spot the biggest leaks.
- As a couple, we want our savings rate over the year, so that we can track a shared target.

**Business rules**

1. Income = sum of income-kind transactions; expenses = sum of expense-kind transactions and split parts (refunds net off); transfers and hidden items are excluded.
2. Net cash flow = income − expenses; savings rate = net cash flow ÷ income, shown only when income > 0.
3. Periods: month, quarter, year, or custom range; the current period is labelled "to date".
4. The flow view (Sankey) shows income sources on the left, category groups in the middle, categories on the right, plus "Saved" when net is positive.
5. Every chart has a table view with the same numbers.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-CF-1 | March income $8,000 and expenses $6,000 | The user opens Cash flow for March | It shows net $2,000 and savings rate 25% |
| AC-CF-2 | A $1,000 transfer from checking to savings | Cash flow is computed | Neither income nor expenses change |
| AC-CF-3 | Year view | The user taps a month | The breakdown filters to that month |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Month with zero income | Savings rate shows "—", not infinity or a negative percentage |
| Net negative month | Sankey shows a "From savings" source on the left balancing the overspend |
| Reimbursement from an employer | User can categorise it to the original expense category so it nets out instead of counting as income |

### 4.7 Recurring bills and subscriptions

| ID | Requirement | Priority |
| --- | --- | --- |
| REC-1 | Detect recurring charges and income (frequency, expected amount, next date) | M |
| REC-2 | Upcoming bills list and calendar; paid vs due status this month | M |
| REC-3 | Confirm, edit or dismiss a detected recurring item; add one manually | M |
| REC-4 | Credit-card and loan statement balances and due dates where the aggregator provides them | S |
| REC-5 | Alert on price increases and new subscriptions | S |
| REC-6 | Monthly page: income, expenses and credit card progress, Upcoming and Complete lists with totals, month navigation, List or Calendar view | M |
| REC-7 | All recurring page: groups by status, category or frequency, and Filters (type, payment account, categories, frequency, name) | M |
| REC-8 | Per date: Mark as paid, Skip this month, undo, view transactions, stop tracking, delete | M |
| REC-9 | Manage recurring: find merchants in my accounts, search for a merchant, add one by hand, open synced accounts | M |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| REC-1 | Done | Detection of 3+ charges at a regular interval within 10% (bills and income), scan on opening and on demand; idempotent and user-scoped (`packages/core/src/recurring.test.ts`, `packages/api/src/recurring.test.ts`). |  |
| REC-2 | Done | Monthly tab with a month calendar (Sunday first; upcoming blue, paid gold with a check, overdue red with a warning icon, today circled; on a phone each day shows a count and tapping it lists the day's items), Overdue / Due / Paid / Upcoming status, and a dashboard widget for what is still due this month. | A 14-day look-ahead list. |
| REC-3 | Done | Track, Dismiss (never suggested again, can be brought back), add by hand, edit, stop tracking, remove. |  |
| REC-4 | Not built |  | Statement balances and due dates. Credit report linking and credit score are deliberately not part of this app. |
| REC-5 | Partly | Price-change notice (> $1 and > 5%) until "Got it"; possibly-cancelled flag. | Push or email alerts; new-subscription and free-trial alerts. |
| REC-6 | Done | October 2026 style title with previous / next, Today and a List / Calendar switch; a strip of Income, Expenses and Credit cards (total, progress bar, paid, remaining; "Add recurring income" while there is none); collapsible Upcoming (Date, Payment Account, Category, Amount; overdue in orange with a warning icon, the word Overdue and "(7 days ago)") and Complete (paid date and amount actually paid, check mark) lists, each with a Total bar of Income / Credit cards / Expenses; a Skipped list. Tables scroll inside their card on a phone. Core logic: `packages/core/src/recurring-month.ts`; API `recurring.month`. |  |
| REC-7 | Done | Tabs Monthly and All recurring; All recurring is a grouped table (By status: Active and Stopped, By category, By frequency) with Next Due Date, Payment Account, Category, Amount and a row menu; Filters panel (popover, full-screen on phones) with Type, Payment account, Categories, Frequency and Name, "N filters selected", Clear, Cancel, Apply. Filters also narrow the Monthly tab and its totals. | Paused items. |
| REC-8 | Done | Row menu: Edit, Mark as paid (this date; the item moves on and scans never undo it), Skip this month, Undo, View transactions (Transactions searched for the name), Stop tracking, Track again, Delete. | |
| REC-9 | Done | "Manage recurring": Manage your synced accounts (opens Accounts), Add a recurring merchant manually (name, type, amount, repeats weekly / every 2 weeks / twice a month / monthly / every 3 months / yearly, start date, payment account, category), Find recurring merchants in your accounts (the scan, with a "Finding recurring merchants…" toast, results under "Found for you"), and Search for a merchant (3 characters or more; merchants that repeat; add one). | |

**Acceptance criteria check.** AC-REC-1 met (tests build dates relative to today). AC-REC-2 partly met (the item updates and shows "Price up"; no alert is sent). AC-REC-3 met (overdue three days after the expected date). AC-REC-4 met (the calendar and the list show it). AC-REC-5 to AC-REC-8 met (`packages/core/src/recurring-month.test.ts`, `packages/api/src/recurring-month.test.ts`).

**Screens:** recurring-monthly: [desktop](screenshots/recurring-monthly.png) · [phone](screenshots/recurring-monthly-mobile.png); recurring-calendar: [desktop](screenshots/recurring-calendar.png) · [phone](screenshots/recurring-calendar-mobile.png); recurring-all: [desktop](screenshots/recurring-all.png) · [phone](screenshots/recurring-all-mobile.png); recurring-filters: [desktop](screenshots/recurring-filters.png) · [phone](screenshots/recurring-filters-mobile.png); recurring-manage: [desktop](screenshots/recurring-manage.png) · [phone](screenshots/recurring-manage-mobile.png). The earlier recurring-list and recurring-add screens are replaced by these. Flows: [track a recurring bill](flows.md#12-track-a-recurring-bill), [add, find and pay recurring items](flows.md#12b-recurring-month-add-find-and-mark-paid). The design follows the Monarch Money Recurring page; its credit report linking screens are out of scope.

**User stories**

- As a user, I want all my subscriptions found for me, so that I can cancel the ones I forgot.
- As a user, I want a calendar of bills due this month, so that I keep enough in checking.
- As a user, I want to know when Netflix raises its price, so that I can decide whether to keep it.
- As a user, I want my credit card's statement balance and due date, so that I never pay late.

**Business rules**

1. Detection: 3 or more transactions from the same merchant at a regular interval (weekly, every 2 weeks, twice a month, monthly, quarterly, yearly) with amounts within 10% of each other.
2. Detected items are "suggested" until the user confirms or dismisses them; dismissed merchants are not suggested again.
3. Expected next date = last date + interval; expected amount = the latest amount (or average, for variable bills such as utilities).
4. A bill is "paid" when a matching transaction (same merchant, within ±5 days and ±20% of the expected amount) posts; otherwise "due" and then "overdue" 3 days after its date.
5. A price change is a new amount differing by more than $1 and 5% from the previous amount for a confirmed item.
6. Recurring income (paychecks) is tracked the same way and feeds forecasting.
7. Statement balance and due date come from the aggregator's liability data when available; otherwise the user can enter the due day.
8. Dates in a month are counted from the item's next date: weekly and every 2 weeks fall every 7 or 14 days (4 to 5, or 2 to 3 times a month); twice a month falls on its day and the day 15 apart (clamped in short months); monthly on the same day (clamped); every 3 months and yearly only in their months. Nothing is shown before the item's start date (the oldest payment recognised, or the first date typed).
9. Each date has one status: paid (a matching transaction from the household's visible accounts, each transaction settling one date, or marked paid by hand), skipped, overdue (3 or more days past), due (within 7 days ahead or up to 2 days past) or upcoming. Marking a date paid or skipped moves the item to its next date; undo takes it back.
10. Summary blocks: **Credit cards** are items whose category is Transfer and that pay one of the person's credit card accounts (the name matches the account's name or its last digits, or the item is charged to a credit card account); **Expenses** and **Income** are all other items by direction (a subscription charged to a card is an expense); plain transfers are listed but not counted. A block's total is what was paid plus what is still expected; skipped dates count nowhere.
11. Items tied to another member's private account are hidden, and transactions in it never settle a date for anyone else.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-REC-1 | Spotify charges of $11.99 on the 3rd of 4 consecutive months | Detection runs | Spotify is suggested as monthly, $11.99, next on the 3rd |
| AC-REC-2 | A confirmed $15.49 Netflix bill | A $17.99 Netflix charge posts | The item updates to $17.99 and a price-increase alert is sent |
| AC-REC-3 | Rent due on the 1st | No matching transaction by the 4th | It shows as overdue on the calendar and dashboard |
| AC-REC-4 | A user adds a yearly bill manually | Its date arrives | It appears on the calendar for that month and in the upcoming list 14 days ahead |
| AC-REC-5 | A weekly item and a yearly item | The user opens a month | The weekly one has 4 or 5 dates and the yearly one appears only in its own month |
| AC-REC-6 | An upcoming $65 bill | The user chooses Mark as paid | It moves to Complete with the check mark, the Upcoming total drops by $65, and a scan does not undo it |
| AC-REC-7 | A transfer item named like a credit card account | The month opens | It counts under Credit cards, not Expenses |
| AC-REC-8 | Filters Type = Expense applied | The user looks at either tab | Income items are hidden and the Monthly totals cover only what matches |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Bill date falls on a weekend or holiday | Match within the ±5-day window, not only on the exact date |
| Free trial converts to paid | First paid charge after $0 charges counts as a new subscription alert |
| Subscription billed through Apple or Google | Shows as "Apple" by default; user can rename the merchant to the real service |
| Cancelled subscription | No charge for 2 intervals → mark "possibly cancelled" and ask the user |
| Variable bill (electricity) | Expected amount = average of last 3; no price-change alerts |

### 4.8 Goals and planning

**Goals upgrade, October 2026 — delivered increment.** Savings support dated dollar assignments/returns, available balances, shortfalls and history. Percentage links remain supported but cannot share an account with dollar claims. Dollar assignments remain reserved through completion/archive until returned. Pay down lists visible outstanding liabilities, persists APR/payment/inclusion, and previews planned/avalanche/snowball strategies with monthly/one-time extras and freed-payment rollover. Previews do not change budgets or initiate payments. GOL-4 is now partly built; GOL-5 remains partial. Full Goals 3.0 parity is not claimed: transaction linking/rules, spend-from-goal, reconciliation, whole-account growth, effective-month plans, Save to Budget and native write parity remain on the [implementation plan](GOALS-3-IMPLEMENTATION-PLAN.md).

| Requirement | Status | Acceptance criteria |
| --- | --- | --- |
| GOL-7 Dollar assignments/history | Done | Assign/return integer cents; cannot assign beyond availability or return beyond a goal's account claim. Household/private visibility enforced. Date/note retained. Real balances unchanged. |
| GOL-8 Account-backed debt scenarios | Partly | Persist APR/payment/inclusion; simulate planned/avalanche/snowball with extras. Missing payment excluded; no finite payoff beyond 100 years labeled clearly. Save to Budget pending. |

Verification: core allocation/payoff tests and API `goal.test.ts`; browser tested a $10 assignment and a 19% APR/$50 payment yielding a 9-month estimate for a $410 test debt. Screens: assignments [desktop](screenshots/goals-allocations.png) / [375px](screenshots/goals-allocations-mobile.png); debt [desktop](screenshots/goals-debt.png) / [375px](screenshots/goals-debt-mobile.png). Flows: [assign funds](flows.md#goal-dollar-assignments), [debt payoff](flows.md#debt-payoff-planning).

| ID | Requirement | Priority |
| --- | --- | --- |
| GOL-1 | Savings goals (e.g. emergency fund, house, vacation), optional target amount and dependent optional date | M |
| GOL-2 | Link one or more accounts or a share of an account balance to a goal | S |
| GOL-3 | Monthly contribution needed and projected completion date | M |
| GOL-4 | Debt payoff goals with avalanche or snowball strategy | S |
| GOL-5 | Goal contributions appear in the budget and cash flow | S |
| GOL-6 | Forecasting: project balances and net worth from income, budget and goals | C |
| GOL-7 | Advice checklists: guided steps for common plans (emergency fund, pay off credit cards, save for retirement) with progress | C |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| GOL-1 | Done | Templates, optional target, dependent optional date, saved amount; complete reached targets, archive, reopen, delete. |  |
| GOL-2 | Done | Linked asset accounts with a share each; the 100% rule is enforced (`packages/api/src/goal.test.ts`, `packages/core/src/goals.test.ts`). |  |
| GOL-3 | Done | Monthly amount needed (rounded up), projection from the last 3 full months, standing words. |  |
| GOL-4 | Partly | Account-based payoff previews, APR/payment settings, planned/avalanche/snowball and extra payments. | Save to Budget, separate minimum/planned payments, charts and payment actuals. |
| GOL-5 | Partly | A goals line in the Budget lowers Left; deleting a linked account folds its share into the saved amount. | Goal contributions in cash flow. |
| GOL-6 | Not built | Planning reference: [Forecasting implementation plan](FORECASTING-IMPLEMENTATION-PLAN.md), based on the Monarch guide and supplied UI references. | Forecast engine, baseline setup, scenarios, assumptions, events, timeline and tables. Release placement undecided; independent of the deferred Investments screen. |
| GOL-7 | Not built |  | Advice checklists. |

**Acceptance criteria check.** AC-GOL-1 met (core test: $12,000 in 12 months with $3,000 saved is $750). AC-GOL-2 met. AC-GOL-3 not built. AC-GOL-4 met in the budget (goals line and Left).

**Screens:** goals-empty: [desktop](screenshots/goals-empty.png) · [phone](screenshots/goals-empty-mobile.png); goals-new: [desktop](screenshots/goals-new.png) · [phone](screenshots/goals-new-mobile.png). A populated goal list is not shown because the local test data has no goal. Flow: [create a goal](flows.md#11-create-a-goal).

**User stories**

- As a couple, we want a "House down payment: $60,000 by June 2028" goal, so that we save toward it together.
- As a user, I want to know how much to save each month to hit my date, so that the goal is concrete.
- As a user with three credit cards, I want a payoff plan with a debt-free date, so that I stay motivated.
- As a user, I want goal contributions to show in my budget, so that I don't spend money I meant to save.

**Business rules**

1. Savings goal: name, target amount, optional target date, linked accounts (or a fixed amount or percentage of one account's balance).
2. Progress = sum of the linked balances (or allocated amounts) toward the goal; one account's balance cannot be allocated more than 100% across goals.
3. Monthly contribution needed = (target − progress) ÷ months left; projected date = from the average contribution of the last 3 months.
4. Status: on track when the projected date ≤ target date; behind otherwise; complete at 100%.
5. Debt payoff goal: chosen liability accounts, extra monthly payment, strategy avalanche (highest rate first) or snowball (smallest balance first); interest rates come from the aggregator or user input.
6. A goal's planned monthly contribution appears as a budget line and reduces "left to budget".
7. Archived and completed goals stay in history with their completion date.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-GOL-1 | Goal $12,000 in 12 months, $3,000 saved | The goal is shown | Needed per month = $750 |
| AC-GOL-2 | A savings account with $10,000 | The user allocates 60% to goal A and tries 50% to goal B | Saving B is blocked: only 40% is free |
| AC-GOL-3 | Cards at 24% ($2,000) and 18% ($5,000), avalanche, $500/month | The plan is computed | The 24% card is paid first and a debt-free month and total interest are shown |
| AC-GOL-4 | Goal contribution $750/month | The user opens the budget | A $750 goal line appears and left-to-budget falls by $750 |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Linked account balance falls (market drop) | Progress falls; status may flip to behind; no alert spam (one per week max) |
| Target date in the past and not reached | Status "overdue"; offer to move the date |
| Linked account disconnected or deleted | Goal keeps last known progress and asks the user to relink |
| Missing interest rate on a debt | Ask the user; until entered, exclude that debt from the projected date |

### 4.9 Investments

**Release scope decision (October 23, 2026): deferred beyond V1.** INV-1 through INV-4 are retained as future requirements, not V1 release gates, regardless of their eventual feature priority below. V1 retains investment account balances and the existing balance-only dashboard widget. The dedicated Investments screen, holdings, individual-stock growth, market data and performance are deferred. Preserve the [implementation plan](INVESTMENTS-IMPLEMENTATION-PLAN.md) for a future release.

| ID | Requirement | Priority |
| --- | --- | --- |
| INV-1 | Holdings across accounts: symbol, quantity, cost basis, value, gain/loss | M |
| INV-2 | Manual holdings with daily price updates | S |
| INV-3 | Allocation by asset class, account and holding; performance vs benchmark (e.g. S&P 500) | S |
| INV-4 | Equity compensation: options, RSUs, RSAs, private-company equity, vesting schedules | C |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| INV-1 | Not built | Investment accounts exist with balances only; the dashboard Investments widget lists them and says there are no holdings or prices. It never invents a daily change or top movers. | Holdings, quantity, cost basis, gain and loss. |
| INV-2 | Not built |  | Manual holdings and daily prices. |
| INV-3 | Not built |  | Allocation and benchmark performance. |
| INV-4 | Not built |  | Equity compensation. |

No acceptance criteria in this module can be met yet.

**User stories**

- As an investor, I want all holdings across brokerages in one list, so that I see my real exposure.
- As an investor, I want my allocation by asset class, so that I know when to rebalance.
- As an investor, I want my performance against the S&P 500, so that I know whether my picks pay off.
- As an employee with RSUs, I want my vesting schedule tracked, so that I know what's mine and when.

**Business rules**

1. Holdings sync from the aggregator: security, quantity, price, value, cost basis (when provided).
2. Manual holdings take a symbol and quantity; price updates daily from the market data provider.
3. Unrealised gain = value − cost basis; shown only when cost basis is known.
4. Asset classes: US stocks, international stocks, bonds, cash, real estate, crypto, other; funds are classified by their primary class.
5. Performance = time-weighted return over the period, so deposits and withdrawals don't look like gains; benchmark uses the same period.
6. Equity compensation: grant type, shares, strike price (options), vesting schedule; only vested value counts in net worth, unvested shows separately.
7. Prices are end-of-day; the screen shows the price date.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-INV-1 | VTI held in two brokerages (10 + 5 shares) | The user opens Holdings | VTI shows 15 shares with combined value, expandable by account |
| AC-INV-2 | A $10,000 deposit into a brokerage | Performance is computed for the month | The deposit is not counted as return |
| AC-INV-3 | RSU grant of 400 shares vesting 25% yearly | One year passes | 100 shares count in net worth; 300 show as unvested |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Provider sends no cost basis | Show value only; let the user enter cost basis |
| Delisted or unknown symbol | Keep last price, mark stale, allow manual price |
| Stock split | Quantity and cost basis per share adjust; total cost unchanged |
| Crypto in a self-custody wallet | Manual holding with daily price; wallet address optional |

### 4.10 Net worth

| ID | Requirement | Priority |
| --- | --- | --- |
| NW-1 | Net worth = assets − liabilities, with history from the earliest synced data | M |
| NW-2 | Breakdown by account type and change over a period | M |
| NW-3 | Net worth chart on the Accounts page: Performance (area) and Breakdown (stacked bars by group), ranges 1 month to All time, Chart / Table twin (added after build) | S |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| NW-1 | Done | Net worth = assets − liabilities, with history computed from opening balances and transactions (no stored snapshots), month-end values in Reports → Net worth and daily values on the dashboard and Accounts. | Imported balance history; stale markers. |
| NW-2 | Done | Breakdown by account group and change over a period (Accounts Breakdown tab and Summary card) (`packages/core/src/net-worth-chart.test.ts`). |  |
| NW-3 | Done | Performance and Breakdown charts, daily points to 3 months and monthly beyond, dashed current period, table twin. |  |

**Acceptance criteria check.** AC-NW-1 met (the sign of liabilities is handled; transfers do not change it). AC-NW-2 met (group changes sum to the total change).

**Screens:** accounts-all: [desktop](screenshots/accounts-all.png) · [phone](screenshots/accounts-all-mobile.png); accounts-net-worth-breakdown: [desktop](screenshots/accounts-net-worth-breakdown.png) · [phone](screenshots/accounts-net-worth-breakdown-mobile.png); reports-net-worth: [desktop](screenshots/reports-net-worth.png) · [phone](screenshots/reports-net-worth-mobile.png).

**User stories**

- As a user, I want one net worth number, so that I know if I'm better off than last year.
- As a user, I want to see what moved it this month, so that I know whether it was saving or markets.

**Business rules**

1. Net worth = sum of included asset balances − sum of included liability balances, on a given day.
2. A daily snapshot is stored per account; history before the first sync comes from imported balance history where available, else starts at the first sync.
3. Change over a period is broken down by account type (cash, investments, property, vehicles, credit cards, loans).
4. Accounts excluded from net worth (ACC-7) are left out of both totals and history.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-NW-1 | Assets $500,000 and liabilities $320,000 | The user opens Net worth | It shows $180,000 and a chart since the first snapshot |
| AC-NW-2 | Net worth up $4,000 this month | The user opens the breakdown | It shows each account type's change, summing to $4,000 |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| An account is added with years of history | Back-fill its snapshots; the chart jumps are marked "account added" |
| A connection is stale for a week | Use the last known balance and show a stale marker on the chart |

### 4.11 Dashboard and reports

| ID | Requirement | Priority |
| --- | --- | --- |
| DSH-1 | Customisable dashboard widgets: net worth, budget, spending, recurring, goals, investments, recent transactions, review queue | M |
| RPT-1 | Reports on spending, income and net worth over time; group by category, merchant, tag, account | M |
| RPT-2 | Custom date ranges, filters, saved reports and chart/table toggle | S |
| RPT-3 | Export a report to CSV | S |
| RPT-4 | Weekly and monthly recap (in-app and email) | S |
| DSH-2 | Phone home-screen widgets (iOS and Android): budget left, net worth, upcoming bills | C |
| DSH-3 | Customize dialog: switch widgets on or off and reorder them by drag, keyboard or touch buttons; saved per person on the server (added after build) | M |
| RPT-5 | Reports page with four tabs (Cash flow, Spending, Income, Net worth), date-range panel, filters (accounts, categories, merchants), chart types (trend bars, Sankey, pie, breakdown, treemap) and a Summary card (added after build) | M |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| DSH-1 | Done | Widgets: Transactions, Budget, Investments, Savings goals, Recurring transactions, Spending trend, Net worth, Getting started guide (`packages/core/src/dashboard.test.ts`, `packages/api/src/dashboard.test.ts`). | Review queue widget; "needs attention" strip. |
| RPT-1 | Done | Spending and income by category, group or merchant; net worth over time; cash flow trend. | Group by tag or account. |
| RPT-2 | Done | Custom ranges (up to five years), filters, saved reports per person (up to 50, presets stay relative), Chart / Table toggle. | Comparison with the previous range. |
| RPT-3 | Partly | Download CSV on the Spending and Income summaries and PNG on charts. | CSV on every report. |
| RPT-4 | Not built |  | Weekly and monthly recap (needs scheduled jobs after the deploy). |
| DSH-2 | Not built |  | Phone home-screen widgets. |
| DSH-3 | Done | `dashboard_layouts` (one row per user); `mergeDashboardLayout` keeps new widgets appearing at the end. |  |
| RPT-5 | Done | Four tabs under `/reports`; refunds net against their category on Spending; Sankey and trend on Cash flow. | Mobile charts. |

**Acceptance criteria check.** AC-RPT-1 met (layout is stored on the server per user). AC-RPT-2 met (saved presets are relative, tested in `packages/core/src/report-views.test.ts`). AC-RPT-3 partly met (Groceries totals share `categoryTotals`, but the Cash flow tab uses the sign-based definition, so refunds can make totals differ). AC-RPT-4 met (every chart has a Table view). Credit score: **deliberately not built**.

**Screens:** dashboard-home: [desktop](screenshots/dashboard-home.png) · [phone](screenshots/dashboard-home-mobile.png); dashboard-customize: [desktop](screenshots/dashboard-customize.png) · [phone](screenshots/dashboard-customize-mobile.png); reports-cash-flow: [desktop](screenshots/reports-cash-flow.png) · [phone](screenshots/reports-cash-flow-mobile.png); reports-chart-type: [desktop](screenshots/reports-chart-type.png) · [phone](screenshots/reports-chart-type-mobile.png); reports-sankey: [desktop](screenshots/reports-sankey.png) · [phone](screenshots/reports-sankey-mobile.png); reports-spending: [desktop](screenshots/reports-spending.png) · [phone](screenshots/reports-spending-mobile.png); reports-income: [desktop](screenshots/reports-income.png) · [phone](screenshots/reports-income-mobile.png); reports-net-worth: [desktop](screenshots/reports-net-worth.png) · [phone](screenshots/reports-net-worth-mobile.png); reports-date-range: [desktop](screenshots/reports-date-range.png) · [phone](screenshots/reports-date-range-mobile.png); reports-filters: [desktop](screenshots/reports-filters.png) · [phone](screenshots/reports-filters-mobile.png); reports-save: [desktop](screenshots/reports-save.png) · [phone](screenshots/reports-save-mobile.png); reports-saved-menu: [desktop](screenshots/reports-saved-menu.png) · [phone](screenshots/reports-saved-menu-mobile.png). Flows: [customize the dashboard](flows.md#18-customize-the-dashboard).

**User stories**

- As a user, I want my dashboard to show only what I care about, so that one glance tells me where I stand.
- As a user, I want to see spending by category over 12 months, so that I can spot trends.
- As a user, I want to save "Vacation spending by tag" as a report, so that I can reopen it later.
- As a user, I want a weekly email recap, so that I stay on top without opening the app.

**Business rules**

1. The dashboard is a set of widgets the user can add, remove and reorder; layout is per user, not per household.
2. Default widgets for new users: review queue, budget, net worth, upcoming bills, recent transactions.
3. Reports group by category, group, merchant, tag or account, over any date range, with chart or table view.
4. Report totals use the same rules as budgets and cash flow (transfers and hidden excluded; split parts counted per category).
5. Saved reports store filters and grouping, not results, so they always show current data.
6. Weekly recap goes out Monday morning in the user's time zone: last week's spending vs average, top categories, bills due, items to review. Users can turn it off.
7. Phone widgets show cached data no older than 6 hours and open the matching screen when tapped; balances are hidden on the lock screen.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-RPT-1 | A user removes the net worth widget | They sign in on another device | The dashboard is the same, without net worth |
| AC-RPT-2 | A report "Dining by merchant, last 6 months" | The user saves it and reopens it next month | It shows the most recent 6 months |
| AC-RPT-3 | A report total for Groceries in March | The user compares it with the March budget | Both show the same spent amount |
| AC-RPT-4 | Any chart | The user switches to table view | The same numbers show in rows, exportable to CSV |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Date range with no data | Empty state with a hint, not a blank chart |
| Report grouped by tag where a transaction has 2 tags | It counts under each tag; the total row notes overlap |
| Very long range (10 years, 100k rows) | Aggregate on the server; first render under 2 s |
| Partner's private account (COL-6) | Excluded from the other partner's widgets and reports |

### 4.12 Collaboration and households

| ID | Requirement | Priority |
| --- | --- | --- |
| COL-1 | Invite a partner to the household; each has own login | M |
| COL-2 | Shared view of all accounts, budgets, goals and transactions | M |
| COL-3 | Show who owns an account and who reviewed or edited a transaction | S |
| COL-4 | Invite a financial professional with scoped access; revoke anytime | S |
| COL-5 | Professional directory to find an advisor | C |
| COL-6 | Shared vs private: each member can mark own accounts private (hidden from others) and filter views to "mine", "partner's" or "household" | S |
| COL-7 | Leave a household, remove a member, hand over ownership; the leaver keeps their own accounts (added after build) | M |
| COL-8 | Invite link, optionally emailed; single use, 7 days, revocable, at most 5 open links and 5 people (added after build; refines COL-1) | M |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| COL-1 | Done | Each person has a login and a household; the owner creates invite links (COL-8) and the invitee joins from `/join/<token>`. | Joining with existing data (nothing is merged; the joiner must be a fresh account). |
| COL-2 | Done | Accounts, transactions, categories, budgets, goals, rules and bills are shared by `household_id` (`packages/api/src/household.test.ts`, `security.test.ts`). |  |
| COL-3 | Partly | Accounts show their owner; a transaction's activity shows who last edited it and when (`updated_by`). | Who reviewed it. |
| COL-4 | Not built |  | Advisor role and scoped, expiring read access. |
| COL-5 | Not built |  | Professional directory. |
| COL-6 | Done | `is_private` per account (owner only); hidden everywhere for others with a "N private accounts hidden" note; bill detection ignores private accounts for everyone. | "Mine / partner's / household" view filter. |
| COL-7 | Done | `moveMemberOut`, ownership handover; an owner cannot leave while others remain (`households.test.ts`). | Moving connections with re-authorisation. |
| COL-8 | Done | Only the SHA-256 of the token is stored; claimed in one conditional update; generic "not valid" answer. |  |

**Acceptance criteria check.** AC-COL-1 met. AC-COL-2 met (tests across every area, plus the screens below). AC-COL-3 and AC-COL-4 not built (no advisor). AC-COL-5 met (edited by and time in the detail panel). The household owner limit is 5 people in total (the document said owner plus 4).

**Screens:** settings-household: [desktop](screenshots/settings-household.png) · [phone](screenshots/settings-household-mobile.png); household-invite: [desktop](screenshots/household-invite.png) · [phone](screenshots/household-invite-mobile.png); household-join: [desktop](screenshots/household-join.png) · [phone](screenshots/household-join-mobile.png); household-members: [desktop](screenshots/household-members.png) · [phone](screenshots/household-members-mobile.png); household-member-view: [desktop](screenshots/household-member-view.png) · [phone](screenshots/household-member-view-mobile.png); household-private-menu: [desktop](screenshots/household-private-menu.png); household-private-accounts: [desktop](screenshots/household-private-accounts.png) · [phone](screenshots/household-private-accounts-mobile.png); household-hidden-note: [desktop](screenshots/household-hidden-note.png) · [phone](screenshots/household-hidden-note-mobile.png). The private-account menu is shown on desktop only. Flows: [invite and join](flows.md#13-invite-and-join-a-household), [leave or remove](flows.md#14-leave-or-remove-a-member), [make an account private](flows.md#15-make-an-account-private).

**User stories**

- As a partner, I want to invite my spouse with their own login, so that we never share a password.
- As a couple, we want one shared budget and goals, so that we plan together.
- As a partner, I want to keep one account private, so that I can buy a gift without spoiling it.
- As a user, I want my advisor to see my finances read-only, so that they can help without changing anything.
- As a user, I want to see who categorised a transaction, so that we can sort out disagreements.

**Business rules**

1. A household has one owner and up to 4 more members. Roles: owner (members), member (full data access), advisor (scoped, read-only by default).
2. Invites are by email, expire after 7 days, and can be revoked before acceptance.
3. Members see all household accounts except ones marked private by their owner; private accounts are excluded from the other members' budgets, reports and net worth, and the household view says "1 private account hidden".
4. Budgets, goals, rules and categories are household-wide; dashboard layout and notification settings are per user.
5. Every edit records who and when; the transaction detail shows the last editor and reviewer.
6. Advisor access grants a chosen scope (all, or selected accounts) and an expiry date; the owner can revoke it at any time, effective immediately.
7. A member who leaves keeps nothing by default; the owner can transfer the member's connected accounts to the member's own new household (connections must be re-authorised).
8. Only the owner can delete the household.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-COL-1 | An owner invites partner@email | The partner accepts and signs up | The partner sees all non-private accounts, budgets and goals |
| AC-COL-2 | Partner B marks a card private | Partner A opens Transactions and Budget | None of that card's data appears; a "1 private account hidden" note shows |
| AC-COL-3 | An advisor with read-only access | They try to edit a category | The control is disabled and the API rejects the change |
| AC-COL-4 | The owner revokes the advisor | The advisor reloads | Access is denied immediately |
| AC-COL-5 | Partner A re-categorises a transaction | Partner B opens it | It shows "Edited by A" with the time |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Both partners edit the same transaction at once | Last write wins, the earlier editor sees a refresh notice; no silent loss of splits |
| Owner wants to leave | Must transfer ownership first, or delete the household |
| Couple separates | Each member can export data; the owner removes the member; accounts can move as in rule 7 |
| Invited email already has its own household | Ask to leave it or merge accounts into the new household |
| Private account involved in a transfer to a shared account | The shared leg shows as "Transfer from private account" with no further detail |

### 4.13 AI assistant

| ID | Requirement | Priority |
| --- | --- | --- |
| AI-1 | Chat assistant that answers questions about the user's transactions, categories, budgets and trends | S |
| AI-2 | Proactive insights: unusual spending, patterns, upcoming cash shortfalls | S |
| AI-3 | Strategy guidance (e.g. debt payoff order) framed as education, not regulated advice | C |
| AI-4 | Send minimum data per request; no retention or training by model providers | M |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| AI-1 | Deliberately not built | The AI assistant was skipped on purpose; do not add it without being asked. | Not planned. |
| AI-2 | Deliberately not built |  | Not planned. |
| AI-3 | Deliberately not built |  | Not planned. |
| AI-4 | Not applicable | No data is sent to any model provider because there is none. |  |

The user stories, rules and acceptance criteria below are kept as the original design only. Section 5 (NFR-5) and the risk about AI answers read as advice do not apply while this module is not built.

**User stories**

- As a user, I want to ask "How much did we spend on restaurants this year vs last?", so that I get an answer without building a report.
- As a user, I want to be told when something looks unusual, so that I catch fraud or overspending early.
- As a user with debt, I want to ask which card to pay first, so that I understand my options.

**Business rules**

1. The assistant answers only from the household's own data plus general financial education; it never invents numbers. Each figure links to the transactions or report it came from.
2. Answers are computed by the app's own queries (tools); the language model writes the explanation, not the arithmetic.
3. Each request sends the minimum data needed; providers are contracted for zero retention and no training; no account numbers or credentials are ever sent.
4. The assistant is read-only: it can suggest a rule, budget or goal, and the user confirms before anything changes.
5. Strategy answers carry a short note that they are educational, not personalised investment advice; no buy or sell recommendations on securities.
6. Proactive insights: a charge 3× above the merchant's average, a category trending 25% above its 3-month average, a projected low balance before the next paycheck. At most 3 insights a week.
7. Members only see answers built from data they can access (private accounts excluded).
8. Conversations are stored for the user to reopen and can be deleted.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-AI-1 | Restaurants spending $3,200 this year, $2,700 last year to date | The user asks the comparison question | The answer gives both figures, the $500 change and a link to the report |
| AC-AI-2 | The user asks "Should I buy Tesla stock?" | The assistant replies | It declines the recommendation and offers educational context only |
| AC-AI-3 | The assistant proposes a rule | The user does nothing | No rule is created |
| AC-AI-4 | Partner B has a private account | Partner A asks about total spending | The answer excludes B's private account |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Question about data not synced yet | Say which accounts are stale and answer with a caveat |
| Ambiguous question ("how am I doing?") | Give a short summary (cash flow, budget, net worth change) and offer follow-ups |
| LLM provider outage | Show that the assistant is unavailable; the rest of the app works |
| Prompt injection inside a merchant name or note | Treated as data; the assistant never follows instructions found in transactions |

### 4.14 Notifications

| ID | Requirement | Priority |
| --- | --- | --- |
| NOT-1 | Push and email: large transactions, low balance, budget exceeded, bill due, connection error | M |
| NOT-2 | Per-user notification preferences and thresholds | M |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| NOT-1 | Not built | The only automatic messages are emails: password reset, email confirmation, emailed household invite and a new-device sign-in notice (see SET-5). There are no push notifications and no in-app alerts. | Large transaction, low balance, budget exceeded, bill due, connection error (need scheduled jobs after the deploy). |
| NOT-2 | Not built |  | Per-user preferences and thresholds. |

No acceptance criteria in this module can be met yet.

**User stories**

- As a user, I want an alert for any charge over $500, so that I catch fraud fast.
- As a user, I want a heads-up two days before a bill, so that my checking account has enough.
- As a user, I want to choose push, email or neither per alert, so that I'm not spammed.

**Business rules**

1. Alert types and defaults: large transaction (on, $500), low balance (off), budget exceeded (on, at 100%; optional at 80%), bill due (on, 2 days before), connection error (on), price increase (on), goal milestone (on, at 25/50/75/100%).
2. Each alert has push and email toggles per user; thresholds are per user and per account where relevant.
3. Notifications never include full account numbers; push text omits amounts when the phone's "hide sensitive content" setting is on.
4. The same event triggers at most one notification per channel; alerts are batched if more than 5 fire within 10 minutes.
5. Quiet hours (default 10 pm–7 am local) delay push, not email.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-NOT-1 | Large-transaction threshold $500 | A $612 charge syncs at 3 pm | A push arrives within 5 minutes of sync with merchant and amount |
| AC-NOT-2 | Dining budget $300, alert at 100% | Spending reaches $300 | One alert is sent; no repeat for the rest of the month |
| AC-NOT-3 | The user turns off email for bills | A bill comes due | Only the push is sent |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| Initial sync imports 2 years of history | No alerts for historical transactions |
| Transaction re-synced with a new id | No duplicate alert |
| Both partners subscribed to the same alert | Each gets it, per their own settings |

### 4.15 Settings, data and support

| ID | Requirement | Priority |
| --- | --- | --- |
| SET-1 | Profile, password, 2FA, active sessions, linked devices | M |
| SET-2 | Export all data; delete account and all data permanently | M |
| SET-3 | Help center, in-app support chat, "What's new" changelog | S |
| SET-4 | Calculators: financial health, debt payoff, mortgage | C |
| SET-5 | Email: reset link, confirmation link, emailed household invite, new-device sign-in notice; provider Resend behind an `EmailSender` interface, local outbox without a key (added after build) | M |
| SET-7 | Consistent FIRE identity and Green light/dark theme across web, native, install surfaces, email and exports. Approved web/native logo: bright green flame with transparent dollar cutout, matching bright green FIRE wordmark on right; standalone flame for install icons (added after build) | M |
| SET-6 | Security hardening: security headers and CSP, rate limits on sign-in and expensive calls, safe error logs, breached-password check, automated cross-user and public-procedure tests (added after build) | M |

**Status as built** (Done, Partly, Not built, Deliberately not built)

| ID | Status | What exists | Still open |
| --- | --- | --- | --- |
| SET-1 | Partly | Profile, two-factor with authenticator app and 10 recovery codes (trust a device for 30 days), password change, signed-in devices list with sign-out of one or all others. | Changing the email; location (city) in the device list; requiring 2FA for a household; recovery when phone and codes are lost. |
| SET-2 | Partly | Download my data (ZIP of CSVs) and Delete my account, both asking the password (and a code with 2FA); deletion revokes bank connections first (`packages/api/src/data.test.ts`). | Emailed 24-hour link, large exports as a background job, 30-day backup window (an immediate delete is built). |
| SET-3 | Not built |  | Help centre, support chat, changelog. |
| SET-4 | Not built |  | Calculators. |
| SET-5 | Done | Needs `RESEND_API_KEY` and a verified `EMAIL_FROM` domain for real delivery; without one mail goes to `.data/outbox`. | A verified sending domain (after the deploy); bill and sync alerts and an "export ready" email. |
| SET-7 | Done | FIRE identity, Green CSS/NativeWind light/dark tokens, current logo, install metadata/icons, email and exports. [Verification](BRANDING-VERIFICATION.md): 72 web captures, contrast and interaction checks; native web export compiled. | Physical iOS/Android visual checks remain part of release QA. |
| SET-6 | Done | `packages/api/src/security.test.ts`, `error-log.test.ts`, `rate-limit.test.ts`; `pnpm security:bundles`; findings in [`SECURITY.md`](SECURITY.md). | Shared rate-limit store, nonce-based CSP, external penetration test. |

**Acceptance criteria check.** AC-SET-1 partly met (the 6-digit code is asked; the one-time email passcode for an unrecognised device is replaced by a notice email). AC-SET-2 partly met (the ZIP contains accounts, balance history, transactions, splits, categories, rules, budgets, goals and more, but it downloads at once instead of by email). AC-SET-3 partly met (sign-in is refused and connections are revoked before deletion; no 30-day window).

**Screens:** settings-profile: [desktop](screenshots/settings-profile.png) · [phone](screenshots/settings-profile-mobile.png); settings-two-factor: [desktop](screenshots/settings-two-factor.png) · [phone](screenshots/settings-two-factor-mobile.png); settings-password: [desktop](screenshots/settings-password.png) · [phone](screenshots/settings-password-mobile.png); settings-devices: [desktop](screenshots/settings-devices.png) · [phone](screenshots/settings-devices-mobile.png); settings-data: [desktop](screenshots/settings-data.png) · [phone](screenshots/settings-data-mobile.png); settings-bank-connections: [desktop](screenshots/settings-bank-connections.png) · [phone](screenshots/settings-bank-connections-mobile.png); settings-categories: [desktop](screenshots/settings-categories.png) · [phone](screenshots/settings-categories-mobile.png); settings-rules: [desktop](screenshots/settings-rules.png) · [phone](screenshots/settings-rules-mobile.png); settings-appearance: [desktop](screenshots/settings-appearance.png) · [phone](screenshots/settings-appearance-mobile.png). Flows: [two-factor sign-in](flows.md#2-sign-in-with-two-factor), [turn on two-factor](flows.md#5-turn-on-two-factor), [email verification](flows.md#4-email-verification), [export and delete](flows.md#16-export-data-and-delete-the-account).

**User stories**

- As a user, I want 2FA, so that a stolen password isn't enough to see my finances.
- As a user, I want to export everything, so that I'm never locked in.
- As a user, I want to delete my account and data, so that nothing stays behind when I leave.
- As a user, I want help inside the app when a bank won't connect, so that I don't give up.

**Business rules**

1. 2FA via authenticator app with 10 one-time recovery codes; SMS is not offered. Owners can require 2FA for all household members.
2. Sessions list device, location (city) and last active; the user can sign out any or all.
3. Changing email or password, disabling 2FA and exporting data require re-entering the password (and 2FA code).
4. Full export: a ZIP of CSVs (accounts, balances history, transactions, splits, categories, rules, budgets, goals) emailed as a link valid 24 hours.
5. Account deletion: confirmation by typing the household name; data is removed within 30 days, including backups as they age out; aggregator connections are revoked immediately.
6. The changelog ("What's new") lists releases newest first; support chat is available in-app with an option to share diagnostic info (no transaction data) with consent.
7. Calculators (financial health, debt payoff, mortgage) work without connected data and can prefill from the user's accounts.

**Acceptance criteria**

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-SET-1 | 2FA enabled | The user signs in on a new device | They are asked for the 6-digit code, then a one-time email passcode for an unrecognised device |
| AC-SET-2 | A user requests export | The job completes | An email arrives with a link; the ZIP contains every listed CSV |
| AC-SET-4 | A user opens FIRE on desktop or a 375 px phone | They view navigation, auth, settings or change appearance | FIRE stays legible; Green light/dark controls use semantic colors; primary labels meet 4.5:1 contrast; no horizontal page overflow |
| AC-SET-3 | A user deletes their account | They try to sign in next day | Sign-in fails and the aggregator shows the connection revoked |

**Edge cases**

| Case | Expected behaviour |
| --- | --- |
| User loses their 2FA device and recovery codes | Identity check by support; 2FA reset after a 48-hour wait with email notices |
| Owner deletes a household with a partner | Partner is warned 7 days ahead by email and can export first |
| Export of a very large household (500k rows) | Background job; email when ready; no timeout |

## 5. Non-functional requirements

Security is the gating requirement: the product holds a complete picture of a household's money, so it ships with the controls below.

| ID | Area | Requirement |
| --- | --- | --- |
| NFR-1 | Encryption | All data encrypted in transit (TLS 1.2+) and at rest; aggregator tokens encrypted with separately managed keys |
| NFR-2 | Access | Read-only aggregation; no money movement; no bank credentials stored |
| NFR-3 | Authentication | 2FA (authenticator app), one-time passcode on unrecognised devices, breached-password check |
| NFR-4 | Compliance | SOC 2 Type 2 audit; CCPA and GDPR rights (access, export, deletion, "do not share") |
| NFR-5 | Privacy | No sale of personal data; AI providers under no-retention, no-training agreements |
| NFR-6 | Isolation | Every query scoped to the user's household; tested for cross-tenant leaks |
| NFR-7 | Availability | 99.9% monthly uptime for the app and API; aggregator outages shown, not hidden |
| NFR-8 | Performance | Pages and screens interactive in < 2 s at p95; transaction search < 500 ms at p95 for 100k rows |
| NFR-9 | Sync | Balances and transactions refreshed at least daily, plus on demand |
| NFR-10 | Accuracy | Money stored as integer cents; balances reconcile to the institution |
| NFR-11 | Platforms | Responsive web, iOS and Android with real-time sync across devices |
| NFR-12 | Accessibility | WCAG 2.1 AA; every chart has a table equivalent |
| NFR-13 | Observability | No transaction data, account numbers or tokens in logs |
| NFR-14 | Backup | Point-in-time recovery; RPO ≤ 15 min, RTO ≤ 4 h |

**Status as built**

| ID | Status | Note |
| --- | --- | --- |
| NFR-1 | Partly | Plaid tokens are encrypted with AES-256-GCM; TLS and encryption at rest depend on the host (Vercel and Neon) after the deploy. |
| NFR-2 | Done | Plaid products used: Transactions only; nothing moves money. |
| NFR-3 | Partly | Authenticator-app 2FA, recovery codes, breached-password check in production, new-device email notice. No one-time passcode on unrecognised devices. |
| NFR-4 | Not built | No SOC 2; export and delete exist. |
| NFR-5 | Done | No AI providers; no data sold. |
| NFR-6 | Done | `ctx.scope` on every query; tests: a second user cannot read or change the first user's rows, and no query filters a shared table by `user_id`. |
| NFR-7 | Not measured | Not deployed. |
| NFR-8 | Not measured | No performance tests yet. |
| NFR-9 | Partly | Daily and on-demand sync needs the scheduled job; on-demand sync is built. |
| NFR-10 | Done | Integer cents; Plaid balances re-matched on every sync. |
| NFR-11 | Partly | Responsive web and PWA manifest built; the Expo iPhone app is built but not run on a real device; no Android build. |
| NFR-12 | Partly | Every chart has a table twin; colour is never the only signal; no formal WCAG audit. |
| NFR-13 | Done | Safe error log lines; no `console.log`; tested. |
| NFR-14 | Not built | Backups are the database host's job after the deploy. |

## 6. Integrations and data model

**External integrations**

| Integration | Purpose |
| --- | --- |
| Bank data aggregators (e.g. Plaid, MX, Finicity) | Accounts, balances, transactions, holdings |
| Crypto exchanges and wallets | Crypto balances |
| Property and vehicle valuation services | Automatic asset values |
| Market data provider | Security prices and benchmarks |
| LLM provider (enterprise, no retention) | AI assistant and categorisation |
| Email and push providers | Notifications and recaps |

Aggregator names are examples; providers are chosen during vendor selection.

**Integrations as built.** Plaid (sandbox) for accounts, balances and transactions; Resend (free tier) for email, behind an `EmailSender` interface (decision made; the verified sending domain and production keys wait for the deploy). Not integrated: other aggregators, crypto, valuation, market data, an LLM provider (deliberately), push notifications.

**Core data entities**

| Entity | Key fields |
| --- | --- |
| Household | members |
| User | email, role (owner, partner, advisor), 2FA |
| Connection | provider, institution, status, last sync, encrypted token |
| Account | type, owner, balance, opening balance, hidden, include in net worth |
| Transaction | date, amount (cents, signed), merchant, category, tags, notes, review status, transfer link, splits |
| Category / group | name, kind (income, expense, transfer), icon |
| Rule | conditions, actions, order |
| Budget | category, month, amount, rollover |
| Recurring item | merchant, frequency, expected amount, next date |
| Goal | type (save, payoff), target, date, linked accounts |
| Holding / security | symbol, quantity, cost basis, price |

**Data model as built** (Postgres via Drizzle; migrations `0000` to `0016` in `packages/db/drizzle`; details in [`ARCHITECTURE.md`](ARCHITECTURE.md))

| Table | Purpose | Migration |
| --- | --- | --- |
| `user`, `session`, `account`, `verification` | Better Auth users, sessions, credentials, email-verification and reset tokens (generated, not hand-edited) | 0000 |
| `category_groups`, `categories`, `accounts`, `transactions` | Finance core; money is signed integer cents; an account's balance is never stored | 0001 |
| `rules` | Categorisation rules, ordered | 0002 |
| (`transfer_id` on `transactions`) | Linked pair of transfer legs | 0003 |
| `transaction_splits` | Parts of a split transaction | 0004 |
| `budgets` | One row per category and month, with rollover | 0005 |
| `plaid_items`, Plaid columns on `accounts` and `transactions` | Bank connections (encrypted token, cursor, status) | 0006 |
| `recurring_items`, `goals`, `goal_accounts` | Bills and subscriptions; goals and their linked accounts | 0007 |
| `two_factor` | Authenticator secret and recovery codes | 0008 |
| `households`, `household_members`, `household_invites`; `household_id` on shared tables | Households and invites (only the token's hash stored) | 0009 |
| `accounts.is_private`, `transactions.updated_by` | Private accounts and "edited by" | 0010 |
| `known_devices` | Device labels for the new-device email notice | 0011 |
| `dashboard_layouts` | Per-person dashboard widget layout | 0012 |
| `accounts.credit_limit_cents`, `real_estate` account type | Credit utilization and real estate | 0013 |
| `transactions.reviewed_at` | Review status | 0014 |
| `saved_reports` | Saved Reports per person | 0015 |
| `budget_settings`, `category_flex_buckets`, `flex_budgets` | Budget system (Flex or Category), default edit scope, each category's Flex bucket, and the flexible amount per month | 0016 |

Differences from the entity list above: a household has an owner or member role (no advisor); `Connection` is `plaid_items`; there are no tags, holdings, securities, or stored net-worth snapshots (history is computed); the Account has `is_private` and `credit_limit_cents` instead of "hidden" and "include in net worth".

## 7. Assumptions, risks, phasing and open questions

The biggest risk is connection reliability, not features: users judge the product by whether their bank syncs.

**Assumptions**

- US market first (USD, US institutions); other currencies later
- At least two aggregators can be contracted to reach 13,000+ institutions
- The AI assistant gives education, not regulated investment advice

**Risks**

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Aggregator outages or broken institution connections | High: missing data, churn | Multiple providers with fallback; status page; easy reconnect |
| Data breach | Critical: trust and legal exposure | Encryption, SOC 2, least-privilege access, bug bounty, pen tests |
| Miscategorisation erodes trust | Medium | Rules, AI categorisation, review workflow |
| AI answers read as financial advice | Medium: regulatory | Disclaimers, education framing, guardrails |

**Release phasing**

![release roadmap · 3 phases, 2 gates](brd-images/release-roadmap.png)

Each phase starts only when the gate before it is met; phases are ordered, not dated.

**Build status by phase** (as of Oct 23, 2026; the phase numbers are the project roadmap in `CLAUDE.md`, not the three phases of the image above)

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Setup: monorepo, Next.js, Tailwind, shadcn/ui, core package | Done |
| 1 | Foundation: app shell, Postgres, auth, tRPC, CI | Done; Vercel deploy pending |
| 2 | Accounts, manual transactions, categories | Done |
| 3 | Transactions: filters, bulk edit, CSV import, rules, transfers, splits | Done (the toolbar, detail panel and Edit multiple were reworked since) |
| 4 | Budgets with rollover | Done, then rebuilt: Flex and Category budgets, Settings, setup walkthrough, Year and Decade views (web; the phone keeps the category screen) |
| 5 | Dashboard and reports | Done, since extended: customizable dashboard, Cash Flow page and drill-down, four-tab Reports with saved reports |
| 6 | Mobile app (Expo) | Built and checked by tests and a bundle export; **not yet run on a real iPhone** |
| 7 | Bank sync (Plaid) | Sandbox done; real banks, webhooks, scheduled sync wait for the deploy |
| 8 | Smart features | Recurring bills and goals done; **AI skipped on purpose**; debt payoff, forecasting, calendar, alerts not built |
| 9 | Polish: security, two-factor, devices, export and delete, households, email | Done on the web; verified sending domain and a household two-factor requirement pending |

**Risks added since the first draft**

| Risk | Impact | Mitigation |
| --- | --- | --- |
| The phone app has not been tried on a device (the first connection attempt failed) | Medium: unknown defects in the main promise "on iOS and Android" | Test after the deploy (HTTPS); plain `http` works only in Expo Go |
| Email sends only to the provider account's own address until a domain is verified | Medium: resets and invites will not reach other people | Verify a sending domain with Resend during the deploy |
| In-memory rate limiters on serverless hosting | Low to medium | Shared store (Redis or the database) at the deploy |
| Linking a real bank needs Plaid production access and HTTPS | High for launch | Apply for Plaid Trial or paid plan during the deploy |
| Several parallel builds change the same screens | Low | The Documentation rule: each change updates the BRD, screenshots and flows |

**Open questions**

- [x] Email provider: **Resend** (free tier chosen over SES), built behind an `EmailSender` interface.
- [x] AI features: skipped on purpose; revisit only if asked.
- [ ] Which aggregators to contract first? (Plaid is used for the sandbox; real banks and any second provider are undecided.)
- [ ] Launch markets beyond the US (Canada?) and currency support?
- [ ] Advisor access: read-only or edit? (Not built.)
- [ ] When is the deploy (Vercel and Neon), and which domain sends email?
- [ ] Should the owner be able to require two-factor for every household member?
- [ ] Release builds: Apple Developer and Expo accounts needed for 6.5.

## 8. UX design: principles, references and structure

The design goal is that a user finds out where they stand in one glance, then fixes what needs attention in under two minutes a week. The screens below are wireframe-level mockups with sample data, drawn to agree on layout and flow, not final visual design.

**Design principles**

| Principle | What it means on screen |
| --- | --- |
| One glance, then detail | Every top-level page opens with a summary number and chart; detail is one tap deeper |
| Needs-attention first | Review queue, overdue bills and broken connections sit at the top of the dashboard |
| Same numbers everywhere | A figure on the dashboard, budget, report and AI answer comes from one calculation and links to its transactions |
| Calm colour | Blue for income, orange for spending, one warning colour for over-budget; no red-green-only signals |
| Mobile and desktop parity | Same features on both; phone is a bottom tab bar, desktop is a left sidebar |
| Edit in place | Category, merchant and notes change inline in the list without opening a new page |

**Design references** (patterns to borrow, from general product knowledge; verify against the live apps before final design)

| Reference | Pattern worth borrowing | Used in |
| --- | --- | --- |
| YNAB | Category-by-category plan with a clear "left to assign" number | Budget |
| Copilot Money | Dense but calm transaction list with inline category pickers and clean merchant logos | Transactions |
| Apple Wallet and banking apps | Large balance at top, grouped list below, lock-screen safe widgets | Phone dashboard |
| Mint (retired) | Familiar "all accounts in one list" and category donut that Mint importers expect | Accounts, Reports |

**Navigation structure**

| Surface | Items |
| --- | --- |
| Desktop sidebar | Dashboard, Transactions, Budget, Cash flow, Recurring, Goals, Investments, Net worth, Reports, Accounts, Settings |
| Phone bottom tabs | Dashboard, Transactions, Budget, Goals, More (the rest) |
| Global | Search, "Add transaction", assistant button, household switcher and profile menu |

## FIRE brand and Green theme

**FIRE — Financial Independence** is the public identity. The tagline is **Build your freedom.**
The promise is: budget with purpose, track your progress, and work toward financial independence.
Independence means more choice over how users live and work; early retirement is optional. The descriptor is not a redefinition of the established FIRE acronym.

Use a simple flame, confident typography, mostly neutral surfaces with very light green hints and restrained sage accents.
Apply the identity on landing/authentication screens, app navigation, browser titles, install metadata,
native app identity, email, recovery-code downloads and data-export readme.

| Role | Green light | Green dark |
| --- | --- | --- |
| Background | Soft white `#F8FAF8` | Neutral charcoal `#191E1C` |
| Card | `#FFFFFF` | Neutral charcoal `#252B27` |
| Text | `#27332B` | `#F2F5F2` |
| Brand green | `#22C55E` | `#22C55E` |
| Primary action / link | Muted green `#356B4B` with white text | `#A3C8AC` with charcoal text |
| Positive progress | Muted green `#4D7759` | `#A0C4A8` |
| Muted text | `#657169` | `#BDC7BF` |
| Warning / destructive | `#8B651C` / `#B42332` | `#D8B775` / `#F19C9D` |


**Color hierarchy:** neutral surfaces dominate; green is reserved for small accents. The chosen `#22C55E` stays in the logo. Muted green `#356B4B` anchors actions and links; off-white `#F5F8F5` distinguishes navigation; a very light green hint `#EDF4EE` marks selections. Dark mode uses neutral charcoal `#191E1C`, `#252B27` cards and restrained sage `#A3C8AC` controls. Muted blue, copper, lavender and rose distinguish chart series. Warnings retain amber and destructive actions retain red, with text/icons providing meaning beyond color.

Semantic tokens control light/dark surfaces, controls, focus rings and positive states. Green actions must not replace
warning/error labels. Charts retain consistent entity colors (income blue, spending orange, net worth aqua), labels and
table alternatives. Normal text and primary button labels must meet 4.5:1 contrast. No financial outcome or retirement date is guaranteed.

Internal `@budget/*` packages, `budgetapp://` callback scheme, Expo slug, storage keys and existing records remain unchanged
for compatibility. Existing 2FA enrollments keep working; new authenticator enrollments display FIRE.
Forecasting and retirement calculations remain separate functional scope, not features introduced by this rebrand.


### 8.0 Design references and the built version

The images in `brd-images/` are the **original design references** (drawn before the build, with sample data). They are kept unchanged. Where the app differs, [`flows.md`](flows.md) (every flow as a numbered list and a diagram) and [`screenshots/`](screenshots/) (the real screens at desktop width and at 375 px phone width) show the built version, and the "As built" tables below list them. Main differences: no review-queue card screen and no setup wizard; the sidebar is Dashboard, Accounts, Transactions, Budget, Reports, Cash Flow, Recurring, Goals, Settings (no Investments or Net worth pages: net worth lives on Accounts and in Reports); there is no assistant button; the dashboard has no needs-attention strip; Cash Flow, Reports (four tabs) and Accounts tabs were designed after the mockups.

### 8.1 Screen map

![screen map · dashboard hub, 5 groups, 20 screens](brd-images/screen-map.png)

New users pass through sign-up and the setup checklist once; after that the dashboard is the hub. On desktop all five groups sit in the sidebar; on phones the first four tabs are Dashboard, Transactions, Budget and Goals, and everything else lives under More.

**As built:** the dashboard (a customizable set of widgets) is the hub. Sidebar on desktop: Dashboard, Accounts, Transactions, Budget, Reports, Cash Flow, Recurring, Goals, Settings. Phone: bottom tab bar (the web app). Settings holds profile, two-factor, household, password, devices, your data, bank connections, categories, rules and appearance. Outside the shell: the landing page (top bar with **Try the demo** and **Sign in**), sign-in, sign-up, two-factor, forgot and reset password, and `/join/<token>`. A demo user sees a banner under the header on every page and a shorter Settings page ([demo flow](flows.md#19-try-the-demo)).

### 8.2 User flows

**As built:** all flows (18 of them, including those below) are in [`flows.md`](flows.md). Differences from the design images are noted under each flow there.

**Onboarding and first sync** (requirements ONB-1, ONB-2, ACC-1, ACC-4)

![onboarding flow · 10 steps, 1 decision](brd-images/flow-onboarding.png)

A user with an unsupported bank is never stuck: they add a manual account or import a CSV and rejoin setup at the budget-style step.

**Weekly review** (TXN-3, CAT-3, CAT-4)

![weekly review flow · loop with 1 decision](brd-images/flow-weekly-review.png)

The review is meant to take under two minutes: most items are confirmed in one tap, and the app offers a rule the second time the same merchant is re-categorised.

**Invite a partner** (COL-1, COL-2, COL-6)

![partner invite flow · 1 decision, 1 retry path](brd-images/flow-partner-invite.png)

The partner joins the same household; accounts either member marked private stay hidden from the other.

**Budget setup walkthrough** (BUD-7, BUD-8)

```mermaid
flowchart TD
  A[Budget Settings → Start setup] --> B[Monthly income: confirm or edit]
  B --> C{Two ways to track your money}
  C -- Flex --> D[Fixed expenses with suggestions]
  D --> E[Non-monthly expenses]
  E --> F[One flexible number, suggested from history]
  C -- Category --> G[Every category group with suggestions]
  F --> H[You're all set: income, expenses, left to budget]
  G --> H
  H --> I[View my budget: saves everything in one step]
  B -. Exit with changes .-> X[Confirm leaving, nothing saved]
```

Screenshots: [income](screenshots/budget-walkthrough-income.png), [two ways to track](screenshots/budget-walkthrough-system.png), [fixed expenses](screenshots/budget-walkthrough-fixed.png), [summary](screenshots/budget-walkthrough-summary.png).

### 8.3 Mockups

**FIRE brand evidence (SET-7 / AC-SET-4):** [full verification and screenshot index](BRANDING-VERIFICATION.md). Landing: [desktop](screenshots/fire-landing.png) / [phone](screenshots/fire-landing-mobile.png). Dashboard: [light](screenshots/dashboard-home.png) / [dark](screenshots/dashboard-home-dark.png).

**Approved FIRE logo (SET-7):** [horizontal artwork](../apps/web/public/brand/fire-logo.png), [standalone mark](../apps/web/public/brand/fire-mark.png). Acceptance: the dollar sign reveals the current surface; FIRE is green on the right; web landing/auth/navigation and native headers use the approved artwork, while browser/PWA/native icons use its flame. Logo integration is verified on web: [72 refreshed desktop/375px light/dark captures](BRANDING-VERIFICATION.md#captures), with no browser errors or horizontal overflow. Primary control contrast is 6.26:1 light and 9.18:1 dark. Native theme and logo use the same green palette; physical-device visual QA remains pending. Other screenshots remain historical scenario references. User steps remain as described in [brand entry flow](flows.md#fire-brand-entry-and-appearance).

**Goals upgrade screens:** Save up includes dollar assignments/activity; Pay down includes payment details/scenarios. Assignments: [desktop](screenshots/goals-allocations.png) / [375px](screenshots/goals-allocations-mobile.png). Debt: [desktop](screenshots/goals-debt.png) / [375px](screenshots/goals-debt-mobile.png). [flows.md](flows.md#goal-dollar-assignments) is the current flow reference.

All mockups use sample data that agrees across screens (March, budget $4,300, net worth $180,240). They show layout and hierarchy only; colours, type and icons come later in visual design.

**Dashboard** (DSH-1, REC-2, BUD-4, NW-1)

![dashboard mockup · desktop, sample data](brd-images/mockup-dashboard.png)

The strip at the top is the one place the app asks for attention: items to review, bills due and broken connections. Widgets below can be reordered or removed.

**Transactions and split** (TXN-1, TXN-3, TXN-4)

![transactions mockup · list, detail and split panel](brd-images/mockup-transactions.png)

Filled dots mark items that need review; the "Needs review" chip filters the list to them. The detail panel edits in place; Save stays disabled and shows the amount left to assign until the split parts add up to the total.

**Budget, Flex style** (BUD-1, BUD-4, BUD-6)

![budget mockup · Flex style, desktop](brd-images/mockup-budget.png)

**As built (web)** (BUD-1, BUD-4, BUD-6 to BUD-10): the Month table with the Flex buckets, Left to budget and the Summary / Income / Expenses panel; Budget Settings; the Year and Decade views (planned amounts, one column per month or year, name column fixed); and the 375px layout (summary above the table, table scrolls inside its card).

![budget page · Flex, month, desktop](screenshots/budget-month.png)
![budget page · month, 375px](screenshots/budget-month-mobile.png)
![Budget Settings](screenshots/budget-settings.png)
![budget page · Year view](screenshots/budget-year.png)
![budget page · Decade view](screenshots/budget-decade.png)
![budget page · Decade view, 375px](screenshots/budget-decade-mobile.png)

The three summary numbers always add up (planned − spent = left). Only the Flexible bucket expands into categories; Fixed and Non-monthly stay one line each. A Category toggle switches to a limit per category.

**Goals and recurring bills** (GOL-1 to GOL-4, REC-1 to REC-5)

![goals and recurring mockup · two screens, desktop](brd-images/mockup-goals-recurring.png)

Each goal states its status and the monthly amount needed. The recurring list shows paid, due and price-increase states; the Calendar toggle shows the same items by date.

**Phone** (NFR-11, TXN-3, DSH-1, BUD-4)

![phone mockups · dashboard, review queue, budget](brd-images/mockup-phone.png)

One card per decision on the review screen: "Looks right" confirms in one tap, "Change" opens the category picker, and the suggested category and split are chips under the amount. Screens use the same numbers as desktop.

**As built: screenshot index.** Every implemented screen, at desktop width (about 1440 px, "desktop") and phone width (375 px, "phone"), with the local test account and Plaid sandbox data and no private data. The Budget screens were added by the budget change (they are listed under Budget below; the Year and Decade views and the walkthrough steps have a desktop image only, and Month and Decade have a phone one).

| Area | Screen | Screenshots | Requirement |
| --- | --- | --- | --- |
| Sign-in and account | auth sign in | [desktop](screenshots/auth-sign-in.png) · [phone](screenshots/auth-sign-in-mobile.png) | ONB-1, ONB-4, SET-1 |
| Sign-in and account | auth sign up | [desktop](screenshots/auth-sign-up.png) · [phone](screenshots/auth-sign-up-mobile.png) | ONB-1, ONB-4, SET-1 |
| Sign-in and account | auth two factor | [desktop](screenshots/auth-two-factor.png) · [phone](screenshots/auth-two-factor-mobile.png) | ONB-1, ONB-4, SET-1 |
| Sign-in and account | auth forgot password | [desktop](screenshots/auth-forgot-password.png) · [phone](screenshots/auth-forgot-password-mobile.png) | ONB-1, ONB-4, SET-1 |
| Sign-in and account | auth reset password | [desktop](screenshots/auth-reset-password.png) · [phone](screenshots/auth-reset-password-mobile.png) | ONB-1, ONB-4, SET-1 |
| Dashboard | dashboard home | [desktop](screenshots/dashboard-home.png) · [phone](screenshots/dashboard-home-mobile.png) | DSH-1, DSH-3 |
| Dashboard | dashboard customize | [desktop](screenshots/dashboard-customize.png) · [phone](screenshots/dashboard-customize-mobile.png) | DSH-1, DSH-3 |
| Accounts | accounts all | [desktop](screenshots/accounts-all.png) · [phone](screenshots/accounts-all-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts credit cards | [desktop](screenshots/accounts-credit-cards.png) · [phone](screenshots/accounts-credit-cards-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts cash | [desktop](screenshots/accounts-cash.png) · [phone](screenshots/accounts-cash-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts loans | [desktop](screenshots/accounts-loans.png) · [phone](screenshots/accounts-loans-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts investments | [desktop](screenshots/accounts-investments.png) · [phone](screenshots/accounts-investments-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts real estate | [desktop](screenshots/accounts-real-estate.png) · [phone](screenshots/accounts-real-estate-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts net worth breakdown | [desktop](screenshots/accounts-net-worth-breakdown.png) · [phone](screenshots/accounts-net-worth-breakdown-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts filters | [desktop](screenshots/accounts-filters.png) · [phone](screenshots/accounts-filters-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Accounts | accounts add | [desktop](screenshots/accounts-add.png) · [phone](screenshots/accounts-add-mobile.png) | ACC-10 to ACC-12, NW-3 |
| Transactions | transactions list | [desktop](screenshots/transactions-list.png) · [phone](screenshots/transactions-list-mobile.png) | TXN-11 to TXN-14 |
| Transactions | transactions search | [desktop](screenshots/transactions-search.png) · [phone](screenshots/transactions-search-mobile.png) | TXN-11 to TXN-14 |
| Transactions | transactions date range | [desktop](screenshots/transactions-date-range.png) · [phone](screenshots/transactions-date-range-mobile.png) | TXN-11 to TXN-14 |
| Transactions | transactions filters | [desktop](screenshots/transactions-filters.png) · [phone](screenshots/transactions-filters-mobile.png) | TXN-11 to TXN-14 |
| Transactions | transactions columns | [desktop](screenshots/transactions-columns.png) · no phone version | TXN-11 to TXN-14 |
| Transactions | transactions sort | [desktop](screenshots/transactions-sort.png) · no phone version | TXN-11 to TXN-14 |
| Transactions | transactions add | [desktop](screenshots/transactions-add.png) · [phone](screenshots/transactions-add-mobile.png) | TXN-11 to TXN-14 |
| Transactions | transactions detail panel | [desktop](screenshots/transactions-detail-panel.png) · [phone](screenshots/transactions-detail-panel-mobile.png) | TXN-11 to TXN-14 |
| Transactions | transactions edit multiple | [desktop](screenshots/transactions-edit-multiple.png) · [phone](screenshots/transactions-edit-multiple-mobile.png) | TXN-11 to TXN-14 |
| Transactions | transactions import | [desktop](screenshots/transactions-import.png) · [phone](screenshots/transactions-import-mobile.png) | TXN-11 to TXN-14 |
| Budget | budget month | [desktop](screenshots/budget-month.png) · [phone](screenshots/budget-month-mobile.png) | BUD-1 to BUD-10 |
| Budget | budget settings | [desktop](screenshots/budget-settings.png) · no phone version | BUD-7 |
| Budget | budget walkthrough (system, income, fixed, summary) | [system](screenshots/budget-walkthrough-system.png) · [income](screenshots/budget-walkthrough-income.png) · [fixed](screenshots/budget-walkthrough-fixed.png) · [summary](screenshots/budget-walkthrough-summary.png) | BUD-8 |
| Budget | budget year and decade | [year](screenshots/budget-year.png) · [decade](screenshots/budget-decade.png) · [decade, phone](screenshots/budget-decade-mobile.png) | BUD-9 |
| Cash flow | cash flow main | [desktop](screenshots/cash-flow-main.png) · [phone](screenshots/cash-flow-main-mobile.png) | CF-1 to CF-3 |
| Cash flow | cash flow sankey | [desktop](screenshots/cash-flow-sankey.png) · [phone](screenshots/cash-flow-sankey-mobile.png) | CF-1 to CF-3 |
| Cash flow | cash flow filters | [desktop](screenshots/cash-flow-filters.png) · [phone](screenshots/cash-flow-filters-mobile.png) | CF-1 to CF-3 |
| Cash flow | cash flow drill down | [desktop](screenshots/cash-flow-drill-down.png) · [phone](screenshots/cash-flow-drill-down-mobile.png) | CF-1 to CF-3 |
| Reports | reports cash flow | [desktop](screenshots/reports-cash-flow.png) · [phone](screenshots/reports-cash-flow-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports chart type | [desktop](screenshots/reports-chart-type.png) · [phone](screenshots/reports-chart-type-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports sankey | [desktop](screenshots/reports-sankey.png) · [phone](screenshots/reports-sankey-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports spending | [desktop](screenshots/reports-spending.png) · [phone](screenshots/reports-spending-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports income | [desktop](screenshots/reports-income.png) · [phone](screenshots/reports-income-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports net worth | [desktop](screenshots/reports-net-worth.png) · [phone](screenshots/reports-net-worth-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports date range | [desktop](screenshots/reports-date-range.png) · [phone](screenshots/reports-date-range-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports filters | [desktop](screenshots/reports-filters.png) · [phone](screenshots/reports-filters-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports save | [desktop](screenshots/reports-save.png) · [phone](screenshots/reports-save-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Reports | reports saved menu | [desktop](screenshots/reports-saved-menu.png) · [phone](screenshots/reports-saved-menu-mobile.png) | RPT-1, RPT-2, RPT-5 |
| Recurring and goals | recurring monthly (list) | [desktop](screenshots/recurring-monthly.png) · [phone](screenshots/recurring-monthly-mobile.png) | REC-2, REC-6 |
| Recurring and goals | recurring monthly (calendar) | [desktop](screenshots/recurring-calendar.png) · [phone](screenshots/recurring-calendar-mobile.png) | REC-2, REC-6 |
| Recurring and goals | recurring all (grouped table) | [desktop](screenshots/recurring-all.png) · [phone](screenshots/recurring-all-mobile.png) | REC-7, REC-8 |
| Recurring and goals | recurring filters | [desktop](screenshots/recurring-filters.png) · [phone](screenshots/recurring-filters-mobile.png) | REC-7 |
| Recurring and goals | recurring manage (Add recurring) | [desktop](screenshots/recurring-manage.png) · [phone](screenshots/recurring-manage-mobile.png) | REC-9 |
| Recurring and goals | goals empty | [desktop](screenshots/goals-empty.png) · [phone](screenshots/goals-empty-mobile.png) | GOL-1 to GOL-3 |
| Recurring and goals | goals new | [desktop](screenshots/goals-new.png) · [phone](screenshots/goals-new-mobile.png) | GOL-1 to GOL-3 |
| Settings | settings profile | [desktop](screenshots/settings-profile.png) · [phone](screenshots/settings-profile-mobile.png) | SET-1 to SET-6 |
| Settings | settings two factor | [desktop](screenshots/settings-two-factor.png) · [phone](screenshots/settings-two-factor-mobile.png) | SET-1 to SET-6 |
| Settings | settings household | [desktop](screenshots/settings-household.png) · [phone](screenshots/settings-household-mobile.png) | SET-1 to SET-6 |
| Settings | settings password | [desktop](screenshots/settings-password.png) · [phone](screenshots/settings-password-mobile.png) | SET-1 to SET-6 |
| Settings | settings devices | [desktop](screenshots/settings-devices.png) · [phone](screenshots/settings-devices-mobile.png) | SET-1 to SET-6 |
| Settings | settings data | [desktop](screenshots/settings-data.png) · [phone](screenshots/settings-data-mobile.png) | SET-1 to SET-6 |
| Settings | settings bank connections | [desktop](screenshots/settings-bank-connections.png) · [phone](screenshots/settings-bank-connections-mobile.png) | SET-1 to SET-6 |
| Settings | settings categories | [desktop](screenshots/settings-categories.png) · [phone](screenshots/settings-categories-mobile.png) | SET-1 to SET-6 |
| Settings | settings rules | [desktop](screenshots/settings-rules.png) · [phone](screenshots/settings-rules-mobile.png) | SET-1 to SET-6 |
| Settings | settings appearance | [desktop](screenshots/settings-appearance.png) · [phone](screenshots/settings-appearance-mobile.png) | SET-1 to SET-6 |
| Households and private accounts | household invite | [desktop](screenshots/household-invite.png) · [phone](screenshots/household-invite-mobile.png) | COL-1 to COL-8 |
| Households and private accounts | household join | [desktop](screenshots/household-join.png) · [phone](screenshots/household-join-mobile.png) | COL-1 to COL-8 |
| Households and private accounts | household members | [desktop](screenshots/household-members.png) · [phone](screenshots/household-members-mobile.png) | COL-1 to COL-8 |
| Households and private accounts | household member view | [desktop](screenshots/household-member-view.png) · [phone](screenshots/household-member-view-mobile.png) | COL-1 to COL-8 |
| Households and private accounts | household private menu | [desktop](screenshots/household-private-menu.png) · no phone version | COL-1 to COL-8 |
| Households and private accounts | household private accounts | [desktop](screenshots/household-private-accounts.png) · [phone](screenshots/household-private-accounts-mobile.png) | COL-1 to COL-8 |
| Households and private accounts | household hidden note | [desktop](screenshots/household-hidden-note.png) · [phone](screenshots/household-hidden-note-mobile.png) | COL-1 to COL-8 |

### 8.4 States every screen must handle

| State | Behaviour |
| --- | --- |
| Loading | Skeleton rows and cards; no spinner over the whole page |
| Empty | A one-line explanation and one action, for example "No transactions yet. Connect an account" |
| Stale data | "Last updated \<date>" label with a Reconnect button when a connection is in error (ACC-6) |
| Error | Inline message beside the failed item, with Retry; never a blank page |
| Over budget | Warning colour and the overspent amount as text, not colour alone |
| Offline (phone) | Last synced numbers stay readable; edits queue and sync when back online |
| Private account | "1 private account hidden" note wherever totals could look short (COL-6) |

**As built:** loading shows skeletons or a dimmed previous chart; empty states have one action (for example "Create your first goal"); over budget shows the amount in words; the private-account note ("N private accounts hidden") appears on accounts, transactions, budget and cash-flow totals; errors show inline with Retry. Offline mode on the phone and the stale-connection banner are not built.

Note: some features (Sankey cash flow, retailer order sync, vehicle values) come from general product knowledge and should be validated before build.


Goals setup refinement (GOL-1, section 4.8; UX 8.3): templates and optional target amounts are delivered. Target dates require an amount. Targetless goals display open-ended savings without percent/automatic completion. Fresh setup screenshots: [desktop](screenshots/goals-new.png), [375px](screenshots/goals-new-mobile.png).

GOL-6 initial increment: /forecasting provides a temporary nominal cash-flow scenario with visible balances and annual table. Full retirement/events/scenario persistence remain Not built. Forecasting does not model debt amortization, inflation or taxes yet.
