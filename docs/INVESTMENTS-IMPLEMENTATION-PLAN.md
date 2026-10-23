# Investments: portfolio, holdings and stock growth

Prepared October 23, 2026. Planning only; no application behavior changes in this task.

**Status: deferred beyond V1 by product decision, October 23, 2026.** Retain this plan for future work; do not implement the dedicated Investments screen, individual holdings or stock growth for V1. Existing investment account balances and the balance-only dashboard widget remain in scope. The delivery phases below are a future roadmap, not a V1 commitment.

## Goal and current foundation

Give people a clear view of what they own, how each stock or fund has grown, and how their portfolio is performing. Use the supplied holdings/performance and allocation screenshots as feature references, with our own responsive UI. Do not copy personal positions or balances from them into test data.

Source inspection confirms that investment accounts and account balance history already exist. The dashboard Investments widget deliberately shows balances only. There is no holdings/security/price/investment-activity schema, dedicated Investments route, or market-data service. `PlaidGateway` exposes accounts and banking transactions; Link currently requests `Products.Transactions`, not Investments. BRD 4.9 INV-1 through INV-3 already cover holdings, manual holdings, allocation and time-weighted performance; they remain unimplemented until delivered and verified.

This needs a data feature as well as a screen. Existing balances alone cannot tell us which stocks someone owns or their returns.

## Proposed screen experience

### Investments overview — `/investments`

- Page header: Investments, account filter, Add holding, and source-specific refresh status. Refresh means fetching supported data, not promising real-time prices.
- Three summary cards: portfolio value, latest completed session's price movement, and selected-period return. Each names its date range, coverage and calculation. Hide unavailable metrics rather than showing fabricated zeroes. Show investment account balances separately when holdings coverage is incomplete.
- Two main views: **Growth** and **Allocation**. Both keep the same account filter and holdings list. Start Growth on 1Y when enough history exists; otherwise choose the available period and disclose it.
- Growth chart: 1M, 3M, 6M, YTD, 1Y, 5Y, All, Custom; value/return switch; optional benchmark. Actual return is shown only when flow/valuation history supports it. Market price comparison remains available independently.
- Allocation: a donut or horizontal bars with a companion table. Group by asset class, security type, account or security. Unknown classification is an explicit bucket. ETF is a security type, not automatically an asset class; classify its primary exposure without claiming constituent-level look-through.
- Holdings: searchable/sortable list with symbol/name, price/as-of date, quantity, market value, portfolio weight, selected-period **price change**, and unrealized gain where known. Group by asset class, account or security type. Aggregate a security across accounts, with expandable account rows.
- Clicking a holding opens its detail route. CSV export uses the current visible account filter and clearly labeled units/return methodology.

On phones, show stacked summary cards and compact holding cards: name/symbol, value, and labeled change. Put secondary metrics, grouping and account selection in a sheet. Detail opens as a page with a clear Back link. Use a table toggle for charts; no horizontal page scrolling, color-only signals, or tiny crowded graphs.

### Individual stock/fund — `/investments/securities/[id]`

1. **Security header:** company/fund name, symbol, exchange, currency, security type, latest price and price timestamp. Clearly distinguish session change from the selected-range change.
2. **Price growth chart:** same ranges as the overview; price or rebased percentage comparison; optional benchmark on the same percentage axis. Explain whether dividends are included and prices are adjusted for splits. No dual axes.
3. **Your position:** shares, market value, portfolio weight, known cost basis, unrealized gain in dollars/percent, and account breakdown. Show “Cost basis unavailable” for missing data; partial coverage must not masquerade as a complete gain total.
4. **Your activity:** purchases, sales, dividends, reinvestments, fees and transfers, with dates and sources. Realized gain only when reliable lot/cost data exists; otherwise omit it explicitly.
5. **Security facts:** sector/industry, asset class, and optional market cap/52-week range/ETF expense ratio when supplied and licensed. Unsupported fields stay absent. No recommendations, trade buttons, or invented forecasts.

Opening a stock shows public market history separately from ownership history. If someone bought yesterday, a five-year stock chart must not imply they held it for five years.

### Add/edit holding

Choose an investment account → search security by name/symbol/exchange → enter fractional quantity and optional total cost basis/acquisition date → preview valuation and save. Allow an unlisted security with a manual dated price. Warn about overlapping manual and synced positions; never silently merge them. Retain manual corrections with provenance rather than letting the next sync overwrite them.

## Define “growth” precisely

