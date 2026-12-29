import type { DB } from '../db/database.js';
import { nowIso, withTransaction } from '../db/database.js';
import { D, ZERO, toFixed2, toFixed4, Decimal } from '../core/decimal.js';
import { newId } from '../core/security.js';

export interface ExecutionRow {
  id: string;
  contract_id: string;
  broker_order_id: string | null;
  broker_trade_id: string | null;
  side: 'BUY' | 'SELL';
  quantity: string;
  price: string;
  turnover: string;
  executed_at: string;
  trade_date: string;
  is_settlement: number;
  is_synthetic: number;
  source_row_number: number;
  import_batch_id?: string | null;
}

export interface FifoLot {
  executionId: string;
  side: 'BUY' | 'SELL';
  remainingQty: Decimal;
  price: Decimal;
  executedAt: string;
  tradeDate: string;
  isSynthetic: number;
}

export interface MatchedLotOutput {
  contractId: string;
  entryExecutionId: string;
  exitExecutionId: string;
  direction: 'LONG' | 'SHORT';
  quantity: Decimal;
  entryPrice: Decimal;
  exitPrice: Decimal;
  entryDate: string;
  exitDate: string;
  entryAt: string;
  exitAt: string;
  holdingSeconds: number;
  grossPnl: Decimal;
  isOvernight: boolean;
  isSettlement: boolean;
  isSynthetic: boolean;
}

export interface OpenPositionOutput {
  contractId: string;
  direction: 'LONG' | 'SHORT';
  openQuantity: Decimal;
  avgEntryPrice: Decimal;
  openedAt: string;
  openedDate: string;
  isSynthetic: boolean;
}

/**
 * Pure FIFO trade matcher for a single isolated contract.
 * Supports: long/short options, futures, multiple entries/exits, partial exits,
 * position reversals, overnight holds, and settlement executions.
 */
export function matchContractExecutionsFifo(executions: ExecutionRow[]): {
  matchedLots: MatchedLotOutput[];
  openPosition: OpenPositionOutput | null;
} {
  const sorted = [...executions].sort((a, b) => {
    const tDiff = new Date(a.executed_at).getTime() - new Date(b.executed_at).getTime();
    if (tDiff !== 0) return tDiff;
    const oCmp = (a.broker_order_id || '').localeCompare(b.broker_order_id || '');
    if (oCmp !== 0) return oCmp;
    const trCmp = (a.broker_trade_id || '').localeCompare(b.broker_trade_id || '');
    if (trCmp !== 0) return trCmp;
    if (a.source_row_number !== b.source_row_number) return a.source_row_number - b.source_row_number;
    return a.id.localeCompare(b.id);
  });

  const queue: FifoLot[] = [];
  const matchedLots: MatchedLotOutput[] = [];

  for (const exec of sorted) {
    let incomingQty = D(exec.quantity);
    const incomingPrice = D(exec.price);
    if (incomingQty.lte(0)) continue;

    while (incomingQty.gt(0) && queue.length > 0 && queue[0].side !== exec.side) {
      const front = queue[0];
      const matchQty = Decimal.min(front.remainingQty, incomingQty);
      const isLong = front.side === 'BUY';
      const grossPnl = isLong
        ? incomingPrice.minus(front.price).mul(matchQty)
        : front.price.minus(incomingPrice).mul(matchQty);

      const entryMs = new Date(front.executedAt).getTime();
      const exitMs = new Date(exec.executed_at).getTime();
      const holdingSeconds = Math.max(0, Math.round((exitMs - entryMs) / 1000));

      matchedLots.push({
        contractId: exec.contract_id,
        entryExecutionId: front.executionId,
        exitExecutionId: exec.id,
        direction: isLong ? 'LONG' : 'SHORT',
        quantity: matchQty,
        entryPrice: front.price,
        exitPrice: incomingPrice,
        entryDate: front.tradeDate,
        exitDate: exec.trade_date,
        entryAt: front.executedAt,
        exitAt: exec.executed_at,
        holdingSeconds,
        grossPnl,
        isOvernight: front.tradeDate !== exec.trade_date,
        isSettlement: exec.is_settlement === 1,
        isSynthetic: exec.is_synthetic === 1 || front.isSynthetic === 1,
      });

      front.remainingQty = front.remainingQty.minus(matchQty);
      incomingQty = incomingQty.minus(matchQty);
      if (front.remainingQty.eq(0)) {
        queue.shift();
      }
    }

    // Either queue empty, same side, or position reversed with excess qty
    if (incomingQty.gt(0)) {
      queue.push({
        executionId: exec.id,
        side: exec.side,
        remainingQty: incomingQty,
        price: incomingPrice,
        executedAt: exec.executed_at,
        tradeDate: exec.trade_date,
        isSynthetic: exec.is_synthetic,
      });
    }
  }

  let openPosition: OpenPositionOutput | null = null;
  if (queue.length > 0) {
    let totalQty = ZERO;
    let totalCost = ZERO;
    for (const lot of queue) {
      totalQty = totalQty.plus(lot.remainingQty);
      totalCost = totalCost.plus(lot.remainingQty.mul(lot.price));
    }
    if (totalQty.gt(0)) {
      openPosition = {
        contractId: queue[0].executionId ? sorted[0].contract_id : '',
        direction: queue[0].side === 'BUY' ? 'LONG' : 'SHORT',
        openQuantity: totalQty,
        avgEntryPrice: totalCost.div(totalQty),
        openedAt: queue[0].executedAt,
        openedDate: queue[0].tradeDate,
        isSynthetic: queue.some((q) => q.isSynthetic === 1),
      };
    }
  }

  return { matchedLots, openPosition };
}

