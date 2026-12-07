// server/repositories/transactionRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { readRef, resolveLoyaltyProgram, resolvePaymentMethod } from '../utils/refs';
import { costOf, moneyError, round6, TransactionKind, WithdrawalMode } from '../utils/transactionRules';
import { ExpenseCategory, ExpenseCategoryRepository } from './expenseCategoryRepository';

export type { TransactionKind, WithdrawalMode } from '../utils/transactionRules';

// Amounts are as the user sees them: refunds are positive here and stored negative.
export interface TripTransaction {
  id: string;
  tripId: string;
  bookingId: string | null;
  elementId: string | null;
  kind: TransactionKind;
  item: string | null;
  label: string;
  categoryId: string | null;
  categoryName: string;
  categorySource: 'booking' | 'custom';
  /** Manual expenses and activity bookings; flight, stay, car and withdrawal rows are categorised automatically. */
  categoryEditable: boolean;
  amountCash: number;
  amountPoints: number;
  loyaltyProgramId: string | null;
  loyaltyProgramName: string | null;
  transactionDate: string;
  notes: string | null;
  paymentMethodId: string | null;
  paymentMethodNickname: string | null;
  paymentMethodIsCash: boolean;
  foreignCurrency: string | null;
  foreignAmount: number | null;
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
  cost: number;
  createdAt: string;
  updatedAt: string;
}

export const TRANSACTION_INPUT_KEYS = [
  'kind', 'item', 'categoryId', 'amountCash', 'amountPoints', 'transactionDate', 'notes',
  'paymentMethodId', 'paymentMethodName', 'loyaltyProgramId', 'loyaltyProgramName',
  'foreignCurrency', 'foreignAmount', 'exchangeRate', 'fxFeeCash', 'otherFeesCash', 'otherFeesLabel', 'withdrawalMode',
] as const;

// Request bodies are passed through as-is; the repository validates every value.
export type TransactionInput = Partial<Record<(typeof TRANSACTION_INPUT_KEYS)[number], unknown>>;

// Copies only the keys present in `body`, so a PATCH stays partial.
export function pickTransactionInput(body: unknown): TransactionInput {
  const out: TransactionInput = {};
  if (!body || typeof body !== 'object') return out;
  for (const key of TRANSACTION_INPUT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(body, key)) out[key] = (body as Record<string, unknown>)[key];
  }
  return out;
}

export class TransactionError extends Error {
  constructor(message: string, public status: 400 | 404 = 400) {
    super(message);
    this.name = 'TransactionError';
  }
}

type Row = Record<string, any>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayIsoDate = () => new Date().toISOString().slice(0, 10);
const sign = (kind: TransactionKind) => (kind === 'refund' ? -1 : 1);
const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const ELEMENT_NOUN: Record<string, string> = { flight: 'Flight', hotel: 'Stay', car_rental: 'Car rental', activity: 'Activity' };

const SELECT = `
  SELECT t.*, pm.nickname AS pm_nickname, pm.is_cash AS pm_is_cash, lp.name AS lp_name
  FROM transactions t
  LEFT JOIN payment_methods pm ON pm.id = t.payment_method_id
  LEFT JOIN loyalty_programs lp ON lp.id = t.loyalty_program_id`;
const ORDER = `ORDER BY t.transaction_date ASC, t.created_at ASC, t.rowid ASC`;

function number(v: unknown, message: string): number {
  if (v === undefined || v === null || v === '') return 0;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TransactionError(message);
  return v;
}

function numberOrNull(v: unknown, message: string): number | null {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new TransactionError(message);
  return v;
}

function textOrNull(v: unknown, message: string): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new TransactionError(message);
  return v.trim() || null;
}

interface BookingContext { label: string; categoryId: string | null; elementId: string | null; categoryEditable: boolean }

