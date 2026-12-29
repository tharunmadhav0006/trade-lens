# TradeLedger — iOS (`.ipa`) Setup & GitHub Build Guide

Your **Capacitor iOS Xcode project** (`frontend/ios/`) and **GitHub Actions cloud macOS workflow** (`.github/workflows/build-ios-ipa.yml`) are already configured with:
- **Concept 4 Obsidian Pillar "T" Shield** (`1024×1024` opaque PNG `AppIcon-512@2x.png`)
- **100% standalone offline iPhone storage** (`IndexedDB` + `decimal.js` + `SheetJS` Groww `.xlsx` parser)
- **iPhone Files / Downloads access** enabled (`UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace`)
- **Local network access** enabled (`NSAllowsLocalNetworking`) if you ever want to switch to `PC Server` mode
- **Privacy protection** in `.gitignore` (`backend/data/`, `*.sqlite`, `.env`, `*.xlsx`, `*.xls`, `*.pdf` are ignored so your personal Groww statements never get pushed to GitHub!)

---

## Option A — Build `TradeLedger.ipa` Automatically on GitHub (No Mac Needed!)

### Step 1: Push `tradeledger/` to GitHub
Create a **private** repository on GitHub (e.g. `tradeledger`), then run in PowerShell:
```powershell
cd c:\Users\CHEENU\.antigravity-ide\extensions\tradeledger
git init
git add .
git status   # double-check NO .sqlite, .env, or real Groww .xlsx files are listed!
git commit -m "Initial TradeLedger with Android & iOS support"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/tradeledger.git
git push -u origin main
```

### Step 2: Download `TradeLedger.ipa` from GitHub Actions
1. Open your repo on GitHub → click the **Actions** tab.
2. Click the **`Build iOS IPA (TradeLedger)`** workflow run (it starts automatically on push to `main`, or tap **Run workflow**).
3. Wait ~4–6 minutes for the **`macos-latest`** runner to finish.
4. Scroll to **Artifacts** → download **`TradeLedger-iOS-IPA`** → unzip to get **`TradeLedger.ipa`**.

### Step 3: Install `TradeLedger.ipa` on Your iPhone (From Windows!)
1. Download **Sideloadly** (https://sideloadly.io/) on this Windows PC (also install iTunes / iCloud from Apple's website if requested — not the Microsoft Store versions).
2. Connect your iPhone via USB → tap **Trust This Computer**.
3. Drag **`TradeLedger.ipa`** into Sideloadly → enter your free Apple ID → click **Start**.
4. On your iPhone:
   - Go to **Settings → General → VPN & Device Management** → tap your Apple ID → **Trust**.
   - Enable **Settings → Privacy & Security → Developer Mode** (if prompted, restart iPhone).
5. Open **TradeLedger** → tap **Create Account** (stored inside your iPhone!) → import your Groww `.xlsx` reports from iPhone **Files**!

*(Note: Free Apple ID sideloaded apps expire after 7 days — just reconnect to Sideloadly to refresh. With a paid Apple Developer account at \$99/year, installs last 1 year and support TestFlight.)*

---

## Option B — Build in Xcode on a Mac
```bash
cd frontend
npm install
npm run build
npx cap sync ios
npx cap open ios
```
Select **App → Signing & Capabilities → Team**, plug in your iPhone, and click **Run ▶**.

---

## Option C — Instant Zero-Install Safari Web App (HTTPS)
1. Drag & drop `frontend/dist/` onto https://app.netlify.com/drop
2. Open the `https://...` URL in **Safari** on your iPhone.
3. Switch **Storage Mode** to **`Phone (Offline)`** → **Create Account**.
4. Tap **Share → Add to Home Screen → Add**.
