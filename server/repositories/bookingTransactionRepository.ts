import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';

export type TransactionKind = 'payment' | 'refund';

// Amounts are as the user sees them: refunds are positive here and stored negative.
export interface BookingTransaction {
  id: string;
  bookingId: string;
  kind: TransactionKind;
  amountCash: number;
  amountPoints: number;
  transactionDate: string;
  notes: string | null;
  paymentMethodId: string | null;
  paymentMethodNickname: string | null;
  createdAt: string;
}

export interface AddTransactionInput {
  kind?: TransactionKind;
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  notes?: string | null;
  paymentMethodId?: string | null;
}

export interface UpdateTransactionInput {
  amountCash?: number;
  amountPoints?: number;
  transactionDate?: string;
  notes?: string | null;
  paymentMethodId?: string | null;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

const TXN_SELECT = `
  SELECT t.id, t.booking_id as bookingId, t.kind, t.amount_cash as amountCash, t.amount_points as amountPoints,
         t.transaction_date as transactionDate, t.notes,
         t.payment_method_id as paymentMethodId, pm.nickname as paymentMethodNickname, t.created_at as createdAt
  FROM booking_transactions t
  LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id`;

const sign = (kind: TransactionKind) => (kind === 'refund' ? -1 : 1);

// `|| 0` turns -0 into 0.
function fromRow(r: any): BookingTransaction {
  const kind: TransactionKind = r.kind === 'refund' ? 'refund' : 'payment';
  return {
    ...r,
    kind,
    amountCash: sign(kind) * (r.amountCash ?? 0) || 0,
    amountPoints: sign(kind) * (r.amountPoints ?? 0) || 0,
  };
}

function checkAmounts(kind: TransactionKind, cash: number, points: number): void {
  if (cash === 0 && points === 0) {
    throw new Error('Transaction must have a non-zero amountCash or amountPoints');
  }
  if (kind === 'refund' && (cash < 0 || points < 0)) {
    throw new Error('Refund amounts must be 0 or more');
  }
}

export class BookingTransactionRepository {
  private db = getDb();

  async addTransaction(bookingId: string, input: AddTransactionInput): Promise<BookingTransaction> {
    const kind = input.kind ?? 'payment';
    if (kind !== 'payment' && kind !== 'refund') throw new Error("kind must be 'payment' or 'refund'");
    const amountCash = input.amountCash ?? 0;
    const amountPoints = input.amountPoints ?? 0;
    checkAmounts(kind, amountCash, amountPoints);
    const id = uuidv4();
    const db = await this.db;
    await db.run(
      `INSERT INTO booking_transactions (id, booking_id, kind, amount_cash, amount_points, transaction_date, notes, payment_method_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [id, bookingId, kind, sign(kind) * amountCash, sign(kind) * amountPoints, input.transactionDate || todayIsoDate(),
       input.notes || null, input.paymentMethodId || null]
    );
    return this.getTransactionById(id) as Promise<BookingTransaction>;
  }

  async getTransactionsForBooking(bookingId: string): Promise<BookingTransaction[]> {
    const db = await this.db;
    const rows = await db.all(
      `${TXN_SELECT} WHERE t.booking_id = ? ORDER BY t.transaction_date ASC, t.created_at ASC`,
      [bookingId]
    );
    return rows.map(fromRow);
  }

  // `kind` cannot change; amounts are given as the user sees them.
  async updateTransaction(id: string, updates: UpdateTransactionInput): Promise<BookingTransaction> {
    const existing = await this.getTransactionById(id);
    if (!existing) throw new Error('Transaction not found');
    if ('amountCash' in updates || 'amountPoints' in updates) {
      const finalCash = 'amountCash' in updates ? (updates.amountCash ?? 0) : existing.amountCash;
      const finalPoints = 'amountPoints' in updates ? (updates.amountPoints ?? 0) : existing.amountPoints;
      checkAmounts(existing.kind, finalCash, finalPoints);
    }
    const s = sign(existing.kind);
    const dbUpdates: Record<string, unknown> = {};
    if ('amountCash' in updates) dbUpdates.amount_cash = s * (updates.amountCash ?? 0);
    if ('amountPoints' in updates) dbUpdates.amount_points = s * (updates.amountPoints ?? 0);
    if ('transactionDate' in updates) dbUpdates.transaction_date = updates.transactionDate ?? null;
    if ('notes' in updates) dbUpdates.notes = updates.notes ?? null;
    if ('paymentMethodId' in updates) dbUpdates.payment_method_id = updates.paymentMethodId ?? null;
    if (Object.keys(dbUpdates).length > 0) {
      const db = await this.db;
      const fields = Object.keys(dbUpdates).map(k => `${k} = ?`).join(', ');
      await db.run(`UPDATE booking_transactions SET ${fields} WHERE id = ?`, [...Object.values(dbUpdates), id]);
    }
    return this.getTransactionById(id) as Promise<BookingTransaction>;
  }

  async deleteTransaction(id: string): Promise<void> {
    const db = await this.db;
    await db.run(`DELETE FROM booking_transactions WHERE id = ?`, [id]);
  }

  async getTransactionById(id: string): Promise<BookingTransaction | null> {
    const db = await this.db;
    const row = await db.get(`${TXN_SELECT} WHERE t.id = ?`, [id]);
    return row ? fromRow(row) : null;
  }
}
