import ExcelJS from 'exceljs';
import type { DB } from '../db/database.js';
import { nowIso, withTransaction } from '../db/database.js';
import { recalculateUserLedger } from '../calculations/ledgerEngine.js';

function escapeCsvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const head = headers.map(escapeCsvCell).join(',');
  const body = rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(','));
  return [head, ...body].join('\n');
}

export async function buildXlsxBuffer(
  sheetName: string,
  headers: string[],
  rows: Array<Record<string, unknown>>,
  metadata?: string[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Trade Lens';
  const ws = wb.addWorksheet(sheetName.slice(0, 31));
  if (metadata && metadata.length > 0) {
    for (const line of metadata) {
      ws.addRow([line]);
    }
    ws.addRow([]);
  }
  const hRow = ws.addRow(headers);
  hRow.font = { bold: true };
  for (const r of rows) {
    ws.addRow(headers.map((h) => r[h] ?? ''));
  }
  ws.columns.forEach((col) => {
    col.width = 18;
  });
  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

const BACKUP_TABLES = [
  'user_settings',
  'broker_accounts',
  'column_mappings',
  'instruments',
  'contracts',
  'import_batches',
  'orders',
  'trade_executions',
  'charges',
  'capital_transactions',
  'market_price_snapshots',
  'journal_entries',
  'risk_settings',
  'reconciliation_records',
] as const;

export function exportUserBackupJson(db: DB, userId: string) {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  for (const t of BACKUP_TABLES) {
    tables[t] = db.prepare(`SELECT * FROM ${t} WHERE user_id = ?`).all(userId) as Array<Record<string, unknown>>;
  }
  return {
    app: 'Trade Lens',
    schemaVersion: 1,
    exportedAt: nowIso(),
    tables,
  };
}

export function restoreUserBackupJson(db: DB, userId: string, payload: any) {
  if (!payload || (payload.app !== 'Trade Lens' && payload.app !== 'TradeLedger') || !payload.tables || typeof payload.tables !== 'object') {
    throw new Error('Invalid Trade Lens backup file.');
  }

  withTransaction(db, () => {
    // Delete existing user data in reverse dependency order
    const delOrder = [
      'charge_allocations',
      'matched_trade_lots',
      'positions',
      'daily_performance',
      'account_snapshots',
      'reconciliation_records',
      'journal_attachments',
      'journal_entries',
      'market_price_snapshots',
      'capital_transactions',
      'charges',
      'trade_executions',
      'orders',
      'source_records',
      'source_files',
      'import_batches',
      'contracts',
      'instruments',
      'column_mappings',
      'broker_accounts',
      'risk_settings',
    ];
    for (const t of delOrder) {
      db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(userId);
    }

    for (const t of BACKUP_TABLES) {
      if (t === 'user_settings') {
        const settingsRow = (payload.tables[t] || [])[0];
        if (settingsRow) {
          db.prepare('DELETE FROM user_settings WHERE user_id = ?').run(userId);
          const cols = Object.keys(settingsRow).filter((c) => c !== 'user_id');
          const placeholders = cols.map(() => '?').join(', ');
          db.prepare(`INSERT INTO user_settings (user_id, ${cols.join(', ')}) VALUES (?, ${placeholders})`).run(
            userId,
            ...cols.map((c) => settingsRow[c])
          );
        }
        continue;
      }
      const rows = Array.isArray(payload.tables[t]) ? payload.tables[t] : [];
      for (const r of rows) {
        const cols = Object.keys(r).filter((c) => c !== 'user_id');
        // Force user_id to authenticated user for strict isolation
        const safeRow = cols.map((c) => (r[c] === undefined ? null : r[c]));
        const placeholders = cols.map(() => '?').join(', ');
        db.prepare(`INSERT OR REPLACE INTO ${t} (user_id, ${cols.join(', ')}) VALUES (?, ${placeholders})`).run(
          userId,
          ...safeRow
        );
      }
    }
  });

  recalculateUserLedger(db, userId);
}

