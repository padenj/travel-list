// server/repositories/expenseCategoryRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';

export type SystemCategoryKey = 'flight' | 'lodging' | 'transit' | 'cash_withdrawal';

export interface ExpenseCategory {
  id: string;
  name: string;
  position: number;
  systemKey: SystemCategoryKey | null;
  archived: boolean;
  /** Transactions plus bookings that use the category. */
  transactionCount: number;
  createdAt: string;
  updatedAt: string;
}

export class ExpenseCategoryError extends Error {
  constructor(message: string, public status: 400 | 404 | 409) {
    super(message);
    this.name = 'ExpenseCategoryError';
  }
}

export const DEFAULT_CATEGORIES: Array<{ name: string; systemKey: SystemCategoryKey | null }> = [
  { name: 'Flight', systemKey: 'flight' },
  { name: 'Lodging', systemKey: 'lodging' },
  { name: 'Transit', systemKey: 'transit' },
  { name: 'Food', systemKey: null },
  { name: 'Parking', systemKey: null },
  { name: 'Gas', systemKey: null },
  { name: 'Activities / Entertainment', systemKey: null },
  { name: 'Tickets', systemKey: null },
  { name: 'Gifts / Shopping', systemKey: null },
  { name: 'Fees', systemKey: null },
  { name: 'Cash withdrawal', systemKey: 'cash_withdrawal' },
  { name: 'Other', systemKey: null },
];

// Matched by name among the family's active custom categories; a renamed/archived default gives null.
export const ACTIVITY_DEFAULT_CATEGORY: Record<string, string> = {
  ticket: 'Tickets', tour: 'Activities / Entertainment', reservation: 'Food',
};

const SYSTEM_KEYS = DEFAULT_CATEGORIES.flatMap(c => (c.systemKey ? [c.systemKey] : []));
const LOCKED = "Built-in categories can't be changed";
const INSERT = `INSERT INTO expense_categories (id, family_id, name, position, system_key) VALUES (?, ?, ?, ?, ?)`;

const SELECT = `
  SELECT c.id, c.name, c.position, c.system_key AS systemKey, c.archived_at AS archivedAt,
         c.created_at AS createdAt, c.updated_at AS updatedAt,
         (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id)
         + (SELECT COUNT(*) FROM bookings b WHERE b.category_id = c.id) AS transactionCount
  FROM expense_categories c`;

function hydrate(row: any): ExpenseCategory {
  return {
    id: row.id, name: row.name, position: Number(row.position), systemKey: row.systemKey ?? null,
    archived: row.archivedAt != null, transactionCount: Number(row.transactionCount ?? 0),
    createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export function normalizeCategoryName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 1 || name.length > 40) throw new ExpenseCategoryError('Name must be 1–40 characters', 400);
  return name;
}

export class ExpenseCategoryRepository {
  private db = getDb();

  // Inserts all defaults for a family with none, and any missing built-in otherwise.
  async ensureSeeded(familyId: string): Promise<void> {
    const db = await this.db;
    const keys = async (): Promise<Array<string | null>> =>
      (await db.all(`SELECT system_key AS k FROM expense_categories WHERE family_id = ?`, [familyId])).map((r: any) => r.k);
    const complete = (ks: Array<string | null>) => ks.length > 0 && SYSTEM_KEYS.every(k => ks.includes(k));
    if (complete(await keys())) return;
    await withTransaction(db, async () => {
      const existing = await keys();
      if (complete(existing)) return;
      if (existing.length === 0) {
        for (const [i, c] of DEFAULT_CATEGORIES.entries()) await db.run(INSERT, [uuidv4(), familyId, c.name, i, c.systemKey]);
        return;
      }
      let { maxPos } = await db.get(
        `SELECT COALESCE(MAX(position), -1) AS maxPos FROM expense_categories WHERE family_id = ?`, [familyId]);
      for (const c of DEFAULT_CATEGORIES) {
        if (c.systemKey && !existing.includes(c.systemKey)) await db.run(INSERT, [uuidv4(), familyId, c.name, ++maxPos, c.systemKey]);
      }
    });
  }

  async list(familyId: string, includeArchived = false): Promise<ExpenseCategory[]> {
    await this.ensureSeeded(familyId);
    const db = await this.db;
    const rows = await db.all(
      `${SELECT} WHERE c.family_id = ? ${includeArchived ? '' : 'AND c.archived_at IS NULL'} ORDER BY c.position, lower(c.name)`,
      [familyId]
    );
    return rows.map(hydrate);
  }

  async getById(familyId: string, id: string): Promise<ExpenseCategory | null> {
    const db = await this.db;
    const row = await db.get(`${SELECT} WHERE c.family_id = ? AND c.id = ?`, [familyId, id]);
    return row ? hydrate(row) : null;
  }

