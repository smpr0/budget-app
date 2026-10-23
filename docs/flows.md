# FIRE — User flows

## FIRE brand entry and appearance

1. Open FIRE. The landing screen shows the bright green flame with a transparent dollar cutout and bright green FIRE wordmark on its right, Financial Independence and Build your freedom. Native headers show the same logo; install icons use the standalone flame.
2. Choose Get started or Sign in; branded auth screens retain existing validation and two-factor behavior.
3. After authentication, use FIRE navigation to reach existing accounts, budgets and goals.
4. On web, use Toggle dark mode in the header or Settings to switch Green light/dark: neutral surfaces, very light green hints and restrained sage accents. Native follows device appearance with matching colors.

```mermaid
flowchart TD
  A[FIRE landing] --> B{Get started or sign in}
  B --> C[Authentication and optional two-factor]
  C --> D[FIRE dashboard]
  D --> E[Accounts, budgets and goals]
  D --> F[Web appearance toggle]
  F --> G[Green light or dark]
```

Branding changes presentation; authentication, financial calculations and permissions retain their existing behavior.


## Goal dollar assignments

1. Open Goals → Save up; create a savings goal if needed.
2. Expand View accounts to inspect available money. Percentage-linked accounts must be unlinked before dollar assignment.
3. Choose the goal, funding account, Assign or Return, amount, today/past date, and optional note.
4. Save. Insufficient availability/claim shows an error; success updates progress, available funds and assignment history without changing real account balances.
5. To reuse money from a completed/archived goal, select that goal and Return. Deleting a goal releases claims; deleting an account preserves current progress as saved separately.

```mermaid
flowchart TD
  A[Goals: Save up] --> B[Inspect available funds]
  B --> C[Choose goal and account]
  C --> D[Assign or return amount and date]
  D --> E{Valid funds and visible account?}
  E -->|No| F[Show error and correct input]
  F --> D
  E -->|Yes| G[Save event atomically]
  G --> H[Refresh progress, availability and history]
```

## Debt payoff planning

1. Open Goals → Pay down. Visible outstanding liabilities appear automatically.
2. Enter APR (zero allowed), monthly principal/interest payment, and inclusion; save each account's details.
3. Choose planned, avalanche or snowball. Accelerated strategies allow monthly and first-payment extras.
4. Review estimated months/interest and per-account table. Missing-payment accounts are excluded; projections beyond 100 years have no finite payoff estimate.
5. Adjust assumptions to compare scenarios. This does not update budget plans or execute payments; Save to Budget is still pending.

```mermaid
flowchart TD
  A[Goals: Pay down] --> B[Visible outstanding liabilities]
  B --> C[Save APR, payment and inclusion]
  C --> D[Choose strategy and optional extras]
  D --> E[Shared core monthly simulation]
  E --> F[Read months, interest and account table]
  F --> D
```

How each important flow works **as built**, as a numbered list plus a Mermaid diagram so it can be reviewed as text. The original design images in [`brd-images/`](brd-images/) (onboarding, weekly review, partner invite) are the design references and are kept; where a flow here differs from them, **this file is the truth**. Requirement ids (ONB-1, COL-1, ...) are defined in [`BRD.md`](BRD.md); screens are in [`screenshots/`](screenshots/).

Keep this file current: every change that alters a flow updates it in the same branch (see the Documentation rule in [`CLAUDE.md`](../CLAUDE.md)).

