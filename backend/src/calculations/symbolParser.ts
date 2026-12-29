import { normalizeDateString } from '../core/dates.js';

export interface ParsedSymbolInfo {
  instrument: string;
  expiryDate: string;
  strikePrice: string;
  optionType: 'CE' | 'PE' | 'FUT' | 'EQ';
  segment: string;
  exchange: string;
}

const KNOWN_INDICES = ['BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'NIFTYNXT50', 'NIFTY', 'SENSEX', 'BANKEX'];

export function parseContractSymbol(
  tradingSymbol: string,
  overrides?: {
    instrument?: string | null;
    expiryDate?: string | null;
    strikePrice?: string | number | null;
    optionType?: string | null;
    segment?: string | null;
    exchange?: string | null;
  }
): ParsedSymbolInfo {
  const clean = tradingSymbol.trim().toUpperCase().replace(/\s+/g, ' ');
  let instrument = overrides?.instrument?.trim().toUpperCase() || '';
  let expiryDate = overrides?.expiryDate ? normalizeDateString(overrides.expiryDate) || '' : '';
  let strikePrice = overrides?.strikePrice !== undefined && overrides?.strikePrice !== null && String(overrides.strikePrice).trim() !== ''
    ? String(overrides.strikePrice).trim()
    : '';
  let optionTypeRaw = overrides?.optionType?.trim().toUpperCase() || '';
  let exchange = overrides?.exchange?.trim().toUpperCase() || '';
  const segment = overrides?.segment?.trim().toUpperCase() || 'FNO';

  // Detect instrument from symbol if missing
  if (!instrument) {
    const matchedIdx = KNOWN_INDICES.find((idx) => clean.startsWith(idx));
    if (matchedIdx) {
      instrument = matchedIdx;
    } else {
      instrument = clean.split(/[\s\d-]/)[0] || clean;
    }
  }

  // Detect option type (supports CE/PE/FUT/EQ plus Groww "Call"/"Put")
  let optionType: 'CE' | 'PE' | 'FUT' | 'EQ' = segment === 'EQ' || segment === 'EQUITY' ? 'EQ' : 'FUT';
  if (optionTypeRaw === 'CE' || optionTypeRaw === 'CALL' || optionTypeRaw === 'C') {
    optionType = 'CE';
  } else if (optionTypeRaw === 'PE' || optionTypeRaw === 'PUT' || optionTypeRaw === 'P') {
    optionType = 'PE';
  } else if (optionTypeRaw === 'FUT' || optionTypeRaw === 'FUTURE' || optionTypeRaw === 'FUTURES') {
    optionType = 'FUT';
  } else if (optionTypeRaw === 'EQ' || optionTypeRaw === 'EQUITY') {
    optionType = 'EQ';
  } else if (segment === 'EQ' || segment === 'EQUITY') {
    optionType = 'EQ';
  } else {
    if (/\b(?:CE|CALL)\b$/.test(clean) || /CE$/.test(clean)) optionType = 'CE';
    else if (/\b(?:PE|PUT)\b$/.test(clean) || /PE$/.test(clean)) optionType = 'PE';
    else if (/\bFUT\b/.test(clean)) optionType = 'FUT';
  }

  // Try extracting strike price from spaced format: "NIFTY 22 DEC 26 25850 Put" or "NIFTY 31DEC26 24500 CE"
  if (!strikePrice && (optionType === 'CE' || optionType === 'PE')) {
    const m = clean.match(/(\d+(?:\.\d+)?)\s*(?:CE|PE|CALL|PUT)$/);
    if (m) strikePrice = m[1];
  }

  // Try extracting expiry like "22 DEC 26", "31DEC26", or "2026-12-31"
  if (!expiryDate && (optionType === 'CE' || optionType === 'PE' || optionType === 'FUT')) {
    const iso = clean.match(/(\d{4}-\d{2}-\d{2})/);
    if (iso) {
      expiryDate = iso[1];
    } else {
      const spaced = clean.match(/\b(\d{1,2})\s+([A-Z]{3})\s+(\d{2,4})\b/);
      if (spaced) {
        expiryDate = normalizeDateString(`${spaced[1]} ${spaced[2]} ${spaced[3]}`) || '';
      } else {
        const ddMmmYy = clean.match(/\b(\d{1,2})([A-Z]{3})(\d{2,4})\b/);
        if (ddMmmYy) {
          expiryDate = normalizeDateString(`${ddMmmYy[1]} ${ddMmmYy[2]} ${ddMmmYy[3]}`) || '';
        }
      }
    }
  }

  // Default exchange based on BSE indices vs NSE
  if (!exchange) {
    exchange = instrument === 'SENSEX' || instrument === 'BANKEX' ? 'BSE' : 'NSE';
  }

  return {
    instrument,
    expiryDate: optionType === 'EQ' ? '' : expiryDate,
    strikePrice: optionType === 'FUT' || optionType === 'EQ' ? '' : strikePrice,
    optionType,
    segment,
    exchange,
  };
}

export function buildContractKey(info: {
  exchange: string;
  segment: string;
  instrument: string;
  expiryDate: string;
  strikePrice: string;
  optionType: string;
  tradingSymbol: string;
}): string {
  // Include tradingSymbol fallback only when expiry/strike are both absent to avoid conflating distinct contracts
  const base = `${info.exchange}|${info.segment}|${info.instrument}|${info.expiryDate}|${info.strikePrice}|${info.optionType}`;
  if (!info.expiryDate && !info.strikePrice) {
    return `${base}|${info.tradingSymbol.trim().toUpperCase().replace(/\s+/g, ' ')}`;
  }
  return base;
}

