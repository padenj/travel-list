import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { readRef, RefError, resolveLoyaltyProgram } from '../utils/refs';
import { ExpenseCategoryError, ExpenseCategoryRepository } from './expenseCategoryRepository';
import { JourneyPrice, JourneyPriceInput, journeyDues, normalizeJourneyPrices } from '../utils/journeyPrices';
import { BookingAddon, normalizeAddons, withAddonDues } from '../utils/bookingAddons';

export type RoomType = 'standard' | 'suite' | 'studio' | '1br' | '2br' | '3br' | 'other';
export type BedType = 'king' | 'queen' | 'full' | 'twin' | 'sofa_bed' | 'bunk' | 'crib';
export type PropertyAmenity = 'breakfast' | 'pool' | 'hot_tub' | 'parking' | 'wifi' | 'laundry' | 'airport_shuttle' | 'gym';
export type RoomAmenity = 'fridge' | 'microwave' | 'kitchenette' | 'jetted_tub' | 'balcony';
export type PayAt = 'booking' | 'checkin';
export type BookingStatus = 'planned' | 'booked' | 'cancelled';
export type Refundability = 'free' | 'partial' | 'nonrefundable';
export interface BedCount { type: BedType; count: number }

export interface BookingCoupon {
  id: string;
  code: string;
  savingsCash: number | null;
  savingsPoints: number | null;
  notes: string | null;
}
export type CouponInput = Partial<Omit<BookingCoupon, 'id'>> & { id?: string; code: string };

export function blankToNull(v: string | null | undefined): string | null {
  return v == null || v.trim() === '' ? null : v;
}

