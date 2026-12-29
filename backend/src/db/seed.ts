import type { DB } from './database.js';
import { nowIso, withTransaction } from './database.js';
import { newId, sha256 } from '../core/security.js';
import { D, toFixed2, toFixed4 } from '../core/decimal.js';
import { buildContractKey, parseContractSymbol } from '../calculations/symbolParser.js';
import { recalculateUserLedger } from '../calculations/ledgerEngine.js';

/**
 * Loads clearly labeled SYNTHETIC demonstration F&O records for a user.
 * Includes the exact worked example from requirements on 2026-12-29:
 *   Gross winning profit: ₹4,500
 *   Gross losing loss: ₹1,500
 *   Gross P&L: ₹3,000
 *   Total charges: ₹320
 *   Actual net profit: ₹2,680
 * Also covers: short options, futures, overnight position, partial exit,
 * open position (without live price), deposits/withdrawals, risk breach day, and journal entries.
 */
export function loadSyntheticDemoData(db: DB, userId: string): { batchId: string; executionsAdded: number } {
  const existing = db
    .prepare("SELECT id FROM import_batches WHERE user_id = ? AND is_synthetic = 1 AND status = 'committed' LIMIT 1")
    .get(userId) as { id: string } | undefined;
  if (existing) {
    return { batchId: existing.id, executionsAdded: 0 };
  }

  const ts = nowIso();
  const batchId = newId();
  let executionsAdded = 0;

  const ensureContract = (tradingSymbol: string, expiry: string, strike: string, optType: 'CE' | 'PE' | 'FUT') => {
    const parsed = parseContractSymbol(tradingSymbol, { expiryDate: expiry, strikePrice: strike, optionType: optType });
    const key = buildContractKey({ ...parsed, tradingSymbol });
    const found = db.prepare('SELECT id FROM contracts WHERE user_id = ? AND contract_key = ?').get(userId, key) as { id: string } | undefined;
    if (found) return found.id;

    let inst = db.prepare('SELECT id FROM instruments WHERE user_id = ? AND symbol = ?').get(userId, parsed.instrument) as { id: string } | undefined;
    if (!inst) {
      const iId = newId();
      db.prepare('INSERT INTO instruments (id, user_id, symbol, asset_class, created_at) VALUES (?, ?, ?, ?, ?)').run(iId, userId, parsed.instrument, 'FNO', ts);
      inst = { id: iId };
    }
    const cId = newId();
    db.prepare(
      'INSERT INTO contracts (id, user_id, instrument_id, trading_symbol, exchange, segment, expiry_date, strike_price, option_type, contract_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(cId, userId, inst.id, tradingSymbol, parsed.exchange, parsed.segment, parsed.expiryDate, parsed.strikePrice, parsed.optionType, key, ts);
    return cId;
  };

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO import_batches (
         id, user_id, broker_name, report_type, adapter_name, status, file_count,
         total_rows, inserted_rows, notes, is_synthetic, created_at, committed_at
       ) VALUES (?, ?, 'Groww', 'trade_book', 'synthetic_demo_fixture', 'committed', 1, 20, 20,
         'SYNTHETIC DEMO DATA — Not real Groww report records. Delete this batch anytime in Import Reports.', 1, ?, ?)`
    ).run(batchId, userId, ts, ts);

    // Capital ledger
    const caps = [
      { date: '2026-10-01', type: 'initial', amt: '150000.00', dir: 'IN', desc: '[SYNTHETIC] Initial F&O trading capital' },
      { date: '2026-11-10', type: 'deposit', amt: '25000.00', dir: 'IN', desc: '[SYNTHETIC] Additional margin deposit' },
      { date: '2026-12-05', type: 'withdrawal', amt: '15000.00', dir: 'OUT', desc: '[SYNTHETIC] Partial profit withdrawal' },
    ];
    for (const c of caps) {
      db.prepare(
        `INSERT INTO capital_transactions (
           id, user_id, import_batch_id, tx_date, tx_type, amount, direction,
           description, fingerprint, is_synthetic, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(newId(), userId, batchId, c.date, c.type, c.amt, c.dir, c.desc, sha256(`SYN-CAP-${c.date}-${c.type}`), ts);
    }

    const addExec = (
      contractId: string,
      side: 'BUY' | 'SELL',
      qty: number,
      price: number,
      date: string,
      time: string,
      orderId: string,
      tradeId: string,
      isSettlement = 0
    ) => {
      const id = newId();
      const q = D(qty);
      const p = D(price);
      db.prepare(
        `INSERT INTO trade_executions (
           id, user_id, contract_id, import_batch_id, broker_name, broker_order_id, broker_trade_id,
           side, quantity, price, turnover, executed_at, trade_date, is_settlement, fingerprint, is_synthetic, created_at
         ) VALUES (?, ?, ?, ?, 'Groww', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        id, userId, contractId, batchId, orderId, tradeId, side,
        toFixed4(q), toFixed4(p), toFixed2(q.mul(p)), `${date}T${time}+05:30`, date,
        isSettlement, sha256(`SYN-TRD-${tradeId}`), ts
      );
      executionsAdded += 1;
      return id;
    };

    const addDailyCharge = (date: string, category: string, amount: string) => {
      db.prepare(
        `INSERT INTO charges (
           id, user_id, import_batch_id, charge_date, category, amount, source_type, scope,
           description, fingerprint, is_synthetic, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'actual', 'daily', '[SYNTHETIC] Daily contract-note charge', ?, 1, ?)`
      ).run(newId(), userId, batchId, date, category, amount, sha256(`SYN-CH-${date}-${category}`), ts);
    };

    // October profitable NIFTY CE & losing BANKNIFTY PE
    const nOct = ensureContract('NIFTY 29OCT26 24200 CE', '2026-10-29', '24200', 'CE');
    addExec(nOct, 'BUY', 75, 110, '2026-10-14', '09:30:00', 'SO1', 'ST1');
    addExec(nOct, 'SELL', 75, 165, '2026-10-14', '11:45:00', 'SO2', 'ST2'); // +4,125
    addDailyCharge('2026-10-14', 'brokerage', '40.00');
    addDailyCharge('2026-10-14', 'stt', '18.50');
    addDailyCharge('2026-10-14', 'gst', '8.20');
    addDailyCharge('2026-10-14', 'exchange_charges', '14.30');

    const bOct = ensureContract('BANKNIFTY 29OCT26 51500 PE', '2026-10-29', '51500', 'PE');
    addExec(bOct, 'BUY', 30, 260, '2026-10-22', '10:05:00', 'SO3', 'ST3');
    addExec(bOct, 'SELL', 30, 200, '2026-10-22', '12:20:00', 'SO4', 'ST4'); // -1,800 (breaches ₹1000 daily loss limit!)
    addDailyCharge('2026-10-22', 'brokerage', '40.00');
    addDailyCharge('2026-10-22', 'stt', '9.00');
    addDailyCharge('2026-10-22', 'gst', '8.00');

    // November: Short option + Futures + Overnight + Expired worthless option
    const nNovShort = ensureContract('NIFTY 26NOV26 24800 CE', '2026-11-26', '24800', 'CE');
    addExec(nNovShort, 'SELL', 75, 95, '2026-11-06', '09:40:00', 'SO5', 'ST5');
    addExec(nNovShort, 'BUY', 75, 55, '2026-11-06', '14:50:00', 'SO6', 'ST6'); // Short +3,000
    addDailyCharge('2026-11-06', 'brokerage', '40.00');
    addDailyCharge('2026-11-06', 'stt', '10.70');
    addDailyCharge('2026-11-06', 'gst', '8.30');

    const sNov = ensureContract('SENSEX 27NOV26 80200 PE', '2026-11-27', '80200', 'PE');
    addExec(sNov, 'BUY', 20, 180, '2026-11-18', '15:10:00', 'SO7', 'ST7'); // Overnight entry
    addExec(sNov, 'SELL', 20, 255, '2026-11-19', '09:28:00', 'SO8', 'ST8'); // Overnight exit on 19th: +1,500
    addDailyCharge('2026-11-19', 'brokerage', '40.00');
    addDailyCharge('2026-11-19', 'stt', '7.65');
    addDailyCharge('2026-11-19', 'gst', '8.35');

    const nFut = ensureContract('NIFTY 26NOV26 FUT', '2026-11-26', '', 'FUT');
    addExec(nFut, 'BUY', 50, 24310, '2026-11-24', '10:15:00', 'SO9', 'ST9');
    addExec(nFut, 'SELL', 25, 24380, '2026-11-24', '13:10:00', 'SO10', 'ST10'); // Partial exit +1,750
    addExec(nFut, 'SELL', 25, 24410, '2026-11-24', '14:40:00', 'SO11', 'ST11'); // Partial exit +2,500
    addDailyCharge('2026-11-24', 'brokerage', '60.00');
    addDailyCharge('2026-11-24', 'stt', '48.00');
    addDailyCharge('2026-11-24', 'exchange_charges', '22.00');
    addDailyCharge('2026-11-24', 'gst', '14.76');
    addDailyCharge('2026-11-24', 'stamp_duty', '18.24');

    // December: Loss day + worked example Dec 29 (+4,500 win, -1,500 loss = +3,000 gross, -320 charges = +2,680 net!)
    const bDec = ensureContract('BANKNIFTY 31DEC26 52200 CE', '2026-12-31', '52200', 'CE');
    addExec(bDec, 'BUY', 30, 150, '2026-12-11', '10:00:00', 'SO12', 'ST12');
    addExec(bDec, 'SELL', 30, 125, '2026-12-11', '11:30:00', 'SO13', 'ST13'); // -750
    addDailyCharge('2026-12-11', 'brokerage', '40.00');
    addDailyCharge('2026-12-11', 'stt', '5.00');
    addDailyCharge('2026-12-11', 'gst', '7.00');

    // Exact Dec 29 worked example!
    const nDecWin = ensureContract('NIFTY 31DEC26 24500 CE', '2026-12-31', '24500', 'CE');
    addExec(nDecWin, 'BUY', 75, 112, '2026-12-29', '09:24:10', 'SO14', 'ST14');
    addExec(nDecWin, 'SELL', 75, 172, '2026-12-29', '10:15:32', 'SO15', 'ST15'); // Gross Win: +4,500.00

    const bDecLoss = ensureContract('BANKNIFTY 31DEC26 52000 PE', '2026-12-31', '52000', 'PE');
    addExec(bDecLoss, 'BUY', 30, 240, '2026-12-29', '11:40:05', 'SO16', 'ST16');
    addExec(bDecLoss, 'SELL', 30, 190, '2026-12-29', '13:12:48', 'SO17', 'ST17'); // Gross Loss: -1,500.00

    // Total Dec 29 charges = ₹320.00 -> Net Profit = ₹2,680.00!
    addDailyCharge('2026-12-29', 'brokerage', '80.00');
    addDailyCharge('2026-12-29', 'stt', '140.00');
    addDailyCharge('2026-12-29', 'gst', '35.00');
    addDailyCharge('2026-12-29', 'exchange_charges', '42.00');
    addDailyCharge('2026-12-29', 'sebi_charges', '3.00');
    addDailyCharge('2026-12-29', 'stamp_duty', '20.00');

    // One OPEN position (no live price yet -> Unavailable!)
    const nOpen = ensureContract('NIFTY 07JAN27 24600 PE', '2027-01-07', '24600', 'PE');
    addExec(nOpen, 'BUY', 75, 128.5, '2026-12-29', '15:10:00', 'SO18', 'ST18');

    // Default risk settings so the user immediately sees a realistic historical breach check
    db.prepare(
      `INSERT INTO risk_settings (user_id, max_daily_loss, max_monthly_loss, max_trades_per_day, max_capital_allocation, monthly_profit_target, updated_at)
       VALUES (?, '1000.00', '10000.00', 4, '100000.00', '8000.00', ?)
       ON CONFLICT(user_id) DO UPDATE SET max_daily_loss = COALESCE(risk_settings.max_daily_loss, excluded.max_daily_loss)`
    ).run(userId, ts);

    // Journal entries
    db.prepare(
      `INSERT INTO journal_entries (
         id, user_id, trade_date, title, strategy, entry_reason, exit_reason,
         mistakes, emotion, lessons, notes, tags_json, created_at, updated_at
       ) VALUES (?, ?, '2026-12-29', '[SYNTHETIC] NIFTY Opening Range Breakout', 'ORB + VWAP',
         'Clean breakout above opening 15m high with volume', 'Booked near day resistance before pullback',
         'Entered BANKNIFTY PE counter-trend too early', 'Focused', 'Stick to index leader only',
         'Good net profitability after charges (₹2,680).', ?, ?, ?)`
    ).run(newId(), userId, JSON.stringify(['SYNTHETIC', 'ORB', 'NIFTY']), ts, ts);

    db.prepare(
      `INSERT INTO journal_entries (
         id, user_id, trade_date, title, strategy, entry_reason, exit_reason,
         mistakes, emotion, lessons, notes, tags_json, created_at, updated_at
       ) VALUES (?, ?, '2026-10-22', '[SYNTHETIC] Counter-trend BANKNIFTY PE loss', 'Mean Reversion',
         'Tried catching top without confirmation', 'Stopped out below swing low',
         'Ignored ₹1,000 daily loss rule', 'Frustrated', 'Always honor hard stop loss before entering.',
         'Exceeded daily loss limit.', ?, ?, ?)`
    ).run(newId(), userId, JSON.stringify(['SYNTHETIC', 'MISTAKE', 'RISK']), ts, ts);
  });

  recalculateUserLedger(db, userId);
  return { batchId, executionsAdded };
}

