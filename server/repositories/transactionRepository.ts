// server/repositories/transactionRepository.ts
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { readRef, resolveLoyaltyProgram, resolvePaymentMethod } from '../utils/refs';
import {
  costOf, moneyError, REFUND_STATUSES, RefundStatus, round2, round6, TransactionKind, WithdrawalMode,
} from '../utils/transactionRules';
import { cashRateFor, WithdrawalRate } from '../utils/cashRate';
import { estimatedRateFor, RatedTransaction } from '../utils/estimatedRate';
import { ExpenseCategory, ExpenseCategoryRepository } from './expenseCategoryRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';

export type { RefundStatus, TransactionKind, WithdrawalMode } from '../utils/transactionRules';

export interface ForeignAmount {
  currency: string;
  amount: number;
}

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
  /** USD; 0 while USD pending; for a cash-rate row, the foreign amount × that rate. */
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
  /** Stored, or derived from cash withdrawals (`rateSource: 'cash'`). */
  exchangeRate: number | null;
  fxFeeCash: number;
  otherFeesCash: number;
  otherFeesLabel: string | null;
  withdrawalMode: WithdrawalMode | null;
  cost: number;
  createdAt: string;
  updatedAt: string;
  /** Manual row with a foreign amount and no rate (and no cash rate) yet. */
  usdPending: boolean;
  /** While USD pending: the foreign amount (a withdrawal's includes its ATM fee). */
  pendingForeign: ForeignAmount | null;
  rateSource: 'entered' | 'cash' | null;
  /** While USD pending and a rate is known: the estimate that cost includes. */
  estimatedUsd: number | null;
  estimatedRate: number | null;
  estimatedRateSource: 'nearby' | 'trip' | null;
  /** needsAttentionManual || usdPending */
  needsAttention: boolean;
  needsAttentionManual: boolean;
  /** Matched against a card statement. */
  reconciled: boolean;
  parentTransactionId: string | null;
  tipTransactionId: string | null;
  includedTip: number | null;
  atmFeeForeign: number | null;
  atmFeeCash: number | null;
  bankFeeCash: number;
  fxFeeRefund: RefundStatus;
  atmFeeRefund: RefundStatus;
  bankFeeRefund: RefundStatus;
  feesAwaitingRefund: { usd: number; foreign: ForeignAmount | null };
}

export const TRANSACTION_INPUT_KEYS = [
  'kind', 'item', 'categoryId', 'amountCash', 'amountPoints', 'transactionDate', 'notes',
  'paymentMethodId', 'paymentMethodName', 'loyaltyProgramId', 'loyaltyProgramName',
  'foreignCurrency', 'foreignAmount', 'exchangeRate', 'fxFeeCash', 'otherFeesCash', 'otherFeesLabel', 'withdrawalMode',
  'needsAttention', 'reconciled', 'includedTip', 'atmFeeForeign', 'bankFeeCash', 'fxFeeRefund', 'atmFeeRefund', 'bankFeeRefund',
  'parentTransactionId', 'tip',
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
type FeeKey = 'fx' | 'atm' | 'bank';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayIsoDate = () => new Date().toISOString().slice(0, 10);
const sign = (kind: TransactionKind) => (kind === 'refund' ? -1 : 1);
const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);
const given = (v: unknown) => v !== undefined && v !== null;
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

interface TipInput { amount: number; paidWith: 'separate' | 'cash' }

function readTip(raw: unknown): TipInput | null {
  if (!given(raw)) return null;
  if (typeof raw !== 'object') throw new TransactionError('tip must be an object');
  const { amount, paidWith } = raw as Record<string, unknown>;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) throw new TransactionError('Tip must be more than 0');
  if (paidWith !== 'separate' && paidWith !== 'cash') throw new TransactionError("paidWith must be 'separate' or 'cash'");
  return { amount, paidWith };
}

