# TradeLedger — UI/UX Design System

## 1. Visual Direction
Inspired by the clarity and restraint of **Linear**, **TradingView**, and modern fintech terminals—without copying branding or layouts:
- **Zero visual noise**: No loud gradients, no overly puffy rounded pills, crisp `1px` borders, subtle shadows only on floating overlays/popovers.
- **Typography**: Clean geometric sans (`Inter` / system sans fallback) with **`tabular-nums`** enforced on every monetary figure, price, quantity, percentage, and date column so numbers align vertically.
- **Indian Financial Formatting**: `en-IN` grouping (`₹1,25,450.50`, `-₹1,350.00`, `+₹4,500.00`).
- **Dual Theme**: First-class **Light** and **Dark** themes via CSS custom properties (`:root` and `.dark`), persisted in user preferences and localStorage.

## 2. Semantic Colour Tokens

| Token | Light Mode | Dark Mode | Purpose |
|---|---|---|---|
| `--bg-canvas` | `#F7F8FA` | `#0B0E11` | App canvas background |
| `--bg-surface` | `#FFFFFF` | `#12161B` | Cards, tables, sidebar, top bar |
| `--bg-subtle` | `#F1F3F5` | `#191F26` | Hover rows, input backgrounds, empty calendar days |
| `--border` | `#E4E7EC` | `#232A33` | Subtle 1px structural borders |
| `--text-primary` | `#101828` | `#F0F3F6` | Headings, primary financial figures |
| `--text-secondary` | `#475467` | `#9CA8B4` | Labels, descriptions, table headers |
| `--text-muted` | `#667085` | `#6B7785` | Hints, timestamps, inactive icons |
| `--accent` | `#0F766E` | `#14B8A6` | Primary brand action (calm teal-slate, distinct from Groww/TradingView) |
| `--profit` | `#059669` | `#10B981` | Positive P&L, profitable days, winning metrics |
| `--profit-soft` | `#ECFDF5` | `rgba(16,185,129,0.12)` | Subtle positive cell/badge tint |
| `--loss` | `#DC2626` | `#EF4444` | Negative P&L, losing days, risk breach warnings |
| `--loss-soft` | `#FEF2F2` | `rgba(239,68,68,0.12)` | Subtle negative cell/badge tint |
| `--warning` | `#B45309` | `#F59E0B` | Estimated charges, breakeven, unverified adapter, duplicate notices |
| `--warning-soft` | `#FFFBEB` | `rgba(245,158,11,0.12)` | Soft warning background |

## 3. Application Shell Layout
- **Desktop (`≥1024px`)**:
  - Collapsible left sidebar (`240px` expanded, `68px` collapsed) containing all **14 navigation items**:
    1. Overview
    2. Import Reports
    3. Trade History
    4. Open Positions
    5. Profit & Loss
    6. Trading Calendar
    7. Charges Analysis
    8. Capital Management
    9. Advanced Analytics
    10. Trading Journal
    11. Risk Management
    12. AI Analyst
    13. Reports
    14. Settings
  - Sticky top bar (`60px`): Page title, Global Date-Range Selector (presets + custom + single date + Indian FY), Quick Import button, Last Successful Import timestamp, Synthetic Data badge (when active), Theme toggle, User Profile menu.
  - Main scrollable content container with generous padding (`24px`), max width `1440px`.
- **Tablet & Mobile (`<1024px`)**:
  - Slide-over drawer navigation triggered by menu button.
  - Compact stacked KPI grids (2-col on tablet, 1–2 col on mobile).
  - Horizontally scrollable data tables with sticky primary column.

## 4. Key Component Standards
- **KPI Stat Card**: Label, large `tabular-nums` value (color-coded for P&L only), compact sub-caption (formula or actual/estimated pill).
- **Charge Accuracy Badges**: `ACTUAL` (green outline), `ALLOCATED` (amber outline), `ESTIMATED` (amber fill), `UNAVAILABLE` (muted outline).
- **Charts (Recharts)**: Crisp gridlines, muted axis ticks, interactive custom dark/light tooltips formatted in INR, responsive containers, graceful empty states when zero trades exist.
- **Data States**: Every page explicitly handles Loading (skeletons), Empty (actionable CTA to Import Reports or load clearly labeled Synthetic Sample Data), and Error (clear inline message with retry).

