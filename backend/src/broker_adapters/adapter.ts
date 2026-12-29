export type ReportType =
  | 'trade_book'
  | 'fno_pnl'
  | 'contract_note'
  | 'funds_statement'
  | 'positions'
  | 'charges_statement';

export interface BrokerAdapter {
  name: string;
  brokerName: string;
  verified: boolean;
  notes: string;
  detectReportType(headers: string[]): ReportType;
  suggestColumnMapping(headers: string[], reportType: ReportType): Record<string, string>;
}

const CANONICAL_ALIASES: Record<string, string[]> = {
  trade_date: ['trade_date', 'trade date', 'execution date', 'date', 'txn date', 'transaction date', 'order date'],
  executed_at: ['executed_at', 'execution time', 'trade time', 'order execution time', 'timestamp', 'date time', 'datetime', 'time'],
  trading_symbol: ['trading_symbol', 'trading symbol', 'symbol', 'contract', 'scrip', 'scrip name', 'stock name', 'contract name', 'description'],
  instrument: ['instrument', 'underlying', 'index', 'instrument name'],
  exchange: ['exchange', 'exch'],
  segment: ['segment', 'market segment', 'product'],
  expiry_date: ['expiry_date', 'expiry date', 'expiry', 'exp date'],
  strike_price: ['strike_price', 'strike price', 'strike'],
  option_type: ['option_type', 'option type', 'ce/pe', 'call/put', 'opt type', 'right'],
  side: ['side', 'type', 'buy/sell', 'trade type', 'action', 'direction', 'txn type', 'transaction type'],
  quantity: ['quantity', 'qty', 'filled qty', 'executed qty', 'traded qty', 'volume', 'net qty'],
  price: ['price', 'rate', 'trade price', 'avg price', 'execution price', 'average price'],
  broker_order_id: ['broker_order_id', 'order id', 'order_id', 'order no', 'order number'],
  broker_trade_id: ['broker_trade_id', 'trade id', 'trade_id', 'trade no', 'trade number', 'execution id'],
  brokerage: ['brokerage', 'brok'],
  stt: ['stt', 'securities transaction tax'],
  gst: ['gst', 'igst', 'cgst', 'sgst', 'service tax'],
  exchange_charges: ['exchange_charges', 'exchange txn charges', 'exchange charges', 'transaction charges', 'exch charges'],
  sebi_charges: ['sebi_charges', 'sebi turnover charges', 'sebi charges', 'sebi fees'],
  stamp_duty: ['stamp_duty', 'stamp duty', 'stamp charges'],
  clearing_charges: ['clearing_charges', 'clearing charges'],
  other_charges: ['other_charges', 'other charges', 'misc charges'],
  total_charges: ['total_charges', 'total charges', 'charges', 'total tax'],
  is_settlement: ['is_settlement', 'settlement'],
  // Funds fields
  tx_date: ['tx_date', 'date', 'txn date', 'transaction date', 'value date'],
  tx_type: ['tx_type', 'type', 'category', 'transaction type'],
  amount: ['amount', 'value', 'net amount', 'amt', 'credit', 'debit'],
  direction: ['direction', 'dr/cr', 'in/out', 'flow'],
  description: ['description', 'particulars', 'narration', 'remarks', 'notes'],
  reference_id: ['reference_id', 'ref id', 'utr', 'reference', 'reference no'],
  available_cash: ['available_cash', 'available cash', 'cash balance', 'balance'],
  used_margin: ['used_margin', 'used margin', 'margin used'],
  // Charges / Reconciliation fields
  charge_date: ['charge_date', 'date', 'trade date', 'bill date'],
  recon_date: ['recon_date', 'date', 'exit date', 'trade date', 'sell date'],
  broker_gross_pnl: ['broker_gross_pnl', 'gross pnl', 'gross p&l', 'realised pnl', 'realized p&l', 'profit/loss', 'pnl', 'p&l'],
  broker_charges: ['broker_charges', 'total charges', 'charges', 'taxes'],
  broker_net_pnl: ['broker_net_pnl', 'net pnl', 'net p&l', 'net profit'],
};

const REPORT_REQUIRED_FIELDS: Record<ReportType, string[]> = {
  trade_book: ['trade_date', 'trading_symbol', 'side', 'quantity', 'price'],
  contract_note: ['trade_date', 'trading_symbol', 'side', 'quantity', 'price'],
  funds_statement: ['tx_date', 'amount'],
  charges_statement: ['charge_date'],
  fno_pnl: ['recon_date', 'broker_gross_pnl'],
  positions: ['trading_symbol', 'quantity', 'price'],
};

