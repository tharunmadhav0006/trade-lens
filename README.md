# Trade Lens — Personal F&O Trading Intelligence

[![Download iOS IPA](https://img.shields.io/badge/Download_iOS-.IPA_(v1.0.0)-0D1F1B?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/tharunmadhav0006/trade-lens/releases/download/v1.0.0/TradeLedger.ipa)
[![Download Android APK](https://img.shields.io/badge/Download_Android-.APK_(v1.0.0)-00B386?style=for-the-badge&logo=android&logoColor=white)](https://github.com/tharunmadhav0006/trade-lens/releases/download/v1.0.0/TradeLedger-Android.apk)
[![All Releases](https://img.shields.io/badge/GitHub_Releases-v1.0.0-181717?style=for-the-badge&logo=github)](https://github.com/tharunmadhav0006/trade-lens/releases/tag/v1.0.0)

> **Install notes:**
> - **Android:** Click **Download Android .APK** → tap the file to install directly.
> - **iOS (iPhone):** Click **Download iOS .IPA** to download the `.ipa`, then install with **Sideloadly** or **AltStore** *(Apple does not allow direct 1-tap Safari installs of unsigned `.ipa` files without App Store / TestFlight / paid developer signing)*. See [`docs/IOS_GUIDE.md`](./docs/IOS_GUIDE.md).

A standalone, phone-first, privacy-focused personal financial management and trading analytics app (**Trade Lens**) designed for Indian F&O traders using **Groww** (and any broker via generic CSV/Excel import).

> **Status**: MVP functional with generic CSV/XLSX import, manual column mapping, duplicate prevention, exact `decimal.js` FIFO trade matching, charges analysis, capital ledger, trading calendar, open positions, advanced analytics, trading journal, risk monitoring, local AI analyst, reports/exports, and settings.
>
> **Groww Adapter Notice**: Real Groww report files have not yet been supplied. Groww-specific column/PDF layouts remain **unverified** until actual sample reports are inspected and mapped.

## Documentation
All architecture and design docs live in [`docs/`](./docs/):
- [PROJECT_OVERVIEW.md](./docs/PROJECT_OVERVIEW.md)
- [REQUIREMENTS.md](./docs/REQUIREMENTS.md)
- [IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md)
- [SYSTEM_ARCHITECTURE.md](./docs/SYSTEM_ARCHITECTURE.md)
- [DATABASE_DESIGN.md](./docs/DATABASE_DESIGN.md)
- [UI_UX_DESIGN.md](./docs/UI_UX_DESIGN.md)
- [FINANCIAL_CALCULATIONS.md](./docs/FINANCIAL_CALCULATIONS.md)
- [IMPORT_SPECIFICATION.md](./docs/IMPORT_SPECIFICATION.md)
- [TESTING_PLAN.md](./docs/TESTING_PLAN.md)
- [DEPLOYMENT_GUIDE.md](./docs/DEPLOYMENT_GUIDE.md)

## Quick Start (Local)
```powershell
# Backend (http://localhost:8000)
cd backend
npm.cmd install
npm.cmd run dev

# Frontend (http://localhost:5173)
cd frontend
npm.cmd install
npm.cmd run dev
```

## Run Automated Tests
```powershell
cd backend
npm.cmd test
```

## Synthetic Sample Fixtures
Clearly labeled synthetic test files are placed in `sample_data/synthetic/` so you can test the complete upload → preview → column mapping → duplicate check → dashboard pipeline before uploading real broker statements.

