# TradeLedger — Testing Plan

## 1. Test Pyramid
- **Unit Tests (`backend/tests/calculations.test.ts`)**: Pure deterministic tests of the `decimal.js` financial engine, FIFO matcher, contract isolation, charges allocation, capital equity, streaks, drawdown, and risk breaches.
- **Parser & Import Tests (`backend/tests/imports.test.ts`)**: CSV/Excel parsing, header normalization, Indian date/currency normalization, manual mapping, duplicate prevention (same file + overlapping files + legitimate identical fills), invalid rows, batch deletion + recalculation.
- **API & Auth Integration Tests (`backend/tests/api.test.ts`)**: End-to-end HTTP tests covering registration, login, session cookie/Bearer auth, cross-user data isolation, upload→preview→confirm→dashboard→delete cycle, exports, backup/restore.
- **Frontend Build & Type Check**: `tsc --noEmit` + `vite build`.
- **Browser Verification**: Live visual & interactive verification of navigation, light/dark themes, empty states, synthetic workspace, upload preview workflow, date filter, trading calendar drill-down, trade details modal, and responsive mobile layout.

## 2. Mandatory Scenario Matrix

| # | Scenario | Expected Verification |
|---|---|---|
| 1 | Profitable long position | `(sell - buy) × qty` exact decimal match |
| 2 | Losing long position | Negative gross & net P&L |
| 3 | Profitable short position | `(entrySell - exitBuy) × qty` exact match |
| 4 | Losing short position | Negative gross & net P&L |
| 5 | Multiple buy & sell executions | Exact FIFO order matching |
| 6 | Partial exits | First lot reduced accurately, remainder stays open or matches next exit |
| 7 | Position reversals | Excess opposite qty opens new reversed position |
| 8 | Overnight positions | Realised P&L assigned ONLY to exit date, not held dates |
| 9 | Contract expiry (options) | Settlement execution at `0.00` closes lot cleanly |
| 10 | Futures settlement | Settlement execution closes futures lot accurately |
| 11 | Duplicate file upload | Detected via SHA-256 + row fingerprints; 0 duplicate rows inserted |
| 12 | Overlapping report upload | Only genuinely new rows inserted; existing matched |
| 13 | Legitimate identical fills | Same instrument/price/qty/timestamp in same order preserved as 2 executions |
| 14 | Duplicate charges across reports | Exact charge dedup prevents double-counting |
| 15 | Missing columns | Preview flags missing required fields; manual mapping fixes it |
| 16 | Invalid dates & numbers | Row reported in failed-row list without crashing batch |
| 17 | Deposits & withdrawals | Update equity & cash ledger ONLY; never counted as P&L |
| 18 | Daily P&L calculation | Matches worked example (`₹4,500 - ₹1,500 = ₹3,000 - ₹320 = ₹2,680`) |
| 19 | Monthly P&L calculation | Accurate aggregation by `Asia/Kolkata` calendar month |
| 20 | Financial-year filtering | Apr 1 – Mar 31 boundary enforced |
| 21 | Zero trades | Safe `0` / `null` values; zero NaN/Infinity |
| 22 | Zero losing trades | Profit factor handled safely (`null` / `∞`), no crash |
| 23 | Missing market prices | Open position unrealised P&L returns `null` (`Unavailable`) |
| 24 | Delete & reimport batch | Recalculates cleanly without corrupting other batches |
| 25 | Reconciliation discrepancy | Preserves both calculated & broker values; flags discrepancy |
| 26 | Auth & user isolation | User B cannot access User A's trades, imports, journal, or settings |
| 27 | Risk breach detection | `Daily loss ₹1,350 vs limit ₹1,000` reports exceeded by `₹350` |

## 3. Running Tests
```powershell
cd backend
npm.cmd test
```

