import type { Request, Response, NextFunction } from 'express';
import { config } from '../core/config.js';
import { sha256 } from '../core/security.js';
import { AppError } from '../core/errors.js';
import type { DB } from '../db/database.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionTokenHash?: string;
    }
  }
}

export function createAuthMiddleware(db: DB) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const cookieToken = req.cookies?.[config.sessionCookieName] as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    const rawToken = bearerToken || cookieToken;
    if (!rawToken) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }

    const tokenHash = sha256(rawToken);
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.display_name, u.role, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | { id: string; email: string; display_name: string; role: string; expires_at: string }
      | undefined;

    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
      return next(new AppError('Session expired. Please sign in again.', 401, 'SESSION_EXPIRED'));
    }

    req.user = {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
    };
    req.sessionTokenHash = tokenHash;
    return next();
  };
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      details: err.details,
    });
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: 'Uploaded file exceeds the maximum allowed size.',
      code: 'FILE_TOO_LARGE',
    });
  }
  if (err?.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.issues,
    });
  }
  console.error('[TradeLedger Error]', err);
  return res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
  });
}