// New withdrawals always track cash; an existing row keeps its mode (spec §1.5).
function withdrawalModeFor(current: Row | null, kind: TransactionKind, input: TransactionInput): WithdrawalMode | null {
  const raw = input.withdrawalMode;
  if (kind !== 'withdrawal') return (has(input, 'withdrawalMode') ? raw ?? null : current?.withdrawal_mode ?? null) as WithdrawalMode | null;
  if (current) {
    if (has(input, 'withdrawalMode') && raw !== current.withdrawal_mode) throw new TransactionError("Withdrawal mode can't change");
    return current.withdrawal_mode;
  }
  if (!given(raw) || raw === 'track') return 'track';
  if (raw === 'spend') throw new TransactionError('New withdrawals always track cash');
  throw new TransactionError("withdrawalMode must be 'track' or 'spend'");
}

interface BookingContext { label: string; categoryId: string | null; elementId: string | null; categoryEditable: boolean }

// Label, category and first element of every booking on the trip (trip-expenses spec §2.1). Soft-deleted elements still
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

// Trip-wide data a row needs to be read: cash rates (spec §1.3) and which expense has which tip.
interface ReadContext {
  withdrawals: WithdrawalRate[];
  startRates: Map<string, number>;
  rated: RatedTransaction[];
  tripRates: Map<string, number>;
  tipOf: Map<string, string>;
}

async function readContext(db: any, tripId: string): Promise<ReadContext> {
  const withdrawals: WithdrawalRate[] = await db.all(
    `SELECT foreign_currency AS currency, exchange_rate AS rate, transaction_date AS date, created_at AS createdAt
     FROM transactions
     WHERE trip_id = ? AND kind = 'withdrawal' AND withdrawal_mode = 'track'
       AND foreign_currency IS NOT NULL AND exchange_rate IS NOT NULL`,
    [tripId]
  );
  const starts = await db.all(
    `SELECT currency, exchange_rate AS rate FROM trip_cash_entries WHERE trip_id = ? AND kind = 'start' AND exchange_rate IS NOT NULL`,
    [tripId]
  );
  const rated: RatedTransaction[] = await db.all(
    `SELECT foreign_currency AS currency, exchange_rate AS rate, transaction_date AS date, created_at AS createdAt
     FROM transactions
     WHERE trip_id = ? AND foreign_currency IS NOT NULL AND exchange_rate IS NOT NULL AND exchange_rate > 0`,
    [tripId]
  );
  const tripRates = await db.all(`SELECT currency, rate FROM trip_estimated_rates WHERE trip_id = ?`, [tripId]);
  const tips = await db.all(
    `SELECT id, parent_transaction_id AS parentId FROM transactions WHERE trip_id = ? AND parent_transaction_id IS NOT NULL`, [tripId]);
  return {
    withdrawals,
    startRates: new Map(starts.map((s: Row) => [s.currency as string, Number(s.rate)])),
    rated,
    tripRates: new Map(tripRates.map((t: Row) => [t.currency as string, Number(t.rate)])),
    tipOf: new Map(tips.map((t: Row) => [t.parentId as string, t.id as string])),
  };
}

