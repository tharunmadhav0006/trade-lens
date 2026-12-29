# TradeLedger — Requirements Analysis

## 1. Functional Requirements (FR)

### FR-01: Authentication & Multi-User Foundation
- Single-user setup initially with secure registration/login/logout and password change.
- Passwords hashed with `crypto.scrypt` + per-user random salt; never stored or logged in plaintext.
- Server-side `user_id` enforcement on every query and mutation.
- Default demo/local account creation flow without requiring external email services.

### FR-02: Groww Report Import System (Module 2)
- Accept CSV, XLSX, XLS (best-effort via SheetJS/converter note), and PDF (structured extraction foundation).
- Support report categories: Trade Book, F&O P&L Statement, Contract Notes, Funds Statement, Positions Report, Brokerage & Charges Statement.
- Drag-and-drop & file browser upload, multi-file queue, file type/size validation (max 15 MB per file), progress feedback.
- Full 16-step pipeline: receive → validate → detect type → extract → identify columns → map schema → normalise → validate rows → detect duplicates → preview → manual mapping override → confirm save → reconcile → recalculate summaries → update dashboards → import result report.
- Adapter architecture: generic CSV parser, generic Excel parser, PDF text/table extraction foundation, manual column mapper, report-type detector, `GrowwAdapter` interface (explicitly marked *Unverified until real Groww files are tested*).
- Duplicate prevention via file SHA-256 hash, broker trade ID, broker order ID, import batch ID, and canonical transaction fingerprint without falsely merging two legitimate identical executions.
- Import history with failed-row report, duplicate summary, and safe batch deletion with full downstream recalculation.

### FR-03: Financial Calculation Engine (Module 3)
- Exact decimal arithmetic via `decimal.js` (zero floating-point drift).
- Formulas:
  - Long gross P&L = `(sellPrice - buyPrice) × matchedQty`
  - Short gross P&L = `(entrySellPrice - exitBuyPrice) × matchedQty`
  - Gross realised P&L = `winningProfit - abs(losingLoss)`
  - Net realised P&L = `grossRealisedPnl - applicableCharges`
  - Win rate = `(winningCompletedTrades / totalCompletedTrades) × 100` (safe zero division)
  - Profit factor = `grossWinningProfit / abs(grossLosingLoss)` (returns `null` / `∞` safely when loss is 0)
- Scenarios: long/short options, futures, multiple entries/exits, partial exits, multi-execution orders, position reversals, overnight positions, multiple expiries/strikes/CE/PE, expired options, settlement transactions, open positions, FIFO trade matching (documented & configurable).
- Executed quantity always used—never assumed lot sizes.
- Never match across different instruments, expiries, strikes, or option types.
- Reconciliation comparing reconstructed vs. broker-reported P&L without overwriting either.

### FR-04: Main Dashboard (Module 1)
- Financial summary cards: Initial capital, Deposits, Withdrawals, Net invested capital, Gross winning profit, Gross losing loss, Gross realised P&L, Total charges, Net realised P&L, Unrealised P&L (when available), Estimated account equity, Return % (with clearly documented formula).
- Performance cards: Completed trades, Winning, Losing, Breakeven, Win rate, Avg win, Avg loss, Best day, Worst day, Max drawdown, Profit factor.
- Charts: Cumulative P&L line, Equity growth, Daily P&L bar, Monthly P&L, Win vs Loss, Charges breakdown, Instrument performance, Recent activity table.
- All values dynamically computed from database; zero hardcoded fake metrics.

### FR-05: Date-Wise P&L & Global Date Filter (Module 4)
- Filters: Today, Yesterday, This Week, Last Week, This Month, Last Month, This Year, Financial Year (Apr 1 – Mar 31), Custom range, All Time, Individual date.
- Timezone: `Asia/Kolkata` (IST, UTC+05:30).
- Selected-date breakdown: Buy/sell executions, completed/win/loss trades, gross win, gross loss, gross P&L, brokerage, taxes, other charges, total charges, net P&L, opening/closing equity (when available), daily return %.
- Overnight accounting clearly separates execution date, entry date, exit date, realised P&L date, charge posting date, and settlement date.

### FR-06: Trading Calendar (Module 5)
- Interactive monthly calendar showing net realised P&L per day.
- Colour indicators: green (profit), red (loss), amber/neutral dot (breakeven), muted (no trade).
- Month/year navigation, monthly summary, profitable/losing day counts.
- Click date → rich daily drill-down drawer/page showing trades, charges, timestamps, journal entries, and metrics.