  async getBySystemKey(familyId: string, key: SystemCategoryKey): Promise<ExpenseCategory> {
    await this.ensureSeeded(familyId);
    const db = await this.db;
    return hydrate(await db.get(`${SELECT} WHERE c.family_id = ? AND c.system_key = ?`, [familyId, key]));
  }

  async defaultForActivity(familyId: string, kind: string): Promise<string | null> {
    const name = ACTIVITY_DEFAULT_CATEGORY[kind];
    if (!name) return null;
    await this.ensureSeeded(familyId);
    const db = await this.db;
    const row = await db.get(
      `SELECT id FROM expense_categories
       WHERE family_id = ? AND archived_at IS NULL AND system_key IS NULL AND lower(name) = lower(?)`,
      [familyId, name]
    );
    return row?.id ?? null;
  }

  // An expense (or activity booking) may use any active category except Cash withdrawal;
  // an archived one only when it is already the stored value (`current`).
  async usableId(familyId: string, id: string, current: string | null): Promise<string> {
    const c = await this.getById(familyId, id);
    if (!c || c.systemKey === 'cash_withdrawal' || (c.archived && id !== current)) {
      throw new ExpenseCategoryError('Unknown category', 400);
    }
    return id;
  }

  async create(familyId: string, rawName: unknown): Promise<ExpenseCategory> {
    const name = normalizeCategoryName(rawName);
    await this.ensureSeeded(familyId);
    await this.assertUnique(familyId, name, null);
    const db = await this.db;
    const { maxPos } = await db.get(
      `SELECT COALESCE(MAX(position), -1) AS maxPos FROM expense_categories WHERE family_id = ?`, [familyId]);
    const id = uuidv4();
    await db.run(INSERT, [id, familyId, name, maxPos + 1, null]);
    return (await this.getById(familyId, id))!;
  }

  // `position` is the 0-based index in the full list (archived included).
  async update(familyId: string, id: string, updates: { name?: unknown; archived?: unknown; position?: unknown }): Promise<ExpenseCategory> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new ExpenseCategoryError('Category not found', 404);
    if (existing.systemKey && (updates.name !== undefined || updates.archived !== undefined)) {
      throw new ExpenseCategoryError(LOCKED, 400);
    }
    const name = updates.name !== undefined ? normalizeCategoryName(updates.name) : existing.name;
    const archived = updates.archived !== undefined ? Boolean(updates.archived) : existing.archived;
    if (!archived) await this.assertUnique(familyId, name, id);
    if (updates.position !== undefined && (typeof updates.position !== 'number' || !Number.isInteger(updates.position))) {
      throw new ExpenseCategoryError('position must be a whole number', 400);
    }
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(
        `UPDATE expense_categories
         SET name = ?, archived_at = CASE WHEN ? THEN COALESCE(archived_at, datetime('now')) ELSE NULL END,
             updated_at = datetime('now')
         WHERE id = ? AND family_id = ?`,
        [name, archived ? 1 : 0, id, familyId]
      );
      if (updates.position !== undefined) {
        const ids: string[] = (await db.all(
          `SELECT id FROM expense_categories WHERE family_id = ? ORDER BY position, lower(name)`, [familyId],
        )).map((r: any) => r.id).filter((x: string) => x !== id);
        ids.splice(Math.max(0, Math.min(updates.position as number, ids.length)), 0, id);
        for (const [i, cid] of ids.entries()) await db.run(`UPDATE expense_categories SET position = ? WHERE id = ?`, [i, cid]);
      }
    });
    return (await this.getById(familyId, id))!;
  }

  async remove(familyId: string, id: string): Promise<void> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new ExpenseCategoryError('Category not found', 404);
    if (existing.systemKey) throw new ExpenseCategoryError(LOCKED, 400);
    if (existing.transactionCount > 0) {
      const n = existing.transactionCount;
      throw new ExpenseCategoryError(`Category is used by ${n} transaction${n === 1 ? '' : 's'}. Archive it instead.`, 409);
    }
    const db = await this.db;
    await db.run(`DELETE FROM expense_categories WHERE id = ? AND family_id = ?`, [id, familyId]);
  }

  private async assertUnique(familyId: string, name: string, exceptId: string | null): Promise<void> {
    const db = await this.db;
    const clash = await db.get(
      `SELECT id FROM expense_categories WHERE family_id = ? AND archived_at IS NULL AND lower(name) = lower(?) AND id != ?`,
      [familyId, name, exceptId ?? '']
    );
    if (clash) throw new ExpenseCategoryError('A category with that name already exists', 409);
  }
}
