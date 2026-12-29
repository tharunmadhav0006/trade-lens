import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { matchContractExecutionsFifo, type ExecutionRow } from '../src/calculations/ledgerEngine.js';
import { computePerformanceSummary, evaluateRiskBreaches } from '../src/calculations/metrics.js';
import { D, toFixed2, parseFinancialNumber } from '../src/core/decimal.js';
import { getIndianFinancialYearRange, normalizeDateString, resolveDatePreset } from '../src/core/dates.js';
import { parseContractSymbol, buildContractKey } from '../src/calculations/symbolParser.js';

function makeExec(overrides: Partial<ExecutionRow>): ExecutionRow {
  return {
    id: overrides.id || 'e1',
    contract_id: overrides.contract_id || 'c1',
    broker_order_id: overrides.broker_order_id || null,
    broker_trade_id: overrides.broker_trade_id || null,
    side: overrides.side || 'BUY',
    quantity: overrides.quantity || '75',
    price: overrides.price || '100',
    turnover: overrides.turnover || '7500',
    executed_at: overrides.executed_at || '2026-12-29T09:30:00+05:30',
    trade_date: overrides.trade_date || '2026-12-29',
    is_settlement: overrides.is_settlement || 0,
    is_synthetic: 0,
    source_row_number: overrides.source_row_number || 1,
  };
}

