# Forecasting screen: implementation plan

Prepared October 23, 2026. Status: proposed; planning only, no application changes. Forecasting's release placement is not yet decided. Investments remains deferred beyond V1; forecasting must not depend on its holdings/market-data implementation.

## Reference and intent

Reference: [Forecasting in Monarch](https://help.monarch.com/hc/en-us/articles/48344305092244-Forecasting-in-Monarch), reviewed October 23, 2026; article updated October 20, 2026. The supplied twelve images show an introduction, guided setup, account inclusion, payroll contributions, retirement timing, and a chart/table workspace with an assumptions panel. Treat these as product references, not instructions to reproduce private household data or exact visual styling.

Monarch's guide describes a planner seeded from account balances and historical income/expenses, with editable assumptions, owner-associated income, retirement and other life events, independent named scenarios and comparisons. It distinguishes inflation-adjusted display from nominal display, offers account withdrawal controls and savings allocation, and provides account/cash-flow/event breakdowns. Forecast outputs are estimates rather than guaranteed outcomes. Those concepts inform this proposal; the implementation choices below are our own, including simpler initial setup, explicit cash shortfalls, and a projection starting at today's actual balances.

Goal: let a person understand “Where am I headed?”, “What changes if I retire earlier?” and “How does a major life event affect my plan?” Every result should be explainable through its inputs and cash movements.

## Existing code: reuse and gaps

| Area | Available | Still needed |
| --- | --- | --- |
| Accounts | Scoped balances, account groups, private-account visibility, historical balance queries | Scenario inclusion, liquidity, tax treatment, growth schedules, withdrawal eligibility |
| Cash flow | Category-aware income/spending history with transfer/split handling | Reviewed forecast baseline with coverage, overrides and debt-payment reconciliation |
| Budget | Monthly expense/income plans | Optional forecast input mode; budget plan is not assumed to equal actuals |
| Goals | Savings progress/plans, target dates, fixed-dollar and percentage claims | Read-only annotations and explicit conversion to future spending events |
| Debt | APR/payment settings and pure `debtPayoff` scenarios | Reusable monthly amortization step, expense overlap flags and forecast cash-funding integration |
| Investments | Account balances only; holdings/stock growth deferred | User-entered account growth assumptions; no quotes needed |
| Forecast | BRD GOL-6 exists, marked Not built | Scenario persistence, projection engine, setup, events, comparisons and screen |

Primary touchpoints: `packages/api/src/queries.ts`, `cash-flow.ts`, `budget-data.ts`, `goals.ts`, `routers/goal.ts`; `packages/core/src/cash-flow.ts`, `goals.ts`, `debt-payoff.ts`; DB `planning.ts` and `finance.ts`; web app shell/navigation/proxy. The debt simulator needs refactoring for reuse, not a second independent debt formula.

## Proposed user experience

### 1. Introduction and resumable setup

Use a short introduction with Build my forecast and a clearly illustrative preview. Do not show a made-up personal forecast before setup. No Plus tier, paywall or AI is implied by the reference.

Five setup steps, with Back, Save and exit, visible step names, and validation at each step:

1. **Starting picture:** review visible balances and people whose income/retirement should be modeled. Collect an age as of the forecast start, or optional birth month/year, only when an age-based event needs it. A calendar-year-only plan should work without a full birthday. Forecast profiles do not modify authentication profiles.
2. **Money in and out:** show annual income/living-expense suggestions, history coverage and source dates. Let people confirm, change, or use manual figures. Support multiple named take-home income sources with an explicit owner; don't infer individual earnings by splitting household income equally without review. Zero earned income must be valid.
3. **Accounts:** grouped cash, investments, debts, property/other; show included value, excluded value and withdrawal availability separately. Ask which cards carry long-term debt. A home can count toward net worth without being available to fund living expenses.
4. **Contributions and debt:** distinguish payroll/employer contributions from transfers out of take-home pay. Confirm debt APR/payment and whether that payment is already included in living expenses. Surface missing settings without quietly treating unknown APR as zero.
5. **Timeline and review:** retirement timing per included person, plan horizon, inflation and growth assumptions. Review all defaults and omissions before producing the baseline. Offer Explore forecast; onboarding tips can be inline rather than another required screen.

Baseline source: up to the latest twelve completed UTC calendar months, consistent with the current app. With fewer valid complete months, show the sample and annualize it; with no usable history, request manual figures. Do not treat an unobserved month as zero. Distinguish a verified zero-activity month from missing coverage. Allow excluding exceptional transactions/categories with a preview. Keep transfers and duplicate imported payments out; use split-aware totals. Explain how missing/uncategorized transactions affect suggestions.

### 2. Main workspace — `/forecasting`

Header: scenario selector, Compare, Edit assumptions, Add event and saving status. Scenario actions: rename, duplicate, archive/delete with appropriate confirmation, and reorder. Default is Baseline; each duplicate owns independent assumptions/events.

Summary cards:

- Projected net worth at this year end.
- Liquid/investable assets at the selected person's retirement, separately labeled from total net worth.
- Planned retirement age/year; identify whose retirement when several people participate.
- Value at plan end, plus an actionable “First funding gap: year/age” when applicable.

Chart: projected net worth over time with a clear forecast start, event markers and optional two-scenario overlay. Year and age view where an age is known; hover/tap exposes year, assets, liabilities and funding gap. Today's dollars/future dollars is a prominent labeled switch. Rounded headline amounts avoid false precision; details/export retain deterministic cents. Use existing visualization tokens, `ClientOnly`, `ChartCard` and a table twin. Do not draw probability bands for a deterministic model.

Below the chart:

- **Accounts:** annual balances by group/account; expand for opening balance, growth, contributions, withdrawals, estimated tax/penalty, debt interest/principal/payment and closing balance.
- **Cash flow:** income sources, living/event expenses, payroll contributions separately, surplus routing, withdrawals and uncovered shortfall. Explain which changes affect cash vs net worth.
- **Events:** chronological list with timing, owner, cost/income effect, enabled state, edit and duplicate actions.

Desktop assumptions use a right-side panel. On 375px screens use a full-screen sheet; summaries stack, chart remains readable, and a year picker replaces a wide spreadsheet as the default. A horizontally scrollable table may be offered inside a contained region, never horizontal page scrolling. Every drag action has a date field and keyboard alternative. Drag previews remain unsaved until release/confirmation; Undo restores the previous event timing.

### 3. Assumptions and account controls

Global controls: forecast as-of date, horizon, reviewed income/expense inputs, escalation mode, inflation, display dollars and selected participants. Escalation choices are inflation-linked, fixed rate, or constant nominal amount. Rates are assumptions; defaults must be labeled and reviewed, not presented as financial recommendations.

Per account: include in projection, account role, owner where needed, expected growth and future rate changes, payroll/employer contributions, planned take-home contributions, and withdrawal eligibility (anytime, from date, never). Give debts distinct interest/payment controls. Forecast tax/liquidity classification is independent of existing broad account type: an `investment` account does not establish Roth or traditional status.

Withdrawal priority and surplus routing use numbered lists with move-up/down buttons. Proposed savings split behavior is percentages of original available surplus with a total capped at 100%, plus prioritized fixed amounts and residual Extra savings. Define precedence in the UI and show a dollar preview. This deliberately favors easier-to-understand allocation over cascading percentages. Extra savings is a simulation balance, not a real DB account.

## Life-event catalog

| Event | Inputs and intended result |
| --- | --- |
| Retirement | Person, start month, income sources to reduce/stop, continuation percentage, explicit expense changes; stop/reduce eligible payroll contributions once |
| Career break | Person, start/end month, reduced income and contribution behavior; resume only sources still active afterward |
| New job | Person, new take-home income/start, optional bonus, sources replaced/continued; no duplicate salary during overlapping events |
| Other income | One-time or recurring amount, start/end, escalation, person/household ownership |
| Other expense | One-time or recurring cost, timing, escalation, funding priority; usable for education/travel/large purchases |
| Home purchase | Cash/financed choice, price, down payment, fees, rate/term, ongoing costs, property growth, existing rent/home replacement and optional sale |
| Child/dependent costs | Start, duration, upfront and ongoing costs; explicitly subtract/replace baseline costs already present |
| Retirement benefit | User-supplied net benefit estimate, start and escalation; no automatic Social Security entitlement calculation in first release |
| End of plan | Projection horizon per scenario; does not assume a person's death, inheritance or termination of every household income source |

Start with generic income/expense, retirement and career break. Add richer home/dependent templates after the financial engine can explain their flows. Monthly event timing avoids forcing a three-month career break into a full-year reduction.

## Projection contract: settle before schema/UI

1. **Simulation only.** Forecast edits never change real accounts, transactions, goals or budgets. Saving a scenario is not executing a payment, transfer, home purchase or retirement decision.
2. **Start from reality.** Anchor on current visible account balances and an explicit as-of date. Project only remaining months of the current year, with a partial-year label; do not fabricate a January opening balance or apply another full year's contributions. Later years are complete years.
3. **One internal unit system.** Money remains integer cents; rates use basis points/defined fixed precision and decimal-safe compounding. Inputs state their valuation date. Convert today's-dollar event inputs once into nominal execution-month amounts; deflate outputs only for display. Keep fixed nominal debt payments fixed. Changing display mode must not change nominal simulation results.
4. **A deterministic monthly sequence.** Apply dated event/source eligibility, derive that month's incomes/expenses, accrue declared growth/interest on opening balances, apply contributions/payments, route surplus or fund deficits, then close balances. Document beginning/end-of-month contribution treatment, annual-to-monthly rate conversion, rounding, final partial debt payment and ordering of simultaneous events. Bound horizons and detect overflow/unfundable gross-ups.
5. **Cash conservation.** Take-home savings transfers move value between modeled balances; they are not expenses or new household wealth. Payroll contributions/employer match omitted from net pay are separate external additions. An income source already defined as net of those contributions must not be reduced again.
6. **Debt accounting.** A payment is a cash outflow, principal reduces the liability, interest is a cost. Principal repayment alone does not reduce net worth. Use a reviewed “already in baseline expenses” amount to avoid counting payments twice; release only the actual overlapping expense after payoff. Escrow/taxes/insurance remain separate. Missing terms and negative amortization produce visible warnings.
7. **Goals are not more assets.** Account-backed savings goals are earmarks on existing balances; don't add them to net worth or count assignments as new expenses. Goal dates may annotate the timeline. Turning a goal into a spend event requires review, a source link and duplicate detection. Separately saved manual goal amounts require explicit inclusion in an account/baseline asset before forecasting.
8. **Liquidity and shortages.** Include illiquid assets in net worth without automatically spending them. Withdraw only from eligible sources in the user's chosen order. If eligible assets run out, record uncovered shortfall separately; never create an unauthorized negative asset balance or an implied new loan. Positive net worth can coexist with a cash shortfall. Show both.
9. **Home accounting.** Buying property exchanges cash for an asset and may add a matching mortgage; down payment alone is not a net-worth loss. Fees and ongoing ownership costs are expenses. Asset purchase/sale, debt origination/payoff and rent replacement must reconcile. Sale is an explicit event, never an implicit consequence of a low cash balance.
10. **Tax estimates, not a tax engine.** First-release flat withdrawal assumptions must be explicit editable settings, with an unknown/unmodeled state. Do not infer taxes or penalties solely from account name. Add gross-up math and owner/age-dependent penalties only with reviewed rules and tested timing. Required distributions, exceptions, benefit eligibility and statutory limits are not silently modeled. Mixed tax accounts need virtual sub-balances summing to one real balance; defer this UI until supported.
11. **Event precedence.** Retiring during a break cannot resurrect salary at break end; a new job replaces only selected income sources; repeated household expense modifiers do not compound accidentally. Preview overlapping events and display their order.
12. **Live inputs vs saved assumptions.** Save assumptions plus source/as-of/revision metadata. Balance refresh uses current visible data; changing the historical baseline requires an explicit review/rebase preview so scenarios remain comparable. Manual overrides persist until reset. Compare scenarios from the same baseline date and dollar basis, or warn before comparing.
13. **No invented certainty.** Do not label a chosen retirement date “safe” or give a success probability without a separately specified stochastic model. Show lower/base/higher assumption comparisons as deterministic cases, not statistical confidence intervals.

## Household privacy and persistence

Suggested default: forecasts owned by their creator, tied to the current household, using only accounts that caller can see. Household sharing is a later explicit feature; never show a shared cached projection containing someone else's private balances or private baseline income.

Every scenario read/write verifies creator, current household membership and live account visibility. Saved snapshots, event amounts derived from accounts, exports and comparison deltas can leak data just as account lists can. Invalidate/restrict previously saved account-derived values after access loss; do not reuse stale aggregate caches. Manual scenario inputs are private to the scenario owner. Participants' age inputs stay in forecast profiles and are not silently written to another member's profile. New household members/accounts are suggested for review rather than silently inserted into existing plans. Leaving/deletion requires a defined retention/access policy.

Proposed tables: `forecast_scenarios` (owner, household, version, setup stage, baseline date/settings), participants, scenario accounts/assumptions, named income sources, typed events, ordered savings/withdrawal rules, and immutable reviewed baseline revisions. Store inputs/provenance; projection results are derived/rebuildable and keyed by scenario revision, baseline revision, visibility and engine version. Never create real synthetic accounts for future events.

`packages/core/src/forecast/` owns pure monthly simulation, event expansion, inflation conversion, debt/growth steps, validation, rollups, comparison and wording; callers supply dates. `packages/validators` owns typed versioned event schemas with horizon/rate/amount limits. `packages/api` loads visible data, builds baseline proposals, applies overrides, persists changes and invokes core. Suggested `forecast` procedures: `list/create/get/update/duplicate/archive`, `baselinePreview/rebase`, `accountSettings`, `eventCreate/update/delete`, `project/compare/export`.

Use optimistic revision checks for autosave conflicts and request/result revision IDs so slow calculations cannot replace newer input. Debounce previews; persist draft setup separately from confirmed scenarios. For long calculations use bounded server work, rate limits and cancellation/stale-response handling. Native mobile can reuse core/API later; web is the first UI, no provider dependency or AI.

## Phased delivery and exit criteria

1. **Rules and baseline prototype:** decide current-year math, sample coverage, debt overlap, event precedence, dollar units and privacy. Build fixtures from visible cash-flow/account helpers; compare hand-calculated examples. Exit: monthly flows and balances reconcile without UI.
2. **Persistence and baseline setup:** schema/migrations, typed validators, private owner-scoped scenario CRUD, resumable setup, age/year mode, account selection, source previews and manual overrides. Exit: a user with no history or no income can create a valid plan; foreign/private data is denied.
3. **Baseline workspace:** monthly growth/debt/savings/withdrawal engine, annual chart/table summaries, assumptions panel, today's/future-dollar display and explicit shortfall warnings. Exit: table rows explain the chart and current-year totals use only the remaining period.
4. **Events and scenarios:** generic income/expense, retirement, break and new-job behavior; duplicate/compare, keyboard/date edits, optional marker dragging and Undo. Exit: changing a duplicate leaves Baseline unchanged; overlaps cannot restore stopped income or double count spending.
5. **Rich planning:** home purchase/dependent templates, reviewed benefit amounts, future growth schedules, configurable withdrawal gross-ups, penalty eligibility and eventually mixed-tax sub-balances. Exit: each template's asset/liability/cash effects have reconciliation tests and clearly states unsupported assumptions.
6. **Integrations and polish:** goals annotations/reviewed spending events, read-only debt-setting defaults with scenario overrides, export, dashboard link, native read support, accessibility and source-change notifications. Exit: refresh/rebase/permissions changes are safe, documented and understandable.

Recommended initial Forecasting release: phases 1–4, with account-level growth assumptions and a clearly disclosed simplified tax treatment. Phase 5 must not be implied as implemented by showing polished but nonfunctional event templates. Do not purchase data feeds or build Investments to unlock this screen. Whether Forecasting belongs in app V1 remains a separate product decision.

## Acceptance examples and test strategy

- $10,000 cash, no income/spend/growth: stays $10,000 nominal; 0% inflation gives identical real/nominal results.
- $5,000 monthly take-home less $3,000 living expenses: adds $2,000 surplus once; routing it into investments doesn't add another $2,000 to net worth.
- $1,000 payroll contribution outside take-home adds $1,000 to its account; a $1,000 take-home transfer does not create $1,000 external income.
- A $500 zero-interest payment decreases cash and debt by $500: net worth is unchanged; a $50 interest charge reduces net worth by $50.
- 7% nominal growth and 3% inflation gives real growth `(1.07 / 1.03) - 1`, not exactly 4%; switching display does not recalculate cash movements.
- With an October 23 baseline, do not apply twelve additional monthly salary/contribution payments before December 31. Define remaining-month proration and test dates at month/year boundaries and leap years.
- An inaccessible or never-withdraw account cannot fund a deficit; $500,000 in home equity alone does not cover next month's groceries.
- $400,000 home purchased with $80,000 cash and a $320,000 loan starts with no net-worth change before fees; property plus mortgage/cash cannot be counted twice.
- A career break ending after retirement does not restart retired income. Editing or disabling an event reverses only that event's forecast effects.
- Scenario duplication is independent; comparison uses consistent baselines; stale autosave/preview responses cannot replace newer revisions.
- Private account access loss removes its derived figures from projections/exports/cache. Same-household users cannot read private scenarios or infer balances from comparison differences.

Every new core function gets tests. API/router tests use PGlite/real migrations, including second-user and household/private cases. Run lint, typecheck, tests and build for each implementation slice. Verify screenshot pairs at desktop and 375px for setup, workspace, assumptions, events and comparison; test keyboard, touch, reduced motion, chart table twins and negative/zero balances.

Update BRD GOL-6 with dedicated forecast acceptance criteria and scoped requirement IDs, UX section 8 and screen index as implementation ships. Update FEATURES/ARCHITECTURE and numbered/Mermaid flows for setup, rebase, event editing, scenario comparison, exports and access changes. The original mockups remain references, never evidence of built behavior.

## Open decisions

- App V1 or later? Investments being deferred does not decide this feature's release.
- Initial forecast horizon limit and default growth/inflation assumptions to review with the product owner.
- Exact current-month proration, history coverage criteria and expense exclusions.
- Initial tax/withdrawal sophistication and eventual household sharing.

No implementation, screenshots or verification runs are claimed by this planning document.

BRD updated: no user-visible change; screenshots: none; flows: none
