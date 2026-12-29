import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './core/config.js';
import type { DB } from './db/database.js';
import { createAuthRouter } from './api/authRoutes.js';
import { createDataRouter } from './api/dataRoutes.js';
import { createFeatureRouter } from './api/featureRoutes.js';
import { errorHandler } from './api/middleware.js';

export function createApp(db: DB) {
  const app = express();

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const allowedOrigins = config.corsOrigin.split(',').map((s) => s.trim());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          allowedOrigins.includes(origin) ||
          origin.startsWith('http://localhost') ||
          origin.startsWith('https://localhost') ||
          origin.startsWith('capacitor://') ||
          origin.startsWith('http://10.0.2.2') ||
          /^http:\/\/192\.168\.\d+\.\d+(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin not allowed by CORS: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      app: 'TradeLedger',
      timezone: config.timezone,
      currency: config.defaultCurrency,
      growwAdapterStatus: 'unverified_awaiting_real_samples',
    });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createDataRouter(db));
  app.use('/api', createFeatureRouter(db));

  app.use(errorHandler);
  return app;
}