function classifyChargeCategory(category: string): 'brokerage' | 'taxes' | 'other' {
  const c = category.toLowerCase();
  if (c === 'brokerage') return 'brokerage';
  if (['stt', 'gst', 'stamp_duty', 'sebi_charges', 'sebi'].includes(c)) return 'taxes';
  return 'other';
}

/**
 * Full reproducible rebuild of a user's derived tables inside one DB transaction.
 * Called after every import commit, batch deletion, manual price update, capital edit, or setting change.
 */
export function recalculateUserLedger(db: DB, userId: string) {
  const ts = nowIso();

  withTransaction(db, () => {
    // 1. Load user settings
    const settings = db
      .prepare('SELECT * FROM user_settings WHERE user_id = ?')
      .get(userId) as Record<string, any> | undefined;
    const winRateBasis: 'NET' | 'GROSS' = settings?.win_rate_basis === 'GROSS' ? 'GROSS' : 'NET';
    const breakevenThreshold = D(settings?.breakeven_threshold || '0.00');
    const settingsInitialCapital = D(settings?.initial_capital || '0.00');

    // 2. Clear derived tables strictly for this user
    db.prepare('DELETE FROM charge_allocations WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM matched_trade_lots WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM positions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM daily_performance WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM account_snapshots WHERE user_id = ?').run(userId);

    // 3. Load all executions grouped by contract_id
    const execRows = db
      .prepare(
        `SELECT te.*, COALESCE(sr.row_number, 0) AS source_row_number
         FROM trade_executions te
         LEFT JOIN source_records sr ON sr.id = te.source_record_id
         WHERE te.user_id = ?
         ORDER BY te.executed_at ASC, te.id ASC`
      )
      .all(userId) as unknown as ExecutionRow[];

    const byContract = new Map<string, ExecutionRow[]>();
    for (const row of execRows) {
      const list = byContract.get(row.contract_id) || [];
      list.push(row);
      byContract.set(row.contract_id, list);
    }

    // 4. Match lots & collect open positions
    interface InsertedLot {
      id: string;
      lot: MatchedLotOutput;
      turnover: Decimal;
      allocatedCharges: Decimal;
      chargeAccuracy: 'actual' | 'allocated' | 'estimated' | 'unavailable';
    }
    const insertedLots: InsertedLot[] = [];
    const lotByExecId = new Map<string, InsertedLot[]>();

    const insertLotStmt = db.prepare(`
      INSERT INTO matched_trade_lots (
        id, user_id, contract_id, entry_execution_id, exit_execution_id, direction,
        quantity, entry_price, exit_price, entry_date, exit_date, entry_at, exit_at,
        holding_seconds, gross_pnl, allocated_charges, net_pnl, charge_accuracy,
        outcome, is_overnight, is_settlement, is_synthetic, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const latestPrices = db
      .prepare(
        `SELECT mps.contract_id, mps.price, mps.recorded_at
         FROM market_price_snapshots mps
         INNER JOIN (
           SELECT contract_id, MAX(recorded_at) AS max_at
           FROM market_price_snapshots
           WHERE user_id = ?
           GROUP BY contract_id
         ) latest ON latest.contract_id = mps.contract_id AND latest.max_at = mps.recorded_at
         WHERE mps.user_id = ?`
      )
      .all(userId, userId) as Array<{ contract_id: string; price: string; recorded_at: string }>;
    const priceMap = new Map(latestPrices.map((p) => [p.contract_id, p]));

    const insertPosStmt = db.prepare(`
      INSERT INTO positions (
        id, user_id, contract_id, direction, open_quantity, avg_entry_price,
        opened_at, opened_date, latest_price, latest_price_at, unrealised_pnl,
        is_synthetic, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const [contractId, list] of byContract.entries()) {
      const { matchedLots, openPosition } = matchContractExecutionsFifo(list);
      for (const lot of matchedLots) {
        const id = newId();
        const turnover = lot.entryPrice.plus(lot.exitPrice).mul(lot.quantity);
        const entry: InsertedLot = {
          id,
          lot,
          turnover,
          allocatedCharges: ZERO,
          chargeAccuracy: 'unavailable',
        };
        insertedLots.push(entry);
        const aList = lotByExecId.get(lot.entryExecutionId) || [];
        aList.push(entry);
        lotByExecId.set(lot.entryExecutionId, aList);
        const bList = lotByExecId.get(lot.exitExecutionId) || [];
        bList.push(entry);
        lotByExecId.set(lot.exitExecutionId, bList);
      }
      if (openPosition && openPosition.openQuantity.gt(0)) {
        const mp = priceMap.get(contractId);
        let unrealised: string | null = null;
        if (mp) {
          const latest = D(mp.price);
          const diff =
            openPosition.direction === 'LONG'
              ? latest.minus(openPosition.avgEntryPrice)
              : openPosition.avgEntryPrice.minus(latest);
          unrealised = toFixed2(diff.mul(openPosition.openQuantity));
        }
        insertPosStmt.run(
          newId(),
          userId,
          contractId,
          openPosition.direction,
          toFixed4(openPosition.openQuantity),
          toFixed4(openPosition.avgEntryPrice),
          openPosition.openedAt,
          openPosition.openedDate,
          mp ? toFixed4(mp.price) : null,
          mp ? mp.recorded_at : null,
          unrealised,
          openPosition.isSynthetic ? 1 : 0,
          ts
        );
      }
    }

    // 5. Load non-duplicate charges and allocate to matched lots
    const chargeRows = db
      .prepare('SELECT * FROM charges WHERE user_id = ? ORDER BY charge_date ASC, id ASC')
      .all(userId) as Array<Record<string, any>>;

    const allocations: Array<{
      chargeId: string;
      lotId: string;
      amount: Decimal;
      method: string;
      accuracy: 'actual' | 'allocated' | 'estimated';
    }> = [];

    const lotsByExitDate = new Map<string, InsertedLot[]>();
    for (const item of insertedLots) {
      const list = lotsByExitDate.get(item.lot.exitDate) || [];
      list.push(item);
      lotsByExitDate.set(item.lot.exitDate, list);
    }

    // Load contract segment map so report-level charges allocate across ALL matching-segment lots
    // (even when trades came from multiple overlapping Groww statements!)
    const contractSegRows = db
      .prepare('SELECT id, segment FROM contracts WHERE user_id = ?')
      .all(userId) as Array<{ id: string; segment: string }>;
    const contractSegMap = new Map(contractSegRows.map((c) => [c.id, c.segment]));

    for (const ch of chargeRows) {
      const amt = D(ch.amount);
      if (amt.eq(0)) continue;
      const sourceType = (ch.source_type as 'actual' | 'estimated' | 'unavailable') || 'actual';
      let targets: InsertedLot[] = [];
      let method = 'turnover_proportional';
      let accuracy: 'actual' | 'allocated' | 'estimated' = sourceType === 'estimated' ? 'estimated' : 'allocated';

      if (ch.execution_id && lotByExecId.has(ch.execution_id)) {
        targets = lotByExecId.get(ch.execution_id)!;
        method = 'execution_direct';
        if (targets.length === 1 && sourceType === 'actual') {
          accuracy = 'actual';
        }
      } else if (ch.contract_id) {
        targets = (lotsByExitDate.get(ch.charge_date) || []).filter((l) => l.lot.contractId === ch.contract_id);
        if (targets.length === 0) {
          targets = insertedLots.filter((l) => l.lot.contractId === ch.contract_id);
        }
        method = 'contract_turnover_proportional';
      } else if (ch.scope === 'report') {
        const desc = String(ch.description || '').toLowerCase();
        const wantSeg = desc.includes('stocks') ? 'EQ' : desc.includes('futures & options') ? 'FNO' : null;
        if (wantSeg) {
          targets = insertedLots.filter((l) => (contractSegMap.get(l.lot.contractId) || 'FNO') === wantSeg);
        }
        if (targets.length === 0 && ch.import_batch_id) {
          targets = insertedLots.filter((l) => {
            const exec = execRows.find((e) => e.id === l.lot.exitExecutionId);
            return exec && exec.import_batch_id === ch.import_batch_id;
          });
        }
        if (targets.length === 0) targets = lotsByExitDate.get(ch.charge_date) || insertedLots;
        method = 'report_turnover_proportional';
      } else {
        targets = lotsByExitDate.get(ch.charge_date) || [];
        method = 'daily_turnover_proportional';
      }

      if (targets.length === 0) continue;

      const totalWeight = targets.reduce((acc, t) => acc.plus(t.turnover.gt(0) ? t.turnover : t.lot.quantity), ZERO);
      let remaining = amt;
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        const weight = target.turnover.gt(0) ? target.turnover : target.lot.quantity;
        const part =
          i === targets.length - 1
            ? remaining
            : totalWeight.gt(0)
              ? amt.mul(weight).div(totalWeight).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
              : amt.div(targets.length).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        remaining = remaining.minus(part);

        target.allocatedCharges = target.allocatedCharges.plus(part);
        // Downgrade accuracy label if mixed with allocated or estimated
        if (target.chargeAccuracy === 'unavailable') {
          target.chargeAccuracy = accuracy;
        } else if (target.chargeAccuracy === 'actual' && accuracy !== 'actual') {
          target.chargeAccuracy = accuracy;
        } else if (target.chargeAccuracy === 'allocated' && accuracy === 'estimated') {
          target.chargeAccuracy = 'estimated';
        }

        allocations.push({
          chargeId: ch.id,
          lotId: target.id,
          amount: part,
          method,
          accuracy,
        });
      }
    }

    // Persist matched lots
    for (const item of insertedLots) {
      const grossPnl = item.lot.grossPnl;
      const alloc = item.allocatedCharges;
      const netPnl = grossPnl.minus(alloc);
      const basis = winRateBasis === 'GROSS' ? grossPnl : netPnl;
      let outcome: 'WIN' | 'LOSS' | 'BREAKEVEN' = 'BREAKEVEN';
      if (basis.gt(breakevenThreshold)) outcome = 'WIN';
      else if (basis.lt(breakevenThreshold.negated())) outcome = 'LOSS';

      insertLotStmt.run(
        item.id,
        userId,
        item.lot.contractId,
        item.lot.entryExecutionId,
        item.lot.exitExecutionId,
        item.lot.direction,
        toFixed4(item.lot.quantity),
        toFixed4(item.lot.entryPrice),
        toFixed4(item.lot.exitPrice),
        item.lot.entryDate,
        item.lot.exitDate,
        item.lot.entryAt,
        item.lot.exitAt,
        item.lot.holdingSeconds,
        toFixed2(grossPnl),
        toFixed2(alloc),
        toFixed2(netPnl),
        item.chargeAccuracy,
        outcome,
        item.lot.isOvernight ? 1 : 0,
        item.lot.isSettlement ? 1 : 0,
        item.lot.isSynthetic ? 1 : 0,
        ts
      );
    }

    const insertAllocStmt = db.prepare(`
      INSERT INTO charge_allocations (
        id, user_id, charge_id, matched_trade_lot_id, allocated_amount,
        allocation_method, accuracy_label, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of allocations) {
      insertAllocStmt.run(newId(), userId, a.chargeId, a.lotId, toFixed4(a.amount), a.method, a.accuracy, ts);
    }

    // 6. Build daily_performance (IST dates)
    interface DailyBucket {
      buyExecs: number;
      sellExecs: number;
      completed: number;
      wins: number;
      losses: number;
      breakevens: number;
      grossWin: Decimal;
      grossLoss: Decimal;
      grossPnl: Decimal;
      brokerage: Decimal;
      taxes: Decimal;
      otherCharges: Decimal;
      totalCharges: Decimal;
      hasActual: boolean;
      hasEstimated: boolean;
    }
    const dailyMap = new Map<string, DailyBucket>();
    const getBucket = (date: string): DailyBucket => {
      let b = dailyMap.get(date);
      if (!b) {
        b = {
          buyExecs: 0, sellExecs: 0, completed: 0, wins: 0, losses: 0, breakevens: 0,
          grossWin: ZERO, grossLoss: ZERO, grossPnl: ZERO,
          brokerage: ZERO, taxes: ZERO, otherCharges: ZERO, totalCharges: ZERO,
          hasActual: false, hasEstimated: false,
        };
        dailyMap.set(date, b);
      }
      return b;
    };

    for (const exec of execRows) {
      const b = getBucket(exec.trade_date);
      if (exec.side === 'BUY') b.buyExecs += 1;
      else b.sellExecs += 1;
    }

    for (const item of insertedLots) {
      // Overnight rule: realised P&L strictly belongs to exit_date
      const b = getBucket(item.lot.exitDate);
      const gross = item.lot.grossPnl;
      const net = gross.minus(item.allocatedCharges);
      const basis = winRateBasis === 'GROSS' ? gross : net;
      b.completed += 1;
      if (basis.gt(breakevenThreshold)) b.wins += 1;
      else if (basis.lt(breakevenThreshold.negated())) b.losses += 1;
      else b.breakevens += 1;

      if (gross.gt(0)) b.grossWin = b.grossWin.plus(gross);
      else if (gross.lt(0)) b.grossLoss = b.grossLoss.plus(gross.abs());
      b.grossPnl = b.grossPnl.plus(gross);
    }

    const lotExitDateById = new Map(insertedLots.map((l) => [l.id, l.lot.exitDate]));
    const chargeById = new Map(chargeRows.map((c) => [c.id, c]));
    const reportAllocatedChargeIds = new Set<string>();

    // Distribute statement-level (scope='report') charges proportionally onto each lot's exit_date
    // so the final day isn't artificially hit with 100% of the statement's brokerage/taxes.
    for (const a of allocations) {
      const ch = chargeById.get(a.chargeId);
      if (!ch || ch.scope !== 'report') continue;
      const exitDate = lotExitDateById.get(a.lotId);
      if (!exitDate) continue;
      reportAllocatedChargeIds.add(a.chargeId);
      const b = getBucket(exitDate);
      const group = classifyChargeCategory(String(ch.category || 'other'));
      if (group === 'brokerage') b.brokerage = b.brokerage.plus(a.amount);
      else if (group === 'taxes') b.taxes = b.taxes.plus(a.amount);
      else b.otherCharges = b.otherCharges.plus(a.amount);
      b.totalCharges = b.totalCharges.plus(a.amount);
      b.hasEstimated = false;
      (b as any).hasAllocated = true;
    }

    for (const ch of chargeRows) {
      if (reportAllocatedChargeIds.has(ch.id)) continue;
      const amt = D(ch.amount);
      const b = getBucket(ch.charge_date);
      const group = classifyChargeCategory(String(ch.category || 'other'));
      if (group === 'brokerage') b.brokerage = b.brokerage.plus(amt);
      else if (group === 'taxes') b.taxes = b.taxes.plus(amt);
      else b.otherCharges = b.otherCharges.plus(amt);
      b.totalCharges = b.totalCharges.plus(amt);
      if (ch.source_type === 'actual') b.hasActual = true;
      if (ch.source_type === 'estimated') b.hasEstimated = true;
    }

    const insertDailyStmt = db.prepare(`
      INSERT INTO daily_performance (
        id, user_id, trade_date, buy_executions, sell_executions, completed_trades,
        winning_trades, losing_trades, breakeven_trades, gross_win, gross_loss,
        gross_pnl, brokerage, taxes, other_charges, total_charges, net_pnl,
        charge_accuracy, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const [date, b] of Array.from(dailyMap.entries()).sort(([a], [b]) => a.localeCompare(b))) {
      const netPnl = b.grossPnl.minus(b.totalCharges);
      const hasAllocated = Boolean((b as any).hasAllocated);
      const acc =
        b.totalCharges.eq(0) && !b.hasActual && !b.hasEstimated && !hasAllocated
          ? 'unavailable'
          : hasAllocated
            ? 'allocated'
            : b.hasEstimated && b.hasActual
              ? 'allocated'
              : b.hasEstimated
                ? 'estimated'
                : 'actual';
      insertDailyStmt.run(
        newId(), userId, date, b.buyExecs, b.sellExecs, b.completed,
        b.wins, b.losses, b.breakevens,
        toFixed2(b.grossWin), toFixed2(b.grossLoss), toFixed2(b.grossPnl),
        toFixed2(b.brokerage), toFixed2(b.taxes), toFixed2(b.otherCharges),
        toFixed2(b.totalCharges), toFixed2(netPnl), acc, ts
      );
    }

    // 7. Build account_snapshots from capital_transactions + daily_performance
    const capitalRows = db
      .prepare('SELECT * FROM capital_transactions WHERE user_id = ? ORDER BY tx_date ASC, created_at ASC')
      .all(userId) as Array<Record<string, any>>;

    const hasInitialTx = capitalRows.some((r) => r.tx_type === 'initial');
    const allDates = new Set<string>([...dailyMap.keys(), ...capitalRows.map((r) => String(r.tx_date))]);
    const sortedDates = Array.from(allDates).sort((a, b) => a.localeCompare(b));

    let runningEquity = hasInitialTx ? ZERO : settingsInitialCapital;
    let cumulativeNetPnl = ZERO;
    let peakEquity = runningEquity;

    const totalUnrealised = (
      db.prepare('SELECT unrealised_pnl FROM positions WHERE user_id = ? AND unrealised_pnl IS NOT NULL').all(userId) as Array<{
        unrealised_pnl: string;
      }>
    ).reduce((acc, r) => acc.plus(D(r.unrealised_pnl)), ZERO);

    const insertSnapStmt = db.prepare(`
      INSERT INTO account_snapshots (
        id, user_id, snapshot_date, opening_equity, net_cash_flow, gross_pnl,
        charges, net_pnl, adjustments, unrealised_pnl, closing_equity,
        cumulative_net_pnl, daily_return_pct, drawdown_amount, drawdown_pct,
        broker_balance, available_cash, used_margin, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const capByDate = new Map<string, Array<Record<string, any>>>();
    for (const c of capitalRows) {
      const list = capByDate.get(c.tx_date) || [];
      list.push(c);
      capByDate.set(c.tx_date, list);
    }

    for (let i = 0; i < sortedDates.length; i++) {
      const date = sortedDates[i];
      const opening = runningEquity;
      const dayCaps = capByDate.get(date) || [];
      let netCashFlow = ZERO;
      let adjustments = ZERO;
      let brokerBalance: string | null = null;
      let availableCash: string | null = null;
      let usedMargin: string | null = null;

      for (const c of dayCaps) {
        const amt = D(c.amount);
        if (c.tx_type === 'initial' || c.tx_type === 'deposit') {
          netCashFlow = netCashFlow.plus(amt.abs());
        } else if (c.tx_type === 'withdrawal') {
          netCashFlow = netCashFlow.minus(amt.abs());
        } else if (c.tx_type === 'adjustment') {
          adjustments = adjustments.plus(c.direction === 'OUT' ? amt.abs().negated() : amt);
        } else if (c.tx_type === 'broker_balance_snapshot') {
          brokerBalance = toFixed2(amt);
          if (c.available_cash != null) availableCash = toFixed2(c.available_cash);
          if (c.used_margin != null) usedMargin = toFixed2(c.used_margin);
        }
      }

      const b = dailyMap.get(date);
      const grossPnl = b ? b.grossPnl : ZERO;
      const charges = b ? b.totalCharges : ZERO;
      const netPnl = grossPnl.minus(charges);
      cumulativeNetPnl = cumulativeNetPnl.plus(netPnl);

      const isLastDate = i === sortedDates.length - 1;
      const unrealised = isLastDate ? totalUnrealised : ZERO;
      const closing = opening.plus(netCashFlow).plus(netPnl).plus(adjustments).plus(unrealised);
      runningEquity = opening.plus(netCashFlow).plus(netPnl).plus(adjustments);

      if (closing.gt(peakEquity)) peakEquity = closing;
      const ddAmt = peakEquity.gt(closing) ? peakEquity.minus(closing) : ZERO;
      const ddPct = peakEquity.gt(0) ? ddAmt.div(peakEquity).mul(100) : ZERO;

      const capitalBase = opening.plus(netCashFlow.gt(0) ? netCashFlow : ZERO);
      const dailyReturnPct = capitalBase.gt(0) ? toFixed2(netPnl.div(capitalBase).mul(100)) : null;

      insertSnapStmt.run(
        newId(), userId, date,
        toFixed2(opening), toFixed2(netCashFlow), toFixed2(grossPnl),
        toFixed2(charges), toFixed2(netPnl), toFixed2(adjustments),
        toFixed2(unrealised), toFixed2(closing), toFixed2(cumulativeNetPnl),
        dailyReturnPct, toFixed2(ddAmt), toFixed2(ddPct),
        brokerBalance, availableCash, usedMargin, ts
      );
    }

    // 8. Refresh has_synthetic_data flag
    const synCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM import_batches WHERE user_id = ? AND is_synthetic = 1').get(userId) as { cnt: number }
    ).cnt;
    db.prepare('UPDATE user_settings SET has_synthetic_data = ?, updated_at = ? WHERE user_id = ?').run(
      synCount > 0 ? 1 : 0,
      ts,
      userId
    );
  });
}

