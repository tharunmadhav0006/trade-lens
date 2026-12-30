import { loadLocalDb, pendingPreviewFiles, saveLocalDb } from './store';
import {
  D, ZERO, generateToken, hashPasswordLocal, newId, normalizeDateString, normalizeTimestamp,
  nowIso, parseFinancialNumber, resolveDatePreset, sha256Hex, toFixed2, toFixed4, toNum, todayIst, verifyPasswordLocal,
} from './math';
import {
  detectReportTypeFromHeaders, getRequiredFields, parseGenericFromMatrix, readMatrixFromBuffer,
  suggestMapping, tryParseGrowwPairedFromMatrix,
} from './growwParser';
import { answerLocalAnalyst, computeLocalSummary, evaluateRiskLocal, parseSymbolLocal, recalculateLocalLedger } from './engine';
import type { LocalDatabase } from './types';

class LocalApiError extends Error {
  status: number;
  constructor(msg: string, status = 400) { super(msg); this.status = status; }
}

function getOrCreateContract(db: LocalDatabase, userId: string, tradingSymbol: string, segment?: string, optionType?: string) {
  const info = parseSymbolLocal(tradingSymbol, { segment, optionType });
  const existing = db.contracts.find((c) => c.user_id === userId && c.contract_key === info.contractKey);
  if (existing) return existing.id;
  const id = newId();
  db.contracts.push({
    id,
    user_id: userId,
    instrument: info.instrument,
    trading_symbol: info.tradingSymbol,
    exchange: info.exchange,
    segment: info.segment,
    expiry_date: info.expiryDate,
    strike_price: info.strikePrice,
    option_type: info.optionType,
    contract_key: info.contractKey,
  });
  return id;
}

async function getAuthUser(db: LocalDatabase, token: string | null) {
  if (!token) throw new LocalApiError('Authentication required.', 401);
  const hash = await sha256Hex(token);
  const sess = db.sessions.find((s) => s.tokenHash === hash);
  if (!sess || new Date(sess.expiresAt).getTime() < Date.now()) {
    throw new LocalApiError('Session expired. Please sign in again.', 401);
  }
  const user = db.users.find((u) => u.id === sess.userId);
  if (!user) throw new LocalApiError('Account not found.', 401);
  return { user, tokenHash: hash };
}

function parsePathAndQuery(rawPath: string) {
  const [pathname, qs] = rawPath.split('?');
  return { pathname, params: new URLSearchParams(qs || '') };
}

function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(esc).join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