export function getCanonicalFieldsForReport(reportType: ReportType): {
  required: string[];
  optional: string[];
} {
  const required = REPORT_REQUIRED_FIELDS[reportType];
  const allByType: Record<ReportType, string[]> = {
    trade_book: [
      'trade_date', 'executed_at', 'trading_symbol', 'instrument', 'exchange', 'segment',
      'expiry_date', 'strike_price', 'option_type', 'side', 'quantity', 'price',
      'broker_order_id', 'broker_trade_id', 'brokerage', 'stt', 'gst', 'exchange_charges',
      'sebi_charges', 'stamp_duty', 'clearing_charges', 'other_charges', 'is_settlement',
    ],
    contract_note: [
      'trade_date', 'executed_at', 'trading_symbol', 'instrument', 'exchange', 'segment',
      'expiry_date', 'strike_price', 'option_type', 'side', 'quantity', 'price',
      'broker_order_id', 'broker_trade_id', 'brokerage', 'stt', 'gst', 'exchange_charges',
      'sebi_charges', 'stamp_duty', 'clearing_charges', 'other_charges', 'is_settlement',
    ],
    funds_statement: ['tx_date', 'tx_type', 'amount', 'direction', 'description', 'reference_id', 'available_cash', 'used_margin'],
    charges_statement: ['charge_date', 'brokerage', 'stt', 'gst', 'exchange_charges', 'sebi_charges', 'stamp_duty', 'clearing_charges', 'other_charges', 'total_charges', 'trading_symbol', 'broker_trade_id'],
    fno_pnl: ['recon_date', 'trading_symbol', 'broker_gross_pnl', 'broker_charges', 'broker_net_pnl'],
    positions: ['trading_symbol', 'quantity', 'price', 'side', 'expiry_date', 'strike_price', 'option_type'],
  };
  const optional = allByType[reportType].filter((f) => !required.includes(f));
  return { required, optional };
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export class GenericAdapter implements BrokerAdapter {
  name = 'generic_adapter';
  brokerName = 'Generic';
  verified = true;
  notes = 'Flexible generic CSV/XLSX column-mapping adapter.';

  detectReportType(headers: string[]): ReportType {
    const joined = headers.map((h) => h.toLowerCase()).join(' | ');
    if (/(deposit|withdrawal|narration|particulars|utr|funds|margin)/.test(joined) && !/(strike|option)/.test(joined)) {
      return 'funds_statement';
    }
    if (/(gross p&l|gross pnl|realised p&l|realized p&l|realised pnl|realized pnl|net p&l|net pnl)/.test(joined)) {
      return 'fno_pnl';
    }
    if (/(brokerage|stt|stamp)/.test(joined) && !/(side|buy\/sell|price|quantity|qty)/.test(joined)) {
      return 'charges_statement';
    }
    if (/(brokerage|stt|gst)/.test(joined) && /(side|buy\/sell|quantity|qty)/.test(joined)) {
      return 'contract_note';
    }
    return 'trade_book';
  }

  suggestColumnMapping(headers: string[], reportType: ReportType): Record<string, string> {
    const { required, optional } = getCanonicalFieldsForReport(reportType);
    const fields = [...required, ...optional];
    const mapping: Record<string, string> = {};
    const usedHeaders = new Set<string>();

    for (const field of fields) {
      const aliases = CANONICAL_ALIASES[field] || [field];
      // Exact normalized match first
      let matched = headers.find((h) => !usedHeaders.has(h) && aliases.some((a) => norm(a) === norm(h)));
      // Substring fallback only for specific non-generic headers
      if (!matched) {
        matched = headers.find(
          (h) => !usedHeaders.has(h) && aliases.some((a) => a.length >= 4 && norm(h).includes(norm(a)))
        );
      }
      if (matched) {
        mapping[field] = matched;
        usedHeaders.add(matched);
      }
    }
    return mapping;
  }
}

/**
 * Groww-specific adapter scaffold.
 * IMPORTANT: Real Groww export files have not yet been supplied.
 * Do NOT claim Groww format compatibility is verified until actual reports are tested.
 */
export class GrowwAdapter extends GenericAdapter {
  override name = 'groww_adapter_unverified';
  override brokerName = 'Groww';
  override verified = false;
  override notes =
    'Unverified Groww adapter interface — falls back to flexible column mapping until actual Groww CSV/XLSX/PDF sample files are provided and verified.';
}

export function getAdapter(brokerName?: string): BrokerAdapter {
  if ((brokerName || '').toLowerCase() === 'groww') {
    return new GrowwAdapter();
  }
  return new GenericAdapter();
}

