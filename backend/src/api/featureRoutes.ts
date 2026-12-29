import { Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db/database.js';
import { nowIso, withTransaction } from '../db/database.js';
import { newId } from '../core/security.js';
import { toFixed2 } from '../core/decimal.js';
import { resolveDatePreset } from '../core/dates.js';
import { AppError } from '../core/errors.js';
import { createAuthMiddleware } from './middleware.js';
import { evaluateRiskBreaches } from '../calculations/metrics.js';
import { recalculateUserLedger } from '../calculations/ledgerEngine.js';
import { answerAnalystQuestion } from '../analytics/analyst.js';
import { buildCsv, buildXlsxBuffer, exportUserBackupJson, restoreUserBackupJson } from '../services/exportService.js';

export function createFeatureRouter(db: DB) {
  const router = Router();
  router.use(createAuthMiddleware(db));

  // ---------- JOURNAL ----------
  router.get('/journal', (req, res) => {
    const search = String(req.query.search || '').trim();
    const date = String(req.query.date || '').trim();
    const conds = ['user_id = ?'];
    const params: any[] = [req.user!.id];
    if (date) { conds.push('trade_date = ?'); params.push(date); }
    if (search) {
      conds.push('(title LIKE ? OR strategy LIKE ? OR notes LIKE ? OR mistakes LIKE ? OR tags_json LIKE ?)');
      const s = `%${search}%`;
      params.push(s, s, s, s, s);
    }
    const rows = db
      .prepare(`SELECT * FROM journal_entries WHERE ${conds.join(' AND ')} ORDER BY trade_date DESC, created_at DESC`)
      .all(...params) as Array<Record<string, any>>;
    res.json({
      entries: rows.map((r) => ({ ...r, tags: JSON.parse(r.tags_json || '[]') })),
    });
  });

  const journalSchema = z.object({
    tradeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    matchedTradeLotId: z.string().optional().nullable(),
    title: z.string().min(1).max(200),
    strategy: z.string().max(120).optional().nullable(),
    entryReason: z.string().max(1000).optional().nullable(),
    exitReason: z.string().max(1000).optional().nullable(),
    mistakes: z.string().max(1000).optional().nullable(),
    emotion: z.string().max(80).optional().nullable(),
    lessons: z.string().max(1000).optional().nullable(),
    notes: z.string().max(3000).optional().nullable(),
    tags: z.array(z.string().max(40)).max(15).optional(),
  });

  router.post('/journal', (req, res, next) => {
    try {
      const data = journalSchema.parse(req.body);
      const id = newId();
      const ts = nowIso();
      db.prepare(
        `INSERT INTO journal_entries (
           id, user_id, trade_date, matched_trade_lot_id, title, strategy,
           entry_reason, exit_reason, mistakes, emotion, lessons, notes, tags_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id, req.user!.id, data.tradeDate, data.matchedTradeLotId || null, data.title,
        data.strategy || null, data.entryReason || null, data.exitReason || null,
        data.mistakes || null, data.emotion || null, data.lessons || null, data.notes || null,
        JSON.stringify(data.tags || []), ts, ts
      );
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.put('/journal/:id', (req, res, next) => {
    try {
      const data = journalSchema.parse(req.body);
      const out = db
        .prepare(
          `UPDATE journal_entries SET
             trade_date = ?, matched_trade_lot_id = ?, title = ?, strategy = ?,
             entry_reason = ?, exit_reason = ?, mistakes = ?, emotion = ?, lessons = ?,
             notes = ?, tags_json = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(
          data.tradeDate, data.matchedTradeLotId || null, data.title, data.strategy || null,
          data.entryReason || null, data.exitReason || null, data.mistakes || null,
          data.emotion || null, data.lessons || null, data.notes || null,
          JSON.stringify(data.tags || []), nowIso(), req.params.id, req.user!.id
        );
      if (out.changes === 0) throw new AppError('Journal entry not found', 404, 'NOT_FOUND');
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/journal/:id', (req, res, next) => {
    try {
      const out = db.prepare('DELETE FROM journal_entries WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
      if (out.changes === 0) throw new AppError('Journal entry not found', 404, 'NOT_FOUND');
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------- RISK MANAGEMENT ----------
  router.get('/risk', (req, res) => {
    const userId = req.user!.id;
    const limits = (db.prepare('SELECT * FROM risk_settings WHERE user_id = ?').get(userId) || {}) as Record<string, any>;
    const dailies = db.prepare('SELECT * FROM daily_performance WHERE user_id = ? ORDER BY trade_date DESC').all(userId) as Array<any>;
    const breaches = evaluateRiskBreaches(dailies, limits);
    res.json({ limits, breaches });
  });

  const riskSchema = z.object({
    maxDailyLoss: z.number().nonnegative().nullable().optional(),
    maxWeeklyLoss: z.number().nonnegative().nullable().optional(),
    maxMonthlyLoss: z.number().nonnegative().nullable().optional(),
    maxTradesPerDay: z.number().int().positive().nullable().optional(),
    maxCapitalAllocation: z.number().nonnegative().nullable().optional(),
    monthlyProfitTarget: z.number().nonnegative().nullable().optional(),
  });

  router.put('/risk', (req, res, next) => {
    try {
      const d = riskSchema.parse(req.body);
      const ts = nowIso();
      db.prepare(
        `INSERT INTO risk_settings (
           user_id, max_daily_loss, max_weekly_loss, max_monthly_loss,
           max_trades_per_day, max_capital_allocation, monthly_profit_target, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           max_daily_loss = excluded.max_daily_loss,
           max_weekly_loss = excluded.max_weekly_loss,
           max_monthly_loss = excluded.max_monthly_loss,
           max_trades_per_day = excluded.max_trades_per_day,
           max_capital_allocation = excluded.max_capital_allocation,
           monthly_profit_target = excluded.monthly_profit_target,
           updated_at = excluded.updated_at`
      ).run(
        req.user!.id,
        d.maxDailyLoss != null ? toFixed2(d.maxDailyLoss) : null,
        d.maxWeeklyLoss != null ? toFixed2(d.maxWeeklyLoss) : null,
        d.maxMonthlyLoss != null ? toFixed2(d.maxMonthlyLoss) : null,
        d.maxTradesPerDay ?? null,
        d.maxCapitalAllocation != null ? toFixed2(d.maxCapitalAllocation) : null,
        d.monthlyProfitTarget != null ? toFixed2(d.monthlyProfitTarget) : null,
        ts
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------- LOCAL DETERMINISTIC AI ANALYST ----------
  router.post('/analyst/ask', (req, res, next) => {
    try {
      const { question } = z.object({ question: z.string().min(2).max(500) }).parse(req.body);
      const answer = answerAnalystQuestion(db, req.user!.id, question);
      res.json(answer);
    } catch (err) {
      next(err);
    }
  });

  // ---------- REPORTS & EXPORTS ----------
  router.get('/exports/:type', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const type = req.params.type;
      const format = String(req.query.format || 'csv').toLowerCase();
      const range = resolveDatePreset(req.query.preset as string, req.query.startDate as string, req.query.endDate as string);

      let headers: string[] = [];
      let rows: Array<Record<string, unknown>> = [];
      let title = `tradeledger_${type}`;

      if (type === 'trades') {
        headers = ['exit_date', 'entry_date', 'trading_symbol', 'instrument', 'option_type', 'direction', 'quantity', 'entry_price', 'exit_price', 'gross_pnl', 'allocated_charges', 'net_pnl', 'charge_accuracy', 'outcome'];
        const conds = ['l.user_id = ?'];
        const params: any[] = [userId];
        if (range.startDate) { conds.push('l.exit_date >= ?'); params.push(range.startDate); }
        if (range.endDate) { conds.push('l.exit_date <= ?'); params.push(range.endDate); }
        rows = db
          .prepare(
            `SELECT l.exit_date, l.entry_date, c.trading_symbol, i.symbol AS instrument, c.option_type,
                    l.direction, l.quantity, l.entry_price, l.exit_price, l.gross_pnl,
                    l.allocated_charges, l.net_pnl, l.charge_accuracy, l.outcome
             FROM matched_trade_lots l
             JOIN contracts c ON c.id = l.contract_id
             JOIN instruments i ON i.id = c.instrument_id
             WHERE ${conds.join(' AND ')} ORDER BY l.exit_at DESC`
          )
          .all(...params) as any;
      } else if (type === 'daily_pnl' || type === 'monthly_pnl' || type === 'financial_year') {
        headers = ['trade_date', 'buy_executions', 'sell_executions', 'completed_trades', 'winning_trades', 'losing_trades', 'gross_win', 'gross_loss', 'gross_pnl', 'brokerage', 'taxes', 'other_charges', 'total_charges', 'net_pnl', 'charge_accuracy'];
        const conds = ['user_id = ?'];
        const params: any[] = [userId];
        if (range.startDate) { conds.push('trade_date >= ?'); params.push(range.startDate); }
        if (range.endDate) { conds.push('trade_date <= ?'); params.push(range.endDate); }
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM daily_performance WHERE ${conds.join(' AND ')} ORDER BY trade_date ASC`).all(...params) as any;
      } else if (type === 'charges') {
        headers = ['charge_date', 'category', 'amount', 'source_type', 'scope', 'description'];
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM charges WHERE user_id = ? ORDER BY charge_date DESC`).all(userId) as any;
      } else if (type === 'capital') {
        headers = ['tx_date', 'tx_type', 'amount', 'direction', 'description', 'reference_id'];
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM capital_transactions WHERE user_id = ? ORDER BY tx_date ASC`).all(userId) as any;
      } else if (type === 'journal') {
        headers = ['trade_date', 'title', 'strategy', 'emotion', 'entry_reason', 'exit_reason', 'mistakes', 'lessons', 'notes'];
        rows = db.prepare(`SELECT ${headers.join(', ')} FROM journal_entries WHERE user_id = ? ORDER BY trade_date DESC`).all(userId) as any;
      } else {
        throw new AppError(`Unknown export type: ${type}`, 400, 'BAD_EXPORT');
      }

      if (format === 'xlsx') {
        const buf = await buildXlsxBuffer(type, headers, rows, [
          'TradeLedger Personal Tracking Report — NOT an official broker statement or certified tax document.',
          `Range: ${range.startDate || 'All'} to ${range.endDate || 'All'} | Timezone: Asia/Kolkata | Matching: FIFO`,
        ]);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${title}.xlsx"`);
        return res.send(buf);
      }

      const csv = buildCsv(headers, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${title}.csv"`);
      return res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  // ---------- SETTINGS & BACKUP ----------
  router.get('/settings', (req, res) => {
    const userId = req.user!.id;
    const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId);
    const mappings = db.prepare('SELECT * FROM column_mappings WHERE user_id = ? ORDER BY updated_at DESC').all(userId);
    const user = db.prepare('SELECT id, email, display_name, role, created_at FROM users WHERE id = ?').get(userId);
    res.json({ user, settings, columnMappings: mappings });
  });

  const settingsSchema = z.object({
    displayName: z.string().min(1).max(100).optional(),
    currency: z.string().max(10).optional(),
    timezone: z.string().max(60).optional(),
    theme: z.enum(['light', 'dark']).optional(),
    initialCapital: z.number().nonnegative().optional(),
    winRateBasis: z.enum(['NET', 'GROSS']).optional(),
    breakevenThreshold: z.number().nonnegative().optional(),
  });

  router.put('/settings', (req, res, next) => {
    try {
      const d = settingsSchema.parse(req.body);
      const userId = req.user!.id;
      const ts = nowIso();
      if (d.displayName) {
        db.prepare('UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?').run(d.displayName.trim(), ts, userId);
      }
      db.prepare(
        `UPDATE user_settings SET
           currency = COALESCE(?, currency),
           timezone = COALESCE(?, timezone),
           theme = COALESCE(?, theme),
           initial_capital = COALESCE(?, initial_capital),
           win_rate_basis = COALESCE(?, win_rate_basis),
           breakeven_threshold = COALESCE(?, breakeven_threshold),
           updated_at = ?
         WHERE user_id = ?`
      ).run(
        d.currency || null,
        d.timezone || null,
        d.theme || null,
        d.initialCapital != null ? toFixed2(d.initialCapital) : null,
        d.winRateBasis || null,
        d.breakevenThreshold != null ? toFixed2(d.breakevenThreshold) : null,
        ts,
        userId
      );
      recalculateUserLedger(db, userId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/settings/backup', (req, res) => {
    const payload = exportUserBackupJson(db, req.user!.id);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="tradeledger_backup.json"');
    res.send(JSON.stringify(payload, null, 2));
  });

  router.post('/settings/restore', (req, res, next) => {
    try {
      restoreUserBackupJson(db, req.user!.id, req.body);
      res.json({ ok: true });
    } catch (err: any) {
      next(new AppError(err?.message || 'Restore failed', 400, 'RESTORE_FAILED'));
    }
  });

  router.post('/settings/delete-all', (req, res, next) => {
    try {
      const { confirmText } = z.object({ confirmText: z.string() }).parse(req.body);
      if (confirmText !== 'DELETE') {
        throw new AppError('Please type DELETE to confirm wiping all personal trading data.', 400, 'CONFIRM_REQUIRED');
      }
      const userId = req.user!.id;
      withTransaction(db, () => {
        const tables = [
          'charge_allocations', 'matched_trade_lots', 'positions', 'daily_performance',
          'account_snapshots', 'reconciliation_records', 'journal_attachments', 'journal_entries',
          'market_price_snapshots', 'capital_transactions', 'charges', 'trade_executions',
          'orders', 'source_records', 'source_files', 'import_batches', 'contracts',
          'instruments', 'column_mappings',
        ];
        for (const t of tables) {
          db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(userId);
        }
        db.prepare("UPDATE user_settings SET initial_capital = '0.00', has_synthetic_data = 0, updated_at = ? WHERE user_id = ?").run(
          nowIso(),
          userId
        );
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/settings/mappings/:id', (req, res) => {
    db.prepare('DELETE FROM column_mappings WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  return router;
}