### FR-07: Trade History (Module 6)
- Full searchable, sortable, paginated table with date/instrument/P&L/contract filters, column visibility toggles, CSV export, expandable trade detail row, and original raw `source_record` viewer.

### FR-08: Charges Analysis (Module 7)
- Categories: Brokerage, STT, GST, Exchange txn charges, SEBI turnover charges, Stamp duty, Clearing charges, Other.
- Aggregations: Daily, weekly, monthly, yearly, FY, lifetime, instrument-wise (where available), avg/trade, % of gross profit, gross vs net comparison.
- Strict distinction between `actual`, `allocated`, `estimated`, and `unavailable` charge sources. No duplicate charges across overlapping reports.

### FR-09: Capital Management (Module 8)
- Separate capital ledger: initial capital, deposits, withdrawals, adjustments, imported funds statements.
- Equity formula: `Opening Equity + Net External Cash Flows + Net Realised P&L + Unrealised P&L Change + Other Adjustments`.
- Deposits ≠ profit; withdrawals ≠ loss. Distinguishes estimated equity vs broker-reported balance/cash/margin.

### FR-10: Open Positions (Module 9)
- Reconstructed open positions with manual latest-price entry + timestamp, unrealised P&L calculation, and clear `Unavailable` indicator when price is missing.

### FR-11: Advanced Analytics (Module 10)
- Profitability stats, streaks, instrument/CE vs PE/Futures vs Options/Long vs Short breakdowns, day-of-week & time-of-day patterns, trade frequency vs daily loss, charges drag, insufficient-data warnings.

### FR-12: Trading Journal (Module 11)
- Date or trade-linked journal entries with strategy, entry/exit reasons, mistakes, emotional state, lessons, notes, tags, screenshot attachments, CRUD + search.

### FR-13: Risk Management (Module 12)
- Configurable limits: max daily/weekly/monthly loss, max trades/day, max capital allocation, monthly profit target.
- Historical breach detection & clear warning cards (e.g. `Daily loss limit exceeded by ₹350`).

### FR-14: AI Trading Analyst (Module 13 — Stage 3 / Optional Local Mode)
- Optional read-only natural-language explainer backed strictly by deterministic database queries.
- Works offline with a transparent rule-based local analyst mode; external AI providers disabled by default and require explicit user opt-in/API key.

### FR-15: Reports & Exports (Module 14)
- Export daily/weekly/monthly/annual/FY/complete trades/charges/capital/journal reports in CSV, Excel (XLSX), and printable PDF summary.
- Includes date range, calculation method, and actual-vs-estimated charge disclaimer.

### FR-16: Settings (Module 15)
- Profile, currency (INR), timezone (`Asia/Kolkata`), theme, initial capital, risk limits, saved column mappings, calculation settings (FIFO/LIFO note, breakeven threshold), JSON backup/restore, export all data, delete batch, delete all data (typed confirmation).

## 2. Non-Functional Requirements (NFR)
- **Precision**: Exact decimal math (no binary float errors); display rounded to 2 decimal places with Indian numbering (`₹1,23,456.78`).
- **Security**: Password hashing (`scrypt`), HttpOnly cookies / signed tokens, parameterized SQL only, strict file validation, XSS escaping, security headers, no secrets committed, uploaded files stored outside public static root.
- **Performance**: Sub-200ms dashboard API responses for typical personal ledgers (10,000+ executions) using indexed SQLite queries and precomputed summary tables.
- **Responsiveness**: Clean desktop (collapsible sidebar), tablet, and mobile layouts with light & dark modes.
- **Accessibility**: Semantic HTML, keyboard-accessible dialogs, high contrast ratios for financial reds/greens in both themes.
- **Maintainability**: Clean separation of parsers, adapters, calculation engine, repositories, services, HTTP routes, and UI features.

## 3. Assumptions & Limitations
- Real Groww report files have not yet been supplied; adapter compatibility is **unverified** until tested with actual user exports.
- Default synthetic data (if loaded by user action) is isolated and explicitly flagged `is_synthetic = 1` / `DEMO` badge.
- Without live market data APIs, unrealised P&L relies on manual latest-price updates.
- Exchange/brokerage rates are NOT hardcoded as guaranteed current Groww rates; actual broker charges are always preferred.
- Indian F&O trading date defaults to `Asia/Kolkata` and Financial Year runs April 1 to March 31.

