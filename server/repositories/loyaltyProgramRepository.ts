// server/repositories/loyaltyProgramRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';

export interface LoyaltyProgram {
  id: string;
  name: string;
  archived: boolean;
  /** Bookings plus transactions that reference the program. */
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export class LoyaltyProgramError extends Error {
  constructor(message: string, public status: 400 | 404 | 409) {
    super(message);
    this.name = 'LoyaltyProgramError';
  }
}

const SELECT = `
  SELECT lp.id, lp.name, lp.archived_at AS archivedAt, lp.created_at AS createdAt, lp.updated_at AS updatedAt,
         (SELECT COUNT(*) FROM bookings b WHERE b.loyalty_program_id = lp.id)
         + (SELECT COUNT(*) FROM transactions t WHERE t.loyalty_program_id = lp.id) AS usageCount
  FROM loyalty_programs lp`;

function hydrate(row: any): LoyaltyProgram {
  return {
    id: row.id, name: row.name, archived: row.archivedAt != null,
    usageCount: Number(row.usageCount ?? 0), createdAt: row.createdAt, updatedAt: row.updatedAt,
  };
}

export function normalizeProgramName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 1 || name.length > 60) throw new LoyaltyProgramError('Name must be 1–60 characters', 400);
  return name;
}

export class LoyaltyProgramRepository {
  private db = getDb();

  async list(familyId: string, includeArchived = false): Promise<LoyaltyProgram[]> {
    const db = await this.db;
    const rows = await db.all(
      `${SELECT} WHERE lp.family_id = ? ${includeArchived ? '' : 'AND lp.archived_at IS NULL'}
       ORDER BY (lp.archived_at IS NOT NULL), lower(lp.name)`,
      [familyId]
    );
    return rows.map(hydrate);
  }

  async getById(familyId: string, id: string): Promise<LoyaltyProgram | null> {
    const db = await this.db;
    const row = await db.get(`${SELECT} WHERE lp.family_id = ? AND lp.id = ?`, [familyId, id]);
    return row ? hydrate(row) : null;
  }

  async create(familyId: string, rawName: unknown): Promise<LoyaltyProgram> {
    const name = normalizeProgramName(rawName);
    await this.assertUnique(familyId, name, null);
    const id = uuidv4();
    const db = await this.db;
    await db.run(`INSERT INTO loyalty_programs (id, family_id, name) VALUES (?, ?, ?)`, [id, familyId, name]);
    return (await this.getById(familyId, id))!;
  }

  // Used by create-on-save: an active program with this name (any case), or a new one.
  async findOrCreate(familyId: string, rawName: unknown): Promise<LoyaltyProgram> {
    const name = normalizeProgramName(rawName);
    const db = await this.db;
    const row = await db.get(
      `SELECT id FROM loyalty_programs WHERE family_id = ? AND archived_at IS NULL AND lower(name) = lower(?)`, [familyId, name]);
    return row ? (await this.getById(familyId, row.id))! : this.create(familyId, name);
  }

  async update(familyId: string, id: string, updates: { name?: unknown; archived?: unknown }): Promise<LoyaltyProgram> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new LoyaltyProgramError('Loyalty program not found', 404);
    const name = updates.name !== undefined ? normalizeProgramName(updates.name) : existing.name;
    const archived = updates.archived !== undefined ? Boolean(updates.archived) : existing.archived;
    if (!archived) await this.assertUnique(familyId, name, id);
    const db = await this.db;
    await db.run(
      `UPDATE loyalty_programs
       SET name = ?, archived_at = CASE WHEN ? THEN COALESCE(archived_at, datetime('now')) ELSE NULL END,
           updated_at = datetime('now')
       WHERE id = ? AND family_id = ?`,
      [name, archived ? 1 : 0, id, familyId]
    );
    return (await this.getById(familyId, id))!;
  }

  async remove(familyId: string, id: string): Promise<void> {
    const existing = await this.getById(familyId, id);
    if (!existing) throw new LoyaltyProgramError('Loyalty program not found', 404);
    if (existing.usageCount > 0) {
      const n = existing.usageCount;
      throw new LoyaltyProgramError(`Loyalty program is used ${n} time${n === 1 ? '' : 's'}. Archive it instead.`, 409);
    }
    const db = await this.db;
    await db.run(`DELETE FROM loyalty_programs WHERE id = ? AND family_id = ?`, [id, familyId]);
  }

  private async assertUnique(familyId: string, name: string, exceptId: string | null): Promise<void> {
    const db = await this.db;
    const clash = await db.get(
      `SELECT id FROM loyalty_programs WHERE family_id = ? AND archived_at IS NULL AND lower(name) = lower(?) AND id != ?`,
      [familyId, name, exceptId ?? '']
    );
    if (clash) throw new LoyaltyProgramError('A loyalty program with that name already exists', 409);
  }
}