// Label, category and first element of every booking on the trip (spec §2.1). Soft-deleted elements still
// supply the category and (when no live element remains) the label; only `elementId` ignores them.
async function bookingContexts(db: any, tripId: string, categories: ExpenseCategory[]): Promise<Map<string, BookingContext>> {
  const bookings = await db.all(
    `SELECT id, confirmation_number AS conf, category_id AS categoryId FROM bookings WHERE trip_id = ?`, [tripId]);
  const links = await db.all(
    `SELECT bl.booking_id AS bookingId, e.id, e.name, e.element_type AS type, e.deleted_at IS NOT NULL AS deleted
     FROM booking_links bl JOIN trip_elements e ON e.id = bl.element_id
     WHERE e.trip_id = ?
     ORDER BY e.sort_position IS NULL, e.sort_position, e.created_at, e.rowid`,
    [tripId]
  );
  const system = (key: string) => categories.find(c => c.systemKey === key)?.id ?? null;
  const out = new Map<string, BookingContext>();
  for (const b of bookings) {
    const elements = links.filter((l: Row) => l.bookingId === b.id);
    const live = elements.filter((e: Row) => !e.deleted);
    const named = live.length > 0 ? live : elements;
    const types = new Set(elements.map((e: Row) => e.type));
    // Same rule as BookingRepository.resolveCategory: only all-activity bookings carry their own category.
    const categoryEditable = elements.length > 0 && elements.every((e: Row) => e.type === 'activity');
    const categoryId = types.has('flight') ? system('flight')
      : types.has('hotel') ? system('lodging')
        : types.has('car_rental') ? system('transit')
          : b.categoryId ?? null;
    const names = named.map((e: Row) => (e.name ?? '').trim() || ELEMENT_NOUN[e.type] || 'Booking');
    const label = names.length > 0 ? names.join(' + ') : b.conf ? `Booking ${b.conf}` : 'Booking';
    out.set(b.id, { label, categoryId, elementId: live[0]?.id ?? null, categoryEditable });
  }
  return out;
}

