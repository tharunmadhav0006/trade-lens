import type { DatabaseSync } from 'node:sqlite';

export function applySchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      currency TEXT NOT NULL DEFAULT 'INR',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      theme TEXT NOT NULL DEFAULT 'dark',
      initial_capital TEXT NOT NULL DEFAULT '0.00',
      matching_method TEXT NOT NULL DEFAULT 'FIFO',
      win_rate_basis TEXT NOT NULL DEFAULT 'NET',
      breakeven_threshold TEXT NOT NULL DEFAULT '0.00',
      enable_estimated_charges INTEGER NOT NULL DEFAULT 0,
      estimated_flat_brokerage TEXT NOT NULL DEFAULT '20.00',
      has_synthetic_data INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS broker_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      broker_name TEXT NOT NULL DEFAULT 'Groww',
      account_alias TEXT NOT NULL DEFAULT 'Primary F&O',
      adapter_status TEXT NOT NULL DEFAULT 'unverified_generic',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS import_batches (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      broker_name TEXT NOT NULL DEFAULT 'Groww',
      report_type TEXT NOT NULL,
      adapter_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'preview',
      file_count INTEGER NOT NULL DEFAULT 1,
      total_rows INTEGER NOT NULL DEFAULT 0,
      inserted_rows INTEGER NOT NULL DEFAULT 0,
      duplicate_rows INTEGER NOT NULL DEFAULT 0,
      failed_rows INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      error_summary_json TEXT,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      committed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_import_batches_user ON import_batches(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS source_files (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      import_batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      stored_path TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      report_type TEXT NOT NULL,
      adapter_name TEXT NOT NULL,
      headers_json TEXT,
      column_mapping_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_source_files_hash ON source_files(user_id, sha256_hash);

    CREATE TABLE IF NOT EXISTS source_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      import_batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
      source_file_id TEXT REFERENCES source_files(id) ON DELETE CASCADE,
      row_number INTEGER NOT NULL,
      raw_json TEXT NOT NULL,
      normalized_json TEXT,
      fingerprint TEXT,
      validation_status TEXT NOT NULL DEFAULT 'valid',
      error_message TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_source_records_batch ON source_records(import_batch_id);
    CREATE INDEX IF NOT EXISTS idx_source_records_fp ON source_records(user_id, fingerprint);

    CREATE TABLE IF NOT EXISTS column_mappings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      broker_name TEXT NOT NULL,
      report_type TEXT NOT NULL,
      mapping_name TEXT NOT NULL,
      mapping_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, broker_name, report_type, mapping_name)
    );

    CREATE TABLE IF NOT EXISTS instruments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol TEXT NOT NULL,
      asset_class TEXT NOT NULL DEFAULT 'FNO',
      created_at TEXT NOT NULL,
      UNIQUE(user_id, symbol)
    );

    CREATE TABLE IF NOT EXISTS contracts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      instrument_id TEXT NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
      trading_symbol TEXT NOT NULL,
      exchange TEXT NOT NULL DEFAULT 'NSE',
      segment TEXT NOT NULL DEFAULT 'FNO',
      expiry_date TEXT NOT NULL DEFAULT '',
      strike_price TEXT NOT NULL DEFAULT '',
      option_type TEXT NOT NULL DEFAULT 'FUT',
      lot_size INTEGER,
      contract_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, contract_key)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      broker_order_id TEXT NOT NULL,
      side TEXT NOT NULL,
      order_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, broker_order_id, contract_id, side)
    );

    CREATE TABLE IF NOT EXISTS trade_executions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE CASCADE,
      source_record_id TEXT REFERENCES source_records(id) ON DELETE SET NULL,
      broker_name TEXT NOT NULL DEFAULT 'Groww',
      broker_order_id TEXT,
      broker_trade_id TEXT,
      side TEXT NOT NULL CHECK(side IN ('BUY', 'SELL')),
      quantity TEXT NOT NULL,
      price TEXT NOT NULL,
      turnover TEXT NOT NULL,
      executed_at TEXT NOT NULL,
      trade_date TEXT NOT NULL,
      settlement_date TEXT,
      is_settlement INTEGER NOT NULL DEFAULT 0,
      fingerprint TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_exec_user_date ON trade_executions(user_id, trade_date);
    CREATE INDEX IF NOT EXISTS idx_exec_contract ON trade_executions(user_id, contract_id);
    CREATE INDEX IF NOT EXISTS idx_exec_trade_id ON trade_executions(user_id, broker_trade_id);
    CREATE INDEX IF NOT EXISTS idx_exec_fp ON trade_executions(user_id, fingerprint);
    CREATE INDEX IF NOT EXISTS idx_exec_batch ON trade_executions(import_batch_id);

    CREATE TABLE IF NOT EXISTS matched_trade_lots (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      entry_execution_id TEXT NOT NULL REFERENCES trade_executions(id) ON DELETE CASCADE,
      exit_execution_id TEXT NOT NULL REFERENCES trade_executions(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK(direction IN ('LONG', 'SHORT')),
      quantity TEXT NOT NULL,
      entry_price TEXT NOT NULL,
      exit_price TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      exit_date TEXT NOT NULL,
      entry_at TEXT NOT NULL,
      exit_at TEXT NOT NULL,
      holding_seconds INTEGER NOT NULL DEFAULT 0,
      gross_pnl TEXT NOT NULL,
      allocated_charges TEXT NOT NULL DEFAULT '0.00',
      net_pnl TEXT NOT NULL,
      charge_accuracy TEXT NOT NULL DEFAULT 'unavailable',
      outcome TEXT NOT NULL CHECK(outcome IN ('WIN', 'LOSS', 'BREAKEVEN')),
      is_overnight INTEGER NOT NULL DEFAULT 0,
      is_settlement INTEGER NOT NULL DEFAULT 0,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_lots_user_exit ON matched_trade_lots(user_id, exit_date);
    CREATE INDEX IF NOT EXISTS idx_lots_contract ON matched_trade_lots(user_id, contract_id);

    CREATE TABLE IF NOT EXISTS positions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK(direction IN ('LONG', 'SHORT')),
      open_quantity TEXT NOT NULL,
      avg_entry_price TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      opened_date TEXT NOT NULL,
      latest_price TEXT,
      latest_price_at TEXT,
      unrealised_pnl TEXT,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_positions_user ON positions(user_id);

    CREATE TABLE IF NOT EXISTS charges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE CASCADE,
      source_record_id TEXT REFERENCES source_records(id) ON DELETE SET NULL,
      contract_id TEXT REFERENCES contracts(id) ON DELETE SET NULL,
      execution_id TEXT REFERENCES trade_executions(id) ON DELETE CASCADE,
      broker_trade_id TEXT,
      charge_date TEXT NOT NULL,
      category TEXT NOT NULL,
      amount TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK(source_type IN ('actual', 'estimated', 'unavailable')),
      scope TEXT NOT NULL CHECK(scope IN ('trade', 'order', 'daily', 'report')),
      description TEXT,
      fingerprint TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_charges_user_date ON charges(user_id, charge_date);
    CREATE INDEX IF NOT EXISTS idx_charges_fp ON charges(user_id, fingerprint);
    CREATE INDEX IF NOT EXISTS idx_charges_batch ON charges(import_batch_id);

    CREATE TABLE IF NOT EXISTS charge_allocations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      charge_id TEXT NOT NULL REFERENCES charges(id) ON DELETE CASCADE,
      matched_trade_lot_id TEXT NOT NULL REFERENCES matched_trade_lots(id) ON DELETE CASCADE,
      allocated_amount TEXT NOT NULL,
      allocation_method TEXT NOT NULL,
      accuracy_label TEXT NOT NULL CHECK(accuracy_label IN ('actual', 'allocated', 'estimated')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_charge_alloc_lot ON charge_allocations(matched_trade_lot_id);

    CREATE TABLE IF NOT EXISTS capital_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE CASCADE,
      source_record_id TEXT REFERENCES source_records(id) ON DELETE SET NULL,
      tx_date TEXT NOT NULL,
      tx_type TEXT NOT NULL CHECK(tx_type IN ('initial', 'deposit', 'withdrawal', 'adjustment', 'broker_balance_snapshot')),
      amount TEXT NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('IN', 'OUT', 'NEUTRAL')),
      available_cash TEXT,
      used_margin TEXT,
      description TEXT,
      reference_id TEXT,
      fingerprint TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_capital_user_date ON capital_transactions(user_id, tx_date);
    CREATE INDEX IF NOT EXISTS idx_capital_fp ON capital_transactions(user_id, fingerprint);

    CREATE TABLE IF NOT EXISTS market_price_snapshots (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
      price TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_market_prices_contract ON market_price_snapshots(user_id, contract_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS daily_performance (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      trade_date TEXT NOT NULL,
      buy_executions INTEGER NOT NULL DEFAULT 0,
      sell_executions INTEGER NOT NULL DEFAULT 0,
      completed_trades INTEGER NOT NULL DEFAULT 0,
      winning_trades INTEGER NOT NULL DEFAULT 0,
      losing_trades INTEGER NOT NULL DEFAULT 0,
      breakeven_trades INTEGER NOT NULL DEFAULT 0,
      gross_win TEXT NOT NULL DEFAULT '0.00',
      gross_loss TEXT NOT NULL DEFAULT '0.00',
      gross_pnl TEXT NOT NULL DEFAULT '0.00',
      brokerage TEXT NOT NULL DEFAULT '0.00',
      taxes TEXT NOT NULL DEFAULT '0.00',
      other_charges TEXT NOT NULL DEFAULT '0.00',
      total_charges TEXT NOT NULL DEFAULT '0.00',
      net_pnl TEXT NOT NULL DEFAULT '0.00',
      charge_accuracy TEXT NOT NULL DEFAULT 'unavailable',
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, trade_date)
    );
    CREATE INDEX IF NOT EXISTS idx_daily_perf_user ON daily_performance(user_id, trade_date);

    CREATE TABLE IF NOT EXISTS account_snapshots (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      snapshot_date TEXT NOT NULL,
      opening_equity TEXT NOT NULL DEFAULT '0.00',
      net_cash_flow TEXT NOT NULL DEFAULT '0.00',
      gross_pnl TEXT NOT NULL DEFAULT '0.00',
      charges TEXT NOT NULL DEFAULT '0.00',
      net_pnl TEXT NOT NULL DEFAULT '0.00',
      adjustments TEXT NOT NULL DEFAULT '0.00',
      unrealised_pnl TEXT NOT NULL DEFAULT '0.00',
      closing_equity TEXT NOT NULL DEFAULT '0.00',
      cumulative_net_pnl TEXT NOT NULL DEFAULT '0.00',
      daily_return_pct TEXT,
      drawdown_amount TEXT NOT NULL DEFAULT '0.00',
      drawdown_pct TEXT NOT NULL DEFAULT '0.00',
      broker_balance TEXT,
      available_cash TEXT,
      used_margin TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, snapshot_date)
    );
    CREATE INDEX IF NOT EXISTS idx_snapshots_user ON account_snapshots(user_id, snapshot_date);

    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      trade_date TEXT NOT NULL,
      matched_trade_lot_id TEXT REFERENCES matched_trade_lots(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      strategy TEXT,
      entry_reason TEXT,
      exit_reason TEXT,
      mistakes TEXT,
      emotion TEXT,
      lessons TEXT,
      notes TEXT,
      tags_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_journal_user_date ON journal_entries(user_id, trade_date);

    CREATE TABLE IF NOT EXISTS journal_attachments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      stored_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS risk_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      max_daily_loss TEXT,
      max_weekly_loss TEXT,
      max_monthly_loss TEXT,
      max_trades_per_day INTEGER,
      max_capital_allocation TEXT,
      monthly_profit_target TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reconciliation_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      import_batch_id TEXT REFERENCES import_batches(id) ON DELETE CASCADE,
      recon_date TEXT NOT NULL,
      trading_symbol TEXT,
      contract_id TEXT REFERENCES contracts(id) ON DELETE SET NULL,
      calculated_gross_pnl TEXT NOT NULL DEFAULT '0.00',
      broker_gross_pnl TEXT,
      calculated_charges TEXT NOT NULL DEFAULT '0.00',
      broker_charges TEXT,
      calculated_net_pnl TEXT NOT NULL DEFAULT '0.00',
      broker_net_pnl TEXT,
      discrepancy_amount TEXT NOT NULL DEFAULT '0.00',
      status TEXT NOT NULL CHECK(status IN ('matched', 'discrepancy', 'missing_broker_data', 'missing_calculated_data')),
      notes TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_recon_user_date ON reconciliation_records(user_id, recon_date);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id, created_at DESC);
  `);
}