// `|| 0` turns -0 into 0.
function fromRow(r: Row, booking: BookingContext | undefined, categories: Map<string, ExpenseCategory>, ctx: ReadContext): TripTransaction {
  const kind = r.kind as TransactionKind;
  const s = sign(kind);
  const manual = !r.booking_id;
  const categoryId = r.booking_id ? booking?.categoryId ?? null : r.category_id ?? null;
  const foreignCurrency: string | null = r.foreign_currency ?? null;
  const foreignAmount: number | null = r.foreign_amount ?? null;
  let exchangeRate: number | null = r.exchange_rate ?? null;
  let rateSource: TripTransaction['rateSource'] = exchangeRate === null ? null : 'entered';
  let amountCash = s * (r.amount_cash ?? 0) || 0;
  if (manual && kind === 'expense' && exchangeRate === null && foreignCurrency && foreignAmount !== null && r.pm_is_cash) {
    const cash = cashRateFor(foreignCurrency, r.transaction_date, ctx.withdrawals, ctx.startRates);
    if (cash) {
      exchangeRate = cash.rate;
      rateSource = 'cash';
      amountCash = round2(foreignAmount * cash.rate);
    }
  }
  const usdPending = manual && foreignCurrency !== null && foreignAmount !== null && exchangeRate === null;
  const atmFeeForeign: number | null = r.atm_fee_foreign ?? null;
  const estimate = usdPending ? estimatedRateFor(foreignCurrency!, r.transaction_date, ctx.rated, ctx.tripRates) : null;
  const estimatedUsd = estimate ? round2(foreignAmount! * estimate.rate) : null;
  const atmFeeCash = atmFeeForeign === null ? null
    : foreignCurrency === null ? atmFeeForeign
      : exchangeRate === null ? null : round2(atmFeeForeign * exchangeRate);
  const estimatedAtmFee = estimate && atmFeeForeign !== null ? round2(atmFeeForeign * estimate.rate) : atmFeeCash;
  const fxFeeCash: number = r.fx_fee_cash ?? 0;
  const bankFeeCash: number = r.bank_fee_cash ?? 0;
  const otherFeesCash: number = r.other_fees_cash ?? 0;
  const fxFeeRefund = (r.fx_fee_refund ?? 'none') as RefundStatus;
  const atmFeeRefund = (r.atm_fee_refund ?? 'none') as RefundStatus;
  const bankFeeRefund = (r.bank_fee_refund ?? 'none') as RefundStatus;
  const awaitingUsd = round2((fxFeeRefund === 'expected' ? fxFeeCash : 0) + (bankFeeRefund === 'expected' ? bankFeeCash : 0)
    + (atmFeeRefund === 'expected' && atmFeeCash !== null ? atmFeeCash : 0));
  const awaitingForeign = atmFeeRefund === 'expected' && atmFeeCash === null && atmFeeForeign && foreignCurrency
    ? { currency: foreignCurrency, amount: atmFeeForeign } : null;
  const parentTransactionId: string | null = r.parent_transaction_id ?? null;
  const needsAttentionManual = Boolean(r.needs_attention);
  const withdrawalMode: WithdrawalMode | null = r.withdrawal_mode ?? null;
  return {
    id: r.id,
    tripId: r.trip_id,
    bookingId: r.booking_id ?? null,
    elementId: booking?.elementId ?? null,
    kind,
    item: r.item ?? null,
    label: r.booking_id ? booking?.label ?? 'Booking' : parentTransactionId ? `Tip · ${r.item}` : r.item,
    categoryId,
    categoryName: (categoryId && categories.get(categoryId)?.name) || 'Uncategorized',
    categorySource: r.booking_id ? 'booking' : 'custom',
    categoryEditable: r.booking_id ? booking?.categoryEditable ?? false : kind === 'expense' && !parentTransactionId,
    amountCash,
    amountPoints: s * (r.amount_points ?? 0) || 0,
    loyaltyProgramId: r.loyalty_program_id ?? null,
    loyaltyProgramName: r.lp_name ?? null,
    transactionDate: r.transaction_date,
    notes: r.notes ?? null,
    paymentMethodId: r.payment_method_id ?? null,
    paymentMethodNickname: r.pm_nickname ?? null,
    paymentMethodIsCash: Boolean(r.pm_is_cash),
    foreignCurrency,
    foreignAmount,
    exchangeRate,
    fxFeeCash,
    otherFeesCash,
    otherFeesLabel: r.other_fees_label ?? null,
    withdrawalMode,
    cost: costOf({
      kind, usd: s * (estimatedUsd ?? amountCash), fxFeeCash, fxFeeRefund, bankFeeCash, bankFeeRefund, atmFeeCash: estimatedAtmFee, atmFeeRefund, otherFeesCash, withdrawalMode,
    }),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    usdPending,
    pendingForeign: usdPending
      ? { currency: foreignCurrency!, amount: round2(foreignAmount! + (kind === 'withdrawal' ? atmFeeForeign ?? 0 : 0)) }
      : null,
    rateSource,
    estimatedUsd,
    estimatedRate: estimate?.rate ?? null,
    estimatedRateSource: estimate?.source ?? null,
    needsAttention: needsAttentionManual || usdPending,
    needsAttentionManual,
    reconciled: Boolean(r.reconciled_at),
    parentTransactionId,
    tipTransactionId: ctx.tipOf.get(r.id) ?? null,
    includedTip: r.included_tip ?? null,
    atmFeeForeign,
    atmFeeCash,
    bankFeeCash,
    fxFeeRefund,
    atmFeeRefund,
    bankFeeRefund,
    feesAwaitingRefund: { usd: awaitingUsd, foreign: awaitingForeign },
  };
}

