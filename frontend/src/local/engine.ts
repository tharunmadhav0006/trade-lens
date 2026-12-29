import { D, ZERO, Decimal, formatINRPlain, normalizeDateString, newId, toFixed2, toFixed4, toNum, todayIst } from './math';
import type {
  LocalDailyPerformance,
  LocalDatabase,
  LocalExecution,
  LocalMatchedLot,
  LocalRiskSettings,
} from './types';

const KNOWN_INDICES = ['BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'NIFTYNXT50', 'NIFTY', 'SENSEX', 'BANKEX'];

export function parseSymbolLocal(
  tradingSymbol: string,
  overrides?: { segment?: string; optionType?: string }
) {
  const clean = tradingSymbol.trim().toUpperCase().replace(/\s+/g, ' ');
  const segment = overrides?.segment?.toUpperCase() || 'FNO';
  const matchedIdx = KNOWN_INDICES.find((i) => clean.startsWith(i));
  const instrument = matchedIdx || clean.split(/[\s\d-]/)[0] || clean;
  let optionType: 'CE' | 'PE' | 'FUT' | 'EQ' = segment === 'EQ' ? 'EQ' : 'FUT';
  if (overrides?.optionType === 'EQ' || segment === 'EQ') optionType = 'EQ';
  else if (/\b(?:CE|CALL)\b$/.test(clean) || /CE$/.test(clean)) optionType = 'CE';
  else if (/\b(?:PE|PUT)\b$/.test(clean) || /PE$/.test(clean)) optionType = 'PE';

  let strikePrice = '';
  if (optionType === 'CE' || optionType === 'PE') {
    const m = clean.match(/(\d+(?:\.\d+)?)\s*(?:CE|PE|CALL|PUT)$/);
    if (m) strikePrice = m[1];
  }
  let expiryDate = '';
  if (optionType !== 'EQ') {
    const spaced = clean.match(/\b(\d{1,2})\s+([A-Z]{3})\s+(\d{2,4})\b/);
    if (spaced) expiryDate = normalizeDateString(`${spaced[1]} ${spaced[2]} ${spaced[3]}`) || '';
    else {
      const compact = clean.match(/\b(\d{1,2})([A-Z]{3})(\d{2,4})\b/);
      if (compact) expiryDate = normalizeDateString(`${compact[1]} ${compact[2]} ${compact[3]}`) || '';
    }
  }
  const exchange = instrument === 'SENSEX' || instrument === 'BANKEX' ? 'BSE' : 'NSE';
  const base = `${exchange}|${segment}|${instrument}|${expiryDate}|${strikePrice}|${optionType}`;
  const contractKey = !expiryDate && !strikePrice ? `${base}|${clean}` : base;
  return { instrument, expiryDate, strikePrice, optionType, segment, exchange, contractKey, tradingSymbol: clean };
}

function classifyCharge(cat: string): 'brokerage' | 'taxes' | 'other' {
  const c = cat.toLowerCase();
  if (c === 'brokerage') return 'brokerage';
  if (['stt', 'gst', 'stamp_duty', 'sebi_charges', 'sebi'].includes(c)) return 'taxes';
  return 'other';
}

export function recalculateLocalLedger(db: LocalDatabase, userId: string) {
  const settings = db.user_settings.find((s) => s.user_id === userId);
  const winRateBasis = settings?.win_rate_basis === 'GROSS' ? 'GROSS' : 'NET';
  const breakeven = D(settings?.breakeven_threshold || '0');
  const fallbackInitCap = D(settings?.initial_capital || '0');

  // Clear derived records for this user
  db.matched_trade_lots = db.matched_trade_lots.filter((l) => l.user_id !== userId);
  db.daily_performance = db.daily_performance.filter((d) => d.user_id !== userId);
  db.account_snapshots = [];

  const execs = db.trade_executions.filter((e) => e.user_id === userId);
  const byContract = new Map<string, LocalExecution[]>();
  for (const e of execs) {
    const list = byContract.get(e.contract_id) || [];
    list.push(e);
    byContract.set(e.contract_id, list);
  }

  interface LotDraft {
    id: string;
    lot: Omit<LocalMatchedLot, 'id' | 'allocated_charges' | 'net_pnl' | 'charge_accuracy' | 'outcome'>;
    turnover: Decimal;
    allocatedCharges: Decimal;
    chargeAccuracy: 'actual' | 'allocated' | 'estimated' | 'unavailable';
    exitBatchId: string;
  }

  const drafts: LotDraft[] = [];
  const lotByExecId = new Map<string, LotDraft[]>();

  for (const [contractId, list] of byContract.entries()) {
    list.sort((a, b) => {
      const td = new Date(a.executed_at).getTime() - new Date(b.executed_at).getTime();
      if (td !== 0) return td;
      if (a.source_row_number !== b.source_row_number) return a.source_row_number - b.source_row_number;
      return a.id.localeCompare(b.id);
    });
    const queue: Array<{ exec: LocalExecution; qty: Decimal; price: Decimal }> = [];
    for (const ex of list) {
      let inQty = D(ex.quantity);
      const inPrice = D(ex.price);
      while (inQty.gt(0) && queue.length > 0 && queue[0].exec.side !== ex.side) {
        const front = queue[0];
        const mQty = Decimal.min(front.qty, inQty);
        const isLong = front.exec.side === 'BUY';
        const gross = isLong ? inPrice.minus(front.price).mul(mQty) : front.price.minus(inPrice).mul(mQty);
        const holdSec = Math.max(0, Math.round((new Date(ex.executed_at).getTime() - new Date(front.exec.executed_at).getTime()) / 1000));
        const d: LotDraft = {
          id: newId(),
          lot: {
            user_id: userId,
            contract_id: contractId,
            entry_execution_id: front.exec.id,
            exit_execution_id: ex.id,
            direction: isLong ? 'LONG' : 'SHORT',
            quantity: toFixed4(mQty),
            entry_price: toFixed4(front.price),
            exit_price: toFixed4(inPrice),
            entry_date: front.exec.trade_date,
            exit_date: ex.trade_date,
            entry_at: front.exec.executed_at,
            exit_at: ex.executed_at,
            holding_seconds: holdSec,
            gross_pnl: toFixed2(gross),
            is_overnight: front.exec.trade_date !== ex.trade_date ? 1 : 0,
            is_settlement: ex.is_settlement,
            is_synthetic: ex.is_synthetic || front.exec.is_synthetic ? 1 : 0,
          },
          turnover: front.price.plus(inPrice).mul(mQty),
          allocatedCharges: ZERO,
          chargeAccuracy: 'unavailable',
          exitBatchId: ex.import_batch_id,
        };
        drafts.push(d);
        lotByExecId.set(front.exec.id, [...(lotByExecId.get(front.exec.id) || []), d]);
        lotByExecId.set(ex.id, [...(lotByExecId.get(ex.id) || []), d]);

        front.qty = front.qty.minus(mQty);
        inQty = inQty.minus(mQty);
        if (front.qty.eq(0)) queue.shift();
      }
      if (inQty.gt(0)) queue.push({ exec: ex, qty: inQty, price: inPrice });
    }
  }

  // Allocate charges proportionally across matching-segment lots for report-level Groww charges
  const contractSegMap = new Map(db.contracts.filter((c) => c.user_id === userId).map((c) => [c.id, c.segment]));
  const userCharges = db.charges.filter((c) => c.user_id === userId);
  const lotsByExitDate = new Map<string, LotDraft[]>();
  for (const d of drafts) {
    lotsByExitDate.set(d.lot.exit_date, [...(lotsByExitDate.get(d.lot.exit_date) || []), d]);
  }

  const dailyReportAlloc: Array<{ date: string; category: string; amount: Decimal }> = [];
  const reportAllocatedIds = new Set<string>();

  for (const ch of userCharges) {
    const amt = D(ch.amount);
    if (amt.eq(0)) continue;
    let targets: LotDraft[] = [];
    let accuracy: 'actual' | 'allocated' | 'estimated' = ch.source_type === 'estimated' ? 'estimated' : 'allocated';
    if (ch.execution_id && lotByExecId.has(ch.execution_id)) {
      targets = lotByExecId.get(ch.execution_id)!;
      if (targets.length === 1 && ch.source_type === 'actual') accuracy = 'actual';
    } else if (ch.scope === 'report') {
      const desc = String(ch.description || '').toLowerCase();
      const wantSeg = desc.includes('stocks') ? 'EQ' : desc.includes('futures & options') ? 'FNO' : null;
      if (wantSeg) targets = drafts.filter((d) => (contractSegMap.get(d.lot.contract_id) || 'FNO') === wantSeg);
      if (targets.length === 0) targets = drafts.filter((d) => d.exitBatchId === ch.import_batch_id);
      if (targets.length === 0) targets = drafts;
    } else {
      targets = lotsByExitDate.get(ch.charge_date) || [];
    }
    if (targets.length === 0) continue;

    const totalW = targets.reduce((acc, t) => acc.plus(t.turnover.gt(0) ? t.turnover : D(t.lot.quantity)), ZERO);
    let rem = amt;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const w = t.turnover.gt(0) ? t.turnover : D(t.lot.quantity);
      const part = i === targets.length - 1 ? rem : totalW.gt(0) ? amt.mul(w).div(totalW).toDecimalPlaces(4) : amt.div(targets.length).toDecimalPlaces(4);
      rem = rem.minus(part);
      t.allocatedCharges = t.allocatedCharges.plus(part);
      t.chargeAccuracy = t.chargeAccuracy === 'unavailable' ? accuracy : t.chargeAccuracy === 'actual' && accuracy !== 'actual' ? accuracy : t.chargeAccuracy;
      if (ch.scope === 'report') {
        dailyReportAlloc.push({ date: t.lot.exit_date, category: ch.category, amount: part });
        reportAllocatedIds.add(ch.id);
      }
    }
  }

  for (const d of drafts) {
    const gross = D(d.lot.gross_pnl);
    const net = gross.minus(d.allocatedCharges);
    const basis = winRateBasis === 'GROSS' ? gross : net;
    const outcome = basis.gt(breakeven) ? 'WIN' : basis.lt(breakeven.negated()) ? 'LOSS' : 'BREAKEVEN';
    db.matched_trade_lots.push({
      id: d.id,
      ...d.lot,
      allocated_charges: toFixed2(d.allocatedCharges),
      net_pnl: toFixed2(net),
      charge_accuracy: d.chargeAccuracy,
      outcome,
    });
  }

  // Daily performance
  interface Bucket {
    buy: number; sell: number; completed: number; wins: number; losses: number; be: number;
    gw: Decimal; gl: Decimal; gross: Decimal; brok: Decimal; taxes: Decimal; other: Decimal; ch: Decimal;
    hasAlloc: boolean; hasActual: boolean;
  }
  const dayMap = new Map<string, Bucket>();
  const getB = (date: string): Bucket => {
    let b = dayMap.get(date);
    if (!b) {
      b = { buy: 0, sell: 0, completed: 0, wins: 0, losses: 0, be: 0, gw: ZERO, gl: ZERO, gross: ZERO, brok: ZERO, taxes: ZERO, other: ZERO, ch: ZERO, hasAlloc: false, hasActual: false };
      dayMap.set(date, b);
    }
    return b;
  };

  for (const ex of execs) {
    const b = getB(ex.trade_date);
    if (ex.side === 'BUY') b.buy += 1; else b.sell += 1;
  }
  for (const l of db.matched_trade_lots.filter((x) => x.user_id === userId)) {
    const b = getB(l.exit_date);
    const g = D(l.gross_pnl);
    b.completed += 1;
    if (l.outcome === 'WIN') b.wins += 1;
    else if (l.outcome === 'LOSS') b.losses += 1;
    else b.be += 1;
    if (g.gt(0)) b.gw = b.gw.plus(g);
    else if (g.lt(0)) b.gl = b.gl.plus(g.abs());
    b.gross = b.gross.plus(g);
  }
  for (const a of dailyReportAlloc) {
    const b = getB(a.date);
    const grp = classifyCharge(a.category);
    if (grp === 'brokerage') b.brok = b.brok.plus(a.amount);
    else if (grp === 'taxes') b.taxes = b.taxes.plus(a.amount);
    else b.other = b.other.plus(a.amount);
    b.ch = b.ch.plus(a.amount);
    b.hasAlloc = true;
  }
  for (const ch of userCharges) {
    if (reportAllocatedIds.has(ch.id)) continue;
    const amt = D(ch.amount);
    const b = getB(ch.charge_date);
    const grp = classifyCharge(ch.category);
    if (grp === 'brokerage') b.brok = b.brok.plus(amt);
    else if (grp === 'taxes') b.taxes = b.taxes.plus(amt);
    else b.other = b.other.plus(amt);
    b.ch = b.ch.plus(amt);
    if (ch.source_type === 'actual') b.hasActual = true;
  }

  for (const [date, b] of Array.from(dayMap.entries()).sort(([a], [c]) => a.localeCompare(c))) {
    const net = b.gross.minus(b.ch);
    db.daily_performance.push({
      id: newId(),
      user_id: userId,
      trade_date: date,
      buy_executions: b.buy,
      sell_executions: b.sell,
      completed_trades: b.completed,
      winning_trades: b.wins,
      losing_trades: b.losses,
      breakeven_trades: b.be,
      gross_win: toFixed2(b.gw),
      gross_loss: toFixed2(b.gl),
      gross_pnl: toFixed2(b.gross),
      brokerage: toFixed2(b.brok),
      taxes: toFixed2(b.taxes),
      other_charges: toFixed2(b.other),
      total_charges: toFixed2(b.ch),
      net_pnl: toFixed2(net),
      charge_accuracy: b.hasAlloc ? 'allocated' : b.hasActual ? 'actual' : 'unavailable',
    });
  }

  // Account snapshots
  const caps = db.capital_transactions.filter((c) => c.user_id === userId);
  const hasInit = caps.some((c) => c.tx_type === 'initial');
  let eq = hasInit ? ZERO : fallbackInitCap;
  let cumNet = ZERO;
  let peak = eq;
  const allDates = Array.from(new Set([...dayMap.keys(), ...caps.map((c) => c.tx_date)])).sort();
  for (const date of allDates) {
    const opening = eq;
    let flow = ZERO;
    let adj = ZERO;
    for (const c of caps.filter((x) => x.tx_date === date)) {
      const a = D(c.amount);
      if (c.tx_type === 'initial' || c.tx_type === 'deposit') flow = flow.plus(a.abs());
      else if (c.tx_type === 'withdrawal') flow = flow.minus(a.abs());
      else if (c.tx_type === 'adjustment') adj = adj.plus(c.direction === 'OUT' ? a.abs().negated() : a);
    }
    const b = dayMap.get(date);
    const gross = b ? b.gross : ZERO;
    const ch = b ? b.ch : ZERO;
    const net = gross.minus(ch);
    cumNet = cumNet.plus(net);
    eq = opening.plus(flow).plus(net).plus(adj);
    if (eq.gt(peak)) peak = eq;
    const dd = peak.gt(eq) ? peak.minus(eq) : ZERO;
    const ddPct = peak.gt(0) ? dd.div(peak).mul(100) : ZERO;
    const base = opening.plus(flow.gt(0) ? flow : ZERO);
    db.account_snapshots.push({
      snapshot_date: date,
      opening_equity: toFixed2(opening),
      net_cash_flow: toFixed2(flow),
      gross_pnl: toFixed2(gross),
      charges: toFixed2(ch),
      net_pnl: toFixed2(net),
      adjustments: toFixed2(adj),
      closing_equity: toFixed2(eq),
      cumulative_net_pnl: toFixed2(cumNet),
      daily_return_pct: base.gt(0) ? toFixed2(net.div(base).mul(100)) : null,
      drawdown_amount: toFixed2(dd),
      drawdown_pct: toFixed2(ddPct),
    });
  }
}

