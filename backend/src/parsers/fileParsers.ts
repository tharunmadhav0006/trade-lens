import fs from 'node:fs';
import { parse as parseCsvSync } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { AppError } from '../core/errors.js';

export interface ParsedTableResult {
  headers: string[];
  rows: Array<Record<string, unknown>>;
  parserName: string;
  warnings: string[];
  rawTextPreview?: string;
}

const KNOWN_HEADER_KEYWORDS = [
  'date', 'symbol', 'scrip', 'instrument', 'contract', 'buy', 'sell', 'side',
  'type', 'qty', 'quantity', 'price', 'rate', 'order', 'trade', 'brokerage',
  'stt', 'gst', 'stamp', 'pnl', 'p&l', 'profit', 'loss', 'amount', 'deposit', 'withdrawal',
];

function detectHeaderRowIndex(matrix: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(matrix.length, 20);
  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i] || [];
    const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '');
    if (nonEmpty.length < 2) continue;
    let score = nonEmpty.length * 0.5;
    for (const cell of nonEmpty) {
      const s = String(cell).toLowerCase();
      if (KNOWN_HEADER_KEYWORDS.some((kw) => s.includes(kw))) {
        score += 3;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function matrixToObjects(matrix: unknown[][]): { headers: string[]; rows: Array<Record<string, unknown>> } {
  const cleaned = matrix.filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
  if (cleaned.length === 0) return { headers: [], rows: [] };

  const headerIdx = detectHeaderRowIndex(cleaned);
  const rawHeaders = cleaned[headerIdx].map((h, idx) => {
    const s = String(h ?? '').trim();
    return s || `column_${idx + 1}`;
  });

  // Deduplicate header names
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) || 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h}_${count + 1}`;
  });

  const rows: Array<Record<string, unknown>> = [];
  for (let i = headerIdx + 1; i < cleaned.length; i++) {
    const r = cleaned[i];
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    for (let j = 0; j < headers.length; j++) {
      const v = r[j] ?? '';
      if (String(v).trim() !== '') hasValue = true;
      obj[headers[j]] = typeof v === 'string' ? v.trim() : v;
    }
    if (hasValue) rows.push(obj);
  }
  return { headers, rows };
}

export function parseCsvBuffer(buffer: Buffer): ParsedTableResult {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '' && !l.trim().startsWith('#'));
  if (lines.length === 0) {
    return { headers: [], rows: [], parserName: 'generic_csv', warnings: ['CSV file is empty.'] };
  }
  // Auto-detect delimiter from first non-comment line
  const sample = lines[0];
  const commaCount = (sample.match(/,/g) || []).length;
  const semiCount = (sample.match(/;/g) || []).length;
  const tabCount = (sample.match(/\t/g) || []).length;
  const delimiter = tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const matrix = parseCsvSync(lines.join('\n'), {
    delimiter,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
  }) as unknown[][];

  const { headers, rows } = matrixToObjects(matrix);
  return {
    headers,
    rows,
    parserName: 'generic_csv',
    warnings: rows.length === 0 ? ['No data rows found after header row.'] : [],
  };
}

export async function parseXlsxFile(filePath: string): Promise<ParsedTableResult> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  if (!ws) {
    return { headers: [], rows: [], parserName: 'generic_xlsx', warnings: ['Workbook has no worksheets.'] };
  }
  const matrix: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = row.values as unknown[];
    // ExcelJS row.values is 1-indexed
    const rowArr = vals.slice(1).map((cell) => {
      if (cell && typeof cell === 'object' && 'result' in (cell as any)) return (cell as any).result;
      if (cell && typeof cell === 'object' && 'text' in (cell as any)) return (cell as any).text;
      if (cell instanceof Date) return cell;
      return cell ?? '';
    });
    matrix.push(rowArr);
  });

  const { headers, rows } = matrixToObjects(matrix);
  const warnings: string[] = [];
  if (wb.worksheets.length > 1) {
    warnings.push(`Workbook has ${wb.worksheets.length} sheets. Parsed first sheet: "${ws.name}".`);
  }
  return { headers, rows, parserName: 'generic_xlsx', warnings };
}

export async function parsePdfFile(filePath: string): Promise<ParsedTableResult> {
  const warnings = [
    'PDF structured extraction foundation active. Because Groww contract-note PDF layouts have not been provided yet, exact automatic PDF table parsing is unverified. Export CSV/XLSX from your broker for guaranteed precision, or inspect the extracted text preview below.',
  ];
  try {
    const pdfParseMod = await import('pdf-parse/lib/pdf-parse.js');
    const pdfParse = pdfParseMod.default || pdfParseMod;
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);
    const rawText = String(data.text || '').trim();
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rows = lines.slice(0, 50).map((line, idx) => ({
      line_number: idx + 1,
      raw_text: line,
    }));
    return {
      headers: ['line_number', 'raw_text'],
      rows,
      parserName: 'pdf_text_foundation',
      warnings,
      rawTextPreview: rawText.slice(0, 4000),
    };
  } catch (err: any) {
    return {
      headers: ['line_number', 'raw_text'],
      rows: [],
      parserName: 'pdf_text_foundation',
      warnings: [...warnings, `PDF read note: ${err?.message || 'Unable to decode PDF stream'}`],
    };
  }
}

export async function parseUploadedFile(filePath: string, originalName: string): Promise<ParsedTableResult> {
  const ext = originalName.toLowerCase().split('.').pop() || '';
  if (ext === 'csv' || ext === 'txt') {
    const buf = fs.readFileSync(filePath);
    return parseCsvBuffer(buf);
  }
  if (ext === 'xlsx') {
    return parseXlsxFile(filePath);
  }
  if (ext === 'xls') {
    throw new AppError(
      'Legacy binary .xls files require conversion to .xlsx or .csv before parsing in this runtime. Please re-save the report as .xlsx or .csv and re-upload.',
      415,
      'XLS_CONVERSION_REQUIRED'
    );
  }
  if (ext === 'pdf') {
    return parsePdfFile(filePath);
  }
  throw new AppError(`Unsupported file extension ".${ext}". Allowed: CSV, XLSX, XLS, PDF.`, 415, 'UNSUPPORTED_FILE');
}

