import { describe, it, expect, afterEach } from 'vitest';
import { getDb, closeDb } from '../db';

const cols = async (table: string) => (await (await getDb()).all(`PRAGMA table_info(${table})`)).map((c: { name: string }) => c.name);

describe('fresh schema for trip expenses', () => {
  afterEach(async () => { await closeDb(); });

  it('has the new tables', async () => {
    expect(await cols('loyalty_programs')).toEqual(['id', 'family_id', 'name', 'archived_at', 'created_at', 'updated_at']);
    expect(await cols('expense_categories')).toEqual(['id', 'family_id', 'name', 'position', 'system_key', 'archived_at', 'created_at', 'updated_at']);
    expect(await cols('transactions')).toEqual([
      'id', 'trip_id', 'booking_id', 'kind', 'item', 'category_id', 'amount_cash', 'amount_points', 'loyalty_program_id',
      'transaction_date', 'notes', 'payment_method_id', 'foreign_currency', 'foreign_amount', 'exchange_rate',
      'fx_fee_cash', 'other_fees_cash', 'other_fees_label', 'withdrawal_mode', 'created_at', 'updated_at',
      'needs_attention', 'parent_transaction_id', 'included_tip', 'atm_fee_foreign', 'bank_fee_cash',
      'fx_fee_refund', 'atm_fee_refund', 'bank_fee_refund', 'reconciled_at',
    ]);
    expect(await cols('trip_cash_entries')).toEqual(['id', 'trip_id', 'currency', 'kind', 'amount', 'exchange_rate', 'entry_date', 'created_at']);
  });

  it('has the new columns on bookings, payment_methods and trips', async () => {
    expect(await cols('bookings')).toEqual(expect.arrayContaining(['loyalty_program_id', 'category_id']));
    expect(await cols('payment_methods')).toEqual(expect.arrayContaining(['is_cash', 'refunds_fx_fees', 'refunds_atm_fees', 'refunds_bank_fees']));
    expect(await cols('trips')).toContain('default_currency');
  });
});
