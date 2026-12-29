import { D, ZERO, toNum, Decimal } from '../core/decimal.js';

export interface LotMetricInput {
  gross_pnl: string;
  allocated_charges: string;
  net_pnl: string;
  outcome: 'WIN' | 'LOSS' | 'BREAKEVEN';
  exit_date: string;
  holding_seconds: number;
}

export interface DailyMetricInput {
  trade_date: string;
  gross_pnl: string;
  gross_win: string;
  gross_loss: string;
  total_charges: string;
  net_pnl: string;
  completed_trades: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  brokerage: string;
  taxes: string;
  other_charges: string;
}

export function computePerformanceSummary(lots: LotMetricInput[], dailies: DailyMetricInput[], netInvestedCapital: Decimal) {
  let grossWin = ZERO;
  let grossLoss = ZERO;
  let netWinSum = ZERO;
  let netLossSum = ZERO;
  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let largestWin = ZERO;
  let largestLoss = ZERO;
  let maxWinStreak = 0;
  let maxLossStreak = 0;
  let curWinStreak = 0;
  let curLossStreak = 0;
  let totalHoldingSec = 0;

  for (const l of lots) {
    const g = D(l.gross_pnl);
    const n = D(l.net_pnl);
    totalHoldingSec += l.holding_seconds || 0;

    if (g.gt(0)) grossWin = grossWin.plus(g);
    else if (g.lt(0)) grossLoss = grossLoss.plus(g.abs());

    if (l.outcome === 'WIN') {
      wins += 1;
      netWinSum = netWinSum.plus(n);
      if (n.gt(largestWin)) largestWin = n;
      curWinStreak += 1;
      curLossStreak = 0;
      if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak;
    } else if (l.outcome === 'LOSS') {
      losses += 1;
      netLossSum = netLossSum.plus(n.abs());
      if (n.lt(largestLoss)) largestLoss = n;
      curLossStreak += 1;
      curWinStreak = 0;
      if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
    } else {
      breakevens += 1;
      curWinStreak = 0;
      curLossStreak = 0;
    }
  }

  let totalCharges = ZERO;
  let totalBrokerage = ZERO;
  let totalTaxes = ZERO;
  let totalOtherCharges = ZERO;
  let bestDay: { date: string; netPnl: number } | null = null;
  let worstDay: { date: string; netPnl: number } | null = null;
  let cumNet = ZERO;
  let peakCum = ZERO;
  let maxDrawdown = ZERO;

  const sortedDailies = [...dailies].sort((a, b) => a.trade_date.localeCompare(b.trade_date));
  for (const d of sortedDailies) {
    const ch = D(d.total_charges);
    const np = D(d.net_pnl);
    totalCharges = totalCharges.plus(ch);
    totalBrokerage = totalBrokerage.plus(D(d.brokerage));
    totalTaxes = totalTaxes.plus(D(d.taxes));
    totalOtherCharges = totalOtherCharges.plus(D(d.other_charges));
    cumNet = cumNet.plus(np);
    if (cumNet.gt(peakCum)) peakCum = cumNet;
    const dd = peakCum.minus(cumNet);
    if (dd.gt(maxDrawdown)) maxDrawdown = dd;

    if (d.completed_trades > 0 || !ch.eq(0)) {
      const npNum = toNum(np) ?? 0;
      if (!bestDay || npNum > bestDay.netPnl) bestDay = { date: d.trade_date, netPnl: npNum };
      if (!worstDay || npNum < worstDay.netPnl) worstDay = { date: d.trade_date, netPnl: npNum };
    }
  }

  const grossRealisedPnl = grossWin.minus(grossLoss);
  const netRealisedPnl = grossRealisedPnl.minus(totalCharges);
  const totalTrades = lots.length;
  const winRate = totalTrades > 0 ? new Decimal(wins).div(totalTrades).mul(100) : null;
  const profitFactor = grossLoss.gt(0) ? grossWin.div(grossLoss) : null;
  const avgWin = wins > 0 ? netWinSum.div(wins) : ZERO;
  const avgLoss = losses > 0 ? netLossSum.div(losses).negated() : ZERO;
  const returnPct = netInvestedCapital.gt(0) ? netRealisedPnl.div(netInvestedCapital).mul(100) : null;
  const chargesPctOfGross = grossWin.gt(0) ? totalCharges.div(grossWin).mul(100) : null;

  return {
    totalCompletedTrades: totalTrades,
    winningTrades: wins,
    losingTrades: losses,
    breakevenTrades: breakevens,
    winRate: toNum(winRate),
    profitFactor: profitFactor ? Number(profitFactor.toDecimalPlaces(2).toFixed(2)) : null,
    profitFactorInfinite: grossLoss.eq(0) && grossWin.gt(0),
    avgWinningTrade: toNum(avgWin) ?? 0,
    avgLosingTrade: toNum(avgLoss) ?? 0,
    largestWinningTrade: toNum(largestWin) ?? 0,
    largestLosingTrade: toNum(largestLoss) ?? 0,
    maxConsecutiveWins: maxWinStreak,
    maxConsecutiveLosses: maxLossStreak,
    avgHoldingSeconds: totalTrades > 0 ? Math.round(totalHoldingSec / totalTrades) : 0,
    grossWinningProfit: toNum(grossWin) ?? 0,
    grossLosingLoss: toNum(grossLoss.negated()) ?? 0,
    netWinningProfit: toNum(netWinSum) ?? 0,
    netLosingLoss: toNum(netLossSum.negated()) ?? 0,
    grossRealisedPnl: toNum(grossRealisedPnl) ?? 0,
    lossRate: totalTrades > 0 ? toNum(new Decimal(losses).div(totalTrades).mul(100)) : null,
    totalCharges: toNum(totalCharges) ?? 0,
    brokerage: toNum(totalBrokerage) ?? 0,
    taxes: toNum(totalTaxes) ?? 0,
    otherCharges: toNum(totalOtherCharges) ?? 0,
    netRealisedPnl: toNum(netRealisedPnl) ?? 0,
    bestTradingDay: bestDay,
    worstTradingDay: worstDay,
    maxDrawdown: toNum(maxDrawdown) ?? 0,
    returnPct: toNum(returnPct),
    chargesPctOfGrossProfit: toNum(chargesPctOfGross),
  };
}