export function parseJsonArray<T>(v: string | null): T[] {
  if (!v) return [];
  try { const parsed = JSON.parse(v); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

const BOOKING_SELECT = (p = '') => `
  ${p}id as id, ${p}trip_id as tripId, ${p}confirmation_number as confirmationNumber,
  ${p}advertised_price_cash as advertisedPriceCash, ${p}advertised_price_points as advertisedPricePoints,
  ${p}loyalty_program_id as loyaltyProgramId,
  (SELECT lp.name FROM loyalty_programs lp WHERE lp.id = ${p}loyalty_program_id) as loyaltyProgramName,
  ${p}category_id as categoryId,
  ${p}notes as notes, ${p}booking_site as bookingSite,
  ${p}site_itinerary_number as siteItineraryNumber, ${p}advertised_includes_taxes as advertisedIncludesTaxes,
  ${p}advertised_rate_cash as advertisedRateCash, ${p}advertised_rate_points as advertisedRatePoints,
  ${p}due_at_booking_cash as dueAtBookingCash, ${p}due_at_booking_points as dueAtBookingPoints,
  ${p}due_later_cash as dueLaterCash, ${p}due_later_notes as dueLaterNotes,
  ${p}refundability as refundability, ${p}cancel_by as cancelBy, ${p}cancellation_policy as cancellationPolicy,
  ${p}rate_notes as rateNotes,
  ${p}pay_at as payAt, ${p}status as status, ${p}replaces_booking_id as replacesBookingId, ${p}cancelled_at as cancelledAt,
  ${p}created_at as createdAt, ${p}updated_at as updatedAt`;

const SCALAR_FIELDS: Array<[keyof UpdateBookingInput, string]> = [
  ['confirmationNumber', 'confirmation_number'],
  ['advertisedPriceCash', 'advertised_price_cash'],
  ['advertisedPricePoints', 'advertised_price_points'],
  ['notes', 'notes'],
  ['bookingSite', 'booking_site'],
  ['siteItineraryNumber', 'site_itinerary_number'],
  ['advertisedRateCash', 'advertised_rate_cash'],
  ['advertisedRatePoints', 'advertised_rate_points'],
  ['dueAtBookingCash', 'due_at_booking_cash'],
  ['dueAtBookingPoints', 'due_at_booking_points'],
  ['dueLaterCash', 'due_later_cash'],
  ['dueLaterNotes', 'due_later_notes'],
  ['refundability', 'refundability'],
  ['cancelBy', 'cancel_by'],
  ['cancellationPolicy', 'cancellation_policy'],
  ['rateNotes', 'rate_notes'],
];
const TEXT_FIELDS = new Set(['confirmationNumber', 'notes', 'bookingSite', 'siteItineraryNumber',
  'dueLaterNotes', 'refundability', 'cancelBy', 'cancellationPolicy']);
// Stored trimmed; blank → null.
const TRIMMED_FIELDS = new Set(['rateNotes']);
const trimToNull = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const fieldValue = (key: string, v: unknown) => (
  v === undefined ? null
    : TRIMMED_FIELDS.has(key) ? trimToNull(v)
      : TEXT_FIELDS.has(key) ? blankToNull(v as string | null) : v
);

export interface Booking {
  id: string;
  tripId: string;
  confirmationNumber: string | null;
  advertisedPriceCash: number | null;
  advertisedPricePoints: number | null;
  loyaltyProgramId: string | null;
  loyaltyProgramName: string | null;
  /** Activity bookings only; other kinds are categorised by kind. */
  categoryId: string | null;
  notes: string | null;
  bookingSite: string | null;
  siteItineraryNumber: string | null;
  advertisedIncludesTaxes: boolean;
  advertisedRateCash: number | null;
  advertisedRatePoints: number | null;
  dueAtBookingCash: number | null;
  dueAtBookingPoints: number | null;
  dueLaterCash: number | null;
  dueLaterNotes: string | null;
  refundability: Refundability | null;
  cancelBy: string | null;
  cancellationPolicy: string | null;
  rateNotes: string | null;
  payAt: PayAt;
  status: BookingStatus;
  replacesBookingId: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  elementIds: string[];
  travelerIds: string[];
  actualTotalCash: number;
  actualTotalPoints: number;
  refundedCash: number;
  refundedPoints: number;
  journeyPrices: JourneyPrice[];
  coupons: BookingCoupon[];
  addons: BookingAddon[];
}

export interface CreateBookingInput {
  confirmationNumber?: string;
  advertisedPriceCash?: number;
  advertisedPricePoints?: number;
  loyaltyProgramId?: string | null;
  loyaltyProgramName?: string;
  categoryId?: string | null;
  notes?: string;
  bookingSite?: string | null;
  siteItineraryNumber?: string | null;
  advertisedIncludesTaxes?: boolean;
  advertisedRateCash?: number | null;
  advertisedRatePoints?: number | null;
  dueAtBookingCash?: number | null;
  dueAtBookingPoints?: number | null;
  dueLaterCash?: number | null;
  dueLaterNotes?: string | null;
  refundability?: Refundability | null;
  cancelBy?: string | null;
  cancellationPolicy?: string | null;
  rateNotes?: string | null;
  payAt?: PayAt;
  coupons?: CouponInput[];
  status?: 'planned' | 'booked';
  replacesBookingId?: string | null;
  journeyPrices?: JourneyPriceInput[];
  addons?: BookingAddon[];
  elementIds: string[];
  travelerIds: string[];
}

export class BookingConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BookingConflictError';
  }
}

export interface UpdateBookingInput {
  confirmationNumber?: string | null;
  advertisedPriceCash?: number | null;
  advertisedPricePoints?: number | null;
  loyaltyProgramId?: string | null;
  loyaltyProgramName?: string;
  categoryId?: string | null;
  notes?: string | null;
  bookingSite?: string | null;
  siteItineraryNumber?: string | null;
  advertisedIncludesTaxes?: boolean;
  advertisedRateCash?: number | null;
  advertisedRatePoints?: number | null;
  dueAtBookingCash?: number | null;
  dueAtBookingPoints?: number | null;
  dueLaterCash?: number | null;
  dueLaterNotes?: string | null;
  refundability?: Refundability | null;
  cancelBy?: string | null;
  cancellationPolicy?: string | null;
  rateNotes?: string | null;
  payAt?: PayAt;
  coupons?: CouponInput[];
  journeyPrices?: JourneyPriceInput[];
  addons?: BookingAddon[];
  elementIds?: string[];
  travelerIds?: string[];
}

