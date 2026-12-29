import * as XLSX from 'xlsx';
import { D, ZERO, normalizeDateString, parseFinancialNumber, toFixed2, toFixed4 } from './math';

export type GrowwPairedKind = 'groww_fno_pnl_xlsx' | 'groww_stocks_pnl_xlsx';

export interface ParsedGrowwTrade {
  rowNumber: number;
  segment: 'FNO' | 'EQ';
  tradingSymbol: string;
  isin: string | null;
  quantity: string;
  buyDate: string;
  buyPrice: string;
  buyValue: string;
  sellDate: string;
  sellPrice: string;
  sellValue: string;
  brokerRealisedPnl: string;
  remark: string | null;
  raw: Record<string, unknown>;
}

export interface ParsedGrowwReport {
  kind: GrowwPairedKind;
  statementTitle: string;
  periodStart: string | null;
  periodEnd: string | null;
  reportedGrossPnl: string;
  reportedTotalCharges: string;
  charges: Array<{ category: string; amount: string; label: string }>;
  trades: ParsedGrowwTrade[];
  headers: string[];
  sampleRows: Array<Record<string, unknown>>;
  warnings: string[];
}

export interface GenericParsedFile {
  headers: string[];
  rows: Array<Record<string, unknown>>;
  parserName: string;
  warnings: string[];
}

function mapGrowwChargeLabel(label: string): string | null {
  const l = label.toLowerCase().trim();
  if (l === 'brokerage') return 'brokerage';
  if (l === 'stt' || l.includes('securities transaction tax')) return 'stt';
  if (l.includes('gst')) return 'gst';
  if (l.includes('exchange transaction')) return 'exchange_charges';
  if (l.includes('sebi')) return 'sebi_charges';
  if (l.includes('stamp duty')) return 'stamp_duty';
  if (l.includes('clearing')) return 'clearing_charges';
  if (l.includes('ipft') || l.includes('dp charges') || l.includes('dp charge')) return 'other_charges';
  return null;
}

export function readMatrixFromBuffer(buffer: ArrayBuffer, fileName: string): { matrix: unknown[][]; isExcel: boolean } {
  const ext = fileName.toLowerCase().split('.').pop() || '';
  if (ext === 'xlsx' || ext === 'xls') {
    const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
    const first = wb.SheetNames[0];
    if (!first) return { matrix: [], isExcel: true };
    const ws = wb.Sheets[first];
    const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }) as unknown[][];
    return { matrix, isExcel: true };
  }
  const text = new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, '');
  const wb = XLSX.read(text, { type: 'string', raw: true });
  const first = wb.SheetNames[0];
  const ws = wb.Sheets[first];
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true }) as unknown[][];
  return { matrix, isExcel: false };
}