interface Target { tripId: string; bookingId: string | null; kind: TransactionKind }

export class TransactionRepository {
  private db = getDb();
  private categories = new ExpenseCategoryRepository();
  private paymentMethods = new PaymentMethodRepository();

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

  // A manual expense (optionally with a nested tip), a tip (`parentTransactionId`) or a cash withdrawal on a trip.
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

  // Deleting an expense deletes its tip too.
  async deleteTransaction(id: string): Promise<void> {
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(`DELETE FROM transactions WHERE parent_transaction_id = ?`, [id]);
      await db.run(`DELETE FROM transactions WHERE id = ?`, [id]);
    });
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
    const ctx = await readContext(db, tripId);
    return rows.map(r => fromRow(r, r.booking_id ? contexts.get(r.booking_id) : undefined, byId, ctx));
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

  // The expense a tip belongs to (spec §1.4), or null for a row that is not a tip.
  private async tipParent(tripId: string, kind: TransactionKind, rawId: unknown): Promise<Row | null> {
    if (!given(rawId)) return null;
    const db = await this.db;
    const parent = typeof rawId === 'string' ? await db.get(`SELECT * FROM transactions WHERE id = ?`, [rawId]) : null;
    if (!parent || parent.trip_id !== tripId) throw new TransactionError('Unknown expense for the tip');
    if (kind !== 'expense' || parent.kind !== 'expense' || parent.booking_id) throw new TransactionError('Only an expense can have a tip');
    if (parent.parent_transaction_id) throw new TransactionError("A tip can't have its own tip");
    return parent;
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

      if (bookingId && (['parentTransactionId', 'tip', 'includedTip', 'atmFeeForeign'] as const).some(k => given(input[k]))) {
        throw new TransactionError('Booking transactions have no tips or ATM fees');
      }
      if (current && has(input, 'parentTransactionId')) throw new TransactionError("A tip can't move to another expense");
      const parent = await this.tipParent(tripId, kind, current ? current.parent_transaction_id : input.parentTransactionId);
      if (parent && (has(input, 'item') || has(input, 'categoryId'))) {
        throw new TransactionError('A tip takes its name and category from its expense');
      }
      if (parent && (given(input.tip) || given(input.includedTip))) throw new TransactionError("A tip can't have its own tip");
      if (parent && !current && await db.get(`SELECT id FROM transactions WHERE parent_transaction_id = ?`, [parent.id])) {
        throw new TransactionError('This expense already has a tip');
      }
      const tip = readTip(input.tip);
      if (tip && (current || kind !== 'expense')) throw new TransactionError('A tip can only be added with a new expense');

      let item: string | null = null;
      let categoryId: string | null = null;
      if (bookingId) {
        if (has(input, 'item')) throw new TransactionError('Booking transactions take their name and category from the booking');
        if (has(input, 'categoryId')) await this.setBookingCategory(familyId, tripId, bookingId, input.categoryId);
      } else if (parent) {
        item = parent.item;
        categoryId = parent.category_id;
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
      const bankFeeCash = number(pick('bankFeeCash', current?.bank_fee_cash), 'Fees must be 0 or more');
      const atmFeeForeign = numberOrNull(pick('atmFeeForeign', current?.atm_fee_foreign), 'Fees must be 0 or more');
      const includedTip = numberOrNull(pick('includedTip', current?.included_tip), 'Tip must be 0 or more');
      const withdrawalMode = withdrawalModeFor(current, kind, input);
      const problem = moneyError({
        kind, amountCash, amountPoints, foreignCurrency, foreignAmount, exchangeRate, fxFeeCash, otherFeesCash, otherFeesLabel, withdrawalMode,
        bankFeeCash, atmFeeForeign, includedTip,
      });
      if (problem) throw new TransactionError(problem);

      const needsAttention = pick('needsAttention', current ? Boolean(current.needs_attention) : false);
      if (typeof needsAttention !== 'boolean') throw new TransactionError('needsAttention must be true or false');

      const reconciled = pick('reconciled', current ? Boolean(current.reconciled_at) : false);
      if (typeof reconciled !== 'boolean') throw new TransactionError('reconciled must be true or false');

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

      // Spec §1.7: an omitted status defaults from the payment method (for a fee > 0) on create, or when its fee goes from 0 to > 0.
      const flags = paymentMethodId
        ? await db.get(
          `SELECT refunds_fx_fees AS fx, refunds_atm_fees AS atm, refunds_bank_fees AS bank FROM payment_methods WHERE id = ?`,
          [paymentMethodId])
        : null;
      const refundStatus = (key: keyof TransactionInput, column: string, flag: FeeKey, fee: number, storedFee: unknown): RefundStatus => {
        if (has(input, key)) {
          const v = input[key];
          if (!REFUND_STATUSES.includes(v as RefundStatus)) throw new TransactionError("Refund status must be 'none', 'expected' or 'refunded'");
          return v as RefundStatus;
        }
        const feeAdded = !(Number(storedFee ?? 0) > 0) && fee > 0;
        if (current && !feeAdded) return (current[column] ?? 'none') as RefundStatus;
        return fee > 0 && flags?.[flag] ? 'expected' : 'none';
      };
      const fxFeeRefund = refundStatus('fxFeeRefund', 'fx_fee_refund', 'fx', fxFeeCash, current?.fx_fee_cash);
      const atmFeeRefund = refundStatus('atmFeeRefund', 'atm_fee_refund', 'atm', atmFeeForeign ?? 0, current?.atm_fee_foreign);
      const bankFeeRefund = refundStatus('bankFeeRefund', 'bank_fee_refund', 'bank', bankFeeCash, current?.bank_fee_cash);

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
        needs_attention: needsAttention ? 1 : 0,
        reconciled_at: reconciled ? (current?.reconciled_at ?? new Date().toISOString()) : null,
        included_tip: includedTip,
        atm_fee_foreign: atmFeeForeign,
        bank_fee_cash: bankFeeCash,
        fx_fee_refund: fxFeeRefund,
        atm_fee_refund: atmFeeRefund,
        bank_fee_refund: bankFeeRefund,
      };
      if (current) {
        const sets = Object.keys(values).map(k => `${k} = ?`).join(', ');
        await db.run(`UPDATE transactions SET ${sets}, updated_at = datetime('now') WHERE id = ?`, [...Object.values(values), current.id]);
        if (kind === 'expense' && !bookingId && !parent) {
          // A tip takes its expense's name and category.
          await db.run(
            `UPDATE transactions SET item = ?, category_id = ?, updated_at = datetime('now') WHERE parent_transaction_id = ?`,
            [item, categoryId, current.id]
          );
        }
        return current.id as string;
      }
      const id = uuidv4();
      const cols = ['id', 'trip_id', 'booking_id', 'kind', 'parent_transaction_id', ...Object.keys(values)];
      await db.run(
        `INSERT INTO transactions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        [id, tripId, bookingId, kind, parent?.id ?? null, ...Object.values(values)]
      );
      if (tip) {
        // Same date and currency as the expense; a foreign tip waits for its USD amount (or the cash rate).
        await this.save(null, { tripId, bookingId: null, kind: 'expense' }, {
          kind: 'expense',
          parentTransactionId: id,
          transactionDate,
          ...(foreignCurrency ? { foreignCurrency, foreignAmount: tip.amount, amountCash: 0 } : { amountCash: tip.amount }),
          paymentMethodId: tip.paidWith === 'cash' ? await this.paymentMethods.cashId(familyId) : paymentMethodId,
        });
      }
      return id;
    });
  }
}