export interface TravelerConflict {
  bookingId: string;
  confirmationNumber: string | null;
  elementId: string;
  elementName: string;
  participantId: string;
  travelerName: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// Only prices of live (not soft-deleted) flights, so dues and the returned prices agree.
async function readJourneyPrices(db: any, bookingId: string): Promise<JourneyPrice[]> {
  const rows = await db.all(
    `SELECT jp.element_id AS elementId, jp.price_cash AS priceCash, jp.price_points AS pricePoints
       FROM booking_journey_prices jp JOIN trip_elements e ON e.id = jp.element_id AND e.deleted_at IS NULL
      WHERE jp.booking_id = ? ORDER BY jp.rowid`, [bookingId]);
  const overrides = await db.all(
    `SELECT tp.element_id AS elementId, tp.participant_id AS participantId, tp.price_cash AS priceCash, tp.price_points AS pricePoints
       FROM booking_traveler_prices tp JOIN trip_elements e ON e.id = tp.element_id AND e.deleted_at IS NULL
      WHERE tp.booking_id = ? ORDER BY tp.rowid`, [bookingId]);
  return rows.map((r: any) => ({
    elementId: r.elementId,
    priceCash: r.priceCash ?? null,
    pricePoints: r.pricePoints ?? null,
    travelerPrices: overrides
      .filter((o: any) => o.elementId === r.elementId)
      .map((o: any) => ({ participantId: o.participantId, priceCash: o.priceCash ?? null, pricePoints: o.pricePoints ?? null })),
  }));
}

async function readAddons(db: any, bookingId: string): Promise<BookingAddon[]> {
  const rows = await db.all('SELECT label, price_cash AS priceCash FROM booking_addons WHERE booking_id = ? ORDER BY position', [bookingId]);
  return rows.map((r: any) => ({ label: r.label, priceCash: r.priceCash }));
}

export class BookingRepository {
  private db = getDb();

  // `loyaltyProgramId` / `loyaltyProgramName` → a program id (created from a name); undefined when neither was sent.
  private async resolveLoyalty(tripId: string, input: object, current: string | null): Promise<string | null | undefined> {
    const { ref, error } = readRef(input, 'loyaltyProgram');
    if (error) throw new RefError(error);
    if (ref === undefined) return undefined;
    const db = await this.db;
    const trip = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
    return resolveLoyaltyProgram(trip.familyId, ref, current);
  }

  private categories = new ExpenseCategoryRepository();

  // Activity bookings carry a category (spec §2.1); other kinds are categorised by kind and reject `categoryId`.
  // Re-linking an activity booking to another kind clears its stale category.
  // On create (`create` set), an omitted category comes from the replaced booking, else the activity kind's default.
  private async resolveCategory(
    tripId: string, elementIds: string[], categoryId: unknown, current: string | null,
    create: { replaces: string | null } | null,
  ): Promise<string | null | undefined> {
    const db = await this.db;
    const rows = elementIds.length === 0 ? [] : await db.all(
      `SELECT e.element_type AS type, a.kind AS kind
       FROM trip_elements e LEFT JOIN activity_element_details a ON a.element_id = e.id
       WHERE e.id IN (${elementIds.map(() => '?').join(', ')})`,
      elementIds,
    );
    const isActivity = rows.length > 0 && rows.every((r: any) => r.type === 'activity');
    if (!isActivity) {
      if (categoryId !== undefined) throw new ExpenseCategoryError('Category is set automatically for this booking', 400);
      return current === null ? undefined : null;
    }
    const { familyId } = await db.get(`SELECT family_id AS familyId FROM trips WHERE id = ?`, [tripId]);
    if (categoryId === undefined) {
      if (!create) return undefined;
      if (create.replaces) {
        return (await db.get(`SELECT category_id AS id FROM bookings WHERE id = ?`, [create.replaces]))?.id ?? null;
      }
      return this.categories.defaultForActivity(familyId, rows[0].kind ?? '');
    }
    if (categoryId === null) return null;
    if (typeof categoryId !== 'string') throw new ExpenseCategoryError('Unknown category', 400);
    return this.categories.usableId(familyId, categoryId, current);
  }

