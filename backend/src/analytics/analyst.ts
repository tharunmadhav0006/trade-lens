import type { DB } from '../db/database.js';
import { D, ZERO, formatINR, toNum } from '../core/decimal.js';
import { todayIst } from '../core/dates.js';

export interface AnalystAnswer {
  question: string;
  answer: string;
  dataPoints: Array<{ label: string; value: string }>;
  source: 'deterministic_local_engine';
  disclaimer: string;
}

/**
 * Fully offline, zero-external-API trading analyst grounded 100% in the database.
 * Never invents transactions, prices, charges, or advice.
 */
export function answerAnalystQuestion(db: DB, userId: string, question: string): AnalystAnswer {
  const q = question.toLowerCase().trim();
  const today = todayIst();
  const thisMonth = today.slice(0, 7);
  const disclaimer =
    'Computed deterministically from your stored TradeLedger database. External AI services are disabled by default — no private financial data left this machine.';

  const dailies = db
    .prepare('SELECT * FROM daily_performance WHERE user_id = ? ORDER BY trade_date ASC')
    .all(userId) as Array<Record<string, any>>;

  if (dailies.length === 0) {
    return {
      question,
      answer: 'There is no trading data stored yet. Import a CSV/XLSX report (or load the clearly labeled synthetic demo workspace) so I can answer using real calculated numbers.',
      dataPoints: [],
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  const sumTotals = (rows: Array<Record<string, any>>) => {
    let grossWin = ZERO;
    let grossLoss = ZERO;
    let gross = ZERO;
    let charges = ZERO;
    let brokerage = ZERO;
    let taxes = ZERO;
    let net = ZERO;
    let trades = 0;
    for (const r of rows) {
      grossWin = grossWin.plus(D(r.gross_win));
      grossLoss = grossLoss.plus(D(r.gross_loss));
      gross = gross.plus(D(r.gross_pnl));
      charges = charges.plus(D(r.total_charges));
      brokerage = brokerage.plus(D(r.brokerage));
      taxes = taxes.plus(D(r.taxes));
      net = net.plus(D(r.net_pnl));
      trades += Number(r.completed_trades || 0);
    }
    return { grossWin, grossLoss, gross, charges, brokerage, taxes, net, trades };
  };

  // Today / selected date
  if (q.includes('today')) {
    const todayRows = dailies.filter((d) => d.trade_date === today);
    if (todayRows.length === 0) {
      return {
        question,
        answer: `No executions or charges are recorded for today (${today}).`,
        dataPoints: [{ label: 'Date (IST)', value: today }],
        source: 'deterministic_local_engine',
        disclaimer,
      };
    }
    const t = sumTotals(todayRows);
    const label = t.net.gte(0) ? 'net profit' : 'net loss';
    return {
      question,
      answer: `On ${today}, you recorded ${t.trades} completed trade lot(s) with a gross P&L of ${formatINR(t.gross)}, total charges of ${formatINR(t.charges)}, resulting in a ${label} of ${formatINR(t.net)}.`,
      dataPoints: [
        { label: 'Gross Win', value: formatINR(t.grossWin) },
        { label: 'Gross Loss', value: formatINR(t.grossLoss.negated()) },
        { label: 'Gross P&L', value: formatINR(t.gross) },
        { label: 'Total Charges', value: formatINR(t.charges) },
        { label: 'Net P&L', value: formatINR(t.net) },
      ],
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // This month
  if (q.includes('month')) {
    const mRows = dailies.filter((d) => String(d.trade_date).startsWith(thisMonth));
    const t = sumTotals(mRows);
    return {
      question,
      answer:
        mRows.length === 0
          ? `No trading records found for ${thisMonth}.`
          : `For ${thisMonth}, across ${t.trades} completed trade lot(s): gross P&L is ${formatINR(t.gross)}, charges are ${formatINR(t.charges)}, and net P&L is ${formatINR(t.net)}.`,
      dataPoints: [
        { label: 'Month', value: thisMonth },
        { label: 'Completed Lots', value: String(t.trades) },
        { label: 'Gross P&L', value: formatINR(t.gross) },
        { label: 'Charges', value: formatINR(t.charges) },
        { label: 'Net P&L', value: formatINR(t.net) },
      ],
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // Overall profitability after charges (must run before pure charges-only check)
  if (q.includes('profitable') || (q.includes('profit') && q.includes('after') && q.includes('charge'))) {
    const all = sumTotals(dailies);
    const verdict = all.net.gt(0) ? 'profitable' : all.net.lt(0) ? 'at a net loss' : 'breakeven';
    return {
      question,
      answer: `Across all imported history (${all.trades} completed trade lot(s)), you are ${verdict} after charges: gross P&L is ${formatINR(all.gross)}, total charges are ${formatINR(all.charges)}, and net realised P&L is ${formatINR(all.net)}.`,
      dataPoints: [
        { label: 'Gross Realised P&L', value: formatINR(all.gross) },
        { label: 'Total Charges', value: formatINR(all.charges) },
        { label: 'Net Realised P&L', value: formatINR(all.net) },
        { label: 'Completed Lots', value: String(all.trades) },
      ],
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // Brokerage & charges
  if (q.includes('brokerage') || q.includes('charge') || q.includes('tax') || q.includes('fee')) {
    const t = sumTotals(dailies);
    const pct = t.grossWin.gt(0) ? `${t.charges.div(t.grossWin).mul(100).toFixed(2)}%` : 'N/A';
    return {
      question,
      answer: `Across all recorded history, your total trading charges are ${formatINR(t.charges)}, consisting of ${formatINR(t.brokerage)} brokerage, ${formatINR(t.taxes)} taxes (STT/GST/SEBI/stamp), and ${formatINR(t.charges.minus(t.brokerage).minus(t.taxes))} other/exchange charges. Charges equal ${pct} of your gross winning profits.`,
      dataPoints: [
        { label: 'Brokerage', value: formatINR(t.brokerage) },
        { label: 'Taxes', value: formatINR(t.taxes) },
        { label: 'Total Charges', value: formatINR(t.charges) },
        { label: 'Charges / Gross Win', value: pct },
      ],
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // Best / worst instrument
  if (q.includes('instrument') || q.includes('nifty') || q.includes('banknifty') || q.includes('sensex') || q.includes('better')) {
    const rows = db
      .prepare(
        `SELECT i.symbol, COUNT(*) AS cnt, l.net_pnl
         FROM matched_trade_lots l
         JOIN contracts c ON c.id = l.contract_id
         JOIN instruments i ON i.id = c.instrument_id
         WHERE l.user_id = ?
         GROUP BY l.id`
      )
      .all(userId) as Array<{ symbol: string; net_pnl: string }>;
    const map = new Map<string, { net: typeof ZERO; count: number }>();
    for (const r of rows) {
      const cur = map.get(r.symbol) || { net: ZERO, count: 0 };
      cur.net = cur.net.plus(D(r.net_pnl));
      cur.count += 1;
      map.set(r.symbol, cur);
    }
    const ranked = Array.from(map.entries())
      .map(([symbol, v]) => ({ symbol, net: v.net, count: v.count }))
      .sort((a, b) => b.net.comparedTo(a.net));
    if (ranked.length === 0) {
      return { question, answer: 'No completed trades available to rank instruments.', dataPoints: [], source: 'deterministic_local_engine', disclaimer };
    }
    const best = ranked[0];
    return {
      question,
      answer: `Historically, ${best.symbol} has performed best with ${formatINR(best.net)} net P&L across ${best.count} completed trade lot(s). Note: past results do not guarantee future performance.`,
      dataPoints: ranked.slice(0, 5).map((r) => ({ label: `${r.symbol} (${r.count} lots)`, value: formatINR(r.net) })),
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // Worst / best day
  if (q.includes('worst') || q.includes('best')) {
    const sorted = [...dailies].sort((a, b) => D(a.net_pnl).comparedTo(D(b.net_pnl)));
    const worst = sorted[0];
    const best = sorted[sorted.length - 1];
    return {
      question,
      answer: `Your worst recorded trading day was ${worst.trade_date} (${formatINR(worst.net_pnl)} net), and your best day was ${best.trade_date} (${formatINR(best.net_pnl)} net).`,
      dataPoints: [
        { label: `Worst Day (${worst.trade_date})`, value: formatINR(worst.net_pnl) },
        { label: `Best Day (${best.trade_date})`, value: formatINR(best.net_pnl) },
      ],
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // Excessive trading days
  if (q.includes('excess') || q.includes('overtrad') || q.includes('frequent')) {
    const sorted = [...dailies].sort((a, b) => Number(b.completed_trades) - Number(a.completed_trades)).slice(0, 3);
    return {
      question,
      answer: `Your highest-frequency recorded trading day was ${sorted[0].trade_date} with ${sorted[0].completed_trades} completed trade lot(s) and net P&L of ${formatINR(sorted[0].net_pnl)}.`,
      dataPoints: sorted.map((d) => ({
        label: `${d.trade_date} (${d.completed_trades} lots)`,
        value: formatINR(d.net_pnl),
      })),
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // Capital change
  if (q.includes('capital') || q.includes('equity') || q.includes('balance')) {
    const snap = db
      .prepare('SELECT * FROM account_snapshots WHERE user_id = ? ORDER BY snapshot_date DESC LIMIT 1')
      .get(userId) as Record<string, any> | undefined;
    const caps = db.prepare('SELECT tx_type, amount FROM capital_transactions WHERE user_id = ?').all(userId) as Array<{ tx_type: string; amount: string }>;
    let invested = ZERO;
    for (const c of caps) {
      if (c.tx_type === 'initial' || c.tx_type === 'deposit') invested = invested.plus(D(c.amount));
      else if (c.tx_type === 'withdrawal') invested = invested.minus(D(c.amount));
    }
    const closing = snap ? D(snap.closing_equity) : invested;
    return {
      question,
      answer: `Your net invested capital (initial + deposits − withdrawals) is ${formatINR(invested)}, and your latest estimated account equity is ${formatINR(closing)}. Deposits and withdrawals are excluded from trading P&L.`,
      dataPoints: [
        { label: 'Net Invested Capital', value: formatINR(invested) },
        { label: 'Estimated Equity', value: formatINR(closing) },
        { label: 'Difference (P&L + Adj)', value: formatINR(closing.minus(invested)) },
      ],
      source: 'deterministic_local_engine',
      disclaimer,
    };
  }

  // Default: overall profitability after charges
  const all = sumTotals(dailies);
  const verdict = all.net.gt(0) ? 'profitable' : all.net.lt(0) ? 'at a net loss' : 'breakeven';
  return {
    question,
    answer: `Across all imported history (${all.trades} completed trade lot(s)), you are ${verdict} after charges: gross P&L is ${formatINR(all.gross)}, total charges are ${formatINR(all.charges)}, and net realised P&L is ${formatINR(all.net)}.`,
    dataPoints: [
      { label: 'Gross Realised P&L', value: formatINR(all.gross) },
      { label: 'Total Charges', value: formatINR(all.charges) },
      { label: 'Net Realised P&L', value: formatINR(all.net) },
      { label: 'Completed Lots', value: String(all.trades) },
      { label: 'Trading Days', value: String(toNum(dailies.length)) },
    ],
    source: 'deterministic_local_engine',
    disclaimer,
  };
}

