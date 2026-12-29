# TradeLedger — Financial Calculations Specification

## 1. Arithmetic Precision Rules
- All financial calculations use **`decimal.js`** with precision `28` and `ROUND_HALF_UP`.
- JavaScript floating-point arithmetic (`Number`) is forbidden inside `backend/src/calculations/` except at the final presentation/chart serialization layer.
- Quantities represent **actual executed quantities** (e.g. `75`, `150`, `25`), never assumed lot sizes.

## 2. Contract Isolation Key
Executions are grouped strictly by:
```
contract_key = `${exchange}|${segment}|${instrument}|${expiry_date}|${strike_price}|${option_type}`
```
Two executions with different instruments, expiries, strikes, or `CE`/`PE`/`FUT` values are **never** matched against each other.

## 3. FIFO Trade Matching Algorithm
For each `contract_key`, executions are sorted chronologically by:
`executed_at ASC, broker_order_id ASC, broker_trade_id ASC, source_row_number ASC, id ASC`.

A FIFO queue holds open lots (`{ side, remainingQty, price, executionId, executedAt, tradeDate }`):
- **Same direction** (`BUY` with open `BUY` queue, or `SELL` with open `SELL` queue): push onto queue.
- **Opposite direction**: pop from front of queue while `incomingQty > 0` and queue non-empty:
  - `matchedQty = min(front.remainingQty, incomingQty)`
  - If `front.side === 'BUY'` (**Long** matched lot):
    `gross_pnl = (exitSellPrice - entryBuyPrice) × matchedQty`
  - If `front.side === 'SELL'` (**Short** matched lot):
    `gross_pnl = (entrySellPrice - exitBuyPrice) × matchedQty`
  - `realised_date = exitExecution.trade_date` (Asia/Kolkata).
  - `holding_seconds = max(0, (exitTime - entryTime) / 1000)`.
  - Create `matched_trade_lots` row.
  - **Position reversal**: if `incomingQty > 0` after the queue empties, the remaining quantity opens a new lot in the opposite direction!
- **Remaining queue** at the end becomes `positions` (open positions), with weighted average entry price:
  `avg_entry_price = Σ(qty_i × price_i) / Σ(qty_i)`.
- **Expired Options / Futures Settlement**: Represented as synthetic closing executions flagged `is_settlement = 1` (e.g. expired worthless option closed at `0.00`, or futures settlement at final settlement price).

## 4. What Counts as a "Trade" for Win Rate
TradeLedger clearly defines a **completed trade lot** as one matched entry→exit lot in `matched_trade_lots` (after subtracting allocated/exact charges for net classification, configurable in Settings between **Net P&L** and **Gross P&L**; default is **Net P&L** so traders see true profitability after charges).
- **Winning trade**: `pnl > breakevenThreshold` (default `0.00`)
- **Losing trade**: `pnl < -breakevenThreshold`
- **Breakeven trade**: `|pnl| <= breakevenThreshold`

## 5. Aggregate KPI Formulas
| Metric | Formula | Safe Edge Case |
|---|---|---|
| Gross Winning Profit | `Σ gross_pnl` where `gross_pnl > 0` | `0.00` |
| Gross Losing Loss | `Σ |gross_pnl|` where `gross_pnl < 0` | `0.00` (displayed negatively as `-₹X` where appropriate) |
| Gross Realised P&L | `Gross Winning Profit - Gross Losing Loss` | `0.00` |
| Total Trading Charges | `Σ charges.amount` (non-duplicate) | `0.00` |
| Net Realised P&L | `Gross Realised P&L - Total Trading Charges` | `0.00` |
| Win Rate (%) | `(Winning Trades / Total Completed Trades) × 100` | `0.00` (or `null` when 0 trades) |
| Profit Factor | `Gross Winning Profit / Gross Losing Loss` | `null` (`N/A` or `∞` if loss is 0 and win > 0) |
| Avg Winning Trade | `Sum(Winning Lot Net P&L) / Winning Count` | `0.00` |
| Avg Losing Trade | `Sum(Losing Lot Net P&L) / Losing Count` | `0.00` |
| Net Invested Capital | `Initial Capital + Total Deposits - Total Withdrawals` | `0.00` |
| Estimated Account Equity | `Opening Equity + Net External Cash Flows + Net Realised P&L + Unrealised P&L Change + Adjustments` | Uses `0` unrealised if unavailable (explicitly flagged) |
| Return (%) | `(Net Realised P&L / Net Invested Capital) × 100` | `null` if Net Invested Capital `≤ 0` |
| Maximum Drawdown | `max(peakEquity - currentEquity)` and `max((peakEquity - currentEquity) / peakEquity × 100)` across daily equity curve (also tracks cumulative P&L drawdown when capital is 0) | `0.00` |

## 6. Worked Example (Matching Prompt)
Date: `2026-12-29`
- Gross winning profit: `₹4,500.00`
- Gross losing loss: `₹1,500.00`
- Gross realised P&L: `₹4,500.00 - ₹1,500.00 = ₹3,000.00`
- Total charges: `₹320.00` (e.g., brokerage `₹80`, STT `₹140`, exchange/GST/SEBI/stamp `₹100`)
- Actual net profit: `₹3,000.00 - ₹320.00 = ₹2,680.00`

## 7. Charge Allocation & Accuracy Rules
1. Exact trade-level charges (`scope = 'trade'` and `source_type = 'actual'`) attach directly to matching executions/lots.
2. Daily or report-level charges (`scope = 'daily' | 'report'`) preserve their **exact reported total** in `charges`. For trade-level views, they are distributed proportionally by turnover (`qty × price`), creating `charge_allocations` rows always labeled `ALLOCATED`.
3. Estimated charges (optional configurable rules with `effective_from` dates) only apply when explicitly enabled and are labeled `ESTIMATED`.
4. Reconciliation compares reconstructed gross P&L & charges against broker-reported P&L rows, flagging any variance > `₹0.05` without overwriting either value.

## 8. Overnight Positions Accounting
Each trade records separate dates in `Asia/Kolkata`:
- `entry_date` (when opening execution occurred)
- `exit_date` / `realised_date` (when closing execution occurred — this is the date where realised P&L lands)
- `charge_date` (when the charge was posted)
- `settlement_date` (when exchange settlement applies, if provided)

An overnight position's realised profit is **never** duplicated across held dates.

