// server/repositories/estimatedRateRepository.ts — per-trip estimated exchange rates (currency → USD per 1 unit).
import { getDb } from '../db';
import { CashError, readCurrency } from './cashOnHandRepository';
import { round6 } from '../utils/transactionRules';

export interface EstimatedRateEntry {
  currency: string;
  rate: number;
}

export class EstimatedRateRepository {
  private db = getDb();

  async list(tripId: string): Promise<EstimatedRateEntry[]> {
    const db = await this.db;
    return db.all(`SELECT currency, rate FROM trip_estimated_rates WHERE trip_id = ? ORDER BY currency`, [tripId]);
  }

  async set(tripId: string, currencyRaw: unknown, body: { rate?: unknown }): Promise<EstimatedRateEntry[]> {
    const currency = readCurrency(currencyRaw);
    if (typeof body.rate !== 'number' || !Number.isFinite(body.rate) || body.rate <= 0) {
      throw new CashError('Rate must be more than 0');
    }
    const db = await this.db;
    await db.run(
      `INSERT INTO trip_estimated_rates (trip_id, currency, rate) VALUES (?, ?, ?)
       ON CONFLICT(trip_id, currency) DO UPDATE SET rate = excluded.rate, updated_at = datetime('now')`,
      [tripId, currency, round6(body.rate)]
    );
    return this.list(tripId);
  }

  async remove(tripId: string, currencyRaw: unknown): Promise<void> {
    const currency = readCurrency(currencyRaw);
    const db = await this.db;
    await db.run(`DELETE FROM trip_estimated_rates WHERE trip_id = ? AND currency = ?`, [tripId, currency]);
  }
}
