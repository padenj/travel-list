// server/repositories/expenseVendorRepository.ts — vendor type-ahead (receipt-first spec §2.2).
import { getDb } from '../db';
import { UNRECORDED_CASH } from './cashOnHandRepository';

export interface ExpenseVendor {
  name: string;
  /** From the most recent expense; null when archived. */
  categoryId: string | null;
  paymentMethodId: string | null;
  count: number;
  lastUsedAt: string;
}

export class ExpenseVendorRepository {
  private db = getDb();

  // Distinct trimmed names (case-insensitive; the newest spelling wins) of the family's manual expenses that aren't tips.
  async list(familyId: string): Promise<ExpenseVendor[]> {
    const db = await this.db;
    const rows = await db.all(
      `SELECT trim(t.item) AS name, t.created_at AS createdAt,
              CASE WHEN c.archived_at IS NULL THEN t.category_id END AS categoryId,
              CASE WHEN pm.archived_at IS NULL THEN t.payment_method_id END AS paymentMethodId
       FROM transactions t
       JOIN trips tr ON tr.id = t.trip_id
       LEFT JOIN expense_categories c ON c.id = t.category_id
       LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
       WHERE tr.family_id = ? AND tr.deleted_at IS NULL
         AND t.kind = 'expense' AND t.booking_id IS NULL AND t.parent_transaction_id IS NULL
         AND t.item IS NOT NULL AND trim(t.item) != '' AND lower(trim(t.item)) != lower(?)
       ORDER BY t.created_at DESC, t.rowid DESC`,
      [familyId, UNRECORDED_CASH]
    );
    const byName = new Map<string, ExpenseVendor>();
    for (const r of rows) {
      const key = String(r.name).toLowerCase();
      const seen = byName.get(key);
      if (seen) {
        seen.count += 1;
        continue;
      }
      byName.set(key, {
        name: r.name, categoryId: r.categoryId ?? null, paymentMethodId: r.paymentMethodId ?? null, count: 1, lastUsedAt: r.createdAt,
      });
    }
    return [...byName.values()];
  }
}
