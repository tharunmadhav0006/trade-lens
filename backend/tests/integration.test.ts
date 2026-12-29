import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '../src/db/database.js';
import { createApp } from '../src/app.js';
import { createImportPreview, commitImportBatch, deleteImportBatch } from '../src/services/importService.js';
import { loadSyntheticDemoData } from '../src/db/seed.js';

function writeTempCsv(content: string, name: string): { originalname: string; path: string; mimetype: string; size: number } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-test-'));
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, content, 'utf8');
  return { originalname: name, path: filePath, mimetype: 'text/csv', size: Buffer.byteLength(content) };
}

async function startTestServer() {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  const server = await new Promise<any>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api`;
  return { db, server, baseUrl };
}

describe('Import Pipeline, Dedup, Reconciliation & Auth Isolation', () => {
  test('11, 12, 13, 14, 15, 16, 24. Duplicate file, legitimate identical fills, invalid rows, batch delete', async () => {
    const db = createDatabase(':memory:');
    // Create user directly
    db.prepare("INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at) VALUES ('u1', 'a@test.com', 'h', 'A', '2026-01-01', '2026-01-01')").run();
    db.prepare("INSERT INTO user_settings (user_id, updated_at) VALUES ('u1', '2026-01-01')").run();

    // CSV includes 2 legitimate identical fills (no trade ID) + 1 invalid row
    const csv = [
      'trade_date,trading_symbol,side,quantity,price,executed_at,brokerage',
      '2026-12-29,NIFTY 31DEC26 24500 CE,BUY,25,100,2026-12-29 09:30:00,20',
      '2026-12-29,NIFTY 31DEC26 24500 CE,BUY,25,100,2026-12-29 09:30:00,20',
      '2026-12-29,NIFTY 31DEC26 24500 CE,SELL,50,140,2026-12-29 10:00:00,20',
      'BAD-DATE,NIFTY 31DEC26 24500 CE,SELL,50,140,2026-12-29 10:00:00,20',
    ].join('\n');

    const file1 = writeTempCsv(csv, 'trades1.csv');
    const preview1 = await createImportPreview(db, 'u1', file1, { brokerName: 'Groww' });
    assert.equal(preview1.isDuplicateFile, false);
    assert.equal(preview1.totalRows, 4);

    const res1 = await commitImportBatch(db, 'u1', preview1.batchId, {
      reportType: 'trade_book',
      columnMapping: preview1.suggestedMapping,
    });
    assert.equal(res1.insertedRows, 3); // Both identical BUY fills preserved!
    assert.equal(res1.failedRows, 1); // BAD-DATE reported cleanly

    // Re-upload EXACT same file -> 0 inserted, 3 duplicates!
    const file2 = writeTempCsv(csv, 'trades1_dup.csv');
    const preview2 = await createImportPreview(db, 'u1', file2, { brokerName: 'Groww' });
    assert.equal(preview2.isDuplicateFile, true);
    const res2 = await commitImportBatch(db, 'u1', preview2.batchId, {
      reportType: 'trade_book',
      columnMapping: preview2.suggestedMapping,
    });
    assert.equal(res2.insertedRows, 0);
    assert.equal(res2.duplicateRows, 3);

    // Reconciliation mismatch check (broker reports ₹2,100 vs calculated ₹1,940 net)
    const reconCsv = 'recon_date,broker_gross_pnl,broker_charges,broker_net_pnl\n2026-12-29,2000,60,2100';
    const rFile = writeTempCsv(reconCsv, 'pnl.csv');
    const rPrev = await createImportPreview(db, 'u1', rFile, { reportType: 'fno_pnl' });
    const rCommit = await commitImportBatch(db, 'u1', rPrev.batchId, {
      reportType: 'fno_pnl',
      columnMapping: rPrev.suggestedMapping,
    });
    assert.equal(rCommit.discrepancyCount, 1);

    // Delete batch 1 safely recalculates everything to 0
    deleteImportBatch(db, 'u1', preview1.batchId);
    const lotsAfterDelete = db.prepare('SELECT COUNT(*) AS cnt FROM matched_trade_lots WHERE user_id = ?').get('u1') as { cnt: number };
    assert.equal(lotsAfterDelete.cnt, 0);
  });

  test('17, 23, 26. Full HTTP auth flow, cross-user isolation, synthetic demo, deposits != P&L', async () => {
    const { db, server, baseUrl } = await startTestServer();
    try {
      // Unauthenticated request rejected
      const unauth = await fetch(`${baseUrl}/dashboard`);
      assert.equal(unauth.status, 401);

      // Register User A
      const regA = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alice@example.com', password: 'password123', displayName: 'Alice' }),
      });
      assert.equal(regA.status, 201);
      const dataA = await regA.json() as any;

      // Register User B
      const regB = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bob@example.com', password: 'password123', displayName: 'Bob' }),
      });
      const dataB = await regB.json() as any;

      // Load synthetic demo strictly for User A
      const demo = await fetch(`${baseUrl}/auth/load-synthetic-demo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${dataA.token}` },
      });
      assert.equal(demo.status, 200);

      // Alice sees demo data & Dec 29 worked example (+₹2,680 net!)
      const aliceDec29 = await fetch(`${baseUrl}/pnl/date/2026-12-29`, {
        headers: { Authorization: `Bearer ${dataA.token}` },
      });
      const aliceDay = await aliceDec29.json() as any;
      assert.equal(aliceDay.summary.gross_win, '4500.00');
      assert.equal(aliceDay.summary.gross_loss, '1500.00');
      assert.equal(aliceDay.summary.gross_pnl, '3000.00');
      assert.equal(aliceDay.summary.total_charges, '320.00');
      assert.equal(aliceDay.summary.net_pnl, '2680.00');

      // Open position has NO live price -> unrealised_pnl is null (Unavailable)
      const alicePosRes = await fetch(`${baseUrl}/positions`, {
        headers: { Authorization: `Bearer ${dataA.token}` },
      });
      const alicePos = await alicePosRes.json() as any;
      assert.equal(alicePos.positions.length, 1);
      assert.equal(alicePos.positions[0].unrealised_pnl, null);

      // User B MUST see zero data (strict server-side isolation!)
      const bobDashRes = await fetch(`${baseUrl}/dashboard`, {
        headers: { Authorization: `Bearer ${dataB.token}` },
      });
      const bobDash = await bobDashRes.json() as any;
      assert.equal(bobDash.hasData, false);
      assert.equal(bobDash.performance.totalCompletedTrades, 0);

      // Deposits must NOT count as trading profit
      await fetch(`${baseUrl}/capital`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${dataB.token}` },
        body: JSON.stringify({ txDate: '2026-12-01', txType: 'deposit', amount: 50000 }),
      });
      const bobDash2 = await (await fetch(`${baseUrl}/dashboard`, {
        headers: { Authorization: `Bearer ${dataB.token}` },
      })).json() as any;
      assert.equal(bobDash2.capital.totalDeposits, 50000);
      assert.equal(bobDash2.performance.netRealisedPnl, 0);
      assert.equal(bobDash2.capital.estimatedAccountEquity, 50000);
    } finally {
      server.close();
      db.close();
    }
  });
});

