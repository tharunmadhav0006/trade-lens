# TradeLedger — Deployment Guide

## 1. Prerequisites
- **Local Development**: Node.js `v22.5+` (tested on `v24.22.1` for built-in `node:sqlite`) and npm `10+`.
- **Production (Optional)**: Docker + Docker Compose + PostgreSQL 16.

## 2. Quick Local Run (Windows PowerShell)
```powershell
# 1. Start Backend (http://localhost:8000)
cd tradeledger\backend
npm.cmd install
copy .env.example .env
npm.cmd run dev

# 2. Start Frontend (http://localhost:5173)
cd ..\frontend
npm.cmd install
npm.cmd run dev
```
Open `http://localhost:5173` in your browser. Register your local account (or click **Load Synthetic Demo Workspace** on the onboarding/import screen to explore clearly labeled synthetic F&O data without mixing it with your real imports).

## 3. Environment Variables
Copy `.env.example` to `.env`:
```env
NODE_ENV=development
PORT=8000
DATABASE_PATH=./data/tradeledger.sqlite
UPLOAD_DIR=./data/uploads
SESSION_SECRET=change-this-to-a-long-random-secret
CORS_ORIGIN=http://localhost:5173
MAX_UPLOAD_MB=15
TIMEZONE=Asia/Kolkata
DEFAULT_CURRENCY=INR
```

## 4. Production Build & Docker Compose
```bash
docker compose up -d --build
```
The provided `docker-compose.yml` configures:
- `db`: PostgreSQL 16 with persistent volume
- `backend`: Node 24 production build (`npm run build && npm start`)
- `frontend`: Nginx serving the Vite production build and proxying `/api` to the backend

## 5. Android App (Capacitor + Android Studio)
TradeLedger includes a native Android Studio project at `frontend/android/` (package ID `in.tradeledger.app`).

```powershell
# Rebuild web bundle and sync into Android project
cd tradeledger\frontend
npm.cmd run android:sync

# Open in Android Studio
npm.cmd run android:open
```

- **Backend server requirement**: Keep the TradeLedger backend running on your PC (`cd backend && npm.cmd run start`, binds to `0.0.0.0:8000`).
- **Android Emulator**: Defaults automatically to `http://10.0.2.2:8000`.
- **Real Android phone (same Wi-Fi)**: Tap **Configure server URL (Android / LAN)** on the Sign In screen (or **Settings → Mobile App / API Server Connection**) and enter `http://<YOUR-PC-LAN-IP>:8000`.
- **Production security**: Switch `cleartext` off in `capacitor.config.ts` and `network_security_config.xml` and point the app at an HTTPS backend before publishing an APK.

## 6. Security & Privacy Checklist Before Production
- [ ] Replace `SESSION_SECRET` with a cryptographically random 64-character string
- [ ] Set `COOKIE_SECURE=true` behind HTTPS/TLS
- [ ] Never commit `.env`, `*.sqlite`, `data/uploads/`, or real Groww CSV/XLSX/PDF files (enforced by `.gitignore`)
- [ ] Schedule regular exports/JSON backups from **Settings → Data Backup**
- [ ] Verify PostgreSQL migrations before switching from SQLite