export function tryParseGrowwPairedFromMatrix(matrix: unknown[][]): ParsedGrowwReport | null {
  let kind: GrowwPairedKind | null = null;
  let statementTitle = '';

  for (let i = 0; i < Math.min(40, matrix.length); i++) {
    const row = matrix[i] || [];
    const joined = row.map((c) => String(c ?? '').trim()).join(' ').toLowerCase();
    if (joined.includes('p&l statement for futures & options')) {
      kind = 'groww_fno_pnl_xlsx';
      statementTitle = String(row[0] ?? '').trim();
      break;
    }
    if (joined.includes('p&l statement for stocks')) {
      kind = 'groww_stocks_pnl_xlsx';
      statementTitle = String(row[0] ?? '').trim();
      break;
    }
    if (joined.includes('scrip name') && joined.includes('buy date') && joined.includes('sell date') && joined.includes('realized p&l')) {
      kind = 'groww_fno_pnl_xlsx';
      break;
    }
    if (joined.includes('stock name') && joined.includes('isin') && joined.includes('buy date') && joined.includes('realised p&l')) {
      kind = 'groww_stocks_pnl_xlsx';
      break;
    }
  }
  if (!kind) return null;

  let inCharges = false;
  let inPnlSummary = false;
  let reportedGrossPnl = ZERO;
  let reportedTotalCharges = ZERO;
  const chargeTotals = new Map<string, { amount: typeof ZERO; label: string }>();

  const dateMatches = statementTitle.match(/(\d{1,2}[\s-][A-Za-z0-9]{2,3}[\s-]\d{4})/g) || [];
  const periodStart = dateMatches[0] ? normalizeDateString(dateMatches[0]) : null;
  const periodEnd = dateMatches[1] ? normalizeDateString(dateMatches[1]) : null;

  let headerRowIdx = -1;
  for (let i = 0; i < matrix.length; i++) {
    const row = matrix[i] || [];
    const first = String(row[0] ?? '').trim();
    const firstLower = first.toLowerCase();
    const secondVal = parseFinancialNumber(row[1]);

    if (firstLower === 'realised p&l' && secondVal !== null && kind === 'groww_stocks_pnl_xlsx') {
      reportedGrossPnl = secondVal;
      continue;
    }
    if (firstLower === 'realised p&l' || firstLower === 'p&l') {
      inPnlSummary = true;
      inCharges = false;
      continue;
    }
    if (firstLower === 'charges') {
      inCharges = true;
      inPnlSummary = false;
      continue;
    }
    if (firstLower.startsWith('realised trades')) {
      inCharges = false;
      inPnlSummary = false;
      continue;
    }
    if (inPnlSummary && firstLower === 'total' && secondVal !== null) {
      reportedGrossPnl = secondVal;
      inPnlSummary = false;
      continue;
    }
    if (inCharges) {
      if (firstLower === 'total' && secondVal !== null) {
        reportedTotalCharges = secondVal;
        inCharges = false;
        continue;
      }
      const cat = mapGrowwChargeLabel(first);
      if (cat && secondVal !== null && secondVal.gt(0)) {
        const cur = chargeTotals.get(cat) || { amount: ZERO, label: first };
        cur.amount = cur.amount.plus(secondVal);
        if (!chargeTotals.has(cat)) chargeTotals.set(cat, cur);
      }
      continue;
    }

    if (headerRowIdx === -1) {
      const joined = row.map((c) => String(c ?? '').trim().toLowerCase()).join('|');
      if (
        (kind === 'groww_fno_pnl_xlsx' && joined.includes('scrip name') && joined.includes('buy date') && joined.includes('sell date')) ||
        (kind === 'groww_stocks_pnl_xlsx' && joined.includes('stock name') && joined.includes('buy date') && joined.includes('sell date'))
      ) {
        headerRowIdx = i;
      }
    }
  }

  const trades: ParsedGrowwTrade[] = [];
  const headers =
    kind === 'groww_fno_pnl_xlsx'
      ? ['Scrip Name', 'Quantity', 'Buy Date', 'Buy Price', 'Buy Value', 'Sell Date', 'Sell Price', 'Sell Value', 'Realized P&L']
      : ['Stock name', 'ISIN', 'Quantity', 'Buy date', 'Buy price', 'Buy value', 'Sell date', 'Sell price', 'Sell value', 'Realised P&L', 'Remark'];

  const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  for (let i = startIdx; i < matrix.length; i++) {
    const r = matrix[i] || [];
    const first = String(r[0] ?? '').trim();
    const firstLower = first.toLowerCase();
    if (!first) continue;
    if (firstLower.startsWith('disclaimer')) break;
    if (['futures', 'options', 'scrip name', 'stock name', 'total'].includes(firstLower)) continue;

    if (kind === 'groww_fno_pnl_xlsx') {
      const qty = parseFinancialNumber(r[1]);
      const buyDate = normalizeDateString(r[2]);
      const buyPrice = parseFinancialNumber(r[3]);
      const buyValue = parseFinancialNumber(r[4]);
      const sellDate = normalizeDateString(r[5]);
      const sellPrice = parseFinancialNumber(r[6]);
      const sellValue = parseFinancialNumber(r[7]);
      const pnl = parseFinancialNumber(r[8]);
      if (!qty || qty.lte(0) || !buyDate || !sellDate || !buyPrice || !sellPrice) continue;

      const exactBuy = buyValue && buyValue.gte(0) ? buyValue.div(qty) : buyPrice;
      const exactSell = sellValue && sellValue.gte(0) ? sellValue.div(qty) : sellPrice;
      const raw: Record<string, unknown> = {
        'Scrip Name': first,
        Quantity: toFixed4(qty),
        'Buy Date': buyDate,
        'Buy Price': toFixed4(buyPrice),
        'Buy Value': buyValue ? toFixed2(buyValue) : toFixed2(qty.mul(buyPrice)),
        'Sell Date': sellDate,
        'Sell Price': toFixed4(sellPrice),
        'Sell Value': sellValue ? toFixed2(sellValue) : toFixed2(qty.mul(sellPrice)),
        'Realized P&L': pnl ? toFixed2(pnl) : toFixed2(exactSell.minus(exactBuy).mul(qty)),
      };
      trades.push({
        rowNumber: i + 1,
        segment: 'FNO',
        tradingSymbol: first,
        isin: null,
        quantity: toFixed4(qty),
        buyDate,
        buyPrice: exactBuy.toDecimalPlaces(6).toString(),
        buyValue: String(raw['Buy Value']),
        sellDate,
        sellPrice: exactSell.toDecimalPlaces(6).toString(),
        sellValue: String(raw['Sell Value']),
        brokerRealisedPnl: String(raw['Realized P&L']),
        remark: null,
        raw,
      });
    } else {
      const isin = String(r[1] ?? '').trim() || null;
      const qty = parseFinancialNumber(r[2]);
      const buyDate = normalizeDateString(r[3]);
      const buyPrice = parseFinancialNumber(r[4]);
      const buyValue = parseFinancialNumber(r[5]);
      const sellDate = normalizeDateString(r[6]);
      const sellPrice = parseFinancialNumber(r[7]);
      const sellValue = parseFinancialNumber(r[8]);
      const pnl = parseFinancialNumber(r[9]);
      const remark = String(r[10] ?? '').trim() || null;
      if (!qty || qty.lte(0) || !buyDate || !sellDate || !buyPrice || !sellPrice) continue;

      const raw: Record<string, unknown> = {
        'Stock name': first,
        ISIN: isin || '',
        Quantity: toFixed4(qty),
        'Buy date': buyDate,
        'Buy price': toFixed4(buyPrice),
        'Buy value': buyValue ? toFixed2(buyValue) : toFixed2(qty.mul(buyPrice)),
        'Sell date': sellDate,
        'Sell price': toFixed4(sellPrice),
        'Sell value': sellValue ? toFixed2(sellValue) : toFixed2(qty.mul(sellPrice)),
        'Realised P&L': pnl ? toFixed2(pnl) : toFixed2(sellPrice.minus(buyPrice).mul(qty)),
        Remark: remark || '',
      };
      trades.push({
        rowNumber: i + 1,
        segment: 'EQ',
        tradingSymbol: first,
        isin,
        quantity: toFixed4(qty),
        buyDate,
        buyPrice: toFixed4(buyPrice),
        buyValue: String(raw['Buy value']),
        sellDate,
        sellPrice: toFixed4(sellPrice),
        sellValue: String(raw['Sell value']),
        brokerRealisedPnl: String(raw['Realised P&L']),
        remark,
        raw,
      });
    }
  }

  if (reportedGrossPnl.eq(0) && trades.length > 0) {
    reportedGrossPnl = trades.reduce((acc, t) => acc.plus(D(t.brokerRealisedPnl)), ZERO);
  }
  const chargeSum = Array.from(chargeTotals.values()).reduce((acc, c) => acc.plus(c.amount), ZERO);
  if (reportedTotalCharges.eq(0) && chargeSum.gt(0)) {
    reportedTotalCharges = chargeSum;
  }

  return {
    kind,
    statementTitle: statementTitle || (kind === 'groww_fno_pnl_xlsx' ? 'Groww F&O P&L Report' : 'Groww Stocks P&L Report'),
    periodStart,
    periodEnd,
    reportedGrossPnl: toFixed2(reportedGrossPnl),
    reportedTotalCharges: toFixed2(reportedTotalCharges),
    charges: Array.from(chargeTotals.entries()).map(([category, v]) => ({
      category,
      amount: toFixed2(v.amount),
      label: v.label,
    })),
    trades,
    headers,
    sampleRows: trades.slice(0, 10).map((t) => t.raw),
    warnings: [
      `Verified Groww ${kind === 'groww_fno_pnl_xlsx' ? 'F&O' : 'Stocks'} P&L Statement parsed directly on your phone — ${trades.length} trade(s) and exact summary charges (₹${toFixed2(reportedTotalCharges)}).`,
    ],
  };
}

