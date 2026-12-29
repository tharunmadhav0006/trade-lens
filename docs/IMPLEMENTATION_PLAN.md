# TradeLedger — Implementation Plan & Checklist

## Development Phases

### Phase 1: Requirement Analysis
- [x] Analyse functional & non-functional requirements
- [x] Identify modules & dependencies
- [x] Define financial calculation formulas & edge cases
- [x] Define adapter-based Groww import pipeline
- [x] Document assumptions & limitations

### Phase 2: Project Planning & Documentation
- [x] `PROJECT_OVERVIEW.md`
- [x] `REQUIREMENTS.md`
- [x] `IMPLEMENTATION_PLAN.md`
- [x] `SYSTEM_ARCHITECTURE.md`
- [x] `DATABASE_DESIGN.md`
- [x] `UI_UX_DESIGN.md`
- [x] `FINANCIAL_CALCULATIONS.md`
- [x] `IMPORT_SPECIFICATION.md`
- [x] `TESTING_PLAN.md`
- [x] `DEPLOYMENT_GUIDE.md`

### Phase 3: UI/UX Design & Project Scaffold
- [x] Monorepo folder structure (`frontend/`, `backend/`, `sample_data/synthetic/`, `docs/`, `scripts/`)
- [x] Design tokens (light & dark themes, Indian typography/tabular numerals, green/red semantics)
- [x] Responsive shell (collapsible sidebar with 14 sections, top bar, global date-range filter, last import indicator, theme toggle, user profile)
- [x] Reusable UI primitives (Card, Badge, Button, Input, Select, Dialog/Drawer, Table, EmptyState, StatCard, DateRangePicker)

### Phase 4: Architecture, Database & Auth
- [x] SQLite connection (`node:sqlite`), PRAGMAs (foreign keys, WAL), transaction helper
- [x] Normalised schema migration (25 tables matching `DATABASE_DESIGN.md`)
- [x] Seed/onboarding scripts + synthetic Groww-style test fixtures (clearly marked synthetic)
- [x] Auth service (`scrypt` password hash, session tokens, HttpOnly cookie + Bearer support, user isolation middleware)

### Phase 5: MVP Core Backend Modules
- [x] Financial calculation engine (`decimal.js`, FIFO trade matcher, partial exits, reversals, overnight, expiry/settlement, streaks, drawdown, profit factor)
- [x] Charges engine (actual vs allocated vs estimated vs unavailable, dedup)
- [x] Capital ledger & equity curve calculator
- [x] Reconciliation engine (reconstructed vs broker-reported P&L)
- [x] Import pipeline (generic CSV parser, ExcelJS XLSX parser, PDF text extraction foundation, report-type detector, `GrowwAdapter` interface, column mapper, validator, fingerprint & dedup engine, preview & commit, batch delete + full recalculation)
- [x] REST API routes for Auth, Dashboard, Imports, Trades, Positions, PnL/Calendar, Charges, Capital, Analytics, Journal, Risk, AI Analyst (local deterministic), Reports/Exports, Settings

### Phase 6: Frontend Pages
- [x] Auth screen (Login / Register)
- [x] Overview (Main Dashboard — 12 financial cards, 12 performance cards, 7 charts, recent activity)
- [x] Import Reports (Drag-and-drop, type selector, column mapper, preview, duplicates, errors, history, batch delete)
- [x] Trade History (Search, sort, paginate, filters, trade inspector modal, raw source record modal, CSV export)
- [x] Open Positions (Reconstructed open lots, manual price update, unrealised P&L / Unavailable indicator)
- [x] Profit & Loss (Global date filter, selected-date deep card, period breakdowns, overnight distinction)
- [x] Trading Calendar (Interactive monthly grid, P&L cells, color-coded, daily drill-down modal with journal entries)
- [x] Charges Analysis (Category breakdown, gross vs net chart, actual/allocated/estimated badges)
- [x] Capital Management (Initial capital, deposits, withdrawals, adjustments, equity breakdown, ledger CRUD)
- [x] Advanced Analytics (Instrument/CE-PE/Futures-Options/Long-Short, day-of-week, time-of-day, insufficient-data notices, reconciliation table)
- [x] Trading Journal (CRUD, date linking, strategy, emotions, mistakes, lessons, tags, search)
- [x] Risk Management (Limit config, historical breach warnings with exact shortfall/excess amounts)
- [x] AI Analyst (Offline deterministic financial Q&A backed by SQL/engine + explicit privacy notice)
- [x] Reports & Exports (CSV, XLSX, printable PDF view with methodology & disclaimer)
- [x] Settings (Profile, INR/IST, theme, initial capital, saved mappings, calculation settings, backup/restore JSON, delete all with confirmation)

### Phase 7: Testing & Verification
- [x] Automated backend unit & integration tests (17/17 passing in `backend/tests/`)
- [x] Frontend & backend production builds passing (`tsc` + `vite build`)
- [x] Live HTTP end-to-end smoke test via Vite proxy (`/api/health`, register, synthetic demo, Dec 29 worked example, risk breach, local analyst)
- [ ] Visual browser QA (blocked because Chrome remote debugging is not enabled on this machine — ready for manual inspection at `http://localhost:5173`)
- [ ] Verified Groww-specific adapter (awaiting real anonymized Groww CSV/XLSX/PDF sample files)

### Phase 8: Deployment Readiness
- [x] `docker-compose.yml` (PostgreSQL + Backend + Frontend)
- [x] `.env.example`, `.gitignore`, `README.md`, PWA manifest (`manifest.webmanifest`)

## Stage Dependencies
```
Docs -> Scaffold -> DB + Auth -> Calc Engine -> Import Pipeline -> REST API -> UI Shell -> MVP Pages -> Secondary Pages -> Tests -> Browser QA -> Deployment Prep
```

