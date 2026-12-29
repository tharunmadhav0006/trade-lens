# TradeLedger — Import Specification

## 1. Current Groww Compatibility Status
> **IMPORTANT**: Real Groww report exports have **not yet been supplied**. TradeLedger does **not** guess or hardcode Groww's exact column headers, PDF layouts, or sheet names. All built-in parsers run through a generic adapter framework plus a `GrowwAdapter` interface stub explicitly marked **Unverified**.

## 2. Supported File Formats
- **CSV** (`.csv`): UTF-8 / UTF-8 BOM, comma/semicolon/tab delimited, quoted fields, skips empty preamble rows.
- **Excel** (`.xlsx`): Parsed with `exceljs`, detects header row even if summary metadata rows appear at the top of the sheet.
- **XLS** (`.xls`): Accepted by upload validator with clear conversion guidance if legacy binary `.xls` cannot be parsed directly in the JS runtime.
- **PDF** (`.pdf`): Structured extraction foundation via `pdf-parse` that extracts raw text/lines and reports when a custom layout adapter is needed (e.g. Groww contract note once provided).

## 3. Report Categories
1. `trade_book` — Individual executed buy/sell fills
2. `fno_pnl` — Broker-reported F&O P&L summary (used for reconciliation!)
3. `contract_note` — Daily contract notes with execution + itemized charges
4. `funds_statement` — Deposits, withdrawals, opening/closing balance entries
5. `positions` — Open/closed positions snapshot
6. `charges_statement` — Itemized brokerage, STT, GST, exchange, SEBI, stamp duty

## 4. 16-Step Import Pipeline
1. Receive file(s) via multipart upload.
2. Validate extension, MIME type, and size (`≤ 15 MB`).
3. Compute SHA-256 hash and save to private `backend/data/uploads/` using UUID filename.
4. Detect report type using heuristic header keyword scoring (user can override).
5. Extract raw rows & headers (CSV/XLSX/PDF).
6. Match columns to TradeLedger canonical fields via saved `column_mappings`, adapter suggestions, or fuzzy aliases.
7. Return **Preview Payload**: detected headers, sample rows, suggested mappings, report type, duplicate-file warning, row-level validation preview.
8. Allow user to manually edit any column mapping & save mapping for reuse.
9. Normalise dates (ISO, `DD-MM-YYYY`, `DD/MM/YYYY`, `DD MMM YYYY`, Excel serial dates → IST `YYYY-MM-DD`), numbers (strip `₹`, `,`, spaces, handle `(1,250.00)` negatives), and contract symbols (`NIFTY 26DEC26 24500 CE`, etc.).
10. Validate each row via Zod schemas; collect detailed errors for failed rows without silently dropping them.
11. Identify duplicates (file hash, `broker_trade_id`, `broker_order_id`, canonical fingerprint + intra-file occurrence index).
12. On **Confirm**, insert verbatim rows in `source_records` and valid entities in normalized tables inside a single DB transaction.
13. Reconcile overlapping reports (`fno_pnl` vs reconstructed `matched_trade_lots`).
14. Execute `recalculateUserLedger(userId)`.
15. Return structured import report (`inserted`, `duplicates`, `failed`, `reconciliation_discrepancies`).
16. Frontend invalidates TanStack Query caches so all dashboards update immediately.

## 5. Canonical Internal Schemas

### Trade Book Fields
- `trade_date` (required) · `executed_at` (optional) · `trading_symbol` (required) · `instrument` (optional — auto-extracted if missing) · `exchange` (default `NSE`) · `segment` (default `FNO`) · `expiry_date` · `strike_price` · `option_type` (`CE`/`PE`/`FUT`) · `side` (`BUY`/`SELL`, required) · `quantity` (required, > 0) · `price` (required, >= 0) · `broker_trade_id` · `broker_order_id` · `brokerage` · `stt` · `gst` · `exchange_charges` · `sebi_charges` · `stamp_duty` · `clearing_charges` · `other_charges` · `is_settlement`

### Funds Statement Fields
- `tx_date` (required) · `tx_type` (`initial`/`deposit`/`withdrawal`/`adjustment`) · `amount` (required) · `direction` (`IN`/`OUT`) · `description` · `reference_id`

### Charges Statement Fields
- `charge_date` (required) · `brokerage` · `stt` · `gst` · `exchange_charges` · `sebi_charges` · `stamp_duty` · `clearing_charges` · `other_charges` · `total_charges` · `trading_symbol` (optional) · `broker_trade_id` (optional)

### F&O P&L Statement Fields (Reconciliation)
- `recon_date` · `trading_symbol` · `broker_gross_pnl` · `broker_charges` · `broker_net_pnl`

## 6. Duplicate Prevention Strategy
1. **File-level**: Exact SHA-256 match warns user immediately during preview.
2. **Row-level (preferred)**: If `broker_trade_id` is non-empty, key is `(user_id, broker_name, broker_trade_id)`.
3. **Fallback fingerprint**: SHA-256 of `(report_type, trade_date, executed_at, trading_symbol, side, qty, price, broker_order_id, occurrence_in_batch)`. Including `occurrence_in_batch` ensures two legitimate identical fills in the **same** report are **both preserved**, while re-uploading the **same** report flags both as duplicates!
4. **Charges deduplication**: Charges carrying `(charge_date, scope, category, amount, broker_trade_id/fingerprint)` are never double-counted when contract note + trade book overlap.

## 7. Next Step When Real Groww Files Are Provided
1. Inspect exact column names, date/time formats, symbol strings, footer totals, and charge lines.
2. Implement concrete parsers in `backend/src/broker_adapters/groww.adapter.ts`.
3. Add anonymized test fixtures and verify reconciliation variance = `₹0.00`.

