export interface LocalUser {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  role: string;
  created_at: string;
  updated_at: string;
}

export interface LocalUserSettings {
  user_id: string;
  currency: string;
  timezone: string;
  theme: 'light' | 'dark';
  initial_capital: string;
  matching_method: string;
  win_rate_basis: 'NET' | 'GROSS';
  breakeven_threshold: string;
  has_synthetic_data: number;
  updated_at: string;
}

export interface LocalImportBatch {
  id: string;
  user_id: string;
  broker_name: string;
  report_type: string;
  adapter_name: string;
  status: 'preview' | 'committed' | 'failed';
  file_count: number;
  total_rows: number;
  inserted_rows: number;
  duplicate_rows: number;
  failed_rows: number;
  file_name: string;
  sha256_hash: string;
  is_synthetic: number;
  error_summary_json: string;
  created_at: string;
  committed_at: string | null;
}

export interface LocalSourceRecord {
  id: string;
  user_id: string;
  import_batch_id: string;
  original_name: string;
  row_number: number;
  raw_json: string;
  normalized_json: string | null;
  fingerprint: string | null;
  validation_status: 'valid' | 'duplicate' | 'invalid';
  error_message: string | null;
  created_at: string;
}

export interface LocalContract {
  id: string;
  user_id: string;
  instrument: string;
  trading_symbol: string;
  exchange: string;
  segment: string;
  expiry_date: string;
  strike_price: string;
  option_type: 'CE' | 'PE' | 'FUT' | 'EQ';
  contract_key: string;
}

export interface LocalExecution {
  id: string;
  user_id: string;
  contract_id: string;
  import_batch_id: string;
  source_record_id: string | null;
  broker_name: string;
  broker_order_id: string | null;
  broker_trade_id: string | null;
  side: 'BUY' | 'SELL';
  quantity: string;
  price: string;
  turnover: string;
  executed_at: string;
  trade_date: string;
  is_settlement: number;
  fingerprint: string;
  is_synthetic: number;
  source_row_number: number;
}

export interface LocalMatchedLot {
  id: string;
  user_id: string;
  contract_id: string;
  entry_execution_id: string;
  exit_execution_id: string;
  direction: 'LONG' | 'SHORT';
  quantity: string;
  entry_price: string;
  exit_price: string;
  entry_date: string;
  exit_date: string;
  entry_at: string;
  exit_at: string;
  holding_seconds: number;
  gross_pnl: string;
  allocated_charges: string;
  net_pnl: string;
  charge_accuracy: 'actual' | 'allocated' | 'estimated' | 'unavailable';
  outcome: 'WIN' | 'LOSS' | 'BREAKEVEN';
  is_overnight: number;
  is_settlement: number;
  is_synthetic: number;
}

export interface LocalCharge {
  id: string;
  user_id: string;
  import_batch_id: string;
  source_record_id: string | null;
  contract_id: string | null;
  execution_id: string | null;
  charge_date: string;
  category: string;
  amount: string;
  source_type: 'actual' | 'estimated' | 'unavailable';
  scope: 'trade' | 'order' | 'daily' | 'report';
  description: string | null;
  fingerprint: string;
  is_synthetic: number;
  created_at: string;
}

export interface LocalCapitalTx {
  id: string;
  user_id: string;
  import_batch_id: string | null;
  tx_date: string;
  tx_type: 'initial' | 'deposit' | 'withdrawal' | 'adjustment' | 'broker_balance_snapshot';
  amount: string;
  direction: 'IN' | 'OUT' | 'NEUTRAL';
  available_cash: string | null;
  used_margin: string | null;
  description: string | null;
  reference_id: string | null;
  fingerprint: string;
  is_synthetic: number;
  created_at: string;
}

export interface LocalDailyPerformance {
  id: string;
  user_id: string;
  trade_date: string;
  buy_executions: number;
  sell_executions: number;
  completed_trades: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  gross_win: string;
  gross_loss: string;
  gross_pnl: string;
  brokerage: string;
  taxes: string;
  other_charges: string;
  total_charges: string;
  net_pnl: string;
  charge_accuracy: 'actual' | 'allocated' | 'estimated' | 'unavailable';
}

export interface LocalAccountSnapshot {
  snapshot_date: string;
  opening_equity: string;
  net_cash_flow: string;
  gross_pnl: string;
  charges: string;
  net_pnl: string;
  adjustments: string;
  closing_equity: string;
  cumulative_net_pnl: string;
  daily_return_pct: string | null;
  drawdown_amount: string;
  drawdown_pct: string;
}

export interface LocalRiskSettings {
  user_id: string;
  max_daily_loss: string | null;
  max_weekly_loss: string | null;
  max_monthly_loss: string | null;
  max_trades_per_day: number | null;
  max_capital_allocation: string | null;
  monthly_profit_target: string | null;
  updated_at: string;
}

export interface LocalReconciliation {
  id: string;
  user_id: string;
  import_batch_id: string;
  recon_date: string;
  trading_symbol: string | null;
  calculated_gross_pnl: string;
  broker_gross_pnl: string | null;
  calculated_charges: string;
  broker_charges: string | null;
  calculated_net_pnl: string;
  broker_net_pnl: string | null;
  discrepancy_amount: string;
  status: 'matched' | 'discrepancy' | 'missing_broker_data' | 'missing_calculated_data';
  notes: string | null;
  created_at: string;
}

export interface LocalColumnMapping {
  id: string;
  user_id: string;
  broker_name: string;
  report_type: string;
  mapping_name: string;
  mapping_json: string;
  updated_at: string;
}

export type DailyNoteMood = 'disciplined' | 'patience' | 'fomo' | 'revenge';

export interface LocalDailyNote {
  user_id: string;
  note_date: string;
  note_text: string;
  mood: DailyNoteMood | null;
  updated_at: string;
}

export interface LocalDatabase {
  schemaVersion: number;
  users: LocalUser[];
  sessions: Array<{ tokenHash: string; userId: string; expiresAt: string }>;
  user_settings: LocalUserSettings[];
  import_batches: LocalImportBatch[];
  source_records: LocalSourceRecord[];
  column_mappings: LocalColumnMapping[];
  contracts: LocalContract[];
  trade_executions: LocalExecution[];
  matched_trade_lots: LocalMatchedLot[];
  charges: LocalCharge[];
  capital_transactions: LocalCapitalTx[];
  daily_performance: LocalDailyPerformance[];
  daily_notes: LocalDailyNote[];
  account_snapshots: LocalAccountSnapshot[];
  risk_settings: LocalRiskSettings[];
  reconciliation_records: LocalReconciliation[];
}
