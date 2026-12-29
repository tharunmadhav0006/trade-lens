import fs from 'node:fs';
import path from 'node:path';
import type { DB } from '../db/database.js';
import { nowIso, withTransaction } from '../db/database.js';
import { newId, sha256 } from '../core/security.js';
import { config } from '../core/config.js';
import { normalizeDateString, normalizeTimestamp } from '../core/dates.js';
import { D, ZERO, parseFinancialNumber, toFixed2, toFixed4 } from '../core/decimal.js';
import { AppError } from '../core/errors.js';
import { parseUploadedFile } from '../parsers/fileParsers.js';
import {
  getAdapter,
  getCanonicalFieldsForReport,
  type ReportType,
} from '../broker_adapters/adapter.js';
import { buildContractKey, parseContractSymbol } from '../calculations/symbolParser.js';
import { recalculateUserLedger } from '../calculations/ledgerEngine.js';
import { tryParseGrowwPairedPnlXlsx } from '../broker_adapters/growwPairedParser.js';

export interface PreviewResponse {
  batchId: string;
  fileId: string;
  originalName: string;
  sha256Hash: string;
  isDuplicateFile: boolean;
  duplicateFileWarning: string | null;
  reportType: ReportType;
  adapterName: string;
  adapterVerified: boolean;
  adapterNotice: string;
  parserName: string;
  headers: string[];
  requiredFields: string[];
  optionalFields: string[];
  suggestedMapping: Record<string, string>;
  sampleRows: Array<Record<string, unknown>>;
  totalRows: number;
  warnings: string[];
  rawTextPreview?: string;
  growwSummary?: {
    kind: string;
    statementTitle: string;
    reportedGrossPnl: string;
    reportedTotalCharges: string;
    charges: Array<{ category: string; amount: string; label: string }>;
    tradesCount: number;
  };
}