export async function handleLocalApiRequest<T = any>(rawPath: string, options: RequestInit = {}, token: string | null = null): Promise<T> {
  const db = await loadLocalDb();
  const method = (options.method || 'GET').toUpperCase();
  const { pathname, params } = parsePathAndQuery(rawPath);
  const body = options.body instanceof FormData ? null : typeof options.body === 'string' && options.body ? JSON.parse(options.body) : null;

  // ---------- HEALTH ----------
  if (pathname === '/health') {
    return { status: 'ok', app: 'Trade Lens (On-Device)', storage: 'phone_indexeddb' } as T;
  }

  // ---------- AUTH ----------
  if (pathname === '/auth/quick-signin' && method === 'POST') {
    const email = String(body?.email || '').toLowerCase().trim();
    const displayNameInput = String(body?.displayName || '').trim();
    if (!email.includes('@')) throw new LocalApiError('Please enter a valid email.');

    let user = db.users.find((u) => u.email === email);
    const ts = nowIso();
    if (!user) {
      const userId = newId();
      const displayName = displayNameInput || email.split('@')[0] || 'Trader';
      const internalSecret = generateToken();
      user = { id: userId, email, password_hash: await hashPasswordLocal(internalSecret), display_name: displayName, role: 'user', created_at: ts, updated_at: ts };
      db.users.push(user);
      db.user_settings.push({ user_id: userId, currency: 'INR', timezone: 'Asia/Kolkata', theme: 'dark', initial_capital: '0.00', matching_method: 'FIFO', win_rate_basis: 'NET', breakeven_threshold: '0.00', has_synthetic_data: 0, updated_at: ts });
      db.risk_settings.push({ user_id: userId, max_daily_loss: null, max_weekly_loss: null, max_monthly_loss: null, max_trades_per_day: null, max_capital_allocation: null, monthly_profit_target: null, updated_at: ts });
    } else if (displayNameInput && displayNameInput !== user.display_name) {
      user.display_name = displayNameInput;
      user.updated_at = ts;
    }

    const rawToken = generateToken();
    db.sessions.push({ tokenHash: await sha256Hex(rawToken), userId: user.id, expiresAt: new Date(Date.now() + 365 * 86400 * 1000).toISOString() });
    await saveLocalDb(db);
    return { user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role }, token: rawToken } as T;
  }

  if (pathname === '/auth/register' && method === 'POST') {
    const email = String(body?.email || '').toLowerCase().trim();
    const password = String(body?.password || '');
    const displayName = String(body?.displayName || '').trim() || 'Trader';
    if (!email.includes('@')) throw new LocalApiError('Please enter a valid email.');
    if (password.length < 8) throw new LocalApiError('Password must be at least 8 characters.');
    if (db.users.some((u) => u.email === email)) throw new LocalApiError('An account with this email already exists.', 409);

    const userId = newId();
    const ts = nowIso();
    db.users.push({ id: userId, email, password_hash: await hashPasswordLocal(password), display_name: displayName, role: 'user', created_at: ts, updated_at: ts });
    db.user_settings.push({ user_id: userId, currency: 'INR', timezone: 'Asia/Kolkata', theme: 'dark', initial_capital: '0.00', matching_method: 'FIFO', win_rate_basis: 'NET', breakeven_threshold: '0.00', has_synthetic_data: 0, updated_at: ts });
    db.risk_settings.push({ user_id: userId, max_daily_loss: null, max_weekly_loss: null, max_monthly_loss: null, max_trades_per_day: null, max_capital_allocation: null, monthly_profit_target: null, updated_at: ts });
    const rawToken = generateToken();
    db.sessions.push({ tokenHash: await sha256Hex(rawToken), userId, expiresAt: new Date(Date.now() + 365 * 86400 * 1000).toISOString() });
    await saveLocalDb(db);
    return { user: { id: userId, email, displayName, role: 'user' }, token: rawToken } as T;
  }

  if (pathname === '/auth/login' && method === 'POST') {
    const email = String(body?.email || '').toLowerCase().trim();
    const password = String(body?.password || '');
    const user = db.users.find((u) => u.email === email);
    if (!user || !(await verifyPasswordLocal(password, user.password_hash))) {
      throw new LocalApiError('Invalid email or password.', 401);
    }
    const rawToken = generateToken();
    db.sessions.push({ tokenHash: await sha256Hex(rawToken), userId: user.id, expiresAt: new Date(Date.now() + 365 * 86400 * 1000).toISOString() });
    await saveLocalDb(db);
    return { user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role }, token: rawToken } as T;
  }

  if (pathname === '/auth/logout' && method === 'POST') {
    if (token) {
      const h = await sha256Hex(token);
      db.sessions = db.sessions.filter((s) => s.tokenHash !== h);
      await saveLocalDb(db);
    }
    return { ok: true } as T;
  }

  // Authenticated routes
  const { user } = await getAuthUser(db, token);
  const userId = user.id;

  if (pathname === '/auth/me') {
    const settings = db.user_settings.find((s) => s.user_id === userId) || null;
    const last = db.import_batches.filter((b) => b.user_id === userId && b.status === 'committed').sort((a, b) => (b.committed_at || '').localeCompare(a.committed_at || ''))[0] || null;
    return {
      user: { id: user.id, email: user.email, displayName: user.display_name, role: user.role },
      settings,
      lastImport: last ? { committed_at: last.committed_at, broker_name: last.broker_name, report_type: last.report_type, is_synthetic: last.is_synthetic } : null,
    } as T;
  }

  // ---------- DASHBOARD ----------
  if (pathname === '/dashboard') {
    const range = resolveDatePreset(params.get('preset'), params.get('startDate'), params.get('endDate'));
    const inRange = (d: string) => (!range.startDate || d >= range.startDate) && (!range.endDate || d <= range.endDate);
    const lots = db.matched_trade_lots.filter((l) => l.user_id === userId && inRange(l.exit_date)).sort((a, b) => b.exit_at.localeCompare(a.exit_at));
    const dailies = db.daily_performance.filter((d) => d.user_id === userId && inRange(d.trade_date)).sort((a, b) => a.trade_date.localeCompare(b.trade_date));
    const caps = db.capital_transactions.filter((c) => c.user_id === userId);
    const settings = db.user_settings.find((s) => s.user_id === userId);
    let init = ZERO, dep = ZERO, wd = ZERO, adj = ZERO;
    for (const c of caps) {
      const a = D(c.amount);
      if (c.tx_type === 'initial') init = init.plus(a);
      else if (c.tx_type === 'deposit') dep = dep.plus(a);
      else if (c.tx_type === 'withdrawal') wd = wd.plus(a);
      else if (c.tx_type === 'adjustment') adj = adj.plus(c.direction === 'OUT' ? a.negated() : a);
    }
    if (init.eq(0) && settings?.initial_capital) init = D(settings.initial_capital);
    const netInvested = init.plus(dep).minus(wd);
    const lifetimeNet = db.daily_performance.filter((d) => d.user_id === userId).reduce((acc, d) => acc.plus(D(d.net_pnl)), ZERO);
    const perf = computeLocalSummary(lots, dailies, netInvested);

    let cum = ZERO;
    const cumulativeSeries = dailies.map((d) => {
      cum = cum.plus(D(d.net_pnl));
      return { date: d.trade_date, dailyNetPnl: toNum(d.net_pnl) ?? 0, dailyGrossPnl: toNum(d.gross_pnl) ?? 0, charges: toNum(d.total_charges) ?? 0, cumulativeNetPnl: toNum(cum) ?? 0 };
    });

    const contractMap = new Map(db.contracts.filter((c) => c.user_id === userId).map((c) => [c.id, c]));
    return {
      dateRange: range,
      hasData: dailies.length > 0 || caps.length > 0,
      hasSyntheticData: false,
      capital: {
        initialCapital: toNum(init) ?? 0,
        totalDeposits: toNum(dep) ?? 0,
        totalWithdrawals: toNum(wd) ?? 0,
        netInvestedCapital: toNum(netInvested) ?? 0,
        estimatedAccountEquity: toNum(netInvested.plus(lifetimeNet).plus(adj)) ?? 0,
        unrealisedPnl: null,
      },
      performance: perf,
      charts: { cumulativeSeries, equitySeries: [], monthlySeries: [], instrumentSeries: [], chargesBreakdown: [], winLossPie: [] },
      recentActivity: lots.slice(0, 10).map((l) => {
        const c = contractMap.get(l.contract_id);
        return { ...l, trading_symbol: c?.trading_symbol || 'UNKNOWN', option_type: c?.option_type || 'FUT', instrument: c?.instrument || '' };
      }),
    } as T;
  }

  // ---------- IMPORTS ----------
  if (pathname === '/imports/history') {
    const batches = db.import_batches.filter((b) => b.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { batches } as T;
  }

  if (pathname === '/imports/preview' && method === 'POST' && options.body instanceof FormData) {
    const file = options.body.get('file') as File | null;
    if (!file) throw new LocalApiError('No file selected.');
    const buffer = await file.arrayBuffer();
    const hash = await sha256Hex(new Uint8Array(buffer));
    const { matrix, isExcel } = readMatrixFromBuffer(buffer, file.name);
    const batchId = newId();
    pendingPreviewFiles.set(batchId, { fileName: file.name, buffer, sha256: hash });

    const dup = db.import_batches.find((b) => b.user_id === userId && b.sha256_hash === hash && b.status === 'committed');
    const groww = tryParseGrowwPairedFromMatrix(matrix);
    const ts = nowIso();

    if (groww) {
      db.import_batches.push({
        id: batchId, user_id: userId, broker_name: 'Groww', report_type: 'trade_book',
        adapter_name: groww.kind, status: 'preview', file_count: 1, total_rows: groww.trades.length,
        inserted_rows: 0, duplicate_rows: 0, failed_rows: 0, file_name: file.name, sha256_hash: hash,
        is_synthetic: 0, error_summary_json: '[]', created_at: ts, committed_at: null,
      });
      await saveLocalDb(db);
      return {
        batchId, fileId: batchId, originalName: file.name, sha256Hash: hash,
        isDuplicateFile: Boolean(dup),
        duplicateFileWarning: dup ? `This exact file was already imported as "${dup.file_name}". Duplicate trades will be skipped.` : null,
        reportType: 'trade_book', adapterName: groww.kind, adapterVerified: true,
        adapterNotice: 'Verified Groww XLSX statement parsed directly on your phone!',
        parserName: groww.kind, headers: groww.headers, requiredFields: [], optionalFields: [],
        suggestedMapping: { trading_symbol: groww.headers[0] }, sampleRows: groww.sampleRows,
        totalRows: groww.trades.length, warnings: groww.warnings,
        growwSummary: { kind: groww.kind, statementTitle: groww.statementTitle, reportedGrossPnl: groww.reportedGrossPnl, reportedTotalCharges: groww.reportedTotalCharges, charges: groww.charges, tradesCount: groww.trades.length },
      } as T;
    }

    const parsed = parseGenericFromMatrix(matrix, isExcel);
    const reportType = (options.body.get('reportType') as string) || detectReportTypeFromHeaders(parsed.headers);
    const { required, optional } = getRequiredFields(reportType);
    db.import_batches.push({
      id: batchId, user_id: userId, broker_name: 'Generic', report_type: reportType,
      adapter_name: 'generic_local', status: 'preview', file_count: 1, total_rows: parsed.rows.length,
      inserted_rows: 0, duplicate_rows: 0, failed_rows: 0, file_name: file.name, sha256_hash: hash,
      is_synthetic: 0, error_summary_json: '[]', created_at: ts, committed_at: null,
    });
    await saveLocalDb(db);
    return {
      batchId, fileId: batchId, originalName: file.name, sha256Hash: hash,
      isDuplicateFile: Boolean(dup),
      duplicateFileWarning: dup ? `This exact file was already imported.` : null,
      reportType, adapterName: 'generic_local', adapterVerified: true,
      adapterNotice: 'Generic on-device CSV/Excel parser.',
      parserName: parsed.parserName, headers: parsed.headers, requiredFields: required, optionalFields: optional,
      suggestedMapping: suggestMapping(parsed.headers, reportType),
      sampleRows: parsed.rows.slice(0, 10), totalRows: parsed.rows.length, warnings: parsed.warnings,
    } as T;
  }

  const commitMatch = pathname.match(/^\/imports\/([^/]+)\/commit$/);
  if (commitMatch && method === 'POST') {
    const batchId = commitMatch[1];
    const batch = db.import_batches.find((b) => b.id === batchId && b.user_id === userId);
    if (!batch) throw new LocalApiError('Import batch not found.', 404);
    const pending = pendingPreviewFiles.get(batchId);
    if (!pending) throw new LocalApiError('Preview file expired. Please re-select the file.', 400);

    const { matrix, isExcel } = readMatrixFromBuffer(pending.buffer, pending.fileName);
    const ts = nowIso();
    let insertedRows = 0, duplicateRows = 0, failedRows = 0;
    const errors: Array<{ rowNumber: number; message: string; raw: Record<string, unknown> }> = [];
    const occCounter = new Map<string, number>();

    const clearOldUserDataIfReplacing = () => {
      if (body?.replaceAll !== true) return;
      db.contracts = db.contracts.filter((x) => x.user_id !== userId);
      db.import_batches = db.import_batches.filter((x) => x.user_id !== userId || x.id === batchId);
      db.source_records = db.source_records.filter((x) => x.user_id !== userId);
      db.trade_executions = db.trade_executions.filter((x) => x.user_id !== userId);
      db.matched_trade_lots = db.matched_trade_lots.filter((x) => x.user_id !== userId);
      db.charges = db.charges.filter((x) => x.user_id !== userId);
      db.capital_transactions = db.capital_transactions.filter((x) => x.user_id !== userId);
      db.daily_performance = db.daily_performance.filter((x) => x.user_id !== userId);
      db.reconciliation_records = db.reconciliation_records.filter((x) => x.user_id !== userId);
      db.account_snapshots = [];
    };

    if (batch.adapter_name === 'groww_fno_pnl_xlsx' || batch.adapter_name === 'groww_stocks_pnl_xlsx') {
      const groww = tryParseGrowwPairedFromMatrix(matrix)!;
      clearOldUserDataIfReplacing();
      for (const t of groww.trades) {
        const key = `GROWW_PAIRED|${t.segment}|${t.tradingSymbol.toUpperCase()}|${t.quantity}|${t.buyDate}|${t.buyPrice}|${t.sellDate}|${t.sellPrice}`;
        const occ = (occCounter.get(key) || 0) + 1;
        occCounter.set(key, occ);
        const pairFp = await sha256Hex(`${key}|OCC:${occ}`);
        const buyFp = await sha256Hex(`${pairFp}|BUY`);
        const sellFp = await sha256Hex(`${pairFp}|SELL`);
        if (db.trade_executions.some((e) => e.user_id === userId && e.fingerprint === buyFp)) {
          duplicateRows++;
          continue;
        }
        const srcId = newId();
        db.source_records.push({ id: srcId, user_id: userId, import_batch_id: batchId, original_name: pending.fileName, row_number: t.rowNumber, raw_json: JSON.stringify(t.raw), normalized_json: JSON.stringify(t), fingerprint: pairFp, validation_status: 'valid', error_message: null, created_at: ts });
        const contractId = getOrCreateContract(db, userId, t.tradingSymbol, t.segment, t.segment === 'EQ' ? 'EQ' : undefined);
        const buyFirst = t.buyDate <= t.sellDate;
        const qty = D(t.quantity);
        db.trade_executions.push({
          id: newId(), user_id: userId, contract_id: contractId, import_batch_id: batchId, source_record_id: srcId,
          broker_name: 'Groww', broker_order_id: null, broker_trade_id: null, side: 'BUY', quantity: toFixed4(qty),
          price: toFixed4(t.buyPrice), turnover: toFixed2(qty.mul(D(t.buyPrice))), executed_at: `${t.buyDate}T${buyFirst ? '09:30:00' : '15:15:00'}+05:30`,
          trade_date: t.buyDate, is_settlement: 0, fingerprint: buyFp, is_synthetic: 0, source_row_number: t.rowNumber,
        });
        db.trade_executions.push({
          id: newId(), user_id: userId, contract_id: contractId, import_batch_id: batchId, source_record_id: srcId,
          broker_name: 'Groww', broker_order_id: null, broker_trade_id: null, side: 'SELL', quantity: toFixed4(qty),
          price: toFixed4(t.sellPrice), turnover: toFixed2(qty.mul(D(t.sellPrice))), executed_at: `${t.sellDate}T${buyFirst ? '15:15:00' : '09:30:00'}+05:30`,
          trade_date: t.sellDate, is_settlement: 0, fingerprint: sellFp, is_synthetic: 0, source_row_number: t.rowNumber,
        });
        insertedRows++;
      }

      // Replace prior statement-level charges of same Groww kind so overlapping reports NEVER double-count!
      const samePrefix = `Groww ${groww.kind === 'groww_fno_pnl_xlsx' ? 'P&L Statement for Futures & Options' : 'P&L Statement for stocks'}`;
      db.charges = db.charges.filter((c) => !(c.user_id === userId && c.scope === 'report' && (c.description || '').startsWith(samePrefix)));
      const lastDate = groww.trades.length > 0 ? groww.trades.map((t) => t.sellDate).sort().at(-1)! : todayIst();
      for (const ch of groww.charges) {
        const amt = D(ch.amount);
        if (amt.lte(0)) continue;
        db.charges.push({
          id: newId(), user_id: userId, import_batch_id: batchId, source_record_id: null, contract_id: null, execution_id: null,
          charge_date: lastDate, category: ch.category, amount: toFixed4(amt), source_type: 'actual', scope: 'report',
          description: `Groww ${groww.statementTitle} — ${ch.label}`, fingerprint: await sha256Hex(`GCH|${groww.kind}|${ch.category}|${ch.amount}`), is_synthetic: 0, created_at: ts,
        });
      }
      batch.status = 'committed'; batch.inserted_rows = insertedRows; batch.duplicate_rows = duplicateRows; batch.committed_at = ts;
      recalculateLocalLedger(db, userId);
      pendingPreviewFiles.delete(batchId);
      await saveLocalDb(db);
      return { batchId, reportType: 'trade_book', totalRows: groww.trades.length, insertedRows, duplicateRows, failedRows: 0, errors: [], reconciliationCount: 1, discrepancyCount: 0 } as T;
    }

    // Generic CSV/XLSX commit
    const parsed = parseGenericFromMatrix(matrix, isExcel);
    const map: Record<string, string> = body?.columnMapping || {};
    const rt = body?.reportType || batch.report_type;
    const { required } = getRequiredFields(rt);
    const missing = required.filter((f) => !map[f]);
    if (missing.length > 0 && rt !== 'charges_statement') throw new LocalApiError(`Missing required column mappings: ${missing.join(', ')}`);
    clearOldUserDataIfReplacing();

    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i];
      try {
        if (rt === 'trade_book' || rt === 'contract_note') {
          const td = normalizeDateString(row[map.trade_date]);
          const sym = String(row[map.trading_symbol] ?? '').trim();
          const sideRaw = String(row[map.side] ?? '').trim().toUpperCase();
          const qty = parseFinancialNumber(row[map.quantity]);
          const price = parseFinancialNumber(row[map.price]);
          if (!td || !sym || !qty || qty.lte(0) || !price || price.lt(0)) throw new Error('Invalid trade row.');
          const side: 'BUY' | 'SELL' = sideRaw.startsWith('B') || sideRaw === 'LONG' ? 'BUY' : 'SELL';
          const executedAt = normalizeTimestamp(row[map.executed_at], td) || `${td}T09:30:00+05:30`;
          const key = `GEN|${td}|${sym}|${side}|${toFixed4(qty)}|${toFixed4(price)}`;
          const occ = (occCounter.get(key) || 0) + 1; occCounter.set(key, occ);
          const fp = await sha256Hex(`${key}|${occ}`);
          if (db.trade_executions.some((e) => e.user_id === userId && e.fingerprint === fp)) { duplicateRows++; continue; }
          const srcId = newId();
          db.source_records.push({ id: srcId, user_id: userId, import_batch_id: batchId, original_name: pending.fileName, row_number: i + 1, raw_json: JSON.stringify(row), normalized_json: null, fingerprint: fp, validation_status: 'valid', error_message: null, created_at: ts });
          const contractId = getOrCreateContract(db, userId, sym);
          db.trade_executions.push({ id: newId(), user_id: userId, contract_id: contractId, import_batch_id: batchId, source_record_id: srcId, broker_name: 'Generic', broker_order_id: null, broker_trade_id: null, side, quantity: toFixed4(qty), price: toFixed4(price), turnover: toFixed2(qty.mul(price)), executed_at: executedAt, trade_date: td, is_settlement: 0, fingerprint: fp, is_synthetic: 0, source_row_number: i + 1 });
          insertedRows++;
        } else if (rt === 'funds_statement') {
          const td = normalizeDateString(row[map.tx_date]);
          const amt = parseFinancialNumber(row[map.amount]);
          if (!td || !amt || amt.eq(0)) throw new Error('Invalid funds row.');
          const tRaw = String(row[map.tx_type] || '').toLowerCase();
          const txType = tRaw.includes('init') ? 'initial' : tRaw.includes('with') ? 'withdrawal' : 'deposit';
          db.capital_transactions.push({ id: newId(), user_id: userId, import_batch_id: batchId, tx_date: td, tx_type: txType, amount: toFixed2(amt.abs()), direction: txType === 'withdrawal' ? 'OUT' : 'IN', available_cash: null, used_margin: null, description: String(row[map.description] || '') || null, reference_id: null, fingerprint: await sha256Hex(`CAP|${td}|${txType}|${toFixed2(amt.abs())}`), is_synthetic: 0, created_at: ts });
          insertedRows++;
        }
      } catch (e: any) {
        failedRows++;
        errors.push({ rowNumber: i + 1, message: e?.message || 'Invalid row', raw: row });
      }
    }
    batch.status = 'committed'; batch.inserted_rows = insertedRows; batch.duplicate_rows = duplicateRows; batch.failed_rows = failedRows; batch.committed_at = ts;
    recalculateLocalLedger(db, userId);
    pendingPreviewFiles.delete(batchId);
    await saveLocalDb(db);
    return { batchId, reportType: rt, totalRows: parsed.rows.length, insertedRows, duplicateRows, failedRows, errors, reconciliationCount: 0, discrepancyCount: 0 } as T;
  }

  const delBatchMatch = pathname.match(/^\/imports\/([^/]+)$/);
  if (delBatchMatch && method === 'DELETE') {
    const id = delBatchMatch[1];
    db.import_batches = db.import_batches.filter((b) => !(b.id === id && b.user_id === userId));
    db.trade_executions = db.trade_executions.filter((e) => !(e.import_batch_id === id && e.user_id === userId));
    db.charges = db.charges.filter((c) => !(c.import_batch_id === id && c.user_id === userId));
    db.capital_transactions = db.capital_transactions.filter((c) => !(c.import_batch_id === id && c.user_id === userId));
    db.source_records = db.source_records.filter((r) => !(r.import_batch_id === id && r.user_id === userId));
    recalculateLocalLedger(db, userId);
    await saveLocalDb(db);
    return { ok: true } as T;
  }

  // ---------- TRADES ----------
  if (pathname === '/trades') {
    const range = resolveDatePreset(params.get('preset'), params.get('startDate'), params.get('endDate'));
    const search = (params.get('search') || '').toLowerCase();
    const inst = params.get('instrument') || 'ALL';
    const outcome = params.get('outcome') || 'ALL';
    const optType = params.get('optionType') || 'ALL';
    const dir = params.get('direction') || 'ALL';
    const contractMap = new Map(db.contracts.filter((c) => c.user_id === userId).map((c) => [c.id, c]));
    const execMap = new Map(db.trade_executions.filter((e) => e.user_id === userId).map((e) => [e.id, e]));

    let rows = db.matched_trade_lots.filter((l) => l.user_id === userId).map((l) => {
      const c = contractMap.get(l.contract_id);
      const en = execMap.get(l.entry_execution_id);
      const ex = execMap.get(l.exit_execution_id);
      return {
        ...l,
        trading_symbol: c?.trading_symbol || 'UNKNOWN',
        exchange: c?.exchange || 'NSE',
        segment: c?.segment || 'FNO',
        expiry_date: c?.expiry_date || '',
        strike_price: c?.strike_price || '',
        option_type: c?.option_type || 'FUT',
        instrument: c?.instrument || '',
        entry_source_record_id: en?.source_record_id || null,
        exit_source_record_id: ex?.source_record_id || null,
      };
    });

    if (range.startDate) rows = rows.filter((r) => r.exit_date >= range.startDate!);
    if (range.endDate) rows = rows.filter((r) => r.exit_date <= range.endDate!);
    if (inst !== 'ALL') rows = rows.filter((r) => r.instrument === inst);
    if (outcome !== 'ALL') rows = rows.filter((r) => r.outcome === outcome);
    if (optType !== 'ALL') rows = rows.filter((r) => r.option_type === optType);
    if (dir !== 'ALL') rows = rows.filter((r) => r.direction === dir);
    if (search) rows = rows.filter((r) => r.trading_symbol.toLowerCase().includes(search));
    rows.sort((a, b) => b.exit_at.localeCompare(a.exit_at));

    const page = Math.max(1, Number(params.get('page')) || 1);
    const limit = Math.max(5, Number(params.get('limit')) || 25);
    const slice = rows.slice((page - 1) * limit, page * limit);
    const instruments = Array.from(new Set(Array.from(contractMap.values()).map((c) => c.instrument))).sort();
    return { trades: slice, total: rows.length, page, limit, totalPages: Math.max(1, Math.ceil(rows.length / limit)), instruments } as T;
  }

  const srcMatch = pathname.match(/^\/trades\/source-record\/([^/]+)$/);
  if (srcMatch) {
    const rec = db.source_records.find((r) => r.id === srcMatch[1] && r.user_id === userId);
    if (!rec) throw new LocalApiError('Source record not found.', 404);
    return { ...rec, raw: JSON.parse(rec.raw_json) } as T;
  }

  // ---------- PNL & CALENDAR ----------
  if (pathname === '/pnl/daily') {
    const range = resolveDatePreset(params.get('preset'), params.get('startDate'), params.get('endDate'));
    const days = db.daily_performance
      .filter((d) => d.user_id === userId && (!range.startDate || d.trade_date >= range.startDate) && (!range.endDate || d.trade_date <= range.endDate))
      .sort((a, b) => b.trade_date.localeCompare(a.trade_date));
    return { days, dateRange: range } as T;
  }

  const dateMatch = pathname.match(/^\/pnl\/date\/(\d{4}-\d{2}-\d{2})$/);
  if (dateMatch) {
    const date = dateMatch[1];
    const contractMap = new Map(db.contracts.filter((c) => c.user_id === userId).map((c) => [c.id, c]));
    const note = (db.daily_notes || []).find((n) => n.user_id === userId && n.note_date === date) || null;
    return {
      date,
      summary: db.daily_performance.find((d) => d.user_id === userId && d.trade_date === date) || null,
      snapshot: db.account_snapshots.find((s) => s.snapshot_date === date) || null,
      matchedLots: db.matched_trade_lots.filter((l) => l.user_id === userId && l.exit_date === date).map((l) => ({ ...l, trading_symbol: contractMap.get(l.contract_id)?.trading_symbol || '' })),
      charges: db.charges.filter((c) => c.user_id === userId && c.charge_date === date),
      journal: [],
      note,
    } as T;
  }

  // ---------- DAILY QUICK NOTES & MOOD ----------
  const noteMatch = pathname.match(/^\/notes\/(\d{4}-\d{2}-\d{2})$/);
  if (noteMatch) {
    const date = noteMatch[1];
    if (!Array.isArray(db.daily_notes)) db.daily_notes = [];
    if (method === 'PUT') {
      const noteText = String(body?.noteText ?? '').trim().slice(0, 160);
      const moodRaw = body?.mood;
      const validMoods = ['disciplined', 'patience', 'fomo', 'revenge'];
      const mood = validMoods.includes(moodRaw) ? moodRaw : null;
      db.daily_notes = db.daily_notes.filter((n) => !(n.user_id === userId && n.note_date === date));
      if (noteText || mood) {
        db.daily_notes.push({
          user_id: userId,
          note_date: date,
          note_text: noteText,
          mood,
          updated_at: nowIso(),
        });
      }
      await saveLocalDb(db);
      return { ok: true, note: db.daily_notes.find((n) => n.user_id === userId && n.note_date === date) || null } as T;
    }
    if (method === 'DELETE') {
      db.daily_notes = db.daily_notes.filter((n) => !(n.user_id === userId && n.note_date === date));
      await saveLocalDb(db);
      return { ok: true } as T;
    }
  }

  if (pathname === '/calendar') {
    const month = params.get('month') || todayIst().slice(0, 7);
    const days = db.daily_performance.filter((d) => d.user_id === userId && d.trade_date.startsWith(month)).sort((a, b) => a.trade_date.localeCompare(b.trade_date));
    const notes = (db.daily_notes || []).filter((n) => n.user_id === userId && n.note_date.startsWith(month));
    let gross = ZERO, ch = ZERO, net = ZERO, winDays = 0, lossDays = 0, breakevenDays = 0;
    for (const d of days) {
      gross = gross.plus(D(d.gross_pnl)); ch = ch.plus(D(d.total_charges));
      const np = D(d.net_pnl); net = net.plus(np);
      if (np.gt(0)) winDays++; else if (np.lt(0)) lossDays++; else if (d.completed_trades > 0) breakevenDays++;
    }
    return { month, days, notes, summary: { grossPnl: toNum(gross) ?? 0, totalCharges: toNum(ch) ?? 0, netPnl: toNum(net) ?? 0, winDays, lossDays, breakevenDays, activeDays: days.length } } as T;
  }

  // ---------- CHARGES ----------
  if (pathname === '/charges') {
    const range = resolveDatePreset(params.get('preset'), params.get('startDate'), params.get('endDate'));
    const rows = db.charges.filter((c) => c.user_id === userId && (!range.startDate || c.charge_date >= range.startDate) && (!range.endDate || c.charge_date <= range.endDate));
    const dailies = db.daily_performance.filter((d) => d.user_id === userId && (!range.startDate || d.trade_date >= range.startDate) && (!range.endDate || d.trade_date <= range.endDate)).sort((a, b) => a.trade_date.localeCompare(b.trade_date));
    const byCat = new Map<string, typeof ZERO>();
    let total = ZERO;
    for (const r of rows) { total = total.plus(D(r.amount)); byCat.set(r.category, (byCat.get(r.category) || ZERO).plus(D(r.amount))); }
    const grossWin = dailies.reduce((acc, d) => acc.plus(D(d.gross_win)), ZERO);
    const grossPnl = dailies.reduce((acc, d) => acc.plus(D(d.gross_pnl)), ZERO);
    const trades = dailies.reduce((acc, d) => acc + d.completed_trades, 0);
    return {
      totalCharges: toNum(total) ?? 0,
      avgChargePerTrade: trades > 0 ? toNum(total.div(trades)) : 0,
      chargesPctOfGrossProfit: grossWin.gt(0) ? toNum(total.div(grossWin).mul(100)) : null,
      grossPnl: toNum(grossPnl) ?? 0,
      netPnl: toNum(grossPnl.minus(total)) ?? 0,
      actualRecords: rows.filter((r) => r.source_type === 'actual').length,
      estimatedRecords: rows.filter((r) => r.source_type === 'estimated').length,
      byCategory: Array.from(byCat.entries()).map(([category, a]) => ({ category, amount: toNum(a) ?? 0 })).sort((a, b) => b.amount - a.amount),
      dailyComparison: dailies.map((d) => ({ date: d.trade_date, grossPnl: toNum(d.gross_pnl) ?? 0, charges: toNum(d.total_charges) ?? 0, netPnl: toNum(d.net_pnl) ?? 0 })),
      records: rows,
    } as T;
  }

  // ---------- CAPITAL ----------
  if (pathname === '/capital' && method === 'GET') {
    const txns = db.capital_transactions.filter((c) => c.user_id === userId).sort((a, b) => b.tx_date.localeCompare(a.tx_date));
    let init = ZERO, dep = ZERO, wd = ZERO, adj = ZERO;
    for (const c of txns) {
      const a = D(c.amount);
      if (c.tx_type === 'initial') init = init.plus(a);
      else if (c.tx_type === 'deposit') dep = dep.plus(a);
      else if (c.tx_type === 'withdrawal') wd = wd.plus(a);
      else if (c.tx_type === 'adjustment') adj = adj.plus(c.direction === 'OUT' ? a.negated() : a);
    }
    const netInv = init.plus(dep).minus(wd);
    const lifeNet = db.daily_performance.filter((d) => d.user_id === userId).reduce((acc, d) => acc.plus(D(d.net_pnl)), ZERO);
    return { summary: { initialCapital: toNum(init) ?? 0, totalDeposits: toNum(dep) ?? 0, totalWithdrawals: toNum(wd) ?? 0, adjustments: toNum(adj) ?? 0, netInvestedCapital: toNum(netInv) ?? 0, lifetimeNetPnl: toNum(lifeNet) ?? 0, estimatedAccountEquity: toNum(netInv.plus(lifeNet).plus(adj)) ?? 0, brokerReportedBalance: null, availableCash: null, usedMargin: null }, transactions: txns, equityCurve: db.account_snapshots } as T;
  }
  if (pathname === '/capital' && method === 'POST') {
    const id = newId();
    db.capital_transactions.push({ id, user_id: userId, import_batch_id: null, tx_date: body.txDate, tx_type: body.txType, amount: toFixed2(body.amount), direction: body.txType === 'withdrawal' ? 'OUT' : body.txType === 'broker_balance_snapshot' ? 'NEUTRAL' : 'IN', available_cash: null, used_margin: null, description: body.description || null, reference_id: null, fingerprint: await sha256Hex(`MCAP|${id}`), is_synthetic: 0, created_at: nowIso() });
    recalculateLocalLedger(db, userId);
    await saveLocalDb(db);
    return { id } as T;
  }
  const delCap = pathname.match(/^\/capital\/([^/]+)$/);
  if (delCap && method === 'DELETE') {
    db.capital_transactions = db.capital_transactions.filter((c) => !(c.id === delCap[1] && c.user_id === userId));
    recalculateLocalLedger(db, userId);
    await saveLocalDb(db);
    return { ok: true } as T;
  }

  // ---------- RISK ----------
  if (pathname === '/risk' && method === 'GET') {
    const limits = db.risk_settings.find((r) => r.user_id === userId) || {};
    const dailies = db.daily_performance.filter((d) => d.user_id === userId);
    return { limits, breaches: evaluateRiskLocal(dailies, limits) } as T;
  }
  if (pathname === '/risk' && method === 'PUT') {
    db.risk_settings = db.risk_settings.filter((r) => r.user_id !== userId);
    db.risk_settings.push({
      user_id: userId,
      max_daily_loss: body.maxDailyLoss != null ? toFixed2(body.maxDailyLoss) : null,
      max_weekly_loss: body.maxWeeklyLoss != null ? toFixed2(body.maxWeeklyLoss) : null,
      max_monthly_loss: body.maxMonthlyLoss != null ? toFixed2(body.maxMonthlyLoss) : null,
      max_trades_per_day: body.maxTradesPerDay ?? null,
      max_capital_allocation: body.maxCapitalAllocation != null ? toFixed2(body.maxCapitalAllocation) : null,
      monthly_profit_target: body.monthlyProfitTarget != null ? toFixed2(body.monthlyProfitTarget) : null,
      updated_at: nowIso(),
    });
    await saveLocalDb(db);
    return { ok: true } as T;
  }

  // ---------- LOCAL AI ANALYST ----------
  if (pathname === '/analyst/ask' && method === 'POST') {
    return answerLocalAnalyst(db, userId, String(body?.question || '')) as T;
  }

  // ---------- EXPORTS ----------
  const expMatch = pathname.match(/^\/exports\/([^/]+)$/);
  if (expMatch) {
    const type = expMatch[1];
    if (type === 'trades') {
      const cmap = new Map(db.contracts.filter((c) => c.user_id === userId).map((c) => [c.id, c]));
      const rows = db.matched_trade_lots.filter((l) => l.user_id === userId).map((l) => ({ exit_date: l.exit_date, trading_symbol: cmap.get(l.contract_id)?.trading_symbol || '', direction: l.direction, quantity: l.quantity, entry_price: l.entry_price, exit_price: l.exit_price, gross_pnl: l.gross_pnl, allocated_charges: l.allocated_charges, net_pnl: l.net_pnl }));
      return toCsv(['exit_date', 'trading_symbol', 'direction', 'quantity', 'entry_price', 'exit_price', 'gross_pnl', 'allocated_charges', 'net_pnl'], rows) as T;
    }
    const days = db.daily_performance.filter((d) => d.user_id === userId);
    return toCsv(['trade_date', 'completed_trades', 'winning_trades', 'losing_trades', 'gross_pnl', 'total_charges', 'net_pnl'], days as any) as T;
  }

  // ---------- SETTINGS & BACKUP ----------
  if (pathname === '/settings' && method === 'GET') {
    return {
      user: { id: user.id, email: user.email, display_name: user.display_name, role: user.role },
      settings: db.user_settings.find((s) => s.user_id === userId) || null,
      columnMappings: db.column_mappings.filter((m) => m.user_id === userId),
    } as T;
  }
  if (pathname === '/settings' && method === 'PUT') {
    if (body.displayName) user.display_name = String(body.displayName).trim();
    const s = db.user_settings.find((x) => x.user_id === userId);
    if (s) {
      if (body.theme) s.theme = body.theme;
      if (body.initialCapital != null) s.initial_capital = toFixed2(body.initialCapital);
      if (body.winRateBasis) s.win_rate_basis = body.winRateBasis;
      if (body.breakevenThreshold != null) s.breakeven_threshold = toFixed2(body.breakevenThreshold);
      s.updated_at = nowIso();
    }
    recalculateLocalLedger(db, userId);
    await saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/settings/backup') {
    return JSON.stringify({ app: 'Trade Lens', schemaVersion: 1, exportedAt: nowIso(), tables: { user_settings: db.user_settings.filter((x) => x.user_id === userId), contracts: db.contracts.filter((x) => x.user_id === userId), import_batches: db.import_batches.filter((x) => x.user_id === userId), trade_executions: db.trade_executions.filter((x) => x.user_id === userId), charges: db.charges.filter((x) => x.user_id === userId), capital_transactions: db.capital_transactions.filter((x) => x.user_id === userId), risk_settings: db.risk_settings.filter((x) => x.user_id === userId) } }, null, 2) as T;
  }
  if (pathname === '/settings/restore' && method === 'POST') {
    const t = body?.tables || {};
    db.contracts = db.contracts.filter((x) => x.user_id !== userId).concat((t.contracts || []).map((r: any) => ({ ...r, user_id: userId })));
    db.import_batches = db.import_batches.filter((x) => x.user_id !== userId).concat((t.import_batches || []).map((r: any) => ({ ...r, user_id: userId })));
    db.trade_executions = db.trade_executions.filter((x) => x.user_id !== userId).concat((t.trade_executions || []).map((r: any) => ({ ...r, user_id: userId })));
    db.charges = db.charges.filter((x) => x.user_id !== userId).concat((t.charges || []).map((r: any) => ({ ...r, user_id: userId })));
    db.capital_transactions = db.capital_transactions.filter((x) => x.user_id !== userId).concat((t.capital_transactions || []).map((r: any) => ({ ...r, user_id: userId })));
    recalculateLocalLedger(db, userId);
    await saveLocalDb(db);
    return { ok: true } as T;
  }
  if (pathname === '/settings/delete-all' && method === 'POST') {
    if (body?.confirmText !== 'DELETE') throw new LocalApiError('Type DELETE to confirm.');
    db.contracts = db.contracts.filter((x) => x.user_id !== userId);
    db.import_batches = db.import_batches.filter((x) => x.user_id !== userId);
    db.source_records = db.source_records.filter((x) => x.user_id !== userId);
    db.trade_executions = db.trade_executions.filter((x) => x.user_id !== userId);
    db.matched_trade_lots = db.matched_trade_lots.filter((x) => x.user_id !== userId);
    db.charges = db.charges.filter((x) => x.user_id !== userId);
    db.capital_transactions = db.capital_transactions.filter((x) => x.user_id !== userId);
    db.daily_performance = db.daily_performance.filter((x) => x.user_id !== userId);
    db.daily_notes = (db.daily_notes || []).filter((x) => x.user_id !== userId);
    db.account_snapshots = [];
    await saveLocalDb(db);
    return { ok: true } as T;
  }

  throw new LocalApiError(`Unsupported local endpoint: ${pathname}`, 404);
}
