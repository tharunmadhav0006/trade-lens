import ExcelJS from 'exceljs';
import { normalizeDateString } from '../core/dates.js';
import { D, ZERO, parseFinancialNumber, toFixed2, toFixed4 } from '../core/decimal.js';

export type GrowwPairedKind = 'groww_fno_pnl_xlsx' | 'groww_stocks_pnl_xlsx';

export interface GrowwPairedTrade {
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

export interface GrowwParsedReport {
  kind: GrowwPairedKind;
  statementTitle: string;
  periodStart: string | null;
  periodEnd: string | null;
  reportedGrossPnl: string;
  reportedTotalCharges: string;
  charges: Array<{ category: string; amount: string; label: string }>;
  trades: GrowwPairedTrade[];
  headers: string[];
  sampleRows: Array<Record<string, unknown>>;
  warnings: string[];
}

function cellToPrimitive(cell: unknown): unknown {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return cell;
  if (typeof cell === 'object') {
    const obj = cell as Record<string, any>;
    if ('result' in obj && obj.result !== undefined) return obj.result;
    if ('text' in obj && obj.text !== undefined) return obj.text;
    if (Array.isArray(obj.richText)) return obj.richText.map((t: any) => t.text).join('');
  }
  return cell;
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

/**
 * Detects and parses REAL Groww P&L XLSX statements:
 * - F&O P&L Report (`Trade Level` sheet with `Scrip Name`, `Quantity`, `Buy Date`, `Sell Date`, `Realized P&L`)
 * - Stocks P&L Report (`Trade Level` sheet with `Stock name`, `ISIN`, `Quantity`, `Buy date`, `Sell date`, `Realised P&L`)
 */
export async function tryParseGrowwPairedPnlXlsx(filePath: string): Promise<GrowwParsedReport | null> {
  if (!filePath.toLowerCase().endsWith('.xlsx')) return null;

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  if (!ws) return null;

  const rows: unknown[][] = [];
  for (let r = 1; r <= ws.rowCount; r++) {
    const rawVals = ws.getRow(r).values as unknown[];
    const arr = rawVals.slice(1).map(cellToPrimitive);
    rows.push(arr);
  }

  // Detect Groww F&O or Stocks P&L signature in top 40 rows
  let kind: GrowwPairedKind | null = null;
  let statementTitle = '';
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const joined = rows[i].map((c) => String(c ?? '').trim()).join(' ').toLowerCase();
    if (joined.includes('p&l statement for futures & options')) {
      kind = 'groww_fno_pnl_xlsx';
      statementTitle = String(rows[i][0] ?? '').trim();
      break;
    }
    if (joined.includes('p&l statement for stocks')) {
      kind = 'groww_stocks_pnl_xlsx';
      statementTitle = String(rows[i][0] ?? '').trim();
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

  // Extract Summary (Realised P&L + exact Charges)
  let inCharges = false;
  let inPnlSummary = false;
  let reportedGrossPnl = ZERO;
  let reportedTotalCharges = ZERO;
  const chargeTotals = new Map<string, { amount: typeof ZERO; label: string }>();

  const dateMatches = statementTitle.match(/(\d{1,2}[\s-][A-Za-z0-9]{2,3}[\s-]\d{4})/g) || [];
  const periodStart = dateMatches[0] ? normalizeDateString(dateMatches[0]) : null;
  const periodEnd = dateMatches[1] ? normalizeDateString(dateMatches[1]) : null;

  let headerRowIdx = -1;
  for (let i = 0; i < rows.length; i++) {
    const first = String(rows[i][0] ?? '').trim();
    const firstLower = first.toLowerCase();
    const secondVal = parseFinancialNumber(rows[i][1]);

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
        const existing = chargeTotals.get(cat) || { amount: ZERO, label: first };
        existing.amount = existing.amount.plus(secondVal);
        if (!chargeTotals.has(cat)) chargeTotals.set(cat, existing);
      }
      continue;
    }

    if (headerRowIdx === -1) {
      const joined = rows[i].map((c) => String(c ?? '').trim().toLowerCase()).join('|');
      if (
        (kind === 'groww_fno_pnl_xlsx' && joined.includes('scrip name') && joined.includes('buy date') && joined.includes('sell date')) ||
        (kind === 'groww_stocks_pnl_xlsx' && joined.includes('stock name') && joined.includes('buy date') && joined.includes('sell date'))
      ) {
        headerRowIdx = i;
      }
    }
  }

  // Extract trade rows across Futures/Options (or Stocks) subsections until Disclaimer:
  const trades: GrowwPairedTrade[] = [];
  const headers =
    kind === 'groww_fno_pnl_xlsx'
      ? ['Scrip Name', 'Quantity', 'Buy Date', 'Buy Price', 'Buy Value', 'Sell Date', 'Sell Price', 'Sell Value', 'Realized P&L']
      : ['Stock name', 'ISIN', 'Quantity', 'Buy date', 'Buy price', 'Buy value', 'Sell date', 'Sell price', 'Sell value', 'Realised P&L', 'Remark'];

  const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i];
    const first = String(r[0] ?? '').trim();
    const firstLower = first.toLowerCase();
    if (!first) continue;
    if (firstLower.startsWith('disclaimer')) break;
    // Skip subsection headers & repeated column headers
    if (
      firstLower === 'futures' ||
      firstLower === 'options' ||
      firstLower === 'scrip name' ||
      firstLower === 'stock name' ||
      firstLower === 'total'
    ) {
      continue;
    }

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