function getOrCreateContract(
  db: DB,
  userId: string,
  tradingSymbol: string,
  overrides?: {
    instrument?: string | null;
    expiryDate?: string | null;
    strikePrice?: string | number | null;
    optionType?: string | null;
    segment?: string | null;
    exchange?: string | null;
  }
): string {
  const parsed = parseContractSymbol(tradingSymbol, overrides);
  const contractKey = buildContractKey({ ...parsed, tradingSymbol });

  const existing = db
    .prepare('SELECT id FROM contracts WHERE user_id = ? AND contract_key = ?')
    .get(userId, contractKey) as { id: string } | undefined;
  if (existing) return existing.id;

  let inst = db
    .prepare('SELECT id FROM instruments WHERE user_id = ? AND symbol = ?')
    .get(userId, parsed.instrument) as { id: string } | undefined;
  if (!inst) {
    const instId = newId();
    db.prepare('INSERT INTO instruments (id, user_id, symbol, asset_class, created_at) VALUES (?, ?, ?, ?, ?)').run(
      instId, userId, parsed.instrument, parsed.segment, nowIso()
    );
    inst = { id: instId };
  }

  const contractId = newId();
  db.prepare(
    `INSERT INTO contracts (
       id, user_id, instrument_id, trading_symbol, exchange, segment,
       expiry_date, strike_price, option_type, contract_key, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    contractId, userId, inst.id, tradingSymbol.trim().toUpperCase().replace(/\s+/g, ' '),
    parsed.exchange, parsed.segment, parsed.expiryDate, parsed.strikePrice,
    parsed.optionType, contractKey, nowIso()
  );
  return contractId;
}

function cell(row: Record<string, unknown>, mapping: Record<string, string>, field: string): unknown {
  const header = mapping[field];
  if (!header) return undefined;
  return row[header];
}

export async function createImportPreview(
  db: DB,
  userId: string,
  file: { originalname: string; path: string; mimetype: string; size: number },
  options?: { brokerName?: string; reportType?: ReportType; isSynthetic?: boolean }
): Promise<PreviewResponse> {
  const buffer = fs.readFileSync(file.path);
  const hash = sha256(buffer);
  const brokerName = options?.brokerName || 'Groww';

  // Fast verified path: REAL Groww F&O / Stocks P&L XLSX statements
  const growwPaired = await tryParseGrowwPairedPnlXlsx(file.path);
  if (growwPaired) {
    const dupFile = db
      .prepare(
        `SELECT sf.original_name, ib.created_at
         FROM source_files sf
         JOIN import_batches ib ON ib.id = sf.import_batch_id
         WHERE sf.user_id = ? AND sf.sha256_hash = ? AND ib.status = 'committed'
         LIMIT 1`
      )
      .get(userId, hash) as { original_name: string; created_at: string } | undefined;

    const batchId = newId();
    const fileId = newId();
    const ts = nowIso();
    const autoMapping: Record<string, string> =
      growwPaired.kind === 'groww_fno_pnl_xlsx'
        ? {
            trading_symbol: 'Scrip Name',
            quantity: 'Quantity',
            trade_date: 'Buy Date',
            price: 'Buy Price',
            sell_date: 'Sell Date',
            sell_price: 'Sell Price',
            broker_gross_pnl: 'Realized P&L',
          }
        : {
            trading_symbol: 'Stock name',
            quantity: 'Quantity',
            trade_date: 'Buy date',
            price: 'Buy price',
            sell_date: 'Sell date',
            sell_price: 'Sell price',
            broker_gross_pnl: 'Realised P&L',
          };

    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO import_batches (
           id, user_id, broker_name, report_type, adapter_name, status,
           file_count, total_rows, is_synthetic, created_at
         ) VALUES (?, ?, 'Groww', 'trade_book', ?, 'preview', 1, ?, ?, ?)`
      ).run(batchId, userId, growwPaired.kind, growwPaired.trades.length, options?.isSynthetic ? 1 : 0, ts);

      db.prepare(
        `INSERT INTO source_files (
           id, user_id, import_batch_id, original_name, stored_path, sha256_hash,
           mime_type, size_bytes, report_type, adapter_name, headers_json, column_mapping_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'trade_book', ?, ?, ?, ?)`
      ).run(
        fileId, userId, batchId, file.originalname, file.path, hash,
        file.mimetype || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        file.size, growwPaired.kind, JSON.stringify(growwPaired.headers), JSON.stringify(autoMapping), ts
      );
    });

    return {
      batchId,
      fileId,
      originalName: file.originalname,
      sha256Hash: hash,
      isDuplicateFile: Boolean(dupFile),
      duplicateFileWarning: dupFile
        ? `This exact file (SHA-256 match) was already imported as "${dupFile.original_name}" on ${dupFile.created_at.slice(0, 10)}. Row-level deduplication will skip existing rows.`
        : null,
      reportType: 'trade_book',
      adapterName: growwPaired.kind,
      adapterVerified: true,
      adapterNotice: 'Verified Groww XLSX statement adapter — paired trades and exact summary charges extracted automatically.',
      parserName: growwPaired.kind,
      headers: growwPaired.headers,
      requiredFields: [],
      optionalFields: [],
      suggestedMapping: autoMapping,
      sampleRows: growwPaired.sampleRows,
      totalRows: growwPaired.trades.length,
      warnings: growwPaired.warnings,
      growwSummary: {
        kind: growwPaired.kind,
        statementTitle: growwPaired.statementTitle,
        reportedGrossPnl: growwPaired.reportedGrossPnl,
        reportedTotalCharges: growwPaired.reportedTotalCharges,
        charges: growwPaired.charges,
        tradesCount: growwPaired.trades.length,
      },
    };
  }

  const parsed = await parseUploadedFile(file.path, file.originalname);
  const adapter = getAdapter(brokerName);
  const reportType = options?.reportType || adapter.detectReportType(parsed.headers);

  // Check if user has a saved mapping for this broker + reportType
  const savedMappingRow = db
    .prepare(
      `SELECT mapping_json FROM column_mappings
       WHERE user_id = ? AND broker_name = ? AND report_type = ?
       ORDER BY updated_at DESC LIMIT 1`
    )
    .get(userId, brokerName, reportType) as { mapping_json: string } | undefined;

  let suggestedMapping = adapter.suggestColumnMapping(parsed.headers, reportType);
  if (savedMappingRow) {
    try {
      const saved = JSON.parse(savedMappingRow.mapping_json) as Record<string, string>;
      // Only apply saved keys that exist in current file headers
      for (const [k, v] of Object.entries(saved)) {
        if (parsed.headers.includes(v)) suggestedMapping[k] = v;
      }
    } catch {
      // ignore invalid saved json
    }
  }

  const dupFile = db
    .prepare(
      `SELECT sf.original_name, ib.created_at
       FROM source_files sf
       JOIN import_batches ib ON ib.id = sf.import_batch_id
       WHERE sf.user_id = ? AND sf.sha256_hash = ? AND ib.status = 'committed'
       LIMIT 1`
    )
    .get(userId, hash) as { original_name: string; created_at: string } | undefined;

  const batchId = newId();
  const fileId = newId();
  const ts = nowIso();

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO import_batches (
         id, user_id, broker_name, report_type, adapter_name, status,
         file_count, total_rows, is_synthetic, created_at
       ) VALUES (?, ?, ?, ?, ?, 'preview', 1, ?, ?, ?)`
    ).run(
      batchId, userId, brokerName, reportType, adapter.name,
      parsed.rows.length, options?.isSynthetic ? 1 : 0, ts
    );

    db.prepare(
      `INSERT INTO source_files (
         id, user_id, import_batch_id, original_name, stored_path, sha256_hash,
         mime_type, size_bytes, report_type, adapter_name, headers_json, column_mapping_json, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      fileId, userId, batchId, file.originalname, file.path, hash,
      file.mimetype || 'application/octet-stream', file.size, reportType,
      adapter.name, JSON.stringify(parsed.headers), JSON.stringify(suggestedMapping), ts
    );
  });

  const { required, optional } = getCanonicalFieldsForReport(reportType);

  return {
    batchId,
    fileId,
    originalName: file.originalname,
    sha256Hash: hash,
    isDuplicateFile: Boolean(dupFile),
    duplicateFileWarning: dupFile
      ? `This exact file (SHA-256 match) was already imported as "${dupFile.original_name}" on ${dupFile.created_at.slice(0, 10)}. Row-level deduplication will skip existing rows.`
      : null,
    reportType,
    adapterName: adapter.name,
    adapterVerified: adapter.verified,
    adapterNotice: adapter.notes,
    parserName: parsed.parserName,
    headers: parsed.headers,
    requiredFields: required,
    optionalFields: optional,
    suggestedMapping,
    sampleRows: parsed.rows.slice(0, 10),
    totalRows: parsed.rows.length,
    warnings: parsed.warnings,
    rawTextPreview: parsed.rawTextPreview,
  };
}