Contents: [sign-up and first run](#1-sign-up-and-first-run) · [sign-in with two-factor](#2-sign-in-with-two-factor) · [forgot and reset password](#3-forgot-and-reset-password) · [email verification](#4-email-verification) · [turn on two-factor](#5-turn-on-two-factor) · [connect a bank](#6-connect-a-bank-plaid) · [import a CSV](#7-import-a-csv) · [add and edit a transaction](#8-add-and-edit-a-transaction) · [split a transaction](#9-split-a-transaction) · [budgeting](#10-budgeting) · [create a goal](#11-create-a-goal) · [track a recurring bill](#12-track-a-recurring-bill) · [invite and join a household](#13-invite-and-join-a-household) · [leave or remove a member](#14-leave-or-remove-a-member) · [make an account private](#15-make-an-account-private) · [export data and delete the account](#16-export-data-and-delete-the-account) · [weekly review](#17-weekly-review) · [customize the dashboard](#18-customize-the-dashboard)

## 1. Sign-up and first run

Requirements: ONB-1, ONB-2, ONB-3. Screens: [sign-up](screenshots/auth-sign-up.png), [dashboard](screenshots/dashboard-home.png).

1. Visitor opens `/sign-up` and enters name, email and a password of at least 10 characters (checked against known breaches in production).
2. The server creates the user, a personal household (`ensureHousehold`) and the default categories.
3. A confirmation email is sent in the background (see flow 4); verification is encouraged, not required.
4. The user lands on the dashboard. With no accounts the widgets show empty states with one action each ("Add an account").
5. The user adds a manual account, links a bank (flow 6) or imports a CSV (flow 7). The optional **Getting started guide** widget (off by default; turn it on in Customize) ticks off account, transactions, budget, recurring bill and goal from the household's data.

```mermaid
flowchart TD
  A["Open sign-up"] --> B["Enter name, email, password"]
  B --> C{"Valid and not breached?"}
  C -- "No" --> B
  C -- "Yes" --> D["User, household and default categories created"]
  D --> E["Confirmation email sent in background"]
  D --> F["Dashboard with empty states"]
  F --> G{"First step"}
  G --> H["Add manual account"]
  G --> I["Connect a bank"]
  G --> J["Import a CSV"]
  H --> K["Transactions and balances appear"]
  I --> K
  J --> K
```

**Differs from the design image (`flow-onboarding.png`):** there is no guided setup wizard or Google/Apple sign-up; the first steps are empty-state actions and an optional checklist widget. The budget-style choice and partner invite are not part of sign-up (the invite lives in Settings, flow 13).

## 2. Sign-in with two-factor

Requirements: SET-1, NFR-3. Screens: [sign-in](screenshots/auth-sign-in.png), [two-factor](screenshots/auth-two-factor.png).

1. User enters email and password on `/sign-in` (the `?next=` page is kept, for example an invite link).
2. Wrong credentials show one generic message; in production five attempts a minute are allowed.
3. If two-factor is on for the account (and this browser is not trusted), the user is sent to `/two-factor`.
4. They enter the 6-digit authenticator code, or choose "Use a recovery code" and enter one of their 10 one-time codes. Ten wrong codes in a row lock the account for 15 minutes.
5. Optionally they tick "Trust this device for 30 days".
6. A first sign-in from a new kind of device (after the first ever) sends a new-device notice email.
7. They arrive on the `next` page or the dashboard.

```mermaid
flowchart TD
  A["Open sign-in"] --> B["Email and password"]
  B --> C{"Correct?"}
  C -- "No" --> B
  C -- "Yes" --> D{"Two-factor on and device not trusted?"}
  D -- "No" --> G["Signed in"]
  D -- "Yes" --> E["Enter 6-digit code or recovery code"]
  E --> F{"Code valid?"}
  F -- "No" --> E
  F -- "Yes" --> G
  G --> H{"New kind of device?"}
  H -- "Yes" --> I["New-device email notice"]
  H -- "No" --> J["Dashboard or next page"]
  I --> J
```

## 3. Forgot and reset password

Screens: [forgot password](screenshots/auth-forgot-password.png), [reset password](screenshots/auth-reset-password.png).

1. From sign-in the user chooses "Forgot your password?" and enters their email.
2. The page always answers "if there is an account, we sent a link" (same answer for any address); the email is sent in the background so timing reveals nothing.
3. The link opens `/reset-password?token=...`; it works for one hour, once.
4. The user enters the new password twice (at least 10 characters) and submits.
5. All sessions are revoked, so the user signs in again everywhere.

```mermaid
flowchart TD
  A["Forgot your password?"] --> B["Enter email"]
  B --> C["Same message for any address"]
  B --> D["Reset email sent in background"]
  D --> E["Open link, valid one hour, once"]
  E --> F["Choose new password twice"]
  F --> G{"At least 10 characters and matching?"}
  G -- "No" --> F
  G -- "Yes" --> H["Password changed, all sessions signed out"]
  H --> I["Sign in again"]
```

## 4. Email verification

Screens: [profile card](screenshots/settings-profile.png).

1. At sign-up a confirmation link is emailed.
2. Settings → Profile shows Verified or Not verified, with "Send confirmation email" to send it again.
3. Opening the link marks the address verified. Nothing is blocked while unverified; the card explains that resets and invites reach only a confirmed address.
4. With no email key configured the message is written to `.data/outbox` instead (local development).

```mermaid
flowchart TD
  A["Sign-up"] --> B["Confirmation email"]
  B --> C["User opens link"]
  C --> D["Profile shows Verified"]
  A --> E["Not verified, app still works"]
  E --> F["Settings: Send confirmation email"]
  F --> B
```

## 5. Turn on two-factor

Screens: [two-factor card](screenshots/settings-two-factor.png).

1. Settings → Two-factor sign-in → Turn on; the user re-enters the password.
2. The app shows a QR code (and the key) for an authenticator app.
3. The user enters the first 6-digit code to confirm.
4. The app shows 10 recovery codes once; the user saves them.
5. Turning it off or making new codes needs the password again. Setup is web-only; the phone handles the second sign-in step.

```mermaid
flowchart TD
  A["Settings: Turn on two-factor"] --> B["Re-enter password"]
  B --> C["Scan QR code"]
  C --> D["Enter 6-digit code"]
  D --> E{"Code valid?"}
  E -- "No" --> D
  E -- "Yes" --> F["Show 10 recovery codes once"]
  F --> G["Two-factor on"]
```

## 6. Connect a bank (Plaid)

Requirements: ACC-1, ACC-3, ACC-6. Screens: [bank connections](screenshots/settings-bank-connections.png), [accounts](screenshots/accounts-all.png). Sandbox only for now.

1. Settings → Bank connections → Connect a bank, or Accounts → Add account → the search box / Banks & credit cards / Investments & loans (needs the Plaid keys; otherwise the card or dialog says bank sync is not set up). Both use the same `usePlaidConnect` hook, so the rest is identical.
2. The server mints a link token; Plaid Link opens; the user signs in at their bank (the app never sees the password; sandbox login `user_good` / `pass_good`).
3. The server exchanges the public token, stores the access token **encrypted**, and runs the first sync.
4. Accounts arrive typed automatically with the bank's balance; settled transactions arrive unreviewed and are categorised by the user's rules.
5. **Sync now** (or "Refresh all" on Accounts) re-runs the same idempotent sync. If the bank asks for a new login the connection shows "Sign in again", which reconnects without duplicating anything.
6. **Disconnect** stops syncing and keeps the imported accounts and transactions.

```mermaid
flowchart TD
  A["Settings: Connect a bank"] --> B{"Plaid configured?"}
  B -- "No" --> Z["Card says bank sync is not set up"]
  B -- "Yes" --> C["Plaid Link opens"]
  C --> D["User signs in at the bank"]
  D --> E["Token exchanged and stored encrypted"]
  E --> F["First sync: accounts, balances, transactions"]
  F --> G["Rules categorise new rows"]
  G --> H["Accounts and Transactions show the data"]
  H --> I{"Later"}
  I --> J["Sync now"]
  I --> K["Sign in again when needed"]
  I --> L["Disconnect, data kept"]
  J --> H
  K --> H
```

**Not built yet:** real banks, webhooks and scheduled sync (after the deploy), and "last sync failed" email alerts.

## 6b. Add an account (manual kinds and company equity)

Requirements: ACC-13, ACC-14, ACC-15. Screens: accounts-add-home, accounts-add-manual, accounts-add-equity (not yet photographed).

1. Accounts → **Add account** opens one dialog with a back arrow between steps.
2. Home: bank search and the two bank tiles open Plaid Link (flow 6); "Real estate, crypto, and more" lists the manual kinds that aren't cash or credit; "Import transactions" goes to the CSV import (flow 7); "Add manual account" lists every manual kind.
3. Picking a manual kind (Cash, Investments, Real estate, Vehicles, Valuables, Other assets, Credit card, Mortgage, Loans, Other liabilities) opens the account form for it. Liabilities are typed as a positive "amount owed" and stored negative.
4. **Company equity:** fill the company (name, status, valuation method with its price), optionally link an existing asset account; then add the first grant (options need a strike price) or skip. The vested value becomes the balance of a new Company equity account.
5. Later, the account's menu → **Manage equity** adds or removes grants, edits prices (not the valuation method) or removes the company.

```mermaid
flowchart TD
  A["Accounts: Add account"] --> B["Add an account"]
  B --> C["Bank search / bank tiles"]
  B --> D["Real estate, crypto, and more"]
  B --> E["Add manual account"]
  B --> F["Company equity"]
  B --> G["Import transactions"]
  C --> H["Plaid Link (flow 6)"]
  D --> I["Manual picker (some kinds)"]
  E --> I
  I --> J["Account form with the type preset"]
  J --> K["Account added"]
  F --> L["Company form"]
  L --> M["First grant, or skip"]
  M --> N["Equity account valued from vested grants"]
  G --> O["CSV import (flow 7)"]
```

## 7. Import a CSV

Requirements: ONB-3, TXN-1. Screens: [import](screenshots/transactions-import.png).

1. Transactions → `...` next to Add → Import CSV.
2. Pick the account and a file (up to 1000 rows and 2 MB).
3. The delimiter is detected and the columns guessed (date, description, amount or separate debit and credit, notes); the user adjusts them, the date order and the "spending is positive" flip.
4. A preview lists rows to import, unreadable rows with line numbers, and likely duplicates (same account, date, amount, merchant), which are skipped by default.
5. The user confirms; rules categorise the new rows; they start as "needs review".

```mermaid
flowchart TD
  A["Transactions: Import CSV"] --> B["Choose account and file"]
  B --> C["Map columns, date order, sign"]
  C --> D["Preview: rows, errors, duplicates"]
  D --> E{"Happy with it?"}
  E -- "No" --> C
  E -- "Yes" --> F["Import, rules categorise, rows need review"]
```

## 8. Add and edit a transaction

Requirements: TXN-1, TXN-2, TXN-3, TXN-6. Screens: [add](screenshots/transactions-add.png), [detail panel](screenshots/transactions-detail-panel.png), [edit multiple](screenshots/transactions-edit-multiple.png).

1. **Add:** Add → expense or income, amount, merchant, date, account, category, notes. A chosen category always beats a rule. It starts reviewed.
2. **Edit one:** click a row (or its chevron) to open the detail panel. Merchant, category (searchable, with Recommended first), date, notes save on blur or selection with a toast; the panel stays open; arrows step through the loaded list. "Mark as reviewed" toggles the review dot.
3. **Inline category:** click a row's category to pick one without opening the panel.
4. **Edit multiple:** Edit multiple → tick rows → Edit N → change merchant, category, date, notes or review status (everything defaults to "No change") → Save. Transfer legs are skipped; split transactions take everything except the category.
5. **Delete:** from the panel, the row menu or in bulk; each asks first.

```mermaid
flowchart TD
  A["Transactions list"] --> B{"What to do?"}
  B --> C["Add: fill the form"]
  B --> D["Click a row: detail panel"]
  B --> E["Edit multiple"]
  C --> F["Saved, shown in list"]
  D --> G["Edit field, saved on blur with toast"]
  D --> H["Delete after confirm"]
  E --> I["Tick rows, Edit N"]
  I --> J["Change only chosen fields"]
  J --> K["Result: changed and skipped counts"]
```

## 9. Split a transaction

Requirements: TXN-4. Screens: [detail panel](screenshots/transactions-detail-panel.png).

1. Open the transaction → `...` menu or the "Split" link next to Category.
2. Add 2 to 20 parts, each with a category and an amount of the same sign.
3. Save is blocked while the parts do not add up to the total, and says how much is left to assign.
4. On save the parent has no category of its own; budgets and reports count each part under its own category.
5. Changing the parent's amount clears the split.

```mermaid
flowchart TD
  A["Open transaction"] --> B["Choose Split"]
  B --> C["Add parts with category and amount"]
  C --> D{"Parts add up to total?"}
  D -- "No" --> E["Save blocked, amount left shown"]
  E --> C
  D -- "Yes" --> F["Saved: parts counted per category"]
```

## 10. Budgeting

Requirements: BUD-1 to BUD-10. Screens: [month](screenshots/budget-month.png), [settings](screenshots/budget-settings.png), walkthrough ([system](screenshots/budget-walkthrough-system.png), [income](screenshots/budget-walkthrough-income.png), [fixed](screenshots/budget-walkthrough-fixed.png), [summary](screenshots/budget-walkthrough-summary.png)), [year](screenshots/budget-year.png), [decade](screenshots/budget-decade.png). The step-by-step wording of the walkthrough and the Settings actions is in BRD section 4.5 (rules 10 to 15); this is the overview.

1. A household with no setting yet uses the Category budget with "all future months". Budget → Settings (or the walkthrough) chooses **Flex** or **Category**; switching keeps every amount.
2. **Walkthrough** (optional, started from Settings): confirm income, choose Flex or Category, review expenses by bucket (Fixed, Non-monthly, Flexible) with amounts suggested from the last 3 full months, then a summary. Nothing is saved until the last step ("View my budget"); leaving earlier asks to confirm if anything changed.
3. **Month view:** pick the month; set an amount per category (Flex: Fixed and Non-monthly amounts plus one flexible number); choose whether the edit applies "this month only" or "all future months" (the Settings default can be overridden per edit); optional rollover.
4. The page shows planned income, planned expenses, Left to budget (green when positive; "Over-allocated" when negative) and spent against planned; goals set aside lower Left.
5. A category can be moved between the Fixed, Non-monthly and Flexible buckets.
6. **Year and Decade views** show the planned amounts, one column per month or per year.
7. Settings also has **Recalculate default budgets** (replaces amounts from this month on with 3-month averages, after a confirmation) and **Clear all budget values** (after a confirmation).

```mermaid
flowchart TD
  A["Open Budget"] --> B{"First time?"}
  B -- "Yes" --> C["Optional walkthrough: income, system, expenses, summary"]
  B -- "No" --> D["Month view"]
  C --> E{"Finish with View my budget?"}
  E -- "Exit early" --> F["Confirm, nothing saved"]
  E -- "Yes" --> D
  F --> D
  D --> G["Edit an amount"]
  G --> H{"Apply to"}
  H --> I["This month only"]
  H --> J["All future months"]
  I --> K["Left to budget updates"]
  J --> K
  D --> L["Settings: system, recalculate, clear"]
  D --> M["Year or Decade view"]
```

## 11. Create a goal

Requirements: GOL-1 to GOL-3, GOL-5. Screens: [goals empty](screenshots/goals-empty.png), [new goal](screenshots/goals-new.png).

1. Goals → New goal (or Create your first goal).
2. Choose a template or custom name; optionally add a target amount, date (requires an amount), monthly plan and saved amount. Percentage-linked assets are in an optional collapsed section; dollar assignments are available after creation.
3. Linking more than 100% of an account across active goals is refused ("Only 40% of Savings is left").
4. The goal shows progress, standing (on track, behind, no target date...), the monthly amount needed and a projected finish.
5. Its monthly amount appears in the Budget as a goals line and lowers Left.
6. At 100% the user chooses "Mark as completed"; archive and reopen are also available.

```mermaid
flowchart TD
  A["Goals: New goal"] --> B["Name, target, date, saved amount"]
  B --> C["Link accounts with shares"]
  C --> D{"Shares within 100 percent?"}
  D -- "No" --> E["Message: how much is left"]
  E --> C
  D -- "Yes" --> F["Goal shows progress, needed per month, projection"]
  F --> G["Budget gets a goals line"]
  F --> H{"Target reached?"}
  H -- "Yes" --> I["Mark as completed"]
```

## 12. Track a recurring bill

Requirements: REC-1 to REC-3, REC-5. Screens: [monthly](screenshots/recurring-monthly.png), [all recurring](screenshots/recurring-all.png).

1. Opening Recurring (or the dashboard) scans transactions: three or more from one merchant at a regular interval with amounts within 10%.
2. Findings appear under "Found for you" (press Review to open the list).
3. **Track** moves one to the tracked list with its next date and a status for today (Overdue, Due, Paid, Upcoming); **Dismiss** hides the merchant for good (it can be brought back).
4. Add creates one by hand; a typed name finds the bank's wording.
5. A price change of more than $1 and 5% on a tracked bill updates the amount and shows "Price up" until "Got it".

```mermaid
flowchart TD
  A["Open Recurring"] --> B["Scan finds regular charges"]
  B --> C["Found for you"]
  C --> D{"Decision"}
  D --> E["Track"]
  D --> F["Dismiss"]
  E --> G["Tracked bill with status for today"]
  G --> H{"Price changed over 1 dollar and 5 percent?"}
  H -- "Yes" --> I["Price notice until Got it"]
  F --> J["Merchant never suggested again"]
```

## 12b. Recurring month: add, find and mark paid

Requirements: REC-6 to REC-9. Screens: [monthly](screenshots/recurring-monthly.png), [calendar](screenshots/recurring-calendar.png), [all recurring](screenshots/recurring-all.png), [filters](screenshots/recurring-filters.png), [manage](screenshots/recurring-manage.png).

1. Recurring opens on **Monthly** for the current month: the Income, Expenses and Credit cards strip, then Upcoming and Complete. Arrows change month, Today comes back, and List / Calendar switches the view.
2. **Manage recurring** opens "Add recurring" with three choices. *Manage your synced accounts* goes to Accounts. *Add a recurring merchant manually* opens the form (name, type, amount, how often, start date, payment account, category). *Find recurring merchants in your accounts* runs the scan: a "Finding recurring merchants…" toast shows while it works, and what it finds appears under **Found for you** to Track or Dismiss. "Search for a merchant" takes 3 characters or more, lists merchants that repeat, and Add opens the form filled in.
3. A date row's "…" menu: **Mark as paid** moves it to Complete (the item's next date moves on and scans never undo it); **Skip this month** moves it to Skipped and out of the totals; Undo reverses either; **View transactions** opens Transactions searched for the name; **Stop tracking** keeps it under Stopped in All recurring; **Delete** removes it.
4. **All recurring** lists every item in groups (By status, By category, By frequency). **Filters** (Type, Payment account, Categories, Frequency, Name) narrow both tabs; Apply sets them, Clear empties them, Cancel keeps the old ones.