  // `keepLoyaltyProgramId` is an archived program the new booking may keep (a copy of an existing booking).
  async createBooking(tripId: string, input: CreateBookingInput, keepLoyaltyProgramId: string | null = null): Promise<Booking> {
    const id = uuidv4();
    const db = await this.db;
    await withTransaction(db, async () => {
      await this.assertNoTravelerConflicts(tripId, input.elementIds, input.travelerIds);
      const loyaltyProgramId = (await this.resolveLoyalty(tripId, input, keepLoyaltyProgramId)) ?? null;
      const replacedCategoryId = input.replacesBookingId
        ? (await db.get(`SELECT category_id AS id FROM bookings WHERE id = ?`, [input.replacesBookingId]))?.id ?? null
        : null;
      const categoryId = (await this.resolveCategory(
        tripId, input.elementIds, input.categoryId, replacedCategoryId, { replaces: input.replacesBookingId ?? null },
      )) ?? null;
      const cols = ['id', 'trip_id', 'advertised_includes_taxes', 'pay_at', 'status', 'replaces_booking_id', 'loyalty_program_id', 'category_id', ...SCALAR_FIELDS.map(([, c]) => c)];
      const vals = [id, tripId, input.advertisedIncludesTaxes ? 1 : 0, input.payAt ?? 'booking', input.status ?? 'booked',
        input.replacesBookingId ?? null, loyaltyProgramId, categoryId,
        ...SCALAR_FIELDS.map(([k]) => fieldValue(k, (input as unknown as Record<string, unknown>)[k]))];
      await db.run(`INSERT INTO bookings (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, vals);
      for (const elementId of input.elementIds) {
        await db.run(`INSERT INTO booking_links (booking_id, element_id) VALUES (?, ?)`, [id, elementId]);
      }
      for (const participantId of input.travelerIds) {
        await db.run(`INSERT INTO booking_travelers (booking_id, participant_id) VALUES (?, ?)`, [id, participantId]);
      }
      await this.writeCoupons(db, id, input.coupons);
      if (input.journeyPrices !== undefined) await this.writeJourneyPrices(db, id, input.journeyPrices);
      await this.writeAddons(db, id, input.addons);
      if ((input.status ?? 'booked') === 'booked') await this.clearDismissals(db, id);
    });
    return this.getBookingById(id) as Promise<Booking>;
  }

  private async writeCoupons(db: any, bookingId: string, coupons: CouponInput[] | undefined): Promise<void> {
    if (coupons === undefined) return;
    await db.run('DELETE FROM booking_coupons WHERE booking_id = ?', [bookingId]);
    for (const [i, c] of coupons.entries()) {
      await db.run(
        `INSERT INTO booking_coupons (id, booking_id, code, savings_cash, savings_points, notes, position)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), bookingId, typeof c.code === 'string' ? c.code.trim() : c.code, c.savingsCash ?? null, c.savingsPoints ?? null, blankToNull(c.notes), i]
      );
    }
  }

  private async writeJourneyPrices(db: any, bookingId: string, input: JourneyPriceInput[]): Promise<void> {
    await db.run('DELETE FROM booking_traveler_prices WHERE booking_id = ?', [bookingId]);
    await db.run('DELETE FROM booking_journey_prices WHERE booking_id = ?', [bookingId]);
    for (const j of normalizeJourneyPrices(input)) {
      await db.run(
        'INSERT INTO booking_journey_prices (booking_id, element_id, price_cash, price_points) VALUES (?, ?, ?, ?)',
        [bookingId, j.elementId, j.priceCash, j.pricePoints]);
      for (const t of j.travelerPrices) {
        await db.run(
          'INSERT INTO booking_traveler_prices (booking_id, element_id, participant_id, price_cash, price_points) VALUES (?, ?, ?, ?, ?)',
          [bookingId, j.elementId, t.participantId, t.priceCash, t.pricePoints]);
      }
    }
    await this.recomputeDues(db, bookingId);
  }

  private async writeAddons(db: any, bookingId: string, addons: BookingAddon[] | undefined): Promise<void> {
    if (addons === undefined) return;
    const { had } = await db.get('SELECT COUNT(*) AS had FROM booking_addons WHERE booking_id = ?', [bookingId]);
    await db.run('DELETE FROM booking_addons WHERE booking_id = ?', [bookingId]);
    const rows = normalizeAddons(addons);
    for (const [i, a] of rows.entries()) {
      await db.run('INSERT INTO booking_addons (id, booking_id, label, price_cash, position) VALUES (?, ?, ?, ?, ?)',
        [uuidv4(), bookingId, a.label, a.priceCash, i]);
    }
    // Nothing to derive from: keep the typed dues.
    if (had === 0 && rows.length === 0 && (await readJourneyPrices(db, bookingId)).length === 0) return;
    await this.recomputeDues(db, bookingId);
  }

