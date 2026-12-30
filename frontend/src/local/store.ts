import type { LocalDatabase } from './types';

const IDB_NAME = 'tradeledger_on_device';
const IDB_STORE = 'ledger';
const IDB_KEY = 'db_v1';
const LS_FALLBACK_KEY = 'tl_on_device_db_v1';

export function createEmptyDatabase(): LocalDatabase {
  return {
    schemaVersion: 1,
    users: [],
    sessions: [],
    user_settings: [],
    import_batches: [],
    source_records: [],
    column_mappings: [],
    contracts: [],
    trade_executions: [],
    matched_trade_lots: [],
    charges: [],
    capital_transactions: [],
    daily_performance: [],
    daily_notes: [],
    account_snapshots: [],
    risk_settings: [],
    reconciliation_records: [],
  };
}

let cachedDb: LocalDatabase | null = null;
// Ephemeral preview cache holding parsed file rows in memory between preview -> commit
export const pendingPreviewFiles = new Map<string, { fileName: string; buffer: ArrayBuffer; sha256: string }>();

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLocalDb(): Promise<LocalDatabase> {
  if (cachedDb) return cachedDb;
  try {
    const idb = await openIdb();
    const data = await new Promise<LocalDatabase | undefined>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result as LocalDatabase | undefined);
      req.onerror = () => reject(req.error);
    });
    if (data && data.schemaVersion) {
      cachedDb = { ...createEmptyDatabase(), ...data };
      return cachedDb;
    }
  } catch {
    // fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const merged: LocalDatabase = { ...createEmptyDatabase(), ...JSON.parse(raw) };
      cachedDb = merged;
      return merged;
    }
  } catch {
    // ignore
  }
  cachedDb = createEmptyDatabase();
  return cachedDb;
}

export async function saveLocalDb(db: LocalDatabase): Promise<void> {
  cachedDb = db;
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(db, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return;
  } catch {
    // fallback to localStorage if IndexedDB unavailable
  }
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(db));
  } catch {
    // ignore quota errors
  }
}

export function clearMemoryDb() {
  cachedDb = null;
}