```mermaid
flowchart TD
  A["Open Recurring"] --> B["Monthly: strip, Upcoming, Complete"]
  B --> C{"Next"}
  C --> D["Change month or Calendar view"]
  C --> E["Manage recurring"]
  C --> F["Row menu"]
  C --> G["All recurring and Filters"]
  E --> H{"Choice"}
  H --> I["Synced accounts: open Accounts"]
  H --> J["Add by hand: form"]
  H --> K["Find merchants: scan, toast, Found for you"]
  H --> L["Search a merchant: pick, form filled in"]
  F --> M{"Action"}
  M --> N["Mark as paid: moves to Complete"]
  M --> O["Skip this month: Skipped, out of totals"]
  M --> P["View transactions"]
  M --> Q["Stop tracking or Delete"]
```

## 13. Invite and join a household

Requirements: COL-1, COL-2. Screens: [household card](screenshots/settings-household.png), [invite](screenshots/household-invite.png), [join page](screenshots/household-join.png), [members](screenshots/household-members.png).

1. The owner opens Settings → Household and presses "Create invite link" (optionally types an address to email the link as well).
2. The link is shown once: it works for one person, for 7 days, and can be revoked; at most 5 open links and 5 people.
3. The owner sends it. The invited person signs up (a **fresh account**, nothing in it) or signs in and opens `/join/<token>`; signed-out visitors are sent through sign-in or sign-up and back.
4. The page says who invited them and what joining means; they press Join.
5. Their empty household is replaced by the owner's; they now see the shared accounts, transactions, budgets and goals (except private accounts).
6. An unknown, used, expired or revoked link gives one generic "not valid" answer.