  // Drops prices for flights/travelers no longer on the booking; recomputes dues if it has prices or add-ons.
  private async pruneJourneyPrices(db: any, bookingId: string): Promise<void> {
    // Bookings with neither prices nor add-ons keep their typed dues.
    const { n } = await db.get(
      `SELECT (SELECT COUNT(*) FROM booking_journey_prices WHERE booking_id = ?)
            + (SELECT COUNT(*) FROM booking_addons WHERE booking_id = ?) AS n`, [bookingId, bookingId]);
    if (n === 0) return;
    await db.run(
      `DELETE FROM booking_traveler_prices WHERE booking_id = ? AND (
         element_id NOT IN (SELECT element_id FROM booking_links WHERE booking_id = ?)
         OR participant_id NOT IN (SELECT participant_id FROM booking_travelers WHERE booking_id = ?))`,
      [bookingId, bookingId, bookingId]);
    await db.run(
      `DELETE FROM booking_journey_prices WHERE booking_id = ?
         AND element_id NOT IN (SELECT element_id FROM booking_links WHERE booking_id = ?)`,
      [bookingId, bookingId]);
    await this.recomputeDues(db, bookingId);
  }

  // Flight dues are derived from the per-person prices plus add-ons for every traveler. An activity keeps its "due at the activity" amount,
  // and keeps typed totals when it has no per-person prices.
  private async recomputeDues(db: any, bookingId: string): Promise<void> {
    const prices = await readJourneyPrices(db, bookingId);
    const { n } = await db.get(
      `SELECT COUNT(*) AS n FROM booking_links bl JOIN trip_elements e ON e.id = bl.element_id
        WHERE bl.booking_id = ? AND e.element_type = 'activity'`, [bookingId]);
    const activity = n > 0;
    if (activity && prices.length === 0) return;
    const travelers = (await db.all('SELECT participant_id AS id FROM booking_travelers WHERE booking_id = ?', [bookingId]))
      .map((r: any) => r.id as string);
    const dues = journeyDues(prices, travelers);
    if (activity) {
      await db.run(
        `UPDATE bookings SET due_at_booking_cash = ?, due_at_booking_points = ?, updated_at = datetime('now') WHERE id = ?`,
        [dues.dueAtBookingCash, dues.dueAtBookingPoints, bookingId]);
      return;
    }
    const flightDues = withAddonDues(dues, await readAddons(db, bookingId), travelers.length);
    await db.run(
      `UPDATE bookings SET due_at_booking_cash = ?, due_at_booking_points = ?, due_later_cash = NULL, pay_at = 'booking',
              updated_at = datetime('now') WHERE id = ?`,
      [flightDues.dueAtBookingCash, flightDues.dueAtBookingPoints, bookingId]);
  }

  // Re-derives dues of priced bookings linked to an element (e.g. after it is deleted); legacy and cancelled bookings keep theirs.
  async recomputeDuesForElement(elementId: string): Promise<void> {
    const db = await this.db;
    const rows: { id: string }[] = await db.all(
      `SELECT DISTINCT bl.booking_id AS id FROM booking_links bl
       JOIN bookings b ON b.id = bl.booking_id AND b.status != 'cancelled'
       WHERE bl.element_id = ? AND (EXISTS (SELECT 1 FROM booking_journey_prices jp WHERE jp.booking_id = bl.booking_id)
         OR EXISTS (SELECT 1 FROM booking_addons ba WHERE ba.booking_id = bl.booking_id))`,
      [elementId]);
    for (const { id } of rows) await this.recomputeDues(db, id);
  }

  // A booked element is never dismissed, so becoming booked un-dismisses the booking's elements.
  private async clearDismissals(db: any, bookingId: string): Promise<void> {
    await db.run(
      `UPDATE trip_elements SET dismissed_at = NULL, updated_at = datetime('now')
       WHERE dismissed_at IS NOT NULL AND id IN (SELECT element_id FROM booking_links WHERE booking_id = ?)`, [bookingId]);
  }

  async setStatus(id: string, status: BookingStatus, cancelledAt: string | null = null): Promise<void> {
    const db = await this.db;
    await db.run(`UPDATE bookings SET status = ?, cancelled_at = ?, updated_at = datetime('now') WHERE id = ?`, [status, cancelledAt, id]);
    if (status === 'booked') await this.clearDismissals(db, id);
  }