export function computeLocalSummary(lots: LocalMatchedLot[], dailies: LocalDailyPerformance[], netInvested: Decimal) {
  let gw = ZERO, gl = ZERO, nw = ZERO, nl = ZERO;
  let wins = 0, losses = 0, be = 0;
  let largestWin = ZERO, largestLoss = ZERO;
  for (const l of lots) {
    const g = D(l.gross_pnl), n = D(l.net_pnl);
    if (g.gt(0)) gw = gw.plus(g); else if (g.lt(0)) gl = gl.plus(g.abs());
    if (l.outcome === 'WIN') { wins++; nw = nw.plus(n); if (n.gt(largestWin)) largestWin = n; }
    else if (l.outcome === 'LOSS') { losses++; nl = nl.plus(n.abs()); if (n.lt(largestLoss)) largestLoss = n; }
    else be++;
  }
  let totalCh = ZERO, brok = ZERO, taxes = ZERO, other = ZERO;
  let bestDay: { date: string; netPnl: number } | null = null;
  let worstDay: { date: string; netPnl: number } | null = null;
  let cum = ZERO, peak = ZERO, maxDd = ZERO;
  for (const d of [...dailies].sort((a, b) => a.trade_date.localeCompare(b.trade_date))) {
    totalCh = totalCh.plus(D(d.total_charges));
    brok = brok.plus(D(d.brokerage));
    taxes = taxes.plus(D(d.taxes));
    other = other.plus(D(d.other_charges));
    const np = D(d.net_pnl);
    cum = cum.plus(np);
    if (cum.gt(peak)) peak = cum;
    const dd = peak.minus(cum);
    if (dd.gt(maxDd)) maxDd = dd;
    const npNum = toNum(np) ?? 0;
    if (!bestDay || npNum > bestDay.netPnl) bestDay = { date: d.trade_date, netPnl: npNum };
    if (!worstDay || npNum < worstDay.netPnl) worstDay = { date: d.trade_date, netPnl: npNum };
  }
  const grossPnl = gw.minus(gl);
  const netPnl = grossPnl.minus(totalCh);
  const total = lots.length;
  return {
    totalCompletedTrades: total,
    winningTrades: wins,
    losingTrades: losses,
    breakevenTrades: be,
    winRate: total > 0 ? toNum(new Decimal(wins).div(total).mul(100)) : null,
    lossRate: total > 0 ? toNum(new Decimal(losses).div(total).mul(100)) : null,
    profitFactor: gl.gt(0) ? Number(gw.div(gl).toDecimalPlaces(2).toFixed(2)) : null,
    profitFactorInfinite: gl.eq(0) && gw.gt(0),
    avgWinningTrade: wins > 0 ? toNum(nw.div(wins)) ?? 0 : 0,
    avgLosingTrade: losses > 0 ? toNum(nl.div(losses).negated()) ?? 0 : 0,
    largestWinningTrade: toNum(largestWin) ?? 0,
    largestLosingTrade: toNum(largestLoss) ?? 0,
    grossWinningProfit: toNum(gw) ?? 0,
    grossLosingLoss: toNum(gl.negated()) ?? 0,
    netWinningProfit: toNum(nw) ?? 0,
    netLosingLoss: toNum(nl.negated()) ?? 0,
    grossRealisedPnl: toNum(grossPnl) ?? 0,
    totalCharges: toNum(totalCh) ?? 0,
    brokerage: toNum(brok) ?? 0,
    taxes: toNum(taxes) ?? 0,
    otherCharges: toNum(other) ?? 0,
    netRealisedPnl: toNum(netPnl) ?? 0,
    bestTradingDay: bestDay,
    worstTradingDay: worstDay,
    maxDrawdown: toNum(maxDd) ?? 0,
    returnPct: netInvested.gt(0) ? toNum(netPnl.div(netInvested).mul(100)) : null,
    chargesPctOfGrossProfit: gw.gt(0) ? toNum(totalCh.div(gw).mul(100)) : null,
  };
}