```mermaid
flowchart TD
  A["Owner: Create invite link"] --> B["Link shown once, 7 days, one person"]
  B --> C["Owner sends link"]
  C --> D["Invitee opens link"]
  D --> E{"Signed in?"}
  E -- "No" --> F["Sign in or sign up, then back"]
  F --> G
  E -- "Yes" --> G{"Account is fresh and link valid?"}
  G -- "No" --> H["Generic not valid message"]
  G -- "Yes" --> I["Preview: who invited you"]
  I --> J["Join"]
  J --> K["Invitee sees shared data"]
```

**Differs from the design image (`flow-partner-invite.png`):** the invitee cannot bring existing data (nothing is merged), and there is no advisor role or per-account sharing choice at join time; privacy is set per account afterwards (flow 15).

## 14. Leave or remove a member

Requirements: COL-1, COL-2. Screens: [members](screenshots/household-members.png), [member view](screenshots/household-member-view.png).

1. A member opens Settings → Household → Leave household; the owner opens the member's `...` menu → Remove from household (or Make owner).
2. A confirmation explains: the person keeps the accounts they own and those accounts' transactions in a household of their own, with the categories they used copied across; budgets, goals and rules stay behind.
3. An owner cannot leave or delete their account while others remain: hand over ownership or remove everyone first.

