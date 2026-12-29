import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db/database.js';
import { nowIso, withTransaction } from '../db/database.js';
import {
  checkRateLimit,
  generateSessionToken,
  hashPassword,
  newId,
  sha256,
  verifyPassword,
} from '../core/security.js';
import { config } from '../core/config.js';
import { AppError } from '../core/errors.js';
import { createAuthMiddleware } from './middleware.js';
import { loadSyntheticDemoData } from '../db/seed.js';

const registerSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(100),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

function createSession(db: DB, userId: string): { rawToken: string; expiresAt: string } {
  const rawToken = generateSessionToken();
  const expiresAt = new Date(Date.now() + config.sessionTtlDays * 86400 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').run(
    newId(),
    userId,
    sha256(rawToken),
    expiresAt,
    nowIso()
  );
  return { rawToken, expiresAt };
}

function setSessionCookie(res: any, token: string) {
  res.cookie(config.sessionCookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.sessionTtlDays * 86400 * 1000,
    path: '/',
  });
}

export function createAuthRouter(db: DB) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.post('/register', (req, res, next) => {
    try {
      const ip = req.ip || 'local';
      if (!checkRateLimit(`reg:${ip}`, 20)) {
        throw new AppError('Too many requests. Please wait a minute.', 429, 'RATE_LIMITED');
      }
      const data = registerSchema.parse(req.body);
      const email = data.email.toLowerCase().trim();
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
      }

      const userId = newId();
      const ts = nowIso();
      withTransaction(db, () => {
        db.prepare(
          'INSERT INTO users (id, email, password_hash, display_name, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(userId, email, hashPassword(data.password), data.displayName.trim(), 'user', ts, ts);
        db.prepare(
          'INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)'
        ).run(userId, ts);
        db.prepare(
          'INSERT INTO broker_accounts (id, user_id, broker_name, account_alias, adapter_status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(newId(), userId, 'Groww', 'Primary F&O', 'unverified_generic', ts);
        db.prepare('INSERT INTO risk_settings (user_id, updated_at) VALUES (?, ?)').run(userId, ts);
      });

      const { rawToken } = createSession(db, userId);
      setSessionCookie(res, rawToken);
      res.status(201).json({
        user: { id: userId, email, displayName: data.displayName.trim(), role: 'user' },
        token: rawToken,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', (req, res, next) => {
    try {
      const ip = req.ip || 'local';
      if (!checkRateLimit(`login:${ip}`, 30)) {
        throw new AppError('Too many login attempts. Please wait a minute.', 429, 'RATE_LIMITED');
      }
      const data = loginSchema.parse(req.body);
      const email = data.email.toLowerCase().trim();
      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
        | { id: string; email: string; password_hash: string; display_name: string; role: string }
        | undefined;
      if (!user || !verifyPassword(data.password, user.password_hash)) {
        throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
      }
      const { rawToken } = createSession(db, user.id);
      setSessionCookie(res, rawToken);
      res.json({
        user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role },
        token: rawToken,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (req, res) => {
    const cookieToken = req.cookies?.[config.sessionCookieName] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const raw = bearer || cookieToken;
    if (raw) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(raw));
    }
    res.clearCookie(config.sessionCookieName, { path: '/' });
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(req.user!.id) as Record<string, any> | undefined;
    const lastImport = db
      .prepare("SELECT committed_at, broker_name, report_type, is_synthetic FROM import_batches WHERE user_id = ? AND status = 'committed' ORDER BY committed_at DESC LIMIT 1")
      .get(req.user!.id) as Record<string, any> | undefined;
    res.json({
      user: req.user,
      settings: settings || null,
      lastImport: lastImport || null,
    });
  });

  router.post('/change-password', requireAuth, (req, res, next) => {
    try {
      const data = changePasswordSchema.parse(req.body);
      const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
      if (!verifyPassword(data.currentPassword, user.password_hash)) {
        throw new AppError('Current password is incorrect.', 400, 'WRONG_PASSWORD');
      }
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
        hashPassword(data.newPassword),
        nowIso(),
        req.user!.id
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/load-synthetic-demo', requireAuth, (req, res, next) => {
    try {
      const result = loadSyntheticDemoData(db, req.user!.id);
      res.json({
        ok: true,
        ...result,
        notice: 'Loaded clearly labeled synthetic demo data. Delete it anytime from Import Reports.',
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

