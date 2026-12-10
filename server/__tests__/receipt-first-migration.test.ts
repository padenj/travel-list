import { describe, it, expect, beforeEach } from 'vitest';
import sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import migration from '../migrations/migrations/20261210_01_receipt_first_entry.cjs';

async function baseDb(): Promise<Database> {
  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  await db.exec(`
    CREATE TABLE trips (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE payment_methods (id TEXT PRIMARY KEY, nickname TEXT);
    CREATE TABLE transactions (id TEXT PRIMARY KEY, trip_id TEXT, kind TEXT, amount_cash DECIMAL);
    INSERT INTO trips VALUES ('t1', 'Trip');
    INSERT INTO payment_methods VALUES ('pm1', 'Visa');
    INSERT INTO transactions VALUES ('x1', 't1', 'expense', 10);
  `);
  return db;
}

const cols = async (db: Database, table: string) => (await db.all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);
const NEW_TX = ['needs_attention', 'parent_transaction_id', 'included_tip', 'atm_fee_foreign', 'bank_fee_cash', 'fx_fee_refund', 'atm_fee_refund', 'bank_fee_refund'];
const NEW_PM = ['refunds_fx_fees', 'refunds_atm_fees', 'refunds_bank_fees'];

describe('20261210_01_receipt_first_entry migration', () => {
  let db: Database;
  beforeEach(async () => { db = await baseDb(); });

  it('adds the columns with defaults on existing rows, and the cash entries table', async () => {
    await migration.up({ db });
    expect(await cols(db, 'transactions')).toEqual(expect.arrayContaining(NEW_TX));
    expect(await cols(db, 'payment_methods')).toEqual(expect.arrayContaining(NEW_PM));
    expect(await cols(db, 'trips')).toContain('default_currency');
    expect(await cols(db, 'trip_cash_entries')).toEqual(['id', 'trip_id', 'currency', 'kind', 'amount', 'exchange_rate', 'entry_date', 'created_at']);
    expect(await db.get(`SELECT needs_attention, bank_fee_cash, fx_fee_refund, atm_fee_refund, bank_fee_refund, parent_transaction_id FROM transactions`))
      .toEqual({ needs_attention: 0, bank_fee_cash: 0, fx_fee_refund: 'none', atm_fee_refund: 'none', bank_fee_refund: 'none', parent_transaction_id: null });
    expect(await db.get(`SELECT refunds_fx_fees, refunds_atm_fees, refunds_bank_fees FROM payment_methods`))
      .toEqual({ refunds_fx_fees: 0, refunds_atm_fees: 0, refunds_bank_fees: 0 });
    await expect(db.run(`UPDATE transactions SET fx_fee_refund = 'maybe'`)).rejects.toThrow();
  });

  it('is idempotent', async () => {
    await migration.up({ db });
    await migration.up({ db });
    expect((await cols(db, 'transactions')).filter(c => c === 'needs_attention')).toHaveLength(1);
  });

  it('down deletes tip rows and drops everything it added', async () => {
    await migration.up({ db });
    await db.run(`INSERT INTO transactions (id, trip_id, kind, amount_cash, parent_transaction_id) VALUES ('tip', 't1', 'expense', 2, 'x1')`);
    await migration.down({ db });
    expect((await db.all(`SELECT id FROM transactions`)).map((r: { id: string }) => r.id)).toEqual(['x1']);
    expect(await cols(db, 'transactions')).toEqual(['id', 'trip_id', 'kind', 'amount_cash']);
    expect(await cols(db, 'payment_methods')).toEqual(['id', 'nickname']);
    expect(await cols(db, 'trips')).toEqual(['id', 'name']);
    expect(await cols(db, 'trip_cash_entries')).toEqual([]);
    await migration.down({ db });
  });
});