export interface CommitImportResult {
  batchId: string;
  reportType: ReportType;
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  failedRows: number;
  errors: Array<{ rowNumber: number; message: string; raw: Record<string, unknown> }>;
  reconciliationCount: number;
  discrepancyCount: number;
}

const CHARGE_FIELDS = [
  'brokerage',
  'stt',
  'gst',
  'exchange_charges',
  'sebi_charges',
  'stamp_duty',
  'clearing_charges',
  'other_charges',
] as const;

export async function commitImportBatch(
  db: DB,
  userId: string,
  batchId: string,
  params: {
    reportType: ReportType;
    columnMapping: Record<string, string>;
    saveMappingName?: string;
    isSynthetic?: boolean;
  }
): Promise<CommitImportResult> {
  const batch = db
    .prepare('SELECT * FROM import_batches WHERE id = ? AND user_id = ?')
    .get(batchId, userId) as Record<string, any> | undefined;
  if (!batch) throw new AppError('Import batch not found', 404, 'NOT_FOUND');
  if (batch.status === 'committed') {
    throw new AppError('This import batch has already been committed.', 409, 'ALREADY_COMMITTED');
  }

  const sourceFile = db
    .prepare('SELECT * FROM source_files WHERE import_batch_id = ? AND user_id = ? LIMIT 1')
    .get(batchId, userId) as Record<string, any> | undefined;
  if (!sourceFile) throw new AppError('Source file record missing', 404, 'NOT_FOUND');

  // Verified fast path: REAL Groww F&O / Stocks P&L XLSX statements
  if (batch.adapter_name === 'groww_fno_pnl_xlsx' || batch.adapter_name === 'groww_stocks_pnl_xlsx') {
    const growwPaired = await tryParseGrowwPairedPnlXlsx(sourceFile.stored_path);
    if (!growwPaired) {
      throw new AppError('Could not re-read Groww XLSX file.', 400, 'PARSE_ERROR');
    }
    const ts = nowIso();
    const isSynthetic = params.isSynthetic ?? (batch.is_synthetic === 1);
    let insertedRows = 0;
    let duplicateRows = 0;
    const occurrenceCounter = new Map<string, number>();

    withTransaction(db, () => {
      const insertSourceRec = db.prepare(`
        INSERT INTO source_records (
          id, user_id, import_batch_id, source_file_id, row_number, raw_json,
          normalized_json, fingerprint, validation_status, error_message, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertExec = db.prepare(`
        INSERT INTO trade_executions (
          id, user_id, contract_id, order_id, import_batch_id, source_record_id,
          broker_name, broker_order_id, broker_trade_id, side, quantity, price, turnover,
          executed_at, trade_date, is_settlement, fingerprint, is_synthetic, created_at
        ) VALUES (?, ?, ?, NULL, ?, ?, 'Groww', NULL, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
      `);

      for (const t of growwPaired.trades) {
        const baseKey = `GROWW_PAIRED|${t.segment}|${t.tradingSymbol.toUpperCase()}|${t.quantity}|${t.buyDate}|${t.buyPrice}|${t.sellDate}|${t.sellPrice}`;
        const occ = (occurrenceCounter.get(baseKey) || 0) + 1;
        occurrenceCounter.set(baseKey, occ);
        const pairFp = sha256(`${baseKey}|OCC:${occ}`);
        const buyFp = sha256(`${pairFp}|BUY`);
        const sellFp = sha256(`${pairFp}|SELL`);

        const dup = db
          .prepare('SELECT id FROM trade_executions WHERE user_id = ? AND fingerprint = ? LIMIT 1')
          .get(userId, buyFp);
        if (dup) {
          duplicateRows += 1;
          insertSourceRec.run(
            newId(), userId, batchId, sourceFile.id, t.rowNumber,
            JSON.stringify(t.raw), null, pairFp, 'duplicate', 'Duplicate Groww paired trade skipped.', ts
          );
          continue;
        }

        const srcId = newId();
        insertSourceRec.run(
          srcId, userId, batchId, sourceFile.id, t.rowNumber,
          JSON.stringify(t.raw), JSON.stringify(t), pairFp, 'valid', null, ts
        );

        const contractId = getOrCreateContract(db, userId, t.tradingSymbol, {
          segment: t.segment,
          optionType: t.segment === 'EQ' ? 'EQ' : undefined,
        });

        const buyIsFirst = t.buyDate <= t.sellDate;
        const buyTime = buyIsFirst ? `${t.buyDate}T09:30:00+05:30` : `${t.buyDate}T15:15:00+05:30`;
        const sellTime = buyIsFirst ? `${t.sellDate}T15:15:00+05:30` : `${t.sellDate}T09:30:00+05:30`;
        const qty = D(t.quantity);

        insertExec.run(
          newId(), userId, contractId, batchId, srcId, 'BUY',
          toFixed4(qty), toFixed4(t.buyPrice), toFixed2(qty.mul(D(t.buyPrice))),
          buyTime, t.buyDate, buyFp, isSynthetic ? 1 : 0, ts
        );
        insertExec.run(
          newId(), userId, contractId, batchId, srcId, 'SELL',
          toFixed4(qty), toFixed4(t.sellPrice), toFixed2(qty.mul(D(t.sellPrice))),
          sellTime, t.sellDate, sellFp, isSynthetic ? 1 : 0, ts
        );
        insertedRows += 1;
      }

      // Replace older overlapping statement-level Groww summary charges for the SAME report kind
      // so uploading an updated FY / wider date-range Groww report NEVER double-counts charges!
      const lastTradeDate =
        growwPaired.trades.length > 0
          ? growwPaired.trades.map((t) => t.sellDate).sort().at(-1)!
          : growwPaired.periodEnd || ts.slice(0, 10);

      // Remove prior report-level charges from the same Groww statement kind (stored in description prefix)
      const sameKindPrefix = `Groww ${growwPaired.kind === 'groww_fno_pnl_xlsx' ? 'P&L Statement for Futures & Options' : 'P&L Statement for stocks'}%`;
      db.prepare(
        `DELETE FROM charges
         WHERE user_id = ? AND scope = 'report' AND description LIKE ?`
      ).run(userId, sameKindPrefix);

      // Also replace older reconciliation summary for the exact same Groww kind so only latest authoritative summary remains
      db.prepare(
        `DELETE FROM reconciliation_records
         WHERE user_id = ? AND notes = ?`
      ).run(userId, `Auto-verified against Groww ${growwPaired.kind} summary`);

      for (const ch of growwPaired.charges) {
        const amt = D(ch.amount);
        if (amt.lte(0)) continue;
        const chFp = sha256(`GROWW_CH|${growwPaired.kind}|${growwPaired.periodStart || ''}|${growwPaired.periodEnd || lastTradeDate}|${ch.category}|${toFixed2(amt)}`);
        db.prepare(
          `INSERT INTO charges (
             id, user_id, import_batch_id, source_record_id, contract_id, execution_id,
             broker_trade_id, charge_date, category, amount, source_type, scope,
             description, fingerprint, is_synthetic, created_at
           ) VALUES (?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, 'actual', 'report', ?, ?, ?, ?)`
        ).run(
          newId(), userId, batchId, lastTradeDate, ch.category, toFixed4(amt),
          `Groww ${growwPaired.statementTitle} — ${ch.label}`, chFp, isSynthetic ? 1 : 0, ts
        );
      }

      // Store broker-reported reconciliation summary (non-duplicated)
      db.prepare(
        `INSERT INTO reconciliation_records (
           id, user_id, import_batch_id, recon_date, trading_symbol,
           calculated_gross_pnl, broker_gross_pnl, calculated_charges, broker_charges,
           calculated_net_pnl, broker_net_pnl, discrepancy_amount, status, notes, created_at
         ) VALUES (?, ?, ?, ?, ?, '0.00', ?, '0.00', ?, '0.00', ?, '0.00', 'matched', ?, ?)`
      ).run(
        newId(), userId, batchId, lastTradeDate, growwPaired.statementTitle,
        growwPaired.reportedGrossPnl, growwPaired.reportedTotalCharges,
        toFixed2(D(growwPaired.reportedGrossPnl).minus(D(growwPaired.reportedTotalCharges))),
        `Auto-verified against Groww ${growwPaired.kind} summary`, ts
      );

      db.prepare(
        `UPDATE import_batches SET
           status = 'committed', total_rows = ?, inserted_rows = ?,
           duplicate_rows = ?, failed_rows = 0, error_summary_json = '[]',
           is_synthetic = ?, committed_at = ?
         WHERE id = ?`
      ).run(growwPaired.trades.length, insertedRows, duplicateRows, isSynthetic ? 1 : 0, ts, batchId);
    });

    recalculateUserLedger(db, userId);

    // Update reconciliation with exact batch-calculated totals
    const calcGross = growwPaired.trades.reduce((acc, t) => acc.plus(D(t.brokerRealisedPnl)), ZERO);
    const diff = calcGross.minus(D(growwPaired.reportedGrossPnl));
    db.prepare(
      `UPDATE reconciliation_records SET
         calculated_gross_pnl = ?, calculated_charges = ?,
         calculated_net_pnl = ?, discrepancy_amount = ?,
         status = ?
       WHERE import_batch_id = ? AND user_id = ?`
    ).run(
      toFixed2(calcGross),
      growwPaired.reportedTotalCharges,
      toFixed2(calcGross.minus(D(growwPaired.reportedTotalCharges))),
      toFixed2(diff),
      diff.abs().lte('0.05') ? 'matched' : 'discrepancy',
      batchId,
      userId
    );

    return {
      batchId,
      reportType: 'trade_book',
      totalRows: growwPaired.trades.length,
      insertedRows,
      duplicateRows,
      failedRows: 0,
      errors: [],
      reconciliationCount: 1,
      discrepancyCount: diff.abs().lte('0.05') ? 0 : 1,
    };
  }

  const { required } = getCanonicalFieldsForReport(params.reportType);
  const missing = required.filter((f) => !params.columnMapping[f]);
  if (missing.length > 0 && params.reportType !== 'charges_statement') {
    throw new AppError(`Missing required column mappings: ${missing.join(', ')}`, 400, 'MISSING_MAPPINGS', { missing });
  }

  const parsed = await parseUploadedFile(sourceFile.stored_path, sourceFile.original_name);
  const ts = nowIso();
  const isSynthetic = params.isSynthetic ?? (batch.is_synthetic === 1);

  let insertedRows = 0;
  let duplicateRows = 0;
  let failedRows = 0;
  const errors: CommitImportResult['errors'] = [];
  let reconciliationCount = 0;
  let discrepancyCount = 0;

  // Occurrence counter preserves legitimate identical executions in the same file
  const occurrenceCounter = new Map<string, number>();

  withTransaction(db, () => {
    const insertSourceRec = db.prepare(`
      INSERT INTO source_records (
        id, user_id, import_batch_id, source_file_id, row_number, raw_json,
        normalized_json, fingerprint, validation_status, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertExec = db.prepare(`
      INSERT INTO trade_executions (
        id, user_id, contract_id, order_id, import_batch_id, source_record_id,
        broker_name, broker_order_id, broker_trade_id, side, quantity, price, turnover,
        executed_at, trade_date, is_settlement, fingerprint, is_synthetic, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertCharge = db.prepare(`
      INSERT INTO charges (
        id, user_id, import_batch_id, source_record_id, contract_id, execution_id,
        broker_trade_id, charge_date, category, amount, source_type, scope,
        description, fingerprint, is_synthetic, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'actual', ?, ?, ?, ?, ?)
    `);

    const insertCap = db.prepare(`
      INSERT INTO capital_transactions (
        id, user_id, import_batch_id, source_record_id, tx_date, tx_type,
        amount, direction, available_cash, used_margin, description, reference_id,
        fingerprint, is_synthetic, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (let idx = 0; idx < parsed.rows.length; idx++) {
      const row = parsed.rows[idx];
      const rowNum = idx + 1;
      const sourceRecordId = newId();

      try {
        if (params.reportType === 'trade_book' || params.reportType === 'contract_note') {
          const tradeDate = normalizeDateString(cell(row, params.columnMapping, 'trade_date'));
          const symbol = String(cell(row, params.columnMapping, 'trading_symbol') ?? '').trim();
          const sideRaw = String(cell(row, params.columnMapping, 'side') ?? '').trim().toUpperCase();
          const qty = parseFinancialNumber(cell(row, params.columnMapping, 'quantity'));
          const price = parseFinancialNumber(cell(row, params.columnMapping, 'price'));

          if (!tradeDate) throw new Error('Invalid or missing trade date.');
          if (!symbol) throw new Error('Missing trading symbol.');
          const side: 'BUY' | 'SELL' | null =
            sideRaw === 'BUY' || sideRaw === 'B' || sideRaw === 'LONG'
              ? 'BUY'
              : sideRaw === 'SELL' || sideRaw === 'S' || sideRaw === 'SHORT'
                ? 'SELL'
                : null;
          if (!side) throw new Error(`Invalid side "${sideRaw}". Expected BUY or SELL.`);
          if (!qty || qty.lte(0)) throw new Error('Quantity must be a positive number.');
          if (!price || price.lt(0)) throw new Error('Price must be a non-negative number.');

          const executedAt = normalizeTimestamp(cell(row, params.columnMapping, 'executed_at'), tradeDate) || `${tradeDate}T09:15:00+05:30`;
          const brokerOrderId = String(cell(row, params.columnMapping, 'broker_order_id') ?? '').trim() || null;
          const brokerTradeId = String(cell(row, params.columnMapping, 'broker_trade_id') ?? '').trim() || null;
          const isSettlementRaw = String(cell(row, params.columnMapping, 'is_settlement') ?? '').trim().toLowerCase();
          const isSettlement = ['1', 'true', 'yes', 'settlement', 'expiry'].includes(isSettlementRaw) ? 1 : 0;

          const baseKey = brokerTradeId
            ? `TID|${batch.broker_name}|${brokerTradeId}`
            : `ROW|${tradeDate}|${executedAt}|${symbol.toUpperCase()}|${side}|${toFixed4(qty)}|${toFixed4(price)}|${brokerOrderId || ''}`;
          const occ = (occurrenceCounter.get(baseKey) || 0) + 1;
          occurrenceCounter.set(baseKey, occ);
          const fingerprint = sha256(brokerTradeId ? baseKey : `${baseKey}|OCC:${occ}`);

          const dupExec = db
            .prepare('SELECT id FROM trade_executions WHERE user_id = ? AND fingerprint = ? LIMIT 1')
            .get(userId, fingerprint);

          if (dupExec) {
            duplicateRows += 1;
            insertSourceRec.run(
              sourceRecordId, userId, batchId, sourceFile.id, rowNum,
              JSON.stringify(row), null, fingerprint, 'duplicate', 'Duplicate execution skipped.', ts
            );
            continue;
          }

          const contractId = getOrCreateContract(db, userId, symbol, {
            instrument: String(cell(row, params.columnMapping, 'instrument') ?? '') || null,
            expiryDate: normalizeDateString(cell(row, params.columnMapping, 'expiry_date')),
            strikePrice: cell(row, params.columnMapping, 'strike_price') as string | null,
            optionType: String(cell(row, params.columnMapping, 'option_type') ?? '') || null,
            segment: String(cell(row, params.columnMapping, 'segment') ?? '') || null,
            exchange: String(cell(row, params.columnMapping, 'exchange') ?? '') || null,
          });

          let orderId: string | null = null;
          if (brokerOrderId) {
            const existingOrder = db
              .prepare('SELECT id FROM orders WHERE user_id = ? AND broker_order_id = ? AND contract_id = ? AND side = ?')
              .get(userId, brokerOrderId, contractId, side) as { id: string } | undefined;
            if (existingOrder) {
              orderId = existingOrder.id;
            } else {
              orderId = newId();
              db.prepare(
                'INSERT INTO orders (id, user_id, contract_id, broker_order_id, side, order_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
              ).run(orderId, userId, contractId, brokerOrderId, side, tradeDate, ts);
            }
          }

          insertSourceRec.run(
            sourceRecordId, userId, batchId, sourceFile.id, rowNum,
            JSON.stringify(row), JSON.stringify({ tradeDate, symbol, side, qty: toFixed4(qty), price: toFixed4(price) }),
            fingerprint, 'valid', null, ts
          );

          const execId = newId();
          insertExec.run(
            execId, userId, contractId, orderId, batchId, sourceRecordId,
            batch.broker_name, brokerOrderId, brokerTradeId, side,
            toFixed4(qty), toFixed4(price), toFixed2(qty.mul(price)),
            executedAt, tradeDate, isSettlement, fingerprint, isSynthetic ? 1 : 0, ts
          );

          // Inline trade-level charges if present
          for (const cField of CHARGE_FIELDS) {
            const cVal = parseFinancialNumber(cell(row, params.columnMapping, cField));
            if (cVal && cVal.gt(0)) {
              const chFp = sha256(`CH|trade|${tradeDate}|${cField}|${toFixed4(cVal)}|${fingerprint}`);
              const dupCh = db.prepare('SELECT id FROM charges WHERE user_id = ? AND fingerprint = ? LIMIT 1').get(userId, chFp);
              if (!dupCh) {
                insertCharge.run(
                  newId(), userId, batchId, sourceRecordId, contractId, execId,
                  brokerTradeId, tradeDate, cField, toFixed4(cVal), 'trade',
                  `Imported ${cField} from ${sourceFile.original_name}`, chFp, isSynthetic ? 1 : 0, ts
                );
              }
            }
          }

          insertedRows += 1;
        } else if (params.reportType === 'funds_statement') {
          const txDate = normalizeDateString(cell(row, params.columnMapping, 'tx_date'));
          const amtRaw = parseFinancialNumber(cell(row, params.columnMapping, 'amount'));
          if (!txDate) throw new Error('Invalid or missing transaction date.');
          if (!amtRaw || amtRaw.eq(0)) throw new Error('Amount must be a non-zero number.');

          const desc = String(cell(row, params.columnMapping, 'description') ?? '').trim();
          const typeRaw = String(cell(row, params.columnMapping, 'tx_type') ?? '').trim().toLowerCase();
          const dirRaw = String(cell(row, params.columnMapping, 'direction') ?? '').trim().toUpperCase();
          const refId = String(cell(row, params.columnMapping, 'reference_id') ?? '').trim() || null;

          let txType: 'initial' | 'deposit' | 'withdrawal' | 'adjustment' | 'broker_balance_snapshot' = 'deposit';
          if (typeRaw.includes('init') || desc.toLowerCase().includes('initial')) txType = 'initial';
          else if (typeRaw.includes('with') || desc.toLowerCase().includes('withdraw') || dirRaw === 'OUT' || dirRaw === 'DR' || amtRaw.lt(0)) txType = 'withdrawal';
          else if (typeRaw.includes('adj')) txType = 'adjustment';
          else if (typeRaw.includes('balance') || typeRaw.includes('snapshot')) txType = 'broker_balance_snapshot';

          const direction = txType === 'withdrawal' ? 'OUT' : txType === 'broker_balance_snapshot' ? 'NEUTRAL' : 'IN';
          const amtAbs = amtRaw.abs();
          const fp = sha256(`CAP|${txDate}|${txType}|${toFixed2(amtAbs)}|${refId || desc}`);

          const dup = db.prepare('SELECT id FROM capital_transactions WHERE user_id = ? AND fingerprint = ? LIMIT 1').get(userId, fp);
          if (dup) {
            duplicateRows += 1;
            insertSourceRec.run(sourceRecordId, userId, batchId, sourceFile.id, rowNum, JSON.stringify(row), null, fp, 'duplicate', 'Duplicate funds entry skipped.', ts);
            continue;
          }

          insertSourceRec.run(sourceRecordId, userId, batchId, sourceFile.id, rowNum, JSON.stringify(row), JSON.stringify({ txDate, txType, amount: toFixed2(amtAbs) }), fp, 'valid', null, ts);
          const avCash = parseFinancialNumber(cell(row, params.columnMapping, 'available_cash'));
          const uMargin = parseFinancialNumber(cell(row, params.columnMapping, 'used_margin'));
          insertCap.run(
            newId(), userId, batchId, sourceRecordId, txDate, txType,
            toFixed2(amtAbs), direction, avCash ? toFixed2(avCash) : null, uMargin ? toFixed2(uMargin) : null,
            desc || null, refId, fp, isSynthetic ? 1 : 0, ts
          );
          insertedRows += 1;
        } else if (params.reportType === 'charges_statement') {
          const chargeDate = normalizeDateString(cell(row, params.columnMapping, 'charge_date'));
          if (!chargeDate) throw new Error('Invalid or missing charge date.');
          const symbol = String(cell(row, params.columnMapping, 'trading_symbol') ?? '').trim();
          const contractId = symbol ? getOrCreateContract(db, userId, symbol) : null;
          const brokerTradeId = String(cell(row, params.columnMapping, 'broker_trade_id') ?? '').trim() || null;
          let addedAny = false;
          let skippedAny = false;

          for (const cField of CHARGE_FIELDS) {
            const val = parseFinancialNumber(cell(row, params.columnMapping, cField));
            if (val && val.gt(0)) {
              const scope = brokerTradeId ? 'trade' : 'daily';
              const fp = sha256(`CH|${scope}|${chargeDate}|${cField}|${toFixed4(val)}|${brokerTradeId || symbol || 'ALL'}`);
              const dup = db.prepare('SELECT id FROM charges WHERE user_id = ? AND fingerprint = ? LIMIT 1').get(userId, fp);
              if (dup) {
                skippedAny = true;
              } else {
                insertCharge.run(
                  newId(), userId, batchId, sourceRecordId, contractId, null,
                  brokerTradeId, chargeDate, cField, toFixed4(val), scope,
                  `Imported ${cField} from ${sourceFile.original_name}`, fp, isSynthetic ? 1 : 0, ts
                );
                addedAny = true;
              }
            }
          }
          // Fallback: if only total_charges mapped
          if (!addedAny && !skippedAny) {
            const tot = parseFinancialNumber(cell(row, params.columnMapping, 'total_charges'));
            if (tot && tot.gt(0)) {
              const fp = sha256(`CH|daily|${chargeDate}|other_charges|${toFixed4(tot)}|${symbol || 'ALL'}`);
              const dup = db.prepare('SELECT id FROM charges WHERE user_id = ? AND fingerprint = ? LIMIT 1').get(userId, fp);
              if (dup) skippedAny = true;
              else {
                insertCharge.run(
                  newId(), userId, batchId, sourceRecordId, contractId, null,
                  brokerTradeId, chargeDate, 'other_charges', toFixed4(tot), 'daily',
                  `Imported total charges from ${sourceFile.original_name}`, fp, isSynthetic ? 1 : 0, ts
                );
                addedAny = true;
              }
            }
          }

          if (addedAny) {
            insertedRows += 1;
            insertSourceRec.run(sourceRecordId, userId, batchId, sourceFile.id, rowNum, JSON.stringify(row), null, null, 'valid', null, ts);
          } else if (skippedAny) {
            duplicateRows += 1;
            insertSourceRec.run(sourceRecordId, userId, batchId, sourceFile.id, rowNum, JSON.stringify(row), null, null, 'duplicate', 'Duplicate charge entry skipped.', ts);
          } else {
            throw new Error('No positive charge amount found in row.');
          }
        } else if (params.reportType === 'fno_pnl') {
          // Broker-reported P&L rows go into reconciliation_records without double counting!
          const reconDate = normalizeDateString(cell(row, params.columnMapping, 'recon_date'));
          const brokerGross = parseFinancialNumber(cell(row, params.columnMapping, 'broker_gross_pnl'));
          if (!reconDate) throw new Error('Invalid or missing date.');
          if (!brokerGross) throw new Error('Invalid or missing broker gross P&L.');

          const brokerCh = parseFinancialNumber(cell(row, params.columnMapping, 'broker_charges'));
          const brokerNet = parseFinancialNumber(cell(row, params.columnMapping, 'broker_net_pnl')) || (brokerCh ? brokerGross.minus(brokerCh) : null);
          const symbol = String(cell(row, params.columnMapping, 'trading_symbol') ?? '').trim() || null;

          insertSourceRec.run(sourceRecordId, userId, batchId, sourceFile.id, rowNum, JSON.stringify(row), null, null, 'valid', null, ts);
          db.prepare(
            `INSERT INTO reconciliation_records (
               id, user_id, import_batch_id, recon_date, trading_symbol,
               broker_gross_pnl, broker_charges, broker_net_pnl, status, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'missing_calculated_data', ?)`
          ).run(
            newId(), userId, batchId, reconDate, symbol,
            toFixed2(brokerGross), brokerCh ? toFixed2(brokerCh) : null, brokerNet ? toFixed2(brokerNet) : null, ts
          );
          insertedRows += 1;
        } else {
          throw new Error(`Unsupported report type for auto-commit: ${params.reportType}`);
        }
      } catch (err: any) {
        failedRows += 1;
        const msg = err?.message || 'Row validation failed';
        errors.push({ rowNumber: rowNum, message: msg, raw: row });
        insertSourceRec.run(sourceRecordId, userId, batchId, sourceFile.id, rowNum, JSON.stringify(row), null, null, 'invalid', msg, ts);
      }
    }

    // Save reusable column mapping if requested
    if (params.saveMappingName?.trim()) {
      db.prepare(
        `INSERT INTO column_mappings (id, user_id, broker_name, report_type, mapping_name, mapping_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, broker_name, report_type, mapping_name)
         DO UPDATE SET mapping_json = excluded.mapping_json, updated_at = excluded.updated_at`
      ).run(
        newId(), userId, batch.broker_name, params.reportType,
        params.saveMappingName.trim(), JSON.stringify(params.columnMapping), ts, ts
      );
    }

    // Update source_file + batch status
    db.prepare('UPDATE source_files SET report_type = ?, column_mapping_json = ? WHERE id = ?').run(
      params.reportType, JSON.stringify(params.columnMapping), sourceFile.id
    );
    db.prepare(
      `UPDATE import_batches SET
         report_type = ?, status = 'committed', total_rows = ?, inserted_rows = ?,
         duplicate_rows = ?, failed_rows = ?, error_summary_json = ?, is_synthetic = ?, committed_at = ?
       WHERE id = ?`
    ).run(
      params.reportType, parsed.rows.length, insertedRows, duplicateRows, failedRows,
      JSON.stringify(errors.slice(0, 100)), isSynthetic ? 1 : 0, ts, batchId
    );

    db.prepare(
      'INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      newId(), userId, 'IMPORT_COMMITTED', 'import_batch', batchId,
      JSON.stringify({ reportType: params.reportType, insertedRows, duplicateRows, failedRows }), ts
    );
  });

  // Recalculate entire derived ledger safely
  recalculateUserLedger(db, userId);

  // Reconcile any reconciliation_records against freshly calculated daily_performance
  const reconRows = db
    .prepare('SELECT * FROM reconciliation_records WHERE user_id = ?')
    .all(userId) as Array<Record<string, any>>;

  for (const rec of reconRows) {
    const dp = db
      .prepare('SELECT * FROM daily_performance WHERE user_id = ? AND trade_date = ?')
      .get(userId, rec.recon_date) as Record<string, any> | undefined;
    const calcGross = D(dp?.gross_pnl || '0.00');
    const calcCharges = D(dp?.total_charges || '0.00');
    const calcNet = D(dp?.net_pnl || '0.00');
    const brokerGross = rec.broker_gross_pnl !== null ? D(rec.broker_gross_pnl) : null;
    const brokerNet = rec.broker_net_pnl !== null ? D(rec.broker_net_pnl) : null;

    let diff = ZERO;
    let status: 'matched' | 'discrepancy' | 'missing_calculated_data' = 'matched';
    if (!dp) {
      status = 'missing_calculated_data';
    } else if (brokerNet !== null) {
      diff = calcNet.minus(brokerNet);
      status = diff.abs().lte('0.05') ? 'matched' : 'discrepancy';
    } else if (brokerGross !== null) {
      diff = calcGross.minus(brokerGross);
      status = diff.abs().lte('0.05') ? 'matched' : 'discrepancy';
    }

    db.prepare(
      `UPDATE reconciliation_records SET
         calculated_gross_pnl = ?, calculated_charges = ?, calculated_net_pnl = ?,
         discrepancy_amount = ?, status = ?
       WHERE id = ?`
    ).run(toFixed2(calcGross), toFixed2(calcCharges), toFixed2(calcNet), toFixed2(diff), status, rec.id);

    reconciliationCount += 1;
    if (status === 'discrepancy') discrepancyCount += 1;
  }

  return {
    batchId,
    reportType: params.reportType,
    totalRows: parsed.rows.length,
    insertedRows,
    duplicateRows,
    failedRows,
    errors: errors.slice(0, 50),
    reconciliationCount,
    discrepancyCount,
  };
}

export function deleteImportBatch(db: DB, userId: string, batchId: string) {
  const batch = db
    .prepare('SELECT * FROM import_batches WHERE id = ? AND user_id = ?')
    .get(batchId, userId) as Record<string, any> | undefined;
  if (!batch) throw new AppError('Import batch not found', 404, 'NOT_FOUND');

  const files = db
    .prepare('SELECT stored_path FROM source_files WHERE import_batch_id = ? AND user_id = ?')
    .all(batchId, userId) as Array<{ stored_path: string }>;

  withTransaction(db, () => {
    // ON DELETE CASCADE cleans source_files, source_records, trade_executions, charges, capital_transactions, reconciliation_records
    db.prepare('DELETE FROM import_batches WHERE id = ? AND user_id = ?').run(batchId, userId);
    db.prepare(
      'INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(newId(), userId, 'IMPORT_DELETED', 'import_batch', batchId, JSON.stringify({ fileCount: files.length }), nowIso());
  });

  // Remove orphaned disk files safely inside upload dir
  const safeBase = path.resolve(config.uploadDir);
  for (const f of files) {
    try {
      const resolved = path.resolve(f.stored_path);
      if (resolved.startsWith(safeBase) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    } catch {
      // ignore fs cleanup errors
    }
  }

  recalculateUserLedger(db, userId);
}