```mermaid
flowchart TD
  A["Member: Leave household"] --> C["Confirm dialog"]
  B["Owner: Remove from household"] --> C
  C --> D["Person gets a household of their own"]
  D --> E["Keeps own accounts and their transactions"]
  D --> F["Shared budgets, goals, rules stay"]
  G["Owner wants to leave"] --> H{"Others remain?"}
  H -- "Yes" --> I["Make owner or remove everyone first"]
  H -- "No" --> J["Can delete account"]
```

## 15. Make an account private

Requirements: COL-6. Screens: [menu](screenshots/household-private-menu.png), [owner view](screenshots/household-private-accounts.png), [partner view with note](screenshots/household-hidden-note.png).

1. On Accounts the account's owner opens its `...` menu and chooses "Make private".
2. The account shows a Private badge to its owner.
3. Everyone else stops seeing it in accounts, net worth, transactions, budgets, reports, goals, bills and export, cannot change it or move money into it, and sees "N private accounts hidden" wherever totals could look short.
4. "Make shared" reverses it. Bill detection ignores private accounts for everyone.

```mermaid
flowchart TD
  A["Owner opens account menu"] --> B["Make private"]
  B --> C["Owner sees Private badge"]
  B --> D["Others lose it from every list and total"]
  D --> E["Note: N private accounts hidden"]
  C --> F["Make shared to undo"]
  F --> D2["Everyone sees it again"]
```