  // The booking that rebooked `id`, if any.
  async findReplacementId(id: string): Promise<string | null> {
    const db = await this.db;
    const row = await db.get<{ id: string }>('SELECT id FROM bookings WHERE replaces_booking_id = ? LIMIT 1', [id]);
    return row?.id ?? null;
  }

  // Other bookings in the trip that already cover any (element, traveler) pair from the given sets.
  async findTravelerConflicts(
    tripId: string,
    elementIds: string[],
    travelerIds: string[],
    excludeBookingId?: string
  ): Promise<TravelerConflict[]> {
    if (elementIds.length === 0 || travelerIds.length === 0) return [];
    const db = await this.db;
    const elementMarks = elementIds.map(() => '?').join(', ');
    const travelerMarks = travelerIds.map(() => '?').join(', ');
    return db.all(
      `SELECT b.id AS bookingId,
              NULLIF(b.confirmation_number, '') AS confirmationNumber,
              bl.element_id AS elementId, e.name AS elementName,
              bt.participant_id AS participantId, p.display_name AS travelerName
       FROM bookings b
       JOIN booking_links bl ON bl.booking_id = b.id
       JOIN booking_travelers bt ON bt.booking_id = b.id
       JOIN trip_elements e ON e.id = bl.element_id
       JOIN trip_participants p ON p.id = bt.participant_id
       WHERE b.trip_id = ?
         AND b.id != ?
         AND b.status != 'cancelled'
         AND bl.element_id IN (${elementMarks})
         AND bt.participant_id IN (${travelerMarks})
         AND e.deleted_at IS NULL
       ORDER BY b.created_at ASC, e.name ASC, p.display_name ASC`,
      [tripId, excludeBookingId ?? '', ...elementIds, ...travelerIds]
    );
  }

  async assertNoTravelerConflicts(
    tripId: string,
    elementIds: string[],
    travelerIds: string[],
    excludeBookingId?: string
  ): Promise<void> {
    const [first] = await this.findTravelerConflicts(tripId, elementIds, travelerIds, excludeBookingId);
    if (!first) return;
    const other = first.confirmationNumber
      ? `booking ${first.confirmationNumber}`
      : 'another booking without a confirmation number';
    throw new BookingConflictError(`${first.travelerName} is already on ${other} for ${first.elementName}`);
  }

  async getBookingById(id: string): Promise<Booking | null> {
    const db = await this.db;
    const row = await db.get(`SELECT ${BOOKING_SELECT()} FROM bookings WHERE id = ?`, [id]);
    if (!row) return null;
    return this.hydrate(row);
  }

  // The element's planned or booked booking (a stay has at most one); cancelled bookings are ignored.
  async getBookingIdForElement(elementId: string): Promise<string | null> {
    const db = await this.db;
    const row = await db.get<{ bookingId: string }>(
      `SELECT bl.booking_id as bookingId FROM booking_links bl JOIN bookings b ON b.id = bl.booking_id
       WHERE bl.element_id = ? AND b.status != 'cancelled' ORDER BY b.created_at, b.id LIMIT 1`, [elementId]);
    return row?.bookingId ?? null;
  }

  async getBookingsForTrip(tripId: string, elementId?: string): Promise<Booking[]> {
    const db = await this.db;
    const rows = elementId
      ? await db.all(
          `SELECT DISTINCT ${BOOKING_SELECT('b.')}
           FROM bookings b
           JOIN booking_links bl ON bl.booking_id = b.id
           WHERE b.trip_id = ? AND bl.element_id = ?
           ORDER BY b.created_at ASC`,
          [tripId, elementId]
        )
      : await db.all(
          `SELECT ${BOOKING_SELECT()} FROM bookings WHERE trip_id = ? ORDER BY created_at ASC`,
          [tripId]
        );

    const results: Booking[] = [];
    for (const row of rows) {
      results.push(await this.hydrate(row));
    }
    return results;
  }