export function evaluateRiskLocal(dailies: LocalDailyPerformance[], limits: Partial<LocalRiskSettings>) {
  const breaches: Array<any> = [];
  const dailyLim = limits.max_daily_loss ? D(limits.max_daily_loss).abs() : null;
  const maxTrades = limits.max_trades_per_day || null;
  const monthly = new Map<string, Decimal>();
  for (const d of dailies) {
    const net = D(d.net_pnl);
    const m = d.trade_date.slice(0, 7);
    monthly.set(m, (monthly.get(m) || ZERO).plus(net));
    if (dailyLim && dailyLim.gt(0) && net.lt(dailyLim.negated())) {
      const over = net.abs().minus(dailyLim);
      breaches.push({ type: 'daily_loss', severity: 'breach', period: d.trade_date, limit: toNum(dailyLim), actual: toNum(net), delta: toNum(over), message: `Daily loss limit exceeded by ₹${toNum(over)?.toLocaleString('en-IN')} on ${d.trade_date}` });
    }
    if (maxTrades && d.completed_trades > maxTrades) {
      breaches.push({ type: 'max_trades', severity: 'breach', period: d.trade_date, limit: maxTrades, actual: d.completed_trades, delta: d.completed_trades - maxTrades, message: `Exceeded daily trade cap (${d.completed_trades} vs ${maxTrades}) on ${d.trade_date}` });
    }
  }
  const mLim = limits.max_monthly_loss ? D(limits.max_monthly_loss).abs() : null;
  const mTarget = limits.monthly_profit_target ? D(limits.monthly_profit_target).abs() : null;
  for (const [m, net] of monthly.entries()) {
    if (mLim && mLim.gt(0) && net.lt(mLim.negated())) {
      const over = net.abs().minus(mLim);
      breaches.push({ type: 'monthly_loss', severity: 'breach', period: m, limit: toNum(mLim), actual: toNum(net), delta: toNum(over), message: `Monthly loss limit exceeded by ₹${toNum(over)?.toLocaleString('en-IN')} in ${m}` });
    }
    if (mTarget && mTarget.gt(0) && net.gte(mTarget)) {
      breaches.push({ type: 'monthly_target_met', severity: 'positive', period: m, limit: toNum(mTarget), actual: toNum(net), delta: toNum(net.minus(mTarget)), message: `Monthly profit target achieved in ${m}` });
    }
  }
  return breaches.sort((a, b) => b.period.localeCompare(a.period));
}