## 16. Export data and delete the account

Requirements: SET-2. Screens: [your data card](screenshots/settings-data.png).

1. Settings → Your data → **Download my data**: enter the password (and an authenticator code if two-factor is on).
2. A ZIP of CSVs (accounts, balance history, transactions, splits, categories, rules, budgets, goals, bills, bank connections by name) downloads. It holds what that person can see, so other members' private accounts are left out.
3. **Delete my account**: type the email back, enter the password (and code).
4. Bank connections are revoked at Plaid first (if one cannot be revoked nothing is deleted); then everything is deleted and the user is signed out.
5. A household member leaves first, taking their own accounts; an owner must hand over or remove everyone.

```mermaid
flowchart TD
  A["Settings: Your data"] --> B{"Choice"}
  B --> C["Download my data"]
  B --> D["Delete my account"]
  C --> E["Password and code"]
  E --> F["ZIP of CSVs downloads"]
  D --> G["Type email, password, code"]
  G --> H{"Banks revoked at Plaid?"}
  H -- "No" --> I["Nothing deleted, message shown"]
  H -- "Yes" --> J["Everything deleted, signed out"]
```

## 17. Weekly review

Requirements: TXN-3, CAT-3, CAT-4. Screens: [transactions](screenshots/transactions-list.png), [detail panel](screenshots/transactions-detail-panel.png), [dashboard](screenshots/dashboard-home.png).

