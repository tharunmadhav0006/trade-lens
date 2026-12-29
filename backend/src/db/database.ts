import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { applySchema } from './schema.js';

export type DB = DatabaseSync;

let singletonDb: DB | null = null;

export function createDatabase(dbPath: string): DB {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }
  applySchema(db);
  return db;
}

export function getDb(dbPath?: string): DB {
  if (!singletonDb) {
    singletonDb = createDatabase(dbPath || ':memory:');
  }
  return singletonDb;
}

export function initDb(dbPath: string): DB {
  if (singletonDb) {
    try {
      singletonDb.close();
    } catch {
      // ignore
    }
  }
  singletonDb = createDatabase(dbPath);
  return singletonDb;
}

export function withTransaction<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

