# TradeLedger — System Architecture

## 1. High-Level Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         Frontend (React + TS)                        │
│  Vite · Tailwind CSS · Recharts · TanStack Query · React Router      │
│  Zod · React Hook Form · Lucide Icons · PWA Manifest                 │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ REST / JSON + Multipart Upload
                                │ (HttpOnly Session Cookie / Bearer)
┌───────────────────────────────▼──────────────────────────────────────┐
│                     Backend API (Node 24 + Express 5)                │
│  Auth Middleware · Rate Limiter · Input Validation (Zod)             │
│  ┌─────────────┐ ┌──────────────┐ ┌───────────────┐ ┌─────────────┐ │
│  │ Import      │ │ Calculation  │ │ Analytics &   │ │ Export &    │ │
│  │ Pipeline    │ │ Engine       │ │ Reconciliation│ │ Backup Svc  │ │
│  └──────┬──────┘ └──────┬───────┘ └───────┬───────┘ └──────┬──────┘ │
│  ┌──────▼───────────────▼─────────────────▼────────────────▼──────┐ │
│  │              Repository Layer (Parameterized SQL)              │ │
│  └──────────────────────────────┬─────────────────────────────────┘ │
└─────────────────────────────────┼────────────────────────────────────┘
                                  │
         ┌────────────────────────┴────────────────────────┐
         ▼                                                 ▼
┌────────────────────────────┐           ┌─────────────────────────────┐
│ SQLite (`node:sqlite`)     │           │ PostgreSQL (Production)     │
│ Local Dev · WAL · FK ON    │           │ Via docker-compose.yml      │
└────────────────────────────┘           └─────────────────────────────┘
```

## 2. Backend Module Layout
```text
backend/src/
├── api/              # Express route handlers grouped by feature
├── core/             # Config, DB connection, auth, errors, logger, IST date utils
├── db/
│   ├── schema.ts     # Idempotent SQL migration definitions
│   └── seed.ts       # Synthetic sample data loader (never mixed with real data)
├── schemas/          # Zod request/response validation schemas
├── repositories/     # Pure DB read/write helpers scoped by user_id
├── parsers/          # Generic CSV, XLSX/XLS, and structured PDF text parsers
├── broker_adapters/  # BrokerAdapter interface + GenericAdapter + GrowwAdapter stub
├── calculations/     # Decimal.js FIFO matcher, P&L, charges, equity, risk engine
├── analytics/        # Aggregations, calendar, streaks, drawdown, behaviour, local AI Q&A
├── services/         # Orchestration: import workflow, rebuild pipeline, exports, backup
└── server.ts         # Express app factory & HTTP entry point
```

## 3. Data Flow: Reproducible Ledger Architecture
1. **Immutable Source Layer**: Uploaded files are hashed (SHA-256) and stored outside public static directories. Every extracted row is preserved verbatim as JSON in `source_records`.
2. **Normalized Ledger Layer**: Validated rows populate `instruments`, `contracts`, `orders`, `trade_executions`, `charges`, and `capital_transactions`.
3. **Recalculation Pipeline (`recalculateUserLedger(userId)`)**:
   - Runs inside a single database transaction whenever a batch is confirmed, edited, deleted, or settings change.
   - Clears derived tables (`matched_trade_lots`, `positions`, `charge_allocations`, `daily_performance`, `account_snapshots`) for that user.
   - Re-runs FIFO matching per unique contract key (`instrument + segment + expiry + strike + option_type`).
   - Allocates report-level charges proportionally (labeled `allocated`) without duplicating exact charges.
   - Recomputes daily performance in `Asia/Kolkata` timezone and account snapshots from the capital ledger.
   - Runs reconciliation checks against broker-reported P&L rows if present.

## 4. Stack Decision Note
The prompt proposed Python/FastAPI unless technically constrained. Because Python and Docker are not installed in this Windows environment while **Node.js `v24.22.1`** (with native `node:sqlite`, `node:crypto`, and `node:test`) is available, the backend is implemented in **Node.js + TypeScript** with exact arbitrary-precision arithmetic (`decimal.js`) to ensure zero floating-point errors and immediate local execution/testing. The database schema and REST API contract remain fully portable to PostgreSQL or a future Python/FastAPI port.

## 5. Security Architecture
- Passwords hashed with `scrypt` (N=16384, random 16-byte salt).
- Sessions stored server-side in `sessions` table (opaque 32-byte hex token stored as SHA-256 hash) sent via `HttpOnly; SameSite=Lax` cookie + optional `Authorization: Bearer` header.
- All DB queries use parameterized bindings (`?`) and always filter by authenticated `user_id`.
- Uploaded files capped at 15 MB, extension + MIME allowlisted, stored with UUID filenames in `backend/data/uploads/` (never served publicly).
- Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`).
- No external AI calls or network telemetry by default.