1. The user opens the dashboard or Transactions; unreviewed rows (CSV-imported or bank-synced) carry a dot, and Filters → Other → "Needs review" lists them.
2. They go through rows: pick a category inline (Recommended first), fix the merchant, or open the panel; "Mark as reviewed" clears the dot. Edit multiple reviews many at once.
3. For a merchant they always categorise the same way they add a rule in Settings → Rules; rules apply to new rows and to uncategorised ones on demand.
4. They glance at Budget and Recurring (overdue bills) and finish.

```mermaid
flowchart TD
  A["Open Transactions"] --> B["Filter: Needs review"]
  B --> C{"Row looks right?"}
  C -- "Yes" --> D["Mark as reviewed"]
  C -- "No" --> E["Change category, merchant or split"]
  E --> D
  D --> F{"More rows?"}
  F -- "Yes" --> C
  F -- "No" --> G["Check Budget and overdue bills"]
```

**Differs from the design image (`flow-weekly-review.png`):** there is no review-queue card screen, no "Looks right" one-tap card flow and no automatic offer to create a rule on the second re-categorisation; the rule is created by hand in Settings → Rules.

## 18. Customize the dashboard

Requirements: DSH-1. Screens: [dashboard](screenshots/dashboard-home.png), [customize](screenshots/dashboard-customize.png).

