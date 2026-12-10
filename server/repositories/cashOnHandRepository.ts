// server/repositories/cashOnHandRepository.ts — starting cash, counting cash (receipt-first spec §1.9, §2.3).
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { cashBalances, CashBalance, CashEntry } from '../utils/cashOnHand';
import { round2, round6 } from '../utils/transactionRules';
import { TransactionRepository } from './transactionRepository';
import { ExpenseCategoryRepository } from './expenseCategoryRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';

export const UNRECORDED_CASH = 'Unrecorded cash spending';

export class CashError extends Error {
  constructor(message: string, public status: 400 | 404 = 400) {
    super(message);
    this.name = 'CashError';
  }
}

export interface CashCountResult {
  balance: CashBalance;
  createdTransactionId: string | null;
  createdEntryId: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function readCurrency(raw: unknown): string {
  const currency = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) throw new CashError('Currency must be a 3-letter code');
  return currency;
}

function readDate(raw: unknown): string {
  if (typeof raw !== 'string' || !DATE_RE.test(raw)) throw new CashError('Date must be YYYY-MM-DD');
  return raw;
}

function readAmount(raw: unknown, message: string): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) throw new CashError(message);
  return round2(raw);
}

export class CashOnHandRepository {
  private db = getDb();
  private transactions = new TransactionRepository();
  private categories = new ExpenseCategoryRepository();
  private paymentMethods = new PaymentMethodRepository();

  async balances(tripId: string): Promise<CashBalance[]> {
    const db = await this.db;
    const entries: CashEntry[] = await db.all(
      `SELECT id, currency, kind, amount, exchange_rate AS exchangeRate, entry_date AS entryDate, created_at AS createdAt
       FROM trip_cash_entries WHERE trip_id = ?`,
      [tripId]
    );
    return cashBalances(await this.transactions.getTransactionsForTrip(tripId), entries);
  }

  async balance(tripId: string, currency: string): Promise<CashBalance> {
    return (await this.balances(tripId)).find(b => b.currency === currency) ?? { currency, balance: 0, start: null, history: [] };
  }

  // Creates or replaces the currency's starting amount.
  async setStart(tripId: string, rawCurrency: unknown, body: Record<string, unknown>): Promise<CashBalance> {
    const currency = readCurrency(rawCurrency);
    const amount = readAmount(body.amount, 'Amount must be 0 or more');
    let rate: number | null = null;
    if (body.exchangeRate !== undefined && body.exchangeRate !== null && body.exchangeRate !== '') {
      if (typeof body.exchangeRate !== 'number' || !Number.isFinite(body.exchangeRate) || body.exchangeRate <= 0) {
        throw new CashError('Exchange rate must be more than 0');
      }
      if (currency === 'USD') throw new CashError('USD cash has no exchange rate');
      rate = round6(body.exchangeRate);
    }
    const date = readDate(body.date);
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(`DELETE FROM trip_cash_entries WHERE trip_id = ? AND currency = ? AND kind = 'start'`, [tripId, currency]);
      await db.run(
        `INSERT INTO trip_cash_entries (id, trip_id, currency, kind, amount, exchange_rate, entry_date) VALUES (?, ?, ?, 'start', ?, ?, ?)`,
        [uuidv4(), tripId, currency, amount, rate, date]
      );
    });
    return this.balance(tripId, currency);
  }

  // Counted less than the balance: an "Unrecorded cash spending" expense. More: a correction entry.
  async count(tripId: string, familyId: string, rawCurrency: unknown, body: Record<string, unknown>): Promise<CashCountResult> {
    const currency = readCurrency(rawCurrency);
    const counted = readAmount(body.counted, 'Counted amount must be 0 or more');
    const date = readDate(body.date);
    const db = await this.db;
    return withTransaction(db, async () => {
      const diff = round2(counted - (await this.balance(tripId, currency)).balance);
      let createdTransactionId: string | null = null;
      let createdEntryId: string | null = null;
      if (diff > 0) {
        createdEntryId = uuidv4();
        await db.run(
          `INSERT INTO trip_cash_entries (id, trip_id, currency, kind, amount, entry_date) VALUES (?, ?, ?, 'correction', ?, ?)`,
          [createdEntryId, tripId, currency, diff, date]
        );
      } else if (diff < 0) {
        const spent = await this.transactions.addTripTransaction(tripId, {
          kind: 'expense',
          item: UNRECORDED_CASH,
          categoryId: await this.shortfallCategory(familyId, body.categoryId),
          transactionDate: date,
          paymentMethodId: await this.paymentMethods.cashId(familyId),
          ...(currency === 'USD' ? { amountCash: -diff } : { foreignCurrency: currency, foreignAmount: -diff, amountCash: 0 }),
        });
        createdTransactionId = spent.id;
      }
      return { balance: await this.balance(tripId, currency), createdTransactionId, createdEntryId };
    });
  }

  async removeEntry(tripId: string, entryId: string): Promise<void> {
    const db = await this.db;
    const result = await db.run(`DELETE FROM trip_cash_entries WHERE id = ? AND trip_id = ?`, [entryId, tripId]);
    if (!result.changes) throw new CashError('Cash entry not found', 404);
  }

  // The chosen category (the transaction repository validates it), else the family's active "Other".
  private async shortfallCategory(familyId: string, raw: unknown): Promise<string> {
    if (typeof raw === 'string' && raw) return raw;
    const other = (await this.categories.list(familyId)).find(c => c.name.trim().toLowerCase() === 'other');
    if (!other) throw new CashError('Choose a category for the unrecorded spending');
    return other.id;
  }
}
