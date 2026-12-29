# TradeLedger — Project Overview

## 1. Mission
**TradeLedger** is a personal financial management and F&O (Futures & Options) trading analytics web application built for Indian retail traders—starting with **Groww** report imports.

Its single most important goal is answering one honest question:

> **Am I actually making a profit or loss after deducting every brokerage fee, tax, and exchange charge?**

## 2. Scope & Boundaries
- **In scope**: Importing broker reports (CSV, XLSX, XLS if supported, PDF structured extraction foundation), trade matching, exact decimal P&L calculation, charge tracking (actual vs. estimated vs. allocated), duplicate prevention, reconciliation against broker-reported P&L, capital ledger, daily/calendar analytics, open positions (manual market price entry), trading journal, historical risk monitoring, reports/exports, single-user auth with future multi-user isolation.
- **Out of scope**: Placing/modifying/cancelling orders, automated trading signals, investment recommendations, claiming live market feeds without an external integration, inventing Groww report formats before inspecting real files, or generating certified tax/audit documents.

## 3. Core Design Principles
1. **Backend financial truth**: All P&L, drawdown, equity, profit factor, and charge calculations run in a deterministic, decimal-safe backend engine—never hardcoded in the UI and never delegated to an AI.
2. **Auditability & provenance**: Every imported row is stored verbatim in `source_records`. Derived summaries (`matched_trade_lots`, `daily_performance`, `account_snapshots`) are reproducible from validated source data and batch deletion cleanly recalculates dependents.
3. **Honest data labeling**: Synthetic fixtures are strictly separated and clearly labeled. Estimated/allocated charges are visibly distinguished from exact broker charges. Missing market prices show `Unavailable` rather than fabricated prices.
4. **No assumed Groww layouts**: Because real Groww report files have not yet been supplied, imports use an adapter-based architecture with generic CSV/Excel parsing, structured PDF extraction scaffolding, manual column mapping, and a documented `GrowwAdapter` placeholder awaiting real samples.
5. **Local-first & zero paid dependencies**: Runs completely locally with no AI API key or paid market data subscription required.

## 4. Technology Stack (with Justified Adaptation)
The initial prompt recommended Python/FastAPI for the backend unless a technical limitation requires a justified alternative. During workspace inspection on this Windows environment:
- **Node.js `v24.22.1`**, **npm `11.19.1`**, and **Git `2.55.0`** are installed and working.
- **Python** is not installed (only a blocked Windows Store stub exists), and **Docker** is not installed.

To deliver a real, runnable, end-to-end tested application immediately without blocking on external installations, TradeLedger uses:

| Layer | Technology | Rationale |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Lucide Icons, Recharts, TanStack Query, React Router, React Hook Form, Zod | Matches requested stack closely with clean reusable design system components |
| Backend | Node.js 24, TypeScript, Express 5, Zod, `decimal.js`, `csv-parse`, `exceljs`, `pdf-parse` | Runs natively on installed runtime; shares types/conventions with frontend |
| Database | SQLite via built-in `node:sqlite` (local dev) + PostgreSQL-compatible SQL schema & Docker Compose (production) | Zero native C++ build friction locally; normalised relational schema with FKs, indexes, transactions, and migrations |
| Auth | Session cookies / Bearer JWT with `crypto.scrypt` password hashing & per-user `user_id` scoping | Zero-dependency secure password hashing, HttpOnly cookies, server-side isolation |
| Testing | Vitest + `node:test` + Supertest-style HTTP integration tests + Browser verification | Automated verification of math, imports, duplicates, auth, and live UI |

## 5. Development Status Snapshot
- Phase 1: Requirement Analysis — Completed
- Phase 2: Project Planning & Documentation — Completed
- Phase 3–7: Tracked in [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md)