const KNOWN_HEADER_KEYWORDS = ['date', 'symbol', 'scrip', 'instrument', 'buy', 'sell', 'side', 'qty', 'quantity', 'price', 'amount', 'brokerage', 'stt', 'pnl', 'p&l'];

export function parseGenericFromMatrix(matrix: unknown[][], isExcel: boolean): GenericParsedFile {
  const cleaned = matrix.filter((r) => (r || []).some((c) => String(c ?? '').trim() !== ''));
  if (cleaned.length === 0) return { headers: [], rows: [], parserName: isExcel ? 'generic_xlsx' : 'generic_csv', warnings: ['File is empty.'] };

  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(20, cleaned.length); i++) {
    const row = cleaned[i] || [];
    const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '');
    if (nonEmpty.length < 2) continue;
    let score = nonEmpty.length * 0.5;
    for (const cell of nonEmpty) {
      const s = String(cell).toLowerCase();
      if (KNOWN_HEADER_KEYWORDS.some((kw) => s.includes(kw))) score += 3;
    }
    if (score > bestScore) { bestScore = score; bestIdx = i; }
  }

  const rawHeaders = cleaned[bestIdx].map((h, idx) => String(h ?? '').trim() || `column_${idx + 1}`);
  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const c = seen.get(h) || 0;
    seen.set(h, c + 1);
    return c === 0 ? h : `${h}_${c + 1}`;
  });

  const rows: Array<Record<string, unknown>> = [];
  for (let i = bestIdx + 1; i < cleaned.length; i++) {
    const r = cleaned[i] || [];
    const obj: Record<string, unknown> = {};
    let has = false;
    for (let j = 0; j < headers.length; j++) {
      const v = r[j] ?? '';
      if (String(v).trim() !== '') has = true;
      obj[headers[j]] = typeof v === 'string' ? v.trim() : v;
    }
    if (has) rows.push(obj);
  }
  return { headers, rows, parserName: isExcel ? 'generic_xlsx' : 'generic_csv', warnings: [] };
}