export interface RiskLimitsInput {
  max_daily_loss?: string | null;
  max_weekly_loss?: string | null;
  max_monthly_loss?: string | null;
  max_trades_per_day?: number | null;
  max_capital_allocation?: string | null;
  monthly_profit_target?: string | null;
}

export interface RiskBreach {
  type: 'daily_loss' | 'weekly_loss' | 'monthly_loss' | 'max_trades' | 'monthly_target_met';
  severity: 'breach' | 'positive';
  period: string;
  limit: number;
  actual: number;
  delta: number;
  message: string;
}

export function evaluateRiskBreaches(dailies: DailyMetricInput[], limits: RiskLimitsInput): RiskBreach[] {
  const breaches: RiskBreach[] = [];
  const dailyLossLimit = limits.max_daily_loss ? D(limits.max_daily_loss).abs() : null;
  const maxTrades = limits.max_trades_per_day || null;

  const monthlyMap = new Map<string, Decimal>();
  for (const d of dailies) {
    const net = D(d.net_pnl);
    const month = d.trade_date.slice(0, 7);
    monthlyMap.set(month, (monthlyMap.get(month) || ZERO).plus(net));

    if (dailyLossLimit && dailyLossLimit.gt(0) && net.lt(dailyLossLimit.negated())) {
      const absLoss = net.abs();
      const exceededBy = absLoss.minus(dailyLossLimit);
      breaches.push({
        type: 'daily_loss',
        severity: 'breach',
        period: d.trade_date,
        limit: toNum(dailyLossLimit) ?? 0,
        actual: toNum(net) ?? 0,
        delta: toNum(exceededBy) ?? 0,
        message: `Daily loss limit exceeded by ₹${toNum(exceededBy)?.toLocaleString('en-IN')} on ${d.trade_date}`,
      });
    }

    if (maxTrades && d.completed_trades > maxTrades) {
      const over = d.completed_trades - maxTrades;
      breaches.push({
        type: 'max_trades',
        severity: 'breach',
        period: d.trade_date,
        limit: maxTrades,
        actual: d.completed_trades,
        delta: over,
        message: `Exceeded daily trade cap (${d.completed_trades} vs ${maxTrades}) on ${d.trade_date}`,
      });
    }
  }

  const monthlyLossLimit = limits.max_monthly_loss ? D(limits.max_monthly_loss).abs() : null;
  const monthlyTarget = limits.monthly_profit_target ? D(limits.monthly_profit_target).abs() : null;
  for (const [month, net] of monthlyMap.entries()) {
    if (monthlyLossLimit && monthlyLossLimit.gt(0) && net.lt(monthlyLossLimit.negated())) {
      const over = net.abs().minus(monthlyLossLimit);
      breaches.push({
        type: 'monthly_loss',
        severity: 'breach',
        period: month,
        limit: toNum(monthlyLossLimit) ?? 0,
        actual: toNum(net) ?? 0,
        delta: toNum(over) ?? 0,
        message: `Monthly loss limit exceeded by ₹${toNum(over)?.toLocaleString('en-IN')} in ${month}`,
      });
    }
    if (monthlyTarget && monthlyTarget.gt(0) && net.gte(monthlyTarget)) {
      breaches.push({
        type: 'monthly_target_met',
        severity: 'positive',
        period: month,
        limit: toNum(monthlyTarget) ?? 0,
        actual: toNum(net) ?? 0,
        delta: toNum(net.minus(monthlyTarget)) ?? 0,
        message: `Monthly profit target achieved in ${month}`,
      });
    }
  }

  return breaches.sort((a, b) => b.period.localeCompare(a.period));
}