describe('Financial Calculation Engine — FIFO & Precision', () => {
  test('1. Profitable long position', () => {
    const { matchedLots, openPosition } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'BUY', quantity: '75', price: '112' }),
      makeExec({ id: '2', side: 'SELL', quantity: '75', price: '172', executed_at: '2026-12-29T10:15:00+05:30' }),
    ]);
    assert.equal(matchedLots.length, 1);
    assert.equal(matchedLots[0].direction, 'LONG');
    assert.equal(toFixed2(matchedLots[0].grossPnl), '4500.00');
    assert.equal(openPosition, null);
  });

  test('2. Losing long position', () => {
    const { matchedLots } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'BUY', quantity: '30', price: '240' }),
      makeExec({ id: '2', side: 'SELL', quantity: '30', price: '190', executed_at: '2026-12-29T13:12:00+05:30' }),
    ]);
    assert.equal(toFixed2(matchedLots[0].grossPnl), '-1500.00');
  });

  test('3. Profitable short position', () => {
    const { matchedLots } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'SELL', quantity: '75', price: '95' }),
      makeExec({ id: '2', side: 'BUY', quantity: '75', price: '55', executed_at: '2026-12-29T14:50:00+05:30' }),
    ]);
    assert.equal(matchedLots[0].direction, 'SHORT');
    assert.equal(toFixed2(matchedLots[0].grossPnl), '3000.00');
  });

  test('4. Losing short position', () => {
    const { matchedLots } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'SELL', quantity: '50', price: '100' }),
      makeExec({ id: '2', side: 'BUY', quantity: '50', price: '125', executed_at: '2026-12-29T15:00:00+05:30' }),
    ]);
    assert.equal(toFixed2(matchedLots[0].grossPnl), '-1250.00');
  });

  test('5 & 6. Multiple executions & partial exits (FIFO order)', () => {
    const { matchedLots, openPosition } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'BUY', quantity: '50', price: '100', executed_at: '2026-12-29T09:20:00+05:30' }),
      makeExec({ id: '2', side: 'BUY', quantity: '50', price: '120', executed_at: '2026-12-29T09:25:00+05:30' }),
      makeExec({ id: '3', side: 'SELL', quantity: '75', price: '140', executed_at: '2026-12-29T10:00:00+05:30' }),
    ]);
    assert.equal(matchedLots.length, 2);
    // First 50 matched @ 100 -> +2000; next 25 matched @ 120 -> +500
    assert.equal(toFixed2(matchedLots[0].grossPnl), '2000.00');
    assert.equal(toFixed2(matchedLots[1].grossPnl), '500.00');
    assert.ok(openPosition);
    assert.equal(toFixed2(openPosition.openQuantity), '25.00');
    assert.equal(toFixed2(openPosition.avgEntryPrice), '120.00');
  });

  test('7. Position reversal flips excess qty to opposite open lot', () => {
    const { matchedLots, openPosition } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'BUY', quantity: '50', price: '100' }),
      makeExec({ id: '2', side: 'SELL', quantity: '80', price: '110', executed_at: '2026-12-29T11:00:00+05:30' }),
    ]);
    assert.equal(matchedLots.length, 1);
    assert.equal(matchedLots[0].direction, 'LONG');
    assert.equal(toFixed2(matchedLots[0].grossPnl), '500.00');
    assert.ok(openPosition);
    assert.equal(openPosition.direction, 'SHORT');
    assert.equal(toFixed2(openPosition.openQuantity), '30.00');
    assert.equal(toFixed2(openPosition.avgEntryPrice), '110.00');
  });

  test('8. Overnight position attributes realised P&L strictly to exit date', () => {
    const { matchedLots } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'BUY', quantity: '20', price: '180', trade_date: '2026-11-18', executed_at: '2026-11-18T15:10:00+05:30' }),
      makeExec({ id: '2', side: 'SELL', quantity: '20', price: '255', trade_date: '2026-11-19', executed_at: '2026-11-19T09:28:00+05:30' }),
    ]);
    assert.equal(matchedLots[0].isOvernight, true);
    assert.equal(matchedLots[0].entryDate, '2026-11-18');
    assert.equal(matchedLots[0].exitDate, '2026-11-19');
    assert.equal(toFixed2(matchedLots[0].grossPnl), '1500.00');
  });

  test('9 & 10. Expired worthless option & futures settlement', () => {
    const optExp = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'BUY', quantity: '75', price: '42' }),
      makeExec({ id: '2', side: 'SELL', quantity: '75', price: '0', is_settlement: 1, executed_at: '2026-12-31T15:30:00+05:30', trade_date: '2026-12-31' }),
    ]);
    assert.equal(optExp.matchedLots[0].isSettlement, true);
    assert.equal(toFixed2(optExp.matchedLots[0].grossPnl), '-3150.00');

    const futSet = matchContractExecutionsFifo([
      makeExec({ id: '3', side: 'BUY', quantity: '50', price: '24300' }),
      makeExec({ id: '4', side: 'SELL', quantity: '50', price: '24350', is_settlement: 1, executed_at: '2026-12-31T15:30:00+05:30', trade_date: '2026-12-31' }),
    ]);
    assert.equal(toFixed2(futSet.matchedLots[0].grossPnl), '2500.00');
  });

  test('Decimal precision avoids IEEE-754 drift (0.1 + 0.2)', () => {
    const { matchedLots } = matchContractExecutionsFifo([
      makeExec({ id: '1', side: 'BUY', quantity: '100', price: '10.10' }),
      makeExec({ id: '2', side: 'SELL', quantity: '100', price: '10.30', executed_at: '2026-12-29T10:00:00+05:30' }),
    ]);
    assert.equal(toFixed2(matchedLots[0].grossPnl), '20.00');
  });

  test('Contract isolation keys prevent cross-expiry/strike matching', () => {
    const a = parseContractSymbol('NIFTY 31DEC26 24500 CE');
    const b = parseContractSymbol('NIFTY 31DEC26 24500 PE');
    const c = parseContractSymbol('NIFTY 07JAN27 24500 CE');
    assert.notEqual(
      buildContractKey({ ...a, tradingSymbol: 'NIFTY 31DEC26 24500 CE' }),
      buildContractKey({ ...b, tradingSymbol: 'NIFTY 31DEC26 24500 PE' })
    );
    assert.notEqual(
      buildContractKey({ ...a, tradingSymbol: 'NIFTY 31DEC26 24500 CE' }),
      buildContractKey({ ...c, tradingSymbol: 'NIFTY 07JAN27 24500 CE' })
    );
  });

  test('18. Worked daily example: ₹4,500 - ₹1,500 = ₹3,000 - ₹320 = ₹2,680', () => {
    const summary = computePerformanceSummary(
      [
        { gross_pnl: '4500.00', allocated_charges: '160.00', net_pnl: '4340.00', outcome: 'WIN', exit_date: '2026-12-29', holding_seconds: 1800 },
        { gross_pnl: '-1500.00', allocated_charges: '160.00', net_pnl: '-1660.00', outcome: 'LOSS', exit_date: '2026-12-29', holding_seconds: 1200 },
      ],
      [
        {
          trade_date: '2026-12-29', gross_win: '4500.00', gross_loss: '1500.00', gross_pnl: '3000.00',
          brokerage: '80.00', taxes: '200.00', other_charges: '40.00', total_charges: '320.00',
          net_pnl: '2680.00', completed_trades: 2, winning_trades: 1, losing_trades: 1, breakeven_trades: 0,
        },
      ],
      D('100000')
    );
    assert.equal(summary.grossWinningProfit, 4500);
    assert.equal(summary.grossLosingLoss, -1500);
    assert.equal(summary.grossRealisedPnl, 3000);
    assert.equal(summary.totalCharges, 320);
    assert.equal(summary.netRealisedPnl, 2680);
    assert.equal(summary.profitFactor, 3);
    assert.equal(summary.winRate, 50);
  });

  test('21 & 22. Zero trades and zero losing trades handle division safely', () => {
    const zero = computePerformanceSummary([], [], D('0'));
    assert.equal(zero.totalCompletedTrades, 0);
    assert.equal(zero.winRate, null);
    assert.equal(zero.profitFactor, null);
    assert.equal(zero.returnPct, null);

    const onlyWins = computePerformanceSummary(
      [{ gross_pnl: '1000', allocated_charges: '40', net_pnl: '960', outcome: 'WIN', exit_date: '2026-12-29', holding_seconds: 600 }],
      [],
      D('50000')
    );
    assert.equal(onlyWins.profitFactor, null);
    assert.equal(onlyWins.profitFactorInfinite, true);
  });

  test('20. Indian financial year Apr 1 – Mar 31 boundary', () => {
    const fyDec = getIndianFinancialYearRange('2026-12-29');
    assert.equal(fyDec.start, '2026-04-01');
    assert.equal(fyDec.end, '2027-03-31');

    const fyFeb = getIndianFinancialYearRange('2027-02-15');
    assert.equal(fyFeb.start, '2026-04-01');
    assert.equal(fyFeb.end, '2027-03-31');

    const preset = resolveDatePreset('financial_year', null, null, '2026-12-29');
    assert.equal(preset.startDate, '2026-04-01');
    assert.equal(preset.endDate, '2027-03-31');
  });

  test('16. Date & Indian currency normalization', () => {
    assert.equal(normalizeDateString('29-12-2026'), '2026-12-29');
    assert.equal(normalizeDateString('29 Dec 2026'), '2026-12-29');
    assert.equal(normalizeDateString('invalid-date'), null);
    assert.equal(toFixed2(parseFinancialNumber('₹1,25,450.50')!), '125450.50');
    assert.equal(toFixed2(parseFinancialNumber('(1,350.00)')!), '-1350.00');
  });

  test('27. Risk breach detection (₹1,350 loss vs ₹1,000 limit)', () => {
    const breaches = evaluateRiskBreaches(
      [
        {
          trade_date: '2026-12-28', gross_win: '0', gross_loss: '1250', gross_pnl: '-1250',
          brokerage: '40', taxes: '60', other_charges: '0', total_charges: '100',
          net_pnl: '-1350.00', completed_trades: 2, winning_trades: 0, losing_trades: 2, breakeven_trades: 0,
        },
      ],
      { max_daily_loss: '1000.00' }
    );
    assert.equal(breaches.length, 1);
    assert.equal(breaches[0].delta, 350);
    assert.ok(breaches[0].message.includes('350'));
  });
});