1. Dashboard → Customize opens a dialog with one row per widget.
2. The user switches widgets on or off and drags them (or uses the arrow keys or the small up and down buttons on touch screens) into order.
3. Every change saves at once, per person (household members arrange their own). Widgets added later appear at the end.

```mermaid
flowchart TD
  A["Dashboard: Customize"] --> B["Dialog lists widgets"]
  B --> C["Toggle on or off"]
  B --> D["Drag or arrow keys to reorder"]
  C --> E["Saved immediately for this person"]
  D --> E
  E --> F["Dashboard re-renders in new order"]
```

Goal creation refinement: choose a template or custom name, optionally add a target (required for a date), monthly plan and separate saved amount, then create. Assign dollar funds on Save up; use the collapsed percentage section only when desired. Targetless savings have no progress percentage.

## 19. Try the demo

Requirements: ONB-5. Screens: [landing](screenshots/demo-landing.png), [dashboard with banner](screenshots/demo-dashboard.png), [settings](screenshots/demo-settings.png).

1. On the landing page (top bar or hero) or under the sign-in form, the visitor presses **Try the demo**. The button says "Setting up your demo…".
2. The browser asks Better Auth for an anonymous sign-in: a new demo user with a session cookie and no password. If the visitor already has a demo session, this step is skipped.
3. `demo.start` fills the demo user's household with sample data (once; calling it again changes nothing) and runs the recurring-bill scan.
4. The dashboard opens with a banner on every page: "You're exploring a demo with sample data." with **Create your own account** and **Exit demo**.
5. The visitor uses the app normally. Settings shows only Categories, Rules and Appearance; bank, export, delete, household and password actions are refused by the server.
6. **Exit demo** (or the user menu) deletes the demo user and its data and returns to the landing page. **Create your own account** opens sign-up: signing up or signing in to a real account deletes the demo user and carries nothing over. A demo not ended this way is deleted after 24 hours.

```mermaid
sequenceDiagram
  participant V as Visitor
  participant W as Web
  participant A as Better Auth
  participant T as demo.start
  V->>W: Try the demo
  W->>A: sign-in/anonymous
  A-->>W: session cookie (isAnonymous)
  W->>T: demo.start
  T->>T: delete expired demos, seed sample data, scan recurring
  T-->>W: ok
  W->>V: dashboard with demo banner
  V->>W: Exit demo or sign up
  W->>A: delete-anonymous-user / sign-up
  A-->>V: demo user and data deleted
```

**Not in the original design images:** the demo has no counterpart there.

## Initial forecasting cash scenario
1. Open Forecasting from navigation.
2. Enter monthly net income and expenses, years ahead and cash interest assumption.
3. Review annual projected cash and funding gaps; inputs are temporary.
```mermaid
flowchart LR
 A[Forecasting] --> B[Enter assumptions] --> C[Review annual cash scenario]
```