export function detectReportTypeFromHeaders(headers: string[]): 'trade_book' | 'fno_pnl' | 'funds_statement' | 'charges_statement' {
  const j = headers.map((h) => h.toLowerCase()).join(' | ');
  if (/(deposit|withdrawal|narration|utr|funds)/.test(j) && !/(strike|option)/.test(j)) return 'funds_statement';
  if (/(gross p&l|gross pnl|realised p&l|realized p&l|net p&l|net pnl)/.test(j)) return 'fno_pnl';
  if (/(brokerage|stt|stamp)/.test(j) && !/(side|buy\/sell|price|quantity|qty)/.test(j)) return 'charges_statement';
  return 'trade_book';
}

const ALIASES: Record<string, string[]> = {
  trade_date: ['trade_date', 'trade date', 'date', 'execution date', 'order date'],
  executed_at: ['executed_at', 'execution time', 'trade time', 'timestamp', 'datetime', 'time'],
  trading_symbol: ['trading_symbol', 'trading symbol', 'symbol', 'scrip name', 'scrip', 'stock name', 'contract'],
  side: ['side', 'type', 'buy/sell', 'trade type', 'action', 'direction'],
  quantity: ['quantity', 'qty', 'filled qty', 'executed qty', 'traded qty'],
  price: ['price', 'rate', 'trade price', 'avg price'],
  broker_order_id: ['broker_order_id', 'order id', 'order no'],
  broker_trade_id: ['broker_trade_id', 'trade id', 'trade no'],
  brokerage: ['brokerage', 'brok'],
  stt: ['stt'],
  gst: ['gst', 'igst', 'cgst', 'sgst'],
  exchange_charges: ['exchange_charges', 'exchange charges', 'transaction charges'],
  sebi_charges: ['sebi_charges', 'sebi charges'],
  stamp_duty: ['stamp_duty', 'stamp duty'],
  other_charges: ['other_charges', 'other charges'],
  tx_date: ['tx_date', 'date', 'txn date'],
  tx_type: ['tx_type', 'type', 'category'],
  amount: ['amount', 'value', 'net amount', 'amt'],
  direction: ['direction', 'in/out', 'dr/cr'],
  description: ['description', 'particulars', 'narration', 'remarks'],
  charge_date: ['charge_date', 'date'],
  recon_date: ['recon_date', 'date', 'sell date'],
  broker_gross_pnl: ['broker_gross_pnl', 'gross pnl', 'gross p&l', 'realised p&l', 'realized p&l', 'pnl'],
};

export function getRequiredFields(reportType: string): { required: string[]; optional: string[] } {
  if (reportType === 'funds_statement') {
    return { required: ['tx_date', 'amount'], optional: ['tx_type', 'direction', 'description'] };
  }
  if (reportType === 'charges_statement') {
    return { required: ['charge_date'], optional: ['brokerage', 'stt', 'gst', 'exchange_charges', 'sebi_charges', 'stamp_duty', 'other_charges'] };
  }
  if (reportType === 'fno_pnl') {
    return { required: ['recon_date', 'broker_gross_pnl'], optional: ['trading_symbol'] };
  }
  return {
    required: ['trade_date', 'trading_symbol', 'side', 'quantity', 'price'],
    optional: ['executed_at', 'broker_order_id', 'broker_trade_id', 'brokerage', 'stt', 'gst', 'exchange_charges', 'sebi_charges', 'stamp_duty', 'other_charges'],
  };
}

export function suggestMapping(headers: string[], reportType: string): Record<string, string> {
  const { required, optional } = getRequiredFields(reportType);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const used = new Set<string>();
  const map: Record<string, string> = {};
  for (const field of [...required, ...optional]) {
    const aliases = ALIASES[field] || [field];
    const match =
      headers.find((h) => !used.has(h) && aliases.some((a) => norm(a) === norm(h))) ||
      headers.find((h) => !used.has(h) && aliases.some((a) => a.length >= 4 && norm(h).includes(norm(a))));
    if (match) { map[field] = match; used.add(match); }
  }
  return map;
}