// `|| 0` turns -0 into 0.
function fromRow(r: Row, booking: BookingContext | undefined, categories: Map<string, ExpenseCategory>): TripTransaction {
  const kind = r.kind as TransactionKind;
  const s = sign(kind);
  const categoryId = r.booking_id ? booking?.categoryId ?? null : r.category_id ?? null;
  return {
    id: r.id,
    tripId: r.trip_id,
    bookingId: r.booking_id ?? null,
    elementId: booking?.elementId ?? null,
    kind,
    item: r.item ?? null,
    label: r.booking_id ? booking?.label ?? 'Booking' : r.item,
    categoryId,
    categoryName: (categoryId && categories.get(categoryId)?.name) || 'Uncategorized',
    categorySource: r.booking_id ? 'booking' : 'custom',
    categoryEditable: r.booking_id ? booking?.categoryEditable ?? false : kind === 'expense',
    amountCash: s * (r.amount_cash ?? 0) || 0,
    amountPoints: s * (r.amount_points ?? 0) || 0,
    loyaltyProgramId: r.loyalty_program_id ?? null,
    loyaltyProgramName: r.lp_name ?? null,
    transactionDate: r.transaction_date,
    notes: r.notes ?? null,
    paymentMethodId: r.payment_method_id ?? null,
    paymentMethodNickname: r.pm_nickname ?? null,
    paymentMethodIsCash: Boolean(r.pm_is_cash),
    foreignCurrency: r.foreign_currency ?? null,
    foreignAmount: r.foreign_amount ?? null,
    exchangeRate: r.exchange_rate ?? null,
    fxFeeCash: r.fx_fee_cash ?? 0,
    otherFeesCash: r.other_fees_cash ?? 0,
    otherFeesLabel: r.other_fees_label ?? null,
    withdrawalMode: r.withdrawal_mode ?? null,
    cost: costOf(kind, r.amount_cash ?? 0, r.fx_fee_cash ?? 0, r.other_fees_cash ?? 0, r.withdrawal_mode ?? null),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface Target { tripId: string; bookingId: string | null; kind: TransactionKind }

export class TransactionRepository {
  private db = getDb();
  private categories = new ExpenseCategoryRepository();

  // A payment or refund on a booking.
  async addTransaction(bookingId: string, input: TransactionInput): Promise<TripTransaction> {
    const kind = input.kind ?? 'payment';
    if (kind !== 'payment' && kind !== 'refund') throw new TransactionError("kind must be 'payment' or 'refund'");
    const db = await this.db;
    const booking = await db.get(`SELECT trip_id AS tripId FROM bookings WHERE id = ?`, [bookingId]);
    if (!booking) throw new TransactionError('Booking not found', 404);
    const id = await this.save(null, { tripId: booking.tripId, bookingId, kind }, input);
    return (await this.getTransactionById(id))!;
  }

  // A manual expense or cash withdrawal on a trip.
  async addTripTransaction(tripId: string, input: TransactionInput): Promise<TripTransaction> {
    const kind = input.kind;
    if (kind !== 'expense' && kind !== 'withdrawal') throw new TransactionError("kind must be 'expense' or 'withdrawal'");
    const id = await this.save(null, { tripId, bookingId: null, kind }, input);
    return (await this.getTransactionById(id))!;
  }

  async updateTransaction(id: string, input: TransactionInput): Promise<TripTransaction> {
    const db = await this.db;
    const current = await db.get(`SELECT * FROM transactions WHERE id = ?`, [id]);
    if (!current) throw new TransactionError('Transaction not found', 404);
    if (input.kind !== undefined && input.kind !== current.kind) throw new TransactionError("A transaction's kind can't change");
    await this.save(current, { tripId: current.trip_id, bookingId: current.booking_id ?? null, kind: current.kind }, input);
    return (await this.getTransactionById(id))!;
  }

  async deleteTransaction(id: string): Promise<void> {
    const db = await this.db;
    await db.run(`DELETE FROM transactions WHERE id = ?`, [id]);
  }

  async getTransactionById(id: string): Promise<TripTransaction | null> {
    const db = await this.db;
    const row = await db.get(`${SELECT} WHERE t.id = ?`, [id]);
    return row ? (await this.hydrate(row.trip_id, [row]))[0] : null;
  }

  async getTransactionsForBooking(bookingId: string): Promise<TripTransaction[]> {
    const db = await this.db;
    const rows = await db.all(`${SELECT} WHERE t.booking_id = ? ${ORDER}`, [bookingId]);
    return rows.length ? this.hydrate(rows[0].trip_id, rows) : [];
  }

  async getTransactionsForTrip(tripId: string): Promise<TripTransaction[]> {
    const db = await this.db;
    return this.hydrate(tripId, await db.all(`${SELECT} WHERE t.trip_id = ? ${ORDER}`, [tripId]));
  }

  private async hydrate(tripId: string, rows: Row[]): Promise<TripTransaction[]> {
    if (rows.length === 0) return [];
    const db = await this.db;
    const trip = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
    const categories = trip ? await this.categories.list(trip.familyId, true) : [];
    const byId = new Map(categories.map(c => [c.id, c]));
    const contexts = rows.some(r => r.booking_id) ? await bookingContexts(db, tripId, categories) : new Map<string, BookingContext>();
    return rows.map(r => fromRow(r, r.booking_id ? contexts.get(r.booking_id) : undefined, byId));
  }

  // An activity booking's category, changed from one of its transactions; other bookings are categorised by kind.
  private async setBookingCategory(familyId: string, tripId: string, bookingId: string, raw: unknown): Promise<void> {
    const db = await this.db;
    const categories = await this.categories.list(familyId, true);
    const context = (await bookingContexts(db, tripId, categories)).get(bookingId);
    if (!context?.categoryEditable) throw new TransactionError('Category is set automatically for this booking');
    let categoryId: string | null = null;
    if (raw !== null) {
      if (typeof raw !== 'string' || !raw) throw new TransactionError('Unknown category');
      categoryId = await this.categories.usableId(familyId, raw, context.categoryId);
    }
    await db.run(`UPDATE bookings SET category_id = ?, updated_at = datetime('now') WHERE id = ?`, [categoryId, bookingId]);
  }

  // Validates `input` merged over `current` (null when adding) and writes the row. Returns its id.
  private async save(current: Row | null, target: Target, input: TransactionInput): Promise<string> {
    const db = await this.db;
    return withTransaction(db, async () => {
      const { tripId, bookingId, kind } = target;
      const trip = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
      if (!trip) throw new TransactionError('Trip not found', 404);
      const familyId: string = trip.familyId;
      const pick = (key: keyof TransactionInput, stored: unknown) => (has(input, key) ? input[key] : stored);
      const s = sign(kind);

      let item: string | null = null;
      let categoryId: string | null = null;
      if (bookingId) {
        if (has(input, 'item')) throw new TransactionError('Booking transactions take their name and category from the booking');
        if (has(input, 'categoryId')) await this.setBookingCategory(familyId, tripId, bookingId, input.categoryId);
      } else {
        const rawItem = pick('item', current?.item);
        item = typeof rawItem === 'string' ? rawItem.trim() : '';
        if (item.length < 1 || item.length > 120) throw new TransactionError('Item must be 1–120 characters');
        if (kind === 'withdrawal') {
          categoryId = (await this.categories.getBySystemKey(familyId, 'cash_withdrawal')).id;
        } else {
          const rawCategory = pick('categoryId', current?.category_id);
          if (typeof rawCategory !== 'string' || !rawCategory) throw new TransactionError('Choose a category');
          categoryId = await this.categories.usableId(familyId, rawCategory, current?.category_id ?? null);
        }
      }

      const amountCash = number(pick('amountCash', current ? s * current.amount_cash : 0), 'Amount must be a number');
      const amountPoints = number(pick('amountPoints', current ? s * current.amount_points : 0), 'Points must be a whole number');
      const foreignCurrency = textOrNull(pick('foreignCurrency', current?.foreign_currency), 'Currency must be a 3-letter code')?.toUpperCase() ?? null;
      const foreignAmount = numberOrNull(pick('foreignAmount', current?.foreign_amount), 'Foreign amount must be more than 0');
      const rawRate = numberOrNull(pick('exchangeRate', current?.exchange_rate), 'Exchange rate must be more than 0');
      const exchangeRate = rawRate === null ? null : round6(rawRate);
      const fxFeeCash = number(pick('fxFeeCash', current?.fx_fee_cash), 'Fees must be 0 or more');
      const otherFeesCash = number(pick('otherFeesCash', current?.other_fees_cash), 'Fees must be 0 or more');
      const otherFeesLabel = textOrNull(pick('otherFeesLabel', current?.other_fees_label), 'Fee label must be text');
      const withdrawalMode = (pick('withdrawalMode', current?.withdrawal_mode) ?? null) as WithdrawalMode | null;
      const problem = moneyError({
        kind, amountCash, amountPoints, foreignCurrency, foreignAmount, exchangeRate, fxFeeCash, otherFeesCash, otherFeesLabel, withdrawalMode,
      });
      if (problem) throw new TransactionError(problem);

      const rawDate = pick('transactionDate', current?.transaction_date);
      const transactionDate = rawDate === undefined || rawDate === null || rawDate === '' ? todayIsoDate() : rawDate;
      if (typeof transactionDate !== 'string' || !DATE_RE.test(transactionDate)) throw new TransactionError('Date must be YYYY-MM-DD');
      const rawNotes = pick('notes', current?.notes);
      if (rawNotes !== undefined && rawNotes !== null && typeof rawNotes !== 'string') throw new TransactionError('notes must be a string');
      const notes = (rawNotes as string | null | undefined) || null;

      const pm = readRef(input, 'paymentMethod');
      if (pm.error) throw new TransactionError(pm.error);
      const pmId = await resolvePaymentMethod(familyId, pm.ref, current?.payment_method_id ?? null);
      const paymentMethodId = pmId === undefined ? current?.payment_method_id ?? null : pmId;

      const lp = readRef(input, 'loyaltyProgram');
      if (lp.error) throw new TransactionError(lp.error);
      let loyaltyProgramId: string | null = null;
      if (amountPoints !== 0) {
        const lpId = await resolveLoyaltyProgram(familyId, lp.ref, current?.loyalty_program_id ?? null);
        loyaltyProgramId = lpId === undefined ? current?.loyalty_program_id ?? null : lpId;
        if (!loyaltyProgramId && bookingId) {
          loyaltyProgramId = (await db.get(`SELECT loyalty_program_id AS id FROM bookings WHERE id = ?`, [bookingId]))?.id ?? null;
        }
        if (!loyaltyProgramId && !bookingId) throw new TransactionError('Choose a loyalty program for the points');
      }

      const values: Record<string, unknown> = {
        item,
        category_id: categoryId,
        amount_cash: s * amountCash,
        amount_points: s * amountPoints,
        loyalty_program_id: loyaltyProgramId,
        transaction_date: transactionDate,
        notes,
        payment_method_id: paymentMethodId,
        foreign_currency: foreignCurrency,
        foreign_amount: foreignAmount,
        exchange_rate: exchangeRate,
        fx_fee_cash: fxFeeCash,
        other_fees_cash: otherFeesCash,
        other_fees_label: otherFeesLabel,
        withdrawal_mode: kind === 'withdrawal' ? withdrawalMode : null,
      };
      if (current) {
        const sets = Object.keys(values).map(k => `${k} = ?`).join(', ');
        await db.run(`UPDATE transactions SET ${sets}, updated_at = datetime('now') WHERE id = ?`, [...Object.values(values), current.id]);
        return current.id as string;
      }
      const id = uuidv4();
      const cols = ['id', 'trip_id', 'booking_id', 'kind', ...Object.keys(values)];
      await db.run(
        `INSERT INTO transactions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        [id, tripId, bookingId, kind, ...Object.values(values)]
      );
      return id;
    });
  }
}