| Metric | Meaning and requirements |
| --- | --- |
| Stock price growth | Split-consistent closing-price change between comparable sessions. Does not require ownership history. Price return excludes dividends and says so. |
| Latest session movement | Price change since previous market close. Position-level dollar movement uses a disclosed fixed current quantity; this is an estimate of price movement, not the investor's realized daily profit. Missing prior close means unavailable. |
| Unrealized gain | Current position value minus known remaining cost basis. Percent uses cost basis; zero/missing basis has no percentage. Sum known-basis values separately when some accounts lack basis. |
| Portfolio value change | End value minus start value. Includes deposits/withdrawals; never label it investment return. |
| Actual portfolio return | Time-weighted return with valuations around external flows, linked over subperiods. Deposits/withdrawals are not gains. Insufficient valuations/flows mean unavailable, not an inferred return from current balances. |
| Current-holdings backtest | Optional later hypothetical view using today's holdings/weights over past prices. Must say “hypothetical current holdings,” disclose assumptions/rebalancing/dividends, and never substitute for actual performance. |

The screenshot's backtested chart is a useful comparison feature, but the default should be accurately labeled current value and real performance where supported. Money-weighted return/XIRR can be a later separately named metric.

For performance, include cash, dividends and fees consistently. Internal trades/reinvestments are not external contributions. Transfers between two selected accounts are internal; a transfer across the filter boundary is external to the selected portfolio. Compare benchmarks on matched dates and the same price-return or total-return basis. An ETF proxy must be named as a proxy, not presented as the exact S&P 500 index.

## Data sources and valuation rules