export function answerLocalAnalyst(db: LocalDatabase, userId: string, question: string) {
  const q = question.toLowerCase().trim();
  const dailies = db.daily_performance.filter((d) => d.user_id === userId).sort((a, b) => a.trade_date.localeCompare(b.trade_date));
  const disclaimer = 'Calculated 100% offline directly from your phone storage. Zero data left your device.';
  if (dailies.length === 0) {
    return { question, answer: 'No trades stored on this phone yet. Import your Groww .xlsx report first.', dataPoints: [], source: 'on_device_engine', disclaimer };
  }
  const sum = (rows: LocalDailyPerformance[]) => rows.reduce((a, r) => ({
    gross: a.gross.plus(D(r.gross_pnl)),
    ch: a.ch.plus(D(r.total_charges)),
    brok: a.brok.plus(D(r.brokerage)),
    tax: a.tax.plus(D(r.taxes)),
    net: a.net.plus(D(r.net_pnl)),
    trades: a.trades + r.completed_trades,
    gw: a.gw.plus(D(r.gross_win)),
  }), { gross: ZERO, ch: ZERO, brok: ZERO, tax: ZERO, net: ZERO, trades: 0, gw: ZERO });

  if (q.includes('profitable') || (q.includes('profit') && q.includes('after') && q.includes('charge'))) {
    const t = sum(dailies);
    return {
      question,
      answer: `Across all stored history (${t.trades} trades), you are ${t.net.gt(0) ? 'profitable' : t.net.lt(0) ? 'at a net loss' : 'breakeven'} after charges: gross P&L is ${formatINRPlain(t.gross)}, charges are ${formatINRPlain(t.ch)}, and net P&L is ${formatINRPlain(t.net)}.`,
      dataPoints: [
        { label: 'Gross P&L', value: formatINRPlain(t.gross) },
        { label: 'Total Charges', value: formatINRPlain(t.ch) },
        { label: 'Net P&L', value: formatINRPlain(t.net) },
        { label: 'Trades', value: String(t.trades) },
      ],
      source: 'on_device_engine',
      disclaimer,
    };
  }
  if (q.includes('today')) {
    const today = todayIst();
    const rows = dailies.filter((d) => d.trade_date === today);
    const t = sum(rows);
    return {
      question,
      answer: rows.length === 0 ? `No trades recorded today (${today}).` : `On ${today}: gross ${formatINRPlain(t.gross)}, charges ${formatINRPlain(t.ch)}, net ${formatINRPlain(t.net)}.`,
      dataPoints: [{ label: 'Date', value: today }, { label: 'Net P&L', value: formatINRPlain(t.net) }],
      source: 'on_device_engine',
      disclaimer,
    };
  }
  if (q.includes('brokerage') || q.includes('charge') || q.includes('tax')) {
    const t = sum(dailies);
    return {
      question,
      answer: `Total charges stored on phone: ${formatINRPlain(t.ch)} (Brokerage ${formatINRPlain(t.brok)}, Taxes ${formatINRPlain(t.tax)}).`,
      dataPoints: [{ label: 'Brokerage', value: formatINRPlain(t.brok) }, { label: 'Taxes', value: formatINRPlain(t.tax) }, { label: 'Total', value: formatINRPlain(t.ch) }],
      source: 'on_device_engine',
      disclaimer,
    };
  }
  if (q.includes('worst') || q.includes('best')) {
    const s = [...dailies].sort((a, b) => D(a.net_pnl).comparedTo(D(b.net_pnl)));
    return {
      question,
      answer: `Worst day: ${s[0].trade_date} (${formatINRPlain(s[0].net_pnl)}). Best day: ${s[s.length - 1].trade_date} (${formatINRPlain(s[s.length - 1].net_pnl)}).`,
      dataPoints: [{ label: `Worst (${s[0].trade_date})`, value: formatINRPlain(s[0].net_pnl) }, { label: `Best (${s[s.length - 1].trade_date})`, value: formatINRPlain(s[s.length - 1].net_pnl) }],
      source: 'on_device_engine',
      disclaimer,
    };
  }
  const all = sum(dailies);
  return {
    question,
    answer: `All-time on phone (${all.trades} trades): Gross P&L ${formatINRPlain(all.gross)}, Charges ${formatINRPlain(all.ch)}, Net P&L ${formatINRPlain(all.net)}.`,
    dataPoints: [{ label: 'Gross P&L', value: formatINRPlain(all.gross) }, { label: 'Charges', value: formatINRPlain(all.ch) }, { label: 'Net P&L', value: formatINRPlain(all.net) }],
    source: 'on_device_engine',
    disclaimer,
  };
}
