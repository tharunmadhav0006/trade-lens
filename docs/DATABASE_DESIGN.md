# TradeLedger — Database Design

## 1. Design Principles
- Normalised relational schema compatible with SQLite (local dev) and PostgreSQL (production).
- Every financial numeric column is stored as **TEXT decimal** in SQLite (to preserve exact precision with `decimal.js` and zero IEEE-754 float corruption) and maps cleanly to `NUMERIC(18, 4)` in PostgreSQL.
- Every user-owned table carries `user_id` with foreign key cascade rules for strict server-side isolation.
- Timestamps stored in ISO-8601 UTC (`created_at`, `updated_at`), while `trade_date` / `realised_date` use `YYYY-MM-DD` in `Asia/Kolkata`.
- Synthetic rows carry `is_synthetic` (`0` or `1`) so demo data can never silently pollute real imported data.

## 2. Core Tables (24 Tables)

| # | Table | Purpose |
|---|---|---|
| 1 | `users` | Account credentials (`email`, `password_hash`, `display_name`, `role`) |
| 2 | `sessions` | Server-side auth sessions (hashed opaque tokens + expiry) |
| 3 | `user_settings` | Currency (`INR`), timezone (`Asia/Kolkata`), theme, initial capital, matching method (`FIFO`), breakeven threshold, synthetic flag |
| 4 | `broker_accounts` | Broker metadata (e.g., `Groww`, client code hash/alias — never passwords/PINs) |
| 5 | `import_batches` | Batch lifecycle, file count, status (`preview`, `committed`, `failed`, `deleted`), row/duplicate/error counts, `is_synthetic` |
| 6 | `source_files` | Stored file metadata (`original_name`, `stored_path`, `sha256_hash`, `mime_type`, `size_bytes`, `report_type`, `adapter_name`) |
| 7 | `source_records` | Immutable verbatim row JSON + row number + validation status + error message + canonical fingerprint |
| 8 | `column_mappings` | Saved reusable mappings per user, broker, and report type |
| 9 | `instruments` | Underlying symbol registry (`NIFTY`, `BANKNIFTY`, `SENSEX`, `FINNIFTY`, etc.) |
| 10 | `contracts` | Unique tradable contract (`instrument_id`, `trading_symbol`, `exchange`, `segment`, `expiry_date`, `strike_price`, `option_type` CE/PE/FUT, `lot_size`) |
| 11 | `orders` | Broker order grouping (`broker_order_id`, `contract_id`, `side`, `order_date`) |
| 12 | `trade_executions` | Atomic executions (`contract_id`, `order_id`, `broker_trade_id`, `broker_order_id`, `side` BUY/SELL, `quantity`, `price`, `value`, `executed_at`, `trade_date`, `fingerprint`, `source_record_id`, `import_batch_id`, `is_synthetic`) |
| 13 | `matched_trade_lots` | Derived FIFO matched lots (`contract_id`, `direction` LONG/SHORT, `entry_execution_id`, `exit_execution_id`, `quantity`, `entry_price`, `exit_price`, `entry_date`, `exit_date`, `entry_at`, `exit_at`, `holding_seconds`, `gross_pnl`, `allocated_charges`, `net_pnl`, `charge_accuracy`, `status`, `is_settlement`) |
| 14 | `positions` | Derived currently open positions (`contract_id`, `direction`, `open_quantity`, `avg_entry_price`, `opened_at`, `opened_date`, `latest_price`, `latest_price_at`, `unrealised_pnl`) |
| 15 | `charges` | Actual/estimated/report-level charges (`charge_date`, `category`, `amount`, `source_type` actual/estimated/unavailable, `scope` trade/order/daily/report, `contract_id`, `broker_trade_id`, `fingerprint`, `import_batch_id`, `source_record_id`) |
| 16 | `charge_allocations` | Proportional links distributing report/daily charges to `matched_trade_lots` (always flagged `allocation_method`, never marked exact) |
| 17 | `capital_transactions` | Separate cash ledger (`tx_date`, `tx_type` initial/deposit/withdrawal/adjustment/broker_balance_snapshot, `amount`, `direction` IN/OUT, `description`, `reference_id`, `fingerprint`, `import_batch_id`, `source_record_id`) |
| 18 | `account_snapshots` | Derived daily equity curve (`snapshot_date`, `opening_equity`, `net_cash_flow`, `gross_pnl`, `charges`, `net_pnl`, `unrealised_pnl`, `closing_equity`, `broker_balance`, `available_cash`, `used_margin`, `daily_return_pct`, `drawdown_amount`, `drawdown_pct`) |
| 19 | `market_price_snapshots` | User-entered (or future API) prices per contract (`contract_id`, `price`, `recorded_at`, `source` manual/import/api) |
| 20 | `daily_performance` | Derived per-day IST metrics (buy/sell execution counts, matched trade counts, wins/losses/breakevens, gross win/loss/pnl, brokerage/taxes/other/total charges, net pnl) |
| 21 | `journal_entries` | Personal journal linked optionally to `trade_date` and/or `matched_trade_lot_id` (`strategy`, `entry_reason`, `exit_reason`, `mistakes`, `emotion`, `lessons`, `notes`, `tags_json`) |
| 22 | `journal_attachments` | Private screenshot metadata stored in protected upload dir |
| 23 | `risk_settings` | Per-user limits (`max_daily_loss`, `max_weekly_loss`, `max_monthly_loss`, `max_trades_per_day`, `max_capital_allocation`, `monthly_profit_target`) |
| 24 | `reconciliation_records` | Reconstructed vs broker-reported P&L comparisons (`recon_date`, `contract_id`, `calculated_gross_pnl`, `broker_gross_pnl`, `calculated_charges`, `broker_charges`, `calculated_net_pnl`, `broker_net_pnl`, `discrepancy_amount`, `status`, `notes`) |
| 25 | `audit_logs` | Immutable action trail (`action`, `entity_type`, `entity_id`, `details_json`, `created_at`) |

*(Note: `sessions` brings the total to 25 tables for secure server-side session storage.)*

## 3. Key Unique Constraints & Indexes
- `contracts`: unique `(user_id, trading_symbol, exchange, segment, expiry_date, strike_price, option_type)`
- `source_files`: index `(user_id, sha256_hash)` for fast duplicate-file warnings
- `trade_executions`: index `(user_id, trade_date)`, `(user_id, broker_trade_id)`, `(user_id, fingerprint)`, `(import_batch_id)`
- **Important duplicate rule**: A unique constraint is NOT placed blindly on `(contract_id, price, quantity, executed_at)` because two legitimate partial fills can share identical values. Duplicate detection combines broker trade ID, file hash, occurrence index within the same file/order, and canonical fingerprint.
- `matched_trade_lots`: index `(user_id, exit_date)`, `(user_id, contract_id)`
- `daily_performance`: unique `(user_id, trade_date)`
- `account_snapshots`: unique `(user_id, snapshot_date)`
- `charges`: index `(user_id, charge_date)`, `(user_id, fingerprint)`
- `journal_entries`: index `(user_id, trade_date)`