      // Use exact Buy Value / Qty and Sell Value / Qty when available so FIFO gross P&L matches Groww down to ₹0.00
      const exactBuyPrice = buyValue && buyValue.gte(0) ? buyValue.div(qty) : buyPrice;
      const exactSellPrice = sellValue && sellValue.gte(0) ? sellValue.div(qty) : sellPrice;

      const rawObj: Record<string, unknown> = {
        'Scrip Name': first,
        Quantity: toFixed4(qty),
        'Buy Date': buyDate,
        'Buy Price': toFixed4(buyPrice),
        'Buy Value': buyValue ? toFixed2(buyValue) : toFixed2(qty.mul(buyPrice)),
        'Sell Date': sellDate,
        'Sell Price': toFixed4(sellPrice),
        'Sell Value': sellValue ? toFixed2(sellValue) : toFixed2(qty.mul(sellPrice)),
        'Realized P&L': pnl ? toFixed2(pnl) : toFixed2(sellPrice.minus(buyPrice).mul(qty)),
      };

      trades.push({
        rowNumber: i + 1,
        segment: 'FNO',
        tradingSymbol: first,
        isin: null,
        quantity: toFixed4(qty),
        buyDate,
        buyPrice: exactBuyPrice.toDecimalPlaces(6).toString(),
        buyValue: String(rawObj['Buy Value']),
        sellDate,
        sellPrice: exactSellPrice.toDecimalPlaces(6).toString(),
        sellValue: String(rawObj['Sell Value']),
        brokerRealisedPnl: String(rawObj['Realized P&L']),
        remark: null,
        raw: rawObj,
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

      const rawObj: Record<string, unknown> = {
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
        buyValue: String(rawObj['Buy value']),
        sellDate,
        sellPrice: toFixed4(sellPrice),
        sellValue: String(rawObj['Sell value']),
        brokerRealisedPnl: String(rawObj['Realised P&L']),
        remark,
        raw: rawObj,
      });
    }
  }

  // Fallback totals if summary wasn't present
  if (reportedGrossPnl.eq(0) && trades.length > 0) {
    reportedGrossPnl = trades.reduce((acc, t) => acc.plus(D(t.brokerRealisedPnl)), ZERO);
  }
  const chargeSum = Array.from(chargeTotals.values()).reduce((acc, c) => acc.plus(c.amount), ZERO);
  if (reportedTotalCharges.eq(0) && chargeSum.gt(0)) {
    reportedTotalCharges = chargeSum;
  }

  const warnings: string[] = [
    `Verified Groww ${kind === 'groww_fno_pnl_xlsx' ? 'F&O' : 'Stocks'} P&L Statement detected — ${trades.length} paired round-trip trade(s) and exact summary charges (₹${toFixed2(reportedTotalCharges)}) extracted automatically.`,
  ];
  if (kind === 'groww_stocks_pnl_xlsx') {
    warnings.push('Note: This is a Stocks (Equity) P&L statement. TradeLedger will import it accurately under segment EQ and include exact charges.');
  }
  warnings.push('Groww reports charges at the statement summary level (not per-trade); total charges are preserved verbatim and proportionally allocated to trade lots (labeled ALLOCATED).');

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
    warnings,
  };
}