  async updateBooking(id: string, updates: UpdateBookingInput): Promise<Booking> {
    const current = await this.getBookingById(id);
    if (!current) throw new Error('Booking not found');
    if (updates.elementIds !== undefined && updates.elementIds.length === 0) {
      throw new Error('At least one flight is required');
    }
    const elementIds = updates.elementIds ? Array.from(new Set(updates.elementIds)) : undefined;
    const travelerIds = updates.travelerIds ? Array.from(new Set(updates.travelerIds)) : undefined;
    if (elementIds || travelerIds) {
      await this.assertNoTravelerConflicts(
        current.tripId,
        elementIds ?? current.elementIds,
        travelerIds ?? current.travelerIds,
        id
      );
    }

    const dbUpdates: Record<string, unknown> = {};
    for (const [key, column] of SCALAR_FIELDS) {
      if (key in updates) dbUpdates[column] = fieldValue(key, (updates as Record<string, unknown>)[key]);
    }
    if (updates.advertisedIncludesTaxes !== undefined) dbUpdates.advertised_includes_taxes = updates.advertisedIncludesTaxes ? 1 : 0;
    if (updates.payAt !== undefined) dbUpdates.pay_at = updates.payAt;

    const db = await this.db;
    await withTransaction(db, async () => {
      const loyaltyProgramId = await this.resolveLoyalty(current.tripId, updates, current.loyaltyProgramId);
      if (loyaltyProgramId !== undefined) dbUpdates.loyalty_program_id = loyaltyProgramId;
      const categoryId = await this.resolveCategory(
        current.tripId, elementIds ?? current.elementIds, updates.categoryId, current.categoryId, null,
      );
      if (categoryId !== undefined) dbUpdates.category_id = categoryId;
      if (Object.keys(dbUpdates).length > 0) {
        const fields = Object.keys(dbUpdates).map(k => `${k} = ?`).join(', ');
        await db.run(`UPDATE bookings SET ${fields}, updated_at = datetime('now') WHERE id = ?`, [...Object.values(dbUpdates), id]);
      }
      if (elementIds) {
        await db.run(`DELETE FROM booking_links WHERE booking_id = ?`, [id]);
        for (const elementId of elementIds) {
          await db.run(`INSERT INTO booking_links (booking_id, element_id) VALUES (?, ?)`, [id, elementId]);
        }
      }
      if (travelerIds) {
        await db.run(`DELETE FROM booking_travelers WHERE booking_id = ?`, [id]);
        for (const participantId of travelerIds) {
          await db.run(`INSERT INTO booking_travelers (booking_id, participant_id) VALUES (?, ?)`, [id, participantId]);
        }
      }
      await this.writeCoupons(db, id, updates.coupons);
      if (updates.journeyPrices !== undefined) await this.writeJourneyPrices(db, id, updates.journeyPrices);
      else if (elementIds || travelerIds) await this.pruneJourneyPrices(db, id);
      await this.writeAddons(db, id, updates.addons);
      if (elementIds && current.status === 'booked') await this.clearDismissals(db, id);
    });
    return this.getBookingById(id) as Promise<Booking>;
  }

