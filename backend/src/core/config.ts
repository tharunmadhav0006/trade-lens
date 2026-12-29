import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || 8000),
  databasePath: path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/tradeledger.sqlite'),
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || './data/uploads'),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost,https://localhost,capacitor://localhost',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB || 15) * 1024 * 1024,
  timezone: process.env.TIMEZONE || 'Asia/Kolkata',
  defaultCurrency: process.env.DEFAULT_CURRENCY || 'INR',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  sessionCookieName: 'tl_session',
  sessionTtlDays: 14,
};

export function ensureRuntimeDirs() {
  fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });
  fs.mkdirSync(config.uploadDir, { recursive: true });
}