**Brokerage positions:** extend the existing server-only Plaid gateway with Investments holdings and investment-transaction capabilities. Plaid documents these separately from banking Transactions, including product-specific linking and update webhooks. Coverage and permissions must be checked; existing connections must not be assumed to have Investments access. Portfolio sync can call a shared investment-sync helper from `syncItem`, UI refresh and later webhook/schedule adapters, without duplicating sync logic. See [Plaid Investments](https://plaid.com/docs/investments/) and [API reference](https://plaid.com/docs/api/products/investments/).

**Market history:** add a server-only `MarketDataGateway` for security search, dated prices, splits/dividends and benchmark series. Choose the provider after validating US stock/ETF coverage, data delay, corporate actions, history depth, display/caching/export rights, attribution, rate limits and cost. Start with end-of-day USD equities/ETFs; no streaming requirement or paid provider selection in this plan. Keep mutual fund institution valuations where available; unsupported securities can use dated manual prices.

Provider “adjusted” must be normalized explicitly. For example, Massive documents split-adjusted aggregate prices but no dividend-adjusted series; “adjusted” alone therefore does not establish total return. Retain raw prices, adjustment metadata and corporate actions so calculations remain explainable. See [Massive adjustment documentation](https://massive.com/knowledge-base/article/is-massives-stock-data-adjusted-for-splits-or-dividends).

**One balance authority per account:** linked accounts continue using broker-reported balances for net worth and Goals. Holdings are a breakdown, not an extra asset to add again. Show cash, excluded/unsupported positions and an unexplained reconciliation difference explicitly; do not label an unexplained difference as cash. For a new manual holdings-based account, define its balance as positions plus explicit cash through shared account queries; do not also apply the existing opening-balance-plus-banking-transactions formula. Conversion of an existing manual balance account requires a preview and explicit reconciliation.

Keep portfolio holdings valuation and broker account balance distinguishable when timestamps differ. Never silently overwrite a broker balance with market repricing. The default quote/as-of labels should make delayed, end-of-day, manual and stale prices understandable.

## Proposed shared architecture

| Entity | Purpose |
| --- | --- |
| Security catalog | Stable internal ID; exchange/currency/type; provider identifiers, symbol aliases and corporate-action identity. Ticker alone is not a unique identity. |
| Positions | Household/account/security, decimal quantity, cost basis when known, provider source/key, valuation timestamp and manual overrides. |
| Investment activity | Stable source IDs; buys/sells/dividends/fees/transfers/splits; quantities, monetary amounts and dates; separate from everyday budget expenses. |
| Price observations/corporate actions | Source, market date/time, currency, raw/adjusted convention, data revision; shared public observations where licensing permits. |
| Portfolio valuation snapshots | Account values, cash, holdings coverage, flows and provenance; support actual performance from a known coverage start. |
| Sync state | Per-item/account product status, pagination/checkpoints, last successful holdings/activity update and retry state. |

Household financial tables carry household/creator ownership and scoped queries. A public security/price catalog may be global reference data; explicitly update the security tests' table classification rather than incorrectly assigning public quotes to a household. Do not store user holdings or activity in that public catalog.

Currency totals stay integer cents. Share quantities and unit prices need decimal precision beyond cents: use fixed-scale integers or canonical decimal strings/SQL numeric, with rational/decimal multiplication and a defined final rounding to cents. Define scale/limits before migrations; never `Number(quantity) * Number(price)`. Split-adjust quantities and prices consistently without applying an action twice. Preserve total basis across splits.

Core owns identity normalization, decimal valuation, aggregation, allocation, period changes and performance calculations, with tests. API owns scoped data access and provider adapters. Suggested procedures: `investment.summary`, `holdings`, `allocation`, `performance`, `securityDetail`, `securityHistory`, `activity`, manual holding writes, `refresh` and `export`. Lists must use safe pagination field names per repo rules. Native mobile reuses this API/core and gets read views after web; no app imports provider SDKs or server code.

## Delivery plan and gates

1. **Data contract and provider spike.** Verify product access, example holdings/activity, market-data rights, decimal precision, return convention and account valuation modes. Write fixtures and document source/coverage limits. Exit: realistic sandbox/manual samples can be normalized without duplicate account value or fabricated returns.
2. **Holdings foundation.** Schema/migrations, core decimal valuation/grouping, manual holding CRUD, scoped API, explicit cash/reconciliation and export. Exit: 10 + 5 shares of the same security show 15 across two visible accounts; private/foreign accounts never contribute.
3. **Prices and stock detail.** Provider adapter, scheduled/on-demand cached EOD history, search, split metadata, security detail and price-growth chart/table. Exit: supported manual stocks have dated quotes and meaningful selected-period growth; weekends, stale/unknown prices and splits are tested.
4. **Overview and allocation.** Investments navigation/proxy protection, account filters, summary/holdings UI, Growth/Allocation, detail links and responsive empty/error states. Upgrade dashboard widget only for metrics actually supported. Exit: holdings weights sum correctly, unknown coverage is visible, filters affect every metric consistently.
5. **Brokerage sync.** Product-aware Link/update flow, holdings snapshots, investment activity backfill, safe atomic publishing, replay/removal/correction handling and explicit manual/synced duplicate resolution. Exit: retries do not duplicate positions/trades; partial failed fetches never wipe holdings; disconnect preserves data.
6. **Actual performance and benchmarks.** Build valuations/flow coverage, TWR, matched-date benchmark comparison, contribution breakdown and history/export. Add hypothetical backtest only as a separate labeled option. Exit: deposits create value growth but zero investment return; missing pre-link history is not manufactured.
7. **Release polish and native reads.** Accessibility, loading/retry/freshness, mobile card layouts and API-based native views. EOD price fetching needs deployment scheduling; local mode offers manual refresh and fixtures rather than pretending background jobs exist.

Each slice is a reviewable feature PR. Release 1 should include manual holdings, real dated price history, overview/allocation and stock detail (phases 1–4). Brokerage sync and actual portfolio performance follow behind explicit coverage states. A balance-only account remains usable throughout, with a clear “Holdings unavailable” state.

## Acceptance and verification

- 2.5 shares at $100.12 value to $250.30 using decimal-safe arithmetic.
- $100 to $110 split-consistent closes show +10% stock price growth. A 2-for-1 split alone creates no economic gain and leaves total cost basis unchanged.
- A $10,000 external deposit with no market change yields zero portfolio return, not a large gain. A selected-to-selected account transfer is also not a gain.
- Missing cost basis remains unknown. A mixed known/unknown-basis total states its coverage. Cash has no equity price-return badge.
- Synced and manual representations of the same position never double count. Holdings + explicit cash + explained differences reconcile to the relevant dated account valuation.
- Ticker reuse, renamed/delisted securities, partial sales, reinvested dividends, missing quotes, market holidays, late corrections, closed/transferred accounts and provider outages have defined handling.
- Cross-household and same-household private-account tests cover every query, mutation, search of owned positions, chart and export. Account filters cannot widen visibility.
- Screenshots use local dev fixtures at desktop and 375px: overview, allocation, stock detail and add/edit holding; chart tables, error/stale/empty states are verified.
- Update BRD 4.9 (including stock detail/price-growth acceptance criteria), affected account/net-worth/dashboard requirements, UX 8 and screenshot index; update FEATURES, ARCHITECTURE and flows with numbered steps/Mermaid per delivered slice.
- Run lint, typecheck, tests and build for implementation. Add pure core tests, PGlite router/migration tests, provider fakes, sync replay tests and financial reconciliation fixtures. No code checks claimed for this planning-only document.

## Decisions before implementation

Assumptions: US/USD stocks and ETFs first, end-of-day prices, web first with shared mobile data, and tracking only (no trade execution). Confirm market-data/provider budget and licensing, available Plaid Investments access, and whether the first release should prioritize manual holdings or connected brokerage import. Until these are decided, the provider interfaces, fixtures and UI/data contracts can proceed without purchasing services.

BRD updated: no user-visible change; screenshots: none; flows: none
