import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import type { DB } from '../db/database.js';
import { nowIso } from '../db/database.js';
import { config } from '../core/config.js';
import { newId, sha256 } from '../core/security.js';
import { D, ZERO, toFixed2, toFixed4, toNum } from '../core/decimal.js';
import { extractIstHour, getDayOfWeekName, resolveDatePreset, todayIst } from '../core/dates.js';
import { AppError } from '../core/errors.js';
import { createAuthMiddleware } from './middleware.js';
import { computePerformanceSummary } from '../calculations/metrics.js';
import { recalculateUserLedger } from '../calculations/ledgerEngine.js';
import {
  commitImportBatch,
  createImportPreview,
  deleteImportBatch,
} from '../services/importService.js';
import type { ReportType } from '../broker_adapters/adapter.js';

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(config.uploadDir, { recursive: true });
    cb(null, config.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
    cb(null, `${newId()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: config.maxUploadBytes },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.csv', '.xlsx', '.xls', '.pdf', '.txt'].includes(ext)) cb(null, true);
    else cb(new AppError(`File type "${ext}" is not supported.`, 415, 'UNSUPPORTED_FILE'));
  },
});

export function createDataRouter(db: DB) {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);
  router.use(requireAuth);

  // ---------- DASHBOARD ----------
  router.get('/dashboard', (req, res) => {
    const userId = req.user!.id;
    const { preset, startDate: qStart, endDate: qEnd } = req.query as Record<string, string | undefined>;
    const range = resolveDatePreset(preset, qStart, qEnd);

    const lotConditions = ['l.user_id = ?'];
    const lotParams: any[] = [userId];
    const dayConditions = ['user_id = ?'];
    const dayParams: any[] = [userId];
    const snapConditions = ['user_id = ?'];
    const snapParams: any[] = [userId];

    if (range.startDate) {
      lotConditions.push('l.exit_date >= ?');
      lotParams.push(range.startDate);
      dayConditions.push('trade_date >= ?');
      dayParams.push(range.startDate);
      snapConditions.push('snapshot_date >= ?');
      snapParams.push(range.startDate);
    }
    if (range.endDate) {
      lotConditions.push('l.exit_date <= ?');
      lotParams.push(range.endDate);
      dayConditions.push('trade_date <= ?');
      dayParams.push(range.endDate);
      snapConditions.push('snapshot_date <= ?');
      snapParams.push(range.endDate);
    }

    const lots = db
      .prepare(
        `SELECT l.*, c.trading_symbol, c.option_type, i.symbol AS instrument
         FROM matched_trade_lots l
         JOIN contracts c ON c.id = l.contract_id
         JOIN instruments i ON i.id = c.instrument_id
         WHERE ${lotConditions.join(' AND ')}
         ORDER BY l.exit_at DESC`
      )
      .all(...lotParams) as Array<Record<string, any>>;

    const dailies = db
      .prepare(`SELECT * FROM daily_performance WHERE ${dayConditions.join(' AND ')} ORDER BY trade_date ASC`)
      .all(...dayParams) as Array<Record<string, any>>;

    const snapshots = db
      .prepare(`SELECT * FROM account_snapshots WHERE ${snapConditions.join(' AND ')} ORDER BY snapshot_date ASC`)
      .all(...snapParams) as Array<Record<string, any>>;

    const settings = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as Record<string, any> | undefined;

    // Capital totals (always lifetime for equity context)
    const capRows = db
      .prepare('SELECT tx_type, amount, direction FROM capital_transactions WHERE user_id = ?')
      .all(userId) as Array<{ tx_type: string; amount: string; direction: string }>;
    let initialCap = ZERO;
    let totalDeposits = ZERO;
    let totalWithdrawals = ZERO;
    let adjustments = ZERO;
    for (const c of capRows) {
      const amt = D(c.amount);
      if (c.tx_type === 'initial') initialCap = initialCap.plus(amt);
      else if (c.tx_type === 'deposit') totalDeposits = totalDeposits.plus(amt);
      else if (c.tx_type === 'withdrawal') totalWithdrawals = totalWithdrawals.plus(amt);
      else if (c.tx_type === 'adjustment') adjustments = adjustments.plus(c.direction === 'OUT' ? amt.negated() : amt);
    }
    if (initialCap.eq(0) && settings?.initial_capital) {
      initialCap = D(settings.initial_capital);
    }
    const netInvestedCapital = initialCap.plus(totalDeposits).minus(totalWithdrawals);

    // Open positions unrealised P&L (only when manual price exists)
    const openPositions = db.prepare('SELECT unrealised_pnl FROM positions WHERE user_id = ?').all(userId) as Array<{ unrealised_pnl: string | null }>;
    const pricedPositions = openPositions.filter((p) => p.unrealised_pnl !== null);
    const unrealisedPnl = pricedPositions.length > 0
      ? toNum(pricedPositions.reduce((acc, p) => acc.plus(D(p.unrealised_pnl)), ZERO))
      : null;

    const perf = computePerformanceSummary(lots as any, dailies as any, netInvestedCapital);
    const lifetimeNetPnl = (
      db.prepare('SELECT net_pnl FROM daily_performance WHERE user_id = ?').all(userId) as Array<{ net_pnl: string }>
    ).reduce((acc, r) => acc.plus(D(r.net_pnl)), ZERO);

    const estimatedEquity = netInvestedCapital
      .plus(lifetimeNetPnl)
      .plus(adjustments)
      .plus(unrealisedPnl !== null ? D(unrealisedPnl) : ZERO);

    // Charts
    let runningCum = ZERO;
    const cumulativeSeries = dailies.map((d) => {
      runningCum = runningCum.plus(D(d.net_pnl));
      return {
        date: d.trade_date,
        dailyNetPnl: toNum(d.net_pnl) ?? 0,
        dailyGrossPnl: toNum(d.gross_pnl) ?? 0,
        charges: toNum(d.total_charges) ?? 0,
        cumulativeNetPnl: toNum(runningCum) ?? 0,
      };
    });

    const monthlyMap = new Map<string, { gross: typeof ZERO; charges: typeof ZERO; net: typeof ZERO; trades: number }>();
    for (const d of dailies) {
      const m = String(d.trade_date).slice(0, 7);
      const cur = monthlyMap.get(m) || { gross: ZERO, charges: ZERO, net: ZERO, trades: 0 };
      cur.gross = cur.gross.plus(D(d.gross_pnl));
      cur.charges = cur.charges.plus(D(d.total_charges));
      cur.net = cur.net.plus(D(d.net_pnl));
      cur.trades += Number(d.completed_trades || 0);
      monthlyMap.set(m, cur);
    }
    const monthlySeries = Array.from(monthlyMap.entries()).map(([month, v]) => ({
      month,
      grossPnl: toNum(v.gross) ?? 0,
      charges: toNum(v.charges) ?? 0,
      netPnl: toNum(v.net) ?? 0,
      trades: v.trades,
    }));

    const equitySeries = snapshots.map((s) => ({
      date: s.snapshot_date,
      equity: toNum(s.closing_equity) ?? 0,
      drawdown: toNum(s.drawdown_amount) ?? 0,
      drawdownPct: toNum(s.drawdown_pct) ?? 0,
    }));

    // Instrument breakdown
    const instMap = new Map<string, { net: typeof ZERO; gross: typeof ZERO; trades: number; wins: number }>();
    for (const l of lots) {
      const cur = instMap.get(l.instrument) || { net: ZERO, gross: ZERO, trades: 0, wins: 0 };
      cur.net = cur.net.plus(D(l.net_pnl));
      cur.gross = cur.gross.plus(D(l.gross_pnl));
      cur.trades += 1;
      if (l.outcome === 'WIN') cur.wins += 1;
      instMap.set(l.instrument, cur);
    }
    const instrumentSeries = Array.from(instMap.entries())
      .map(([instrument, v]) => ({
        instrument,
        netPnl: toNum(v.net) ?? 0,
        grossPnl: toNum(v.gross) ?? 0,
        trades: v.trades,
        winRate: v.trades > 0 ? Number(((v.wins / v.trades) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.netPnl - a.netPnl);

    // Charges breakdown by exact category
    const chConds = ['user_id = ?'];
    const chParams: any[] = [userId];
    if (range.startDate) { chConds.push('charge_date >= ?'); chParams.push(range.startDate); }
    if (range.endDate) { chConds.push('charge_date <= ?'); chParams.push(range.endDate); }
    const chargeCatRows = db
      .prepare(`SELECT category, amount, source_type FROM charges WHERE ${chConds.join(' AND ')}`)
      .all(...chParams) as Array<{ category: string; amount: string; source_type: string }>;
    const catTotals = new Map<string, typeof ZERO>();
    for (const r of chargeCatRows) {
      catTotals.set(r.category, (catTotals.get(r.category) || ZERO).plus(D(r.amount)));
    }
    const chargesBreakdown = Array.from(catTotals.entries())
      .map(([category, amount]) => ({ category, amount: toNum(amount) ?? 0 }))
      .sort((a, b) => b.amount - a.amount);

    const lastImport = db
      .prepare("SELECT committed_at, broker_name, report_type, is_synthetic FROM import_batches WHERE user_id = ? AND status = 'committed' ORDER BY committed_at DESC LIMIT 1")
      .get(userId);

    res.json({
      dateRange: range,
      hasData: dailies.length > 0 || capRows.length > 0,
      hasSyntheticData: settings?.has_synthetic_data === 1,
      openPositionsCount: openPositions.length,
      lastImport: lastImport || null,
      capital: {
        initialCapital: toNum(initialCap) ?? 0,
        totalDeposits: toNum(totalDeposits) ?? 0,
        totalWithdrawals: toNum(totalWithdrawals) ?? 0,
        netInvestedCapital: toNum(netInvestedCapital) ?? 0,
        estimatedAccountEquity: toNum(estimatedEquity) ?? 0,
        unrealisedPnl,
        returnPctFormula: '(Net Realised P&L in range / Net Invested Capital) × 100',
      },
      performance: perf,
      charts: {
        cumulativeSeries,
        equitySeries,
        monthlySeries,
        instrumentSeries,
        chargesBreakdown,
        winLossPie: [
          { name: 'Winning', value: perf.winningTrades },
          { name: 'Losing', value: perf.losingTrades },
          { name: 'Breakeven', value: perf.breakevenTrades },
        ],
      },
      recentActivity: lots.slice(0, 10),
    });
  });

  // ---------- IMPORTS ----------
  router.get('/imports/history', (req, res) => {
    const batches = db
      .prepare(
        `SELECT ib.*,
           (SELECT sf.original_name FROM source_files sf WHERE sf.import_batch_id = ib.id LIMIT 1) AS file_name,
           (SELECT sf.sha256_hash FROM source_files sf WHERE sf.import_batch_id = ib.id LIMIT 1) AS sha256_hash
         FROM import_batches ib
         WHERE ib.user_id = ?
         ORDER BY ib.created_at DESC`
      )
      .all(req.user!.id);
    res.json({ batches });
  });

  router.post('/imports/preview', upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) throw new AppError('No file uploaded.', 400, 'NO_FILE');
      const brokerName = typeof req.body?.brokerName === 'string' ? req.body.brokerName : 'Groww';
      const reportType = req.body?.reportType as ReportType | undefined;
      const preview = await createImportPreview(db, req.user!.id, req.file, {
        brokerName,
        reportType: reportType || undefined,
      });
      res.json(preview);
    } catch (err) {
      next(err);
    }
  });

  const commitSchema = z.object({
    reportType: z.enum(['trade_book', 'fno_pnl', 'contract_note', 'funds_statement', 'positions', 'charges_statement']),
    columnMapping: z.record(z.string()),
    saveMappingName: z.string().max(100).optional(),
  });

  router.post('/imports/:batchId/commit', async (req, res, next) => {
    try {
      const data = commitSchema.parse(req.body);
      const result = await commitImportBatch(db, req.user!.id, req.params.batchId, data);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/imports/:batchId', (req, res, next) => {
    try {
      deleteImportBatch(db, req.user!.id, req.params.batchId);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------- TRADES ----------
  router.get('/trades', (req, res) => {
    const userId = req.user!.id;
    const {
      preset, startDate: qStart, endDate: qEnd, search, instrument,
      outcome, optionType, direction, sortBy = 'exit_at', sortDir = 'desc',
      page = '1', limit = '25',
    } = req.query as Record<string, string | undefined>;
    const range = resolveDatePreset(preset, qStart, qEnd);

    const conds = ['l.user_id = ?'];
    const params: any[] = [userId];
    if (range.startDate) { conds.push('l.exit_date >= ?'); params.push(range.startDate); }
    if (range.endDate) { conds.push('l.exit_date <= ?'); params.push(range.endDate); }
    if (instrument && instrument !== 'ALL') { conds.push('i.symbol = ?'); params.push(instrument); }
    if (outcome && outcome !== 'ALL') { conds.push('l.outcome = ?'); params.push(outcome); }
    if (optionType && optionType !== 'ALL') { conds.push('c.option_type = ?'); params.push(optionType); }
    if (direction && direction !== 'ALL') { conds.push('l.direction = ?'); params.push(direction); }
    if (search?.trim()) {
      conds.push('(c.trading_symbol LIKE ? OR en.broker_order_id LIKE ? OR en.broker_trade_id LIKE ? OR ex.broker_trade_id LIKE ?)');
      const s = `%${search.trim()}%`;
      params.push(s, s, s, s);
    }

    const allowedSort: Record<string, string> = {
      exit_at: 'l.exit_at',
      exit_date: 'l.exit_date',
      entry_date: 'l.entry_date',
      gross_pnl: 'CAST(l.gross_pnl AS REAL)',
      net_pnl: 'CAST(l.net_pnl AS REAL)',
      quantity: 'CAST(l.quantity AS REAL)',
      trading_symbol: 'c.trading_symbol',
    };
    const orderCol = allowedSort[sortBy] || 'l.exit_at';
    const orderDir = sortDir === 'asc' ? 'ASC' : 'DESC';

    const pageNum = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(200, Math.max(5, Number(limit) || 25));
    const offset = (pageNum - 1) * pageSize;

    const total = (
      db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM matched_trade_lots l
           JOIN contracts c ON c.id = l.contract_id
           JOIN instruments i ON i.id = c.instrument_id
           JOIN trade_executions en ON en.id = l.entry_execution_id
           JOIN trade_executions ex ON ex.id = l.exit_execution_id
           WHERE ${conds.join(' AND ')}`
        )
        .get(...params) as { cnt: number }
    ).cnt;

    const rows = db
      .prepare(
        `SELECT l.*, c.trading_symbol, c.exchange, c.segment, c.expiry_date, c.strike_price, c.option_type,
                i.symbol AS instrument,
                en.broker_order_id AS entry_order_id, en.broker_trade_id AS entry_trade_id,
                en.source_record_id AS entry_source_record_id, en.import_batch_id AS entry_batch_id,
                ex.broker_order_id AS exit_order_id, ex.broker_trade_id AS exit_trade_id,
                ex.source_record_id AS exit_source_record_id
         FROM matched_trade_lots l
         JOIN contracts c ON c.id = l.contract_id
         JOIN instruments i ON i.id = c.instrument_id
         JOIN trade_executions en ON en.id = l.entry_execution_id
         JOIN trade_executions ex ON ex.id = l.exit_execution_id
         WHERE ${conds.join(' AND ')}
         ORDER BY ${orderCol} ${orderDir}
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset);

    const instruments = db
      .prepare('SELECT symbol FROM instruments WHERE user_id = ? ORDER BY symbol ASC')
      .all(userId) as Array<{ symbol: string }>;

    res.json({
      trades: rows,
      total,
      page: pageNum,
      limit: pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      instruments: instruments.map((i) => i.symbol),
    });
  });

  router.get('/trades/source-record/:id', (req, res, next) => {
    try {
      const rec = db
        .prepare(
          `SELECT sr.*, sf.original_name
           FROM source_records sr
           LEFT JOIN source_files sf ON sf.id = sr.source_file_id
           WHERE sr.id = ? AND sr.user_id = ?`
        )
        .get(req.params.id, req.user!.id) as Record<string, any> | undefined;
      if (!rec) throw new AppError('Source record not found', 404, 'NOT_FOUND');
      res.json({
        ...rec,
        raw: JSON.parse(rec.raw_json),
        normalized: rec.normalized_json ? JSON.parse(rec.normalized_json) : null,
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------- DAILY P&L & CALENDAR ----------
  router.get('/pnl/daily', (req, res) => {
    const userId = req.user!.id;
    const { preset, startDate: qStart, endDate: qEnd } = req.query as Record<string, string | undefined>;
    const range = resolveDatePreset(preset, qStart, qEnd);
    const conds = ['user_id = ?'];
    const params: any[] = [userId];
    if (range.startDate) { conds.push('trade_date >= ?'); params.push(range.startDate); }
    if (range.endDate) { conds.push('trade_date <= ?'); params.push(range.endDate); }
    const days = db
      .prepare(`SELECT * FROM daily_performance WHERE ${conds.join(' AND ')} ORDER BY trade_date DESC`)
      .all(...params);
    res.json({ days, dateRange: range });
  });

  router.get('/pnl/date/:date', (req, res) => {
    const userId = req.user!.id;
    const date = req.params.date;
    const summary = db
      .prepare('SELECT * FROM daily_performance WHERE user_id = ? AND trade_date = ?')
      .get(userId, date);
    const snapshot = db
      .prepare('SELECT * FROM account_snapshots WHERE user_id = ? AND snapshot_date = ?')
      .get(userId, date);
    const executions = db
      .prepare(
        `SELECT te.*, c.trading_symbol, c.option_type, i.symbol AS instrument
         FROM trade_executions te
         JOIN contracts c ON c.id = te.contract_id
         JOIN instruments i ON i.id = c.instrument_id
         WHERE te.user_id = ? AND te.trade_date = ?
         ORDER BY te.executed_at ASC`
      )
      .all(userId, date);
    const lots = db
      .prepare(
        `SELECT l.*, c.trading_symbol, c.option_type, i.symbol AS instrument
         FROM matched_trade_lots l
         JOIN contracts c ON c.id = l.contract_id
         JOIN instruments i ON i.id = c.instrument_id
         WHERE l.user_id = ? AND l.exit_date = ?
         ORDER BY l.exit_at ASC`
      )
      .all(userId, date);
    const charges = db
      .prepare('SELECT * FROM charges WHERE user_id = ? AND charge_date = ? ORDER BY category ASC')
      .all(userId, date);
    const journal = db
      .prepare('SELECT * FROM journal_entries WHERE user_id = ? AND trade_date = ? ORDER BY created_at DESC')
      .all(userId, date);

    res.json({
      date,
      summary: summary || null,
      snapshot: snapshot || null,
      executions,
      matchedLots: lots,
      charges,
      journal,
    });
  });

  router.get('/calendar', (req, res) => {
    const userId = req.user!.id;
    const monthParam = String(req.query.month || todayIst().slice(0, 7));
    const days = db
      .prepare('SELECT * FROM daily_performance WHERE user_id = ? AND trade_date LIKE ? ORDER BY trade_date ASC')
      .all(userId, `${monthParam}%`) as Array<Record<string, any>>;
    let netTotal = ZERO;
    let grossTotal = ZERO;
    let chargesTotal = ZERO;
    let winDays = 0;
    let lossDays = 0;
    let breakevenDays = 0;
    for (const d of days) {
      const np = D(d.net_pnl);
      netTotal = netTotal.plus(np);
      grossTotal = grossTotal.plus(D(d.gross_pnl));
      chargesTotal = chargesTotal.plus(D(d.total_charges));
      if (np.gt(0)) winDays += 1;
      else if (np.lt(0)) lossDays += 1;
      else if (d.completed_trades > 0) breakevenDays += 1;
    }
    res.json({
      month: monthParam,
      days,
      summary: {
        grossPnl: toNum(grossTotal) ?? 0,
        totalCharges: toNum(chargesTotal) ?? 0,
        netPnl: toNum(netTotal) ?? 0,
        winDays,
        lossDays,
        breakevenDays,
        activeDays: days.length,
      },
    });
  });

  // ---------- OPEN POSITIONS ----------
  router.get('/positions', (req, res) => {
    const rows = db
      .prepare(
        `SELECT p.*, c.trading_symbol, c.exchange, c.segment, c.expiry_date, c.strike_price, c.option_type, i.symbol AS instrument
         FROM positions p
         JOIN contracts c ON c.id = p.contract_id
         JOIN instruments i ON i.id = c.instrument_id
         WHERE p.user_id = ?
         ORDER BY p.opened_at DESC`
      )
      .all(req.user!.id);
    res.json({ positions: rows });
  });

  router.post('/positions/:contractId/price', (req, res, next) => {
    try {
      const schema = z.object({ price: z.number().nonnegative() });
      const { price } = schema.parse(req.body);
      const userId = req.user!.id;
      const contract = db.prepare('SELECT id FROM contracts WHERE id = ? AND user_id = ?').get(req.params.contractId, userId);
      if (!contract) throw new AppError('Contract not found', 404, 'NOT_FOUND');
      const ts = nowIso();
      db.prepare(
        'INSERT INTO market_price_snapshots (id, user_id, contract_id, price, recorded_at, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(newId(), userId, req.params.contractId, toFixed4(price), ts, 'manual', ts);
      recalculateUserLedger(db, userId);
      res.json({ ok: true, recordedAt: ts });
    } catch (err) {
      next(err);
    }
  });

  // ---------- CHARGES ----------
  router.get('/charges', (req, res) => {
    const userId = req.user!.id;
    const { preset, startDate: qStart, endDate: qEnd } = req.query as Record<string, string | undefined>;
    const range = resolveDatePreset(preset, qStart, qEnd);
    const conds = ['user_id = ?'];
    const params: any[] = [userId];
    if (range.startDate) { conds.push('charge_date >= ?'); params.push(range.startDate); }
    if (range.endDate) { conds.push('charge_date <= ?'); params.push(range.endDate); }

    const rows = db
      .prepare(`SELECT * FROM charges WHERE ${conds.join(' AND ')} ORDER BY charge_date DESC, category ASC`)
      .all(...params) as Array<Record<string, any>>;

    const byCat = new Map<string, typeof ZERO>();
    const byDate = new Map<string, typeof ZERO>();
    const byMonth = new Map<string, typeof ZERO>();
    let total = ZERO;
    let actualCount = 0;
    let estimatedCount = 0;

    for (const r of rows) {
      const a = D(r.amount);
      total = total.plus(a);
      byCat.set(r.category, (byCat.get(r.category) || ZERO).plus(a));
      byDate.set(r.charge_date, (byDate.get(r.charge_date) || ZERO).plus(a));
      const m = String(r.charge_date).slice(0, 7);
      byMonth.set(m, (byMonth.get(m) || ZERO).plus(a));
      if (r.source_type === 'actual') actualCount += 1;
      else if (r.source_type === 'estimated') estimatedCount += 1;
    }

    const dayConds = ['user_id = ?'];
    const dayParams: any[] = [userId];
    if (range.startDate) { dayConds.push('trade_date >= ?'); dayParams.push(range.startDate); }
    if (range.endDate) { dayConds.push('trade_date <= ?'); dayParams.push(range.endDate); }
    const dailies = db.prepare(`SELECT * FROM daily_performance WHERE ${dayConds.join(' AND ')} ORDER BY trade_date ASC`).all(...dayParams) as Array<Record<string, any>>;
    let grossWin = ZERO;
    let grossPnl = ZERO;
    let tradeCount = 0;
    for (const d of dailies) {
      grossWin = grossWin.plus(D(d.gross_win));
      grossPnl = grossPnl.plus(D(d.gross_pnl));
      tradeCount += Number(d.completed_trades || 0);
    }

    res.json({
      dateRange: range,
      totalCharges: toNum(total) ?? 0,
      avgChargePerTrade: tradeCount > 0 ? toNum(total.div(tradeCount)) : 0,
      chargesPctOfGrossProfit: grossWin.gt(0) ? toNum(total.div(grossWin).mul(100)) : null,
      grossPnl: toNum(grossPnl) ?? 0,
      netPnl: toNum(grossPnl.minus(total)) ?? 0,
      actualRecords: actualCount,
      estimatedRecords: estimatedCount,
      byCategory: Array.from(byCat.entries()).map(([category, amt]) => ({ category, amount: toNum(amt) ?? 0 })).sort((a, b) => b.amount - a.amount),
      byDate: Array.from(byDate.entries()).map(([date, amt]) => ({ date, amount: toNum(amt) ?? 0 })).sort((a, b) => a.date.localeCompare(b.date)),
      byMonth: Array.from(byMonth.entries()).map(([month, amt]) => ({ month, amount: toNum(amt) ?? 0 })).sort((a, b) => a.month.localeCompare(b.month)),
      dailyComparison: dailies.map((d) => ({ date: d.trade_date, grossPnl: toNum(d.gross_pnl) ?? 0, charges: toNum(d.total_charges) ?? 0, netPnl: toNum(d.net_pnl) ?? 0 })),
      records: rows.slice(0, 200),
    });
  });

  // ---------- CAPITAL MANAGEMENT ----------
  router.get('/capital', (req, res) => {
    const userId = req.user!.id;
    const txns = db
      .prepare('SELECT * FROM capital_transactions WHERE user_id = ? ORDER BY tx_date DESC, created_at DESC')
      .all(userId) as Array<Record<string, any>>;
    const snapshots = db
      .prepare('SELECT * FROM account_snapshots WHERE user_id = ? ORDER BY snapshot_date ASC')
      .all(userId) as Array<Record<string, any>>;

    let initial = ZERO;
    let deposits = ZERO;
    let withdrawals = ZERO;
    let adjustments = ZERO;
    let latestBrokerSnap: Record<string, any> | null = null;
    for (const c of txns) {
      const a = D(c.amount);
      if (c.tx_type === 'initial') initial = initial.plus(a);
      else if (c.tx_type === 'deposit') deposits = deposits.plus(a);
      else if (c.tx_type === 'withdrawal') withdrawals = withdrawals.plus(a);
      else if (c.tx_type === 'adjustment') adjustments = adjustments.plus(c.direction === 'OUT' ? a.negated() : a);
      else if (c.tx_type === 'broker_balance_snapshot' && !latestBrokerSnap) latestBrokerSnap = c;
    }

    const netInvested = initial.plus(deposits).minus(withdrawals);
    const lifetimeNetPnl = (
      db.prepare('SELECT net_pnl FROM daily_performance WHERE user_id = ?').all(userId) as Array<{ net_pnl: string }>
    ).reduce((acc, r) => acc.plus(D(r.net_pnl)), ZERO);
    const estimatedEquity = netInvested.plus(lifetimeNetPnl).plus(adjustments);

    res.json({
      summary: {
        initialCapital: toNum(initial) ?? 0,
        totalDeposits: toNum(deposits) ?? 0,
        totalWithdrawals: toNum(withdrawals) ?? 0,
        adjustments: toNum(adjustments) ?? 0,
        netInvestedCapital: toNum(netInvested) ?? 0,
        lifetimeNetPnl: toNum(lifetimeNetPnl) ?? 0,
        estimatedAccountEquity: toNum(estimatedEquity) ?? 0,
        brokerReportedBalance: latestBrokerSnap ? toNum(latestBrokerSnap.amount) : null,
        availableCash: latestBrokerSnap?.available_cash ? toNum(latestBrokerSnap.available_cash) : null,
        usedMargin: latestBrokerSnap?.used_margin ? toNum(latestBrokerSnap.used_margin) : null,
      },
      transactions: txns,
      equityCurve: snapshots,
    });
  });

  const capSchema = z.object({
    txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    txType: z.enum(['initial', 'deposit', 'withdrawal', 'adjustment', 'broker_balance_snapshot']),
    amount: z.number().positive(),
    direction: z.enum(['IN', 'OUT', 'NEUTRAL']).optional(),
    description: z.string().max(300).optional(),
    referenceId: z.string().max(100).optional(),
  });

  router.post('/capital', (req, res, next) => {
    try {
      const data = capSchema.parse(req.body);
      const userId = req.user!.id;
      const dir = data.direction || (data.txType === 'withdrawal' ? 'OUT' : data.txType === 'broker_balance_snapshot' ? 'NEUTRAL' : 'IN');
      const id = newId();
      const ts = nowIso();
      const fp = sha256(`MANUAL-CAP|${id}`);
      db.prepare(
        `INSERT INTO capital_transactions (
           id, user_id, tx_date, tx_type, amount, direction, description, reference_id, fingerprint, is_synthetic, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(id, userId, data.txDate, data.txType, toFixed2(data.amount), dir, data.description || null, data.referenceId || null, fp, ts);
      recalculateUserLedger(db, userId);
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/capital/:id', (req, res, next) => {
    try {
      const resDel = db.prepare('DELETE FROM capital_transactions WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
      if (resDel.changes === 0) throw new AppError('Capital entry not found', 404, 'NOT_FOUND');
      recalculateUserLedger(db, req.user!.id);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ---------- ADVANCED ANALYTICS ----------
  router.get('/analytics', (req, res) => {
    const userId = req.user!.id;
    const { preset, startDate: qStart, endDate: qEnd } = req.query as Record<string, string | undefined>;
    const range = resolveDatePreset(preset, qStart, qEnd);

    const lotConds = ['l.user_id = ?'];
    const lotParams: any[] = [userId];
    const dayConds = ['user_id = ?'];
    const dayParams: any[] = [userId];
    if (range.startDate) { lotConds.push('l.exit_date >= ?'); lotParams.push(range.startDate); dayConds.push('trade_date >= ?'); dayParams.push(range.startDate); }
    if (range.endDate) { lotConds.push('l.exit_date <= ?'); lotParams.push(range.endDate); dayConds.push('trade_date <= ?'); dayParams.push(range.endDate); }

    const lots = db
      .prepare(
        `SELECT l.*, c.option_type, i.symbol AS instrument
         FROM matched_trade_lots l
         JOIN contracts c ON c.id = l.contract_id
         JOIN instruments i ON i.id = c.instrument_id
         WHERE ${lotConds.join(' AND ')}`
      )
      .all(...lotParams) as Array<Record<string, any>>;

    const dailies = db
      .prepare(`SELECT * FROM daily_performance WHERE ${dayConds.join(' AND ')} ORDER BY trade_date ASC`)
      .all(...dayParams) as Array<Record<string, any>>;

    const groupStats = (keyFn: (l: Record<string, any>) => string) => {
      const m = new Map<string, { gross: typeof ZERO; net: typeof ZERO; charges: typeof ZERO; count: number; wins: number }>();
      for (const l of lots) {
        const k = keyFn(l);
        const cur = m.get(k) || { gross: ZERO, net: ZERO, charges: ZERO, count: 0, wins: 0 };
        cur.gross = cur.gross.plus(D(l.gross_pnl));
        cur.net = cur.net.plus(D(l.net_pnl));
        cur.charges = cur.charges.plus(D(l.allocated_charges));
        cur.count += 1;
        if (l.outcome === 'WIN') cur.wins += 1;
        m.set(k, cur);
      }
      return Array.from(m.entries()).map(([label, v]) => ({
        label,
        grossPnl: toNum(v.gross) ?? 0,
        netPnl: toNum(v.net) ?? 0,
        charges: toNum(v.charges) ?? 0,
        trades: v.count,
        winRate: v.count > 0 ? Number(((v.wins / v.count) * 100).toFixed(1)) : 0,
      }));
    };

    const byHourMap = new Map<string, { net: typeof ZERO; count: number }>();
    for (const l of lots) {
      const hr = extractIstHour(l.entry_at);
      if (hr === null) continue;
      const label = `${String(hr).padStart(2, '0')}:00`;
      const cur = byHourMap.get(label) || { net: ZERO, count: 0 };
      cur.net = cur.net.plus(D(l.net_pnl));
      cur.count += 1;
      byHourMap.set(label, cur);
    }

    const byDowMap = new Map<string, { net: typeof ZERO; days: number; trades: number }>();
    for (const d of dailies) {
      const dow = getDayOfWeekName(d.trade_date);
      const cur = byDowMap.get(dow) || { net: ZERO, days: 0, trades: 0 };
      cur.net = cur.net.plus(D(d.net_pnl));
      cur.days += 1;
      cur.trades += Number(d.completed_trades || 0);
      byDowMap.set(dow, cur);
    }

    const frequencyScatter = dailies.map((d) => ({
      date: d.trade_date,
      trades: Number(d.completed_trades || 0),
      netPnl: toNum(d.net_pnl) ?? 0,
      charges: toNum(d.total_charges) ?? 0,
    }));

    const reconciliations = db
      .prepare('SELECT * FROM reconciliation_records WHERE user_id = ? ORDER BY recon_date DESC LIMIT 50')
      .all(userId);

    res.json({
      sufficientData: lots.length >= 10,
      totalLots: lots.length,
      summary: computePerformanceSummary(lots as any, dailies as any, ZERO),
      byInstrument: groupStats((l) => l.instrument),
      byOptionType: groupStats((l) => l.option_type),
      bySegmentType: groupStats((l) => (l.option_type === 'FUT' ? 'Futures' : 'Options')),
      byDirection: groupStats((l) => l.direction),
      byHour: Array.from(byHourMap.entries()).map(([hour, v]) => ({ hour, netPnl: toNum(v.net) ?? 0, trades: v.count })).sort((a, b) => a.hour.localeCompare(b.hour)),
      byDayOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((day) => {
        const v = byDowMap.get(day);
        return { day, netPnl: v ? toNum(v.net) ?? 0 : 0, days: v?.days || 0, trades: v?.trades || 0 };
      }),
      frequencyScatter,
      reconciliations,
    });
  });

  return router;
}