  async deleteBooking(id: string): Promise<void> {
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(`DELETE FROM transactions WHERE booking_id = ?`, [id]);
      await db.run(`DELETE FROM booking_coupons WHERE booking_id = ?`, [id]);
      await db.run(`DELETE FROM booking_addons WHERE booking_id = ?`, [id]);
      await db.run(`DELETE FROM booking_travelers WHERE booking_id = ?`, [id]);
      await db.run(`DELETE FROM booking_links WHERE booking_id = ?`, [id]);
      await db.run(`DELETE FROM booking_traveler_prices WHERE booking_id = ?`, [id]);
      await db.run(`DELETE FROM booking_journey_prices WHERE booking_id = ?`, [id]);
      await db.run(`UPDATE bookings SET replaces_booking_id = NULL WHERE replaces_booking_id = ?`, [id]);
      await db.run(`DELETE FROM bookings WHERE id = ?`, [id]);
    });
  }

  async linkElement(bookingId: string, elementId: string): Promise<void> {
    const booking = await this.getBookingById(bookingId);
    if (booking) {
      await this.assertNoTravelerConflicts(booking.tripId, [elementId], booking.travelerIds, bookingId);
    }
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(
        `INSERT OR IGNORE INTO booking_links (booking_id, element_id) VALUES (?, ?)`,
        [bookingId, elementId]
      );
      if (booking?.status === 'booked') await this.clearDismissals(db, bookingId);
    });
  }

  async unlinkElement(bookingId: string, elementId: string): Promise<void> {
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(`DELETE FROM booking_links WHERE booking_id = ? AND element_id = ?`, [bookingId, elementId]);
      await this.pruneJourneyPrices(db, bookingId);
    });
  }

  async addTraveler(bookingId: string, participantId: string): Promise<void> {
    const booking = await this.getBookingById(bookingId);
    if (booking) {
      await this.assertNoTravelerConflicts(booking.tripId, booking.elementIds, [participantId], bookingId);
    }
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(
        `INSERT OR IGNORE INTO booking_travelers (booking_id, participant_id) VALUES (?, ?)`,
        [bookingId, participantId]
      );
      await this.pruneJourneyPrices(db, bookingId);
    });
  }

  async removeTraveler(bookingId: string, participantId: string): Promise<void> {
    const db = await this.db;
    await withTransaction(db, async () => {
      await db.run(`DELETE FROM booking_travelers WHERE booking_id = ? AND participant_id = ?`, [bookingId, participantId]);
      await this.pruneJourneyPrices(db, bookingId);
    });
  }

  private async hydrate(row: any): Promise<Booking> {
    const db = await this.db;
    const elementRows = await db.all(
      `SELECT bl.element_id as elementId FROM booking_links bl
       JOIN trip_elements e ON e.id = bl.element_id
       WHERE bl.booking_id = ? AND e.deleted_at IS NULL`,
      [row.id]
    );
    const travelerRows = await db.all(`SELECT participant_id as participantId FROM booking_travelers WHERE booking_id = ? ORDER BY rowid`, [row.id]);
    const totals = await db.get(
      `SELECT COALESCE(SUM(amount_cash), 0) AS netCash, COALESCE(SUM(amount_points), 0) AS netPoints,
              COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount_cash ELSE 0 END), 0) AS refundedCash,
              COALESCE(SUM(CASE WHEN kind = 'refund' THEN -amount_points ELSE 0 END), 0) AS refundedPoints
         FROM transactions WHERE booking_id = ?`,
      [row.id]
    );
    const elementIds = elementRows.map((r: any) => r.elementId as string);
    const journeyPrices = (await readJourneyPrices(db, row.id)).filter(j => elementIds.includes(j.elementId));
    const couponRows = await db.all('SELECT * FROM booking_coupons WHERE booking_id = ? ORDER BY position', [row.id]);

    return {
      ...row,
      advertisedIncludesTaxes: Boolean(row.advertisedIncludesTaxes),
      payAt: row.payAt === 'checkin' ? 'checkin' : 'booking',
      rateNotes: row.rateNotes ?? null,
      status: row.status ?? 'booked',
      replacesBookingId: row.replacesBookingId ?? null,
      cancelledAt: row.cancelledAt ?? null,
      coupons: couponRows.map((c: any) => ({
        id: c.id, code: c.code, savingsCash: c.savings_cash ?? null, savingsPoints: c.savings_points ?? null, notes: c.notes ?? null,
      })),
      elementIds,
      travelerIds: travelerRows.map((r: any) => r.participantId),
      actualTotalCash: round2(totals?.netCash ?? 0),
      actualTotalPoints: totals?.netPoints ?? 0,
      refundedCash: round2(totals?.refundedCash ?? 0),
      refundedPoints: totals?.refundedPoints ?? 0,
      journeyPrices,
      addons: await readAddons(db, row.id),
    };
  }
}

export const BOOKING_INPUT_KEYS = [
  'confirmationNumber', 'advertisedPriceCash', 'advertisedPricePoints', 'loyaltyProgramId', 'loyaltyProgramName', 'categoryId', 'notes',
  'bookingSite', 'siteItineraryNumber', 'advertisedIncludesTaxes', 'payAt',
  'advertisedRateCash', 'advertisedRatePoints', 'dueAtBookingCash', 'dueAtBookingPoints',
  'dueLaterCash', 'dueLaterNotes', 'refundability', 'cancelBy', 'cancellationPolicy', 'rateNotes', 'coupons',
] as const;

// Copies only the booking fields present in `body` (so PATCH stays partial).
export function pickBookingInput(body: any): UpdateBookingInput {
  const out: Record<string, unknown> = {};
  for (const key of BOOKING_INPUT_KEYS) {
    if (body && Object.prototype.hasOwnProperty.call(body, key)) out[key] = body[key];
  }
  if ('advertisedIncludesTaxes' in out) out.advertisedIncludesTaxes = Boolean(out.advertisedIncludesTaxes);
  return out as UpdateBookingInput;
}
