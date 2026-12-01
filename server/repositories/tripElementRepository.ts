import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { flightTitle } from '../utils/flightTitle';
import type { PropertyAmenity } from './bookingRepository';
import { listRoomsForElement, type LodgingRoom } from './lodgingRoomRepository';

export interface TripElement {
  id: string;
  tripId: string;
  elementType: 'flight' | 'hotel' | 'car_rental' | 'activity';
  name: string;
  bookingReference?: string;
  bookingUrl?: string;
  priceCash?: number;
  pricePoints?: number;
  loyaltyProgram?: string;
  totalCash?: number;
  totalPoints?: number;
  notes?: string;
  sortPosition: number;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  dismissedAt?: string | null;
  rooms?: LodgingRoom[];
  bookingId?: string | null;
  activityDetails?: ActivityDetails | null;
}

function parseAmenities(v: string | null | undefined): any[] {
  if (!v) return [];
  try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; }
}

// The element's active booking, else its last cancelled one (an archived stay or activity).
async function bookingIdForElement(db: any, elementId: string): Promise<string | null> {
  const link = await db.get(
    `SELECT bl.booking_id AS bookingId FROM booking_links bl JOIN bookings b ON b.id = bl.booking_id
      WHERE bl.element_id = ?
      ORDER BY (b.status = 'cancelled'),
               CASE WHEN b.status = 'cancelled' THEN b.created_at END DESC,
               CASE WHEN b.status = 'cancelled' THEN b.rowid END DESC,
               b.created_at, b.id LIMIT 1`, [elementId]);
  return link?.bookingId ?? null;
}

export interface FlightLegInput {
  id?: string;
  departureAirport: string;
  departureDatetime: string;
  arrivalAirport: string;
  arrivalDatetime: string;
  airline?: string;
  flightNumber?: string;
  checkPriceUrl?: string;
}

function toEpochMinutes(value: string): number {
  const normalized = /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`;
  return Date.parse(normalized) / 60000;
}

export interface FlightLeg {
  id: string;
  elementId: string;
  legOrder: number;
  departureAirport: string;
  departureDatetime: string;
  arrivalAirport: string;
  arrivalDatetime: string;
  airline?: string;
  flightNumber?: string;
  seatNumbers?: string;
  priceCash?: number;
  pricePoints?: number;
  loyaltyProgram?: string;
  confirmationNumber?: string;
  checkPriceUrl?: string;
  layoverMinutesAfter?: number;
  createdAt: string;
  updatedAt: string;
}

export interface HotelDetails {
  address: string | null;
  phone: string | null;
  website: string | null;
  checkInDate: string | null;
  checkInTime: string | null;
  checkOutDate: string | null;
  checkOutTime: string | null;
  destinationId: string | null;
  destinationName: string | null;
  amenities: PropertyAmenity[];
  otherAmenities: string | null;
}

export interface CarRentalDetails {
  elementId: string;
  rentalCompany?: string;
  carSize?: string;
  pickupLocation?: string;
  pickupDatetime?: string;
  returnLocation?: string;
  returnDatetime?: string;
  prepaidPrice?: number;
  atCounterPrice?: number;
  createdAt: string;
  updatedAt: string;
}

export type ActivityKind = 'ticket' | 'reservation' | 'tour';

export interface ActivityDetails {
  kind: ActivityKind;
  locationName: string | null;
  address: string | null;
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  durationValue: number | null;
  durationUnit: 'hours' | 'days' | null;
  quantity: number | null;
  sourceType: string | null;
  website: string | null;
}

// API field → column. `venue_name`, `activity_date`, `activity_time` and `num_tickets` predate activities.
const ACTIVITY_COLUMNS: Record<keyof ActivityDetails, string> = {
  kind: 'kind', locationName: 'venue_name', address: 'address', startDate: 'activity_date', startTime: 'activity_time',
  endDate: 'end_date', endTime: 'end_time', durationValue: 'duration_value', durationUnit: 'duration_unit',
  quantity: 'num_tickets', sourceType: 'source_type', website: 'website',
};

function activityDetailsFrom(row: Record<string, unknown> | undefined): ActivityDetails {
  const out: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(ACTIVITY_COLUMNS)) out[key] = row?.[column] ?? null;
  out.kind = row?.kind ?? 'ticket';
  return out as unknown as ActivityDetails;
}

export class TripElementRepository {
  private db: any;

  constructor() {
    this.db = getDb();
  }

  async createElement(tripId: string, element: {
    elementType: 'flight' | 'hotel' | 'car_rental' | 'activity';
    name?: string;
    bookingReference?: string;
    bookingUrl?: string;
    priceCash?: number;
    pricePoints?: number;
    loyaltyProgram?: string;
    totalCash?: number;
    totalPoints?: number;
    notes?: string;
    sortPosition?: number;
    typeSpecificData?: any;
  }): Promise<TripElement> {
    const id = uuidv4();
    const db = await this.db;
    
    // Insert base element
    const sortPos = element.sortPosition !== undefined ? element.sortPosition : 0;
    await db.run(
      `INSERT INTO trip_elements (id, trip_id, element_type, name, booking_reference, booking_url, price_cash, price_points, loyalty_program, total_cash, total_points, notes, sort_position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [id, tripId, element.elementType, element.name?.trim() || (element.elementType === 'flight' ? 'Flight' : ''), element.bookingReference || null, element.bookingUrl || null,
       element.priceCash ?? null, element.pricePoints ?? null, element.loyaltyProgram || null,
       element.totalCash ?? null, element.totalPoints ?? null, element.notes || null, sortPos]
    );

    // Insert type-specific data
    if (element.elementType === 'flight' && element.typeSpecificData?.legs) {
      for (const [index, leg] of element.typeSpecificData.legs.entries()) {
        const fallbackDate = typeof leg.flightDate === 'string' && leg.flightDate
          ? `${leg.flightDate}T00:00:00Z`
          : null;
        const departureDatetime = leg.departureDatetime || fallbackDate || new Date().toISOString();
        const arrivalDatetime = leg.arrivalDatetime || departureDatetime;
        const departureAirport = leg.departureAirport || 'TBD';
        const arrivalAirport = leg.arrivalAirport || 'TBD';
        const legId = uuidv4();
        await db.run(
          `INSERT INTO flight_legs (id, element_id, leg_order, departure_airport, departure_datetime, arrival_airport, arrival_datetime, airline, flight_number, seat_numbers, price_cash, price_points, loyalty_program, confirmation_number, check_price_url, layover_minutes_after, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
          [legId, id, leg.legOrder ?? index + 1, departureAirport, departureDatetime, arrivalAirport, arrivalDatetime,
           leg.airline || null, leg.flightNumber || null, leg.seatNumbers || null, leg.priceCash ?? null,
           leg.pricePoints ?? null, leg.loyaltyProgram || null, leg.confirmationNumber || null,
           leg.checkPriceUrl || null, leg.layoverMinutesAfter ?? null]
        );
      }
      await this.recomputeLayovers(id, true);
      await this.refreshFlightTitle(id);
    } else if (element.elementType === 'hotel') {
      const h = (element.typeSpecificData ?? {}) as Partial<HotelDetails>;
      await db.run(
        `INSERT INTO hotel_element_details
           (element_id, address, phone, website, check_in_date, check_in_time, check_out_date, check_out_time, destination_id,
            amenities, other_amenities)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, h.address || null, h.phone || null, h.website || null, h.checkInDate || null, h.checkInTime || null,
         h.checkOutDate || null, h.checkOutTime || null, h.destinationId || null,
         JSON.stringify(Array.isArray(h.amenities) ? h.amenities : []), h.otherAmenities?.trim() || null]
      );
    } else if (element.elementType === 'car_rental' && element.typeSpecificData) {
      await db.run(
        `INSERT INTO car_rental_element_details (element_id, rental_company, car_size, pickup_location, pickup_datetime, dropoff_location, dropoff_datetime, prepaid_price, at_counter_price, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
        [id, element.typeSpecificData.rentalCompany || null, element.typeSpecificData.carSize || null,
         element.typeSpecificData.pickupLocation || null, element.typeSpecificData.pickupDatetime || null,
         element.typeSpecificData.returnLocation || null, element.typeSpecificData.returnDatetime || null,
         element.typeSpecificData.prepaidPrice || null, element.typeSpecificData.atCounterPrice || null]
      );
    } else if (element.elementType === 'activity') {
      await db.run('INSERT INTO activity_element_details (element_id) VALUES (?)', [id]);
      await this.updateActivityDetails(db, id, (element.typeSpecificData ?? {}) as Partial<ActivityDetails>);
    }

    return this.getElementById(id) as Promise<TripElement>;
  }

  async getElementById(elementId: string): Promise<TripElement | null> {
    const db = await this.db;
    const row = await db.get(
      `SELECT id, trip_id as tripId, element_type as elementType, name, booking_reference as bookingReference, booking_url as bookingUrl,
              price_cash as priceCash, price_points as pricePoints, loyalty_program as loyaltyProgram, total_cash as totalCash,
              total_points as totalPoints, notes, sort_position as sortPosition, created_at as createdAt, updated_at as updatedAt, deleted_at as deletedAt, dismissed_at as dismissedAt
       FROM trip_elements WHERE id = ? AND deleted_at IS NULL`,
      [elementId]
    );

    if (!row) return null;

    // Hydrate with type-specific data
    if (row.elementType === 'flight') {
      const legs = await db.all(
        `SELECT id, element_id as elementId, leg_order as legOrder, departure_airport as departureAirport, departure_datetime as departureDatetime,
                arrival_airport as arrivalAirport, arrival_datetime as arrivalDatetime, airline, flight_number as flightNumber,
                seat_numbers as seatNumbers, price_cash as priceCash, price_points as pricePoints, loyalty_program as loyaltyProgram,
                confirmation_number as confirmationNumber, check_price_url as checkPriceUrl, layover_minutes_after as layoverMinutesAfter,
                created_at as createdAt, updated_at as updatedAt
         FROM flight_legs WHERE element_id = ? ORDER BY leg_order ASC`,
        [elementId]
      );
      (row as any).legs = legs;
    } else if (row.elementType === 'hotel') {
      const h = await db.get(
        `SELECT h.*,
                CASE WHEN d.deleted_at IS NULL THEN d.id END AS live_destination_id,
                CASE WHEN d.deleted_at IS NULL THEN d.name END AS destination_name
           FROM hotel_element_details h
           LEFT JOIN trip_destinations d ON d.id = h.destination_id
          WHERE h.element_id = ?`,
        [elementId]
      );
      (row as any).hotelDetails = h ? {
        address: h.address ?? null, phone: h.phone ?? null, website: h.website ?? null,
        checkInDate: h.check_in_date ?? null, checkInTime: h.check_in_time ?? null,
        checkOutDate: h.check_out_date ?? null, checkOutTime: h.check_out_time ?? null,
        destinationId: h.live_destination_id ?? null, destinationName: h.destination_name ?? null,
        amenities: parseAmenities(h.amenities), otherAmenities: h.other_amenities ?? null,
      } : null;
      (row as any).rooms = await listRoomsForElement(db, elementId);
      (row as any).bookingId = await bookingIdForElement(db, elementId);
    } else if (row.elementType === 'car_rental') {
      const details = await db.get(
        `SELECT element_id as elementId, rental_company as rentalCompany, car_size as carSize,
                pickup_location as pickupLocation, pickup_datetime as pickupDatetime,
                dropoff_location as returnLocation, dropoff_datetime as returnDatetime,
                prepaid_price as prepaidPrice, at_counter_price as atCounterPrice,
                created_at as createdAt, updated_at as updatedAt
         FROM car_rental_element_details WHERE element_id = ?`,
        [elementId]
      );
      (row as any).carRentalDetails = details;
    } else if (row.elementType === 'activity') {
      const details = await db.get('SELECT * FROM activity_element_details WHERE element_id = ?', [elementId]);
      (row as any).activityDetails = activityDetailsFrom(details);
      (row as any).bookingId = await bookingIdForElement(db, elementId);
    }

    return row as TripElement;
  }

  async getElementsByTrip(tripId: string): Promise<TripElement[]> {
    const db = await this.db;
    const rows = await db.all(
      `SELECT id, trip_id as tripId, element_type as elementType, name, booking_reference as bookingReference, booking_url as bookingUrl,
              price_cash as priceCash, price_points as pricePoints, loyalty_program as loyaltyProgram, total_cash as totalCash,
              total_points as totalPoints, notes, sort_position as sortPosition, created_at as createdAt, updated_at as updatedAt, deleted_at as deletedAt, dismissed_at as dismissedAt
       FROM trip_elements WHERE trip_id = ? AND deleted_at IS NULL ORDER BY element_type ASC, sort_position ASC`,
      [tripId]
    );

    // Hydrate each element with type-specific data
    for (let i = 0; i < rows.length; i++) {
      const fullElement = await this.getElementById(rows[i].id);
      if (fullElement) {
        Object.assign(rows[i], fullElement);
      }
    }

    return rows as TripElement[];
  }

  async updateElement(
    elementId: string,
    updates: Partial<TripElement> & { typeSpecificData?: any }
  ): Promise<TripElement> {
    const db = await this.db;
    const dbUpdates: Record<string, any> = {};
    const fieldMap: Record<string, string> = {
      name: 'name',
      bookingReference: 'booking_reference',
      bookingUrl: 'booking_url',
      priceCash: 'price_cash',
      pricePoints: 'price_points',
      loyaltyProgram: 'loyalty_program',
      totalCash: 'total_cash',
      totalPoints: 'total_points',
      notes: 'notes',
      sortPosition: 'sort_position',
    };

    for (const [key, dbKey] of Object.entries(fieldMap)) {
      if (key in updates) {
        dbUpdates[dbKey] = (updates as any)[key] ?? null;
      }
    }

    if (Object.keys(dbUpdates).length > 0) {
      const fields = Object.keys(dbUpdates).map(k => `${k} = ?`).join(', ');
      const values = [...Object.values(dbUpdates), elementId];
      await db.run(
        `UPDATE trip_elements SET ${fields}, updated_at = datetime('now') WHERE id = ?`,
        values
      );
    }

    if (updates.typeSpecificData) {
      const existing = await db.get('SELECT element_type AS elementType FROM trip_elements WHERE id = ?', [elementId]);
      if (existing?.elementType === 'hotel') {
        await this.updateHotelDetails(db, elementId, updates.typeSpecificData);
      } else if (existing?.elementType === 'activity') {
        await this.updateActivityDetails(db, elementId, updates.typeSpecificData);
      }
    }

    return this.getElementById(elementId) as Promise<TripElement>;
  }

  // Writes only the fields present in `data`; blank strings become null. `kind` is never cleared.
  private async updateActivityDetails(db: any, elementId: string, data: Partial<ActivityDetails>): Promise<void> {
    await db.run('INSERT OR IGNORE INTO activity_element_details (element_id) VALUES (?)', [elementId]);
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, column] of Object.entries(ACTIVITY_COLUMNS)) {
      if (!Object.prototype.hasOwnProperty.call(data, key)) continue;
      const raw = (data as Record<string, unknown>)[key];
      const value = typeof raw === 'string' ? (raw.trim() || null) : (raw ?? null);
      if (key === 'kind' && value === null) continue;
      sets.push(`${column} = ?`);
      values.push(value);
    }
    if (sets.length === 0) return;
    await db.run(
      `UPDATE activity_element_details SET ${sets.join(', ')}, updated_at = datetime('now') WHERE element_id = ?`,
      [...values, elementId]);
  }

  private async updateHotelDetails(db: any, elementId: string, data: Partial<HotelDetails>): Promise<void> {
    const map: Record<string, string> = {
      address: 'address', phone: 'phone', website: 'website',
      checkInDate: 'check_in_date', checkInTime: 'check_in_time',
      checkOutDate: 'check_out_date', checkOutTime: 'check_out_time', destinationId: 'destination_id',
      amenities: 'amenities', otherAmenities: 'other_amenities',
    };
    await db.run('INSERT OR IGNORE INTO hotel_element_details (element_id) VALUES (?)', [elementId]);
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, col] of Object.entries(map)) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        sets.push(`${col} = ?`);
        const v = (data as any)[key];
        if (key === 'amenities') values.push(JSON.stringify(Array.isArray(v) ? v : []));
        else values.push(typeof v === 'string' && v.trim() === '' ? null : v ?? null);
      }
    }
    if (sets.length === 0) return;
    sets.push(`updated_at = datetime('now')`);
    await db.run(`UPDATE hotel_element_details SET ${sets.join(', ')} WHERE element_id = ?`, [...values, elementId]);
  }

  async deleteElement(elementId: string): Promise<void> {
    const db = await this.db;
    await db.run(
      `UPDATE trip_elements SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`,
      [elementId]
    );
  }

  async setDismissedAt(elementId: string, value: string | null): Promise<void> {
    const db = await this.db;
    await db.run(`UPDATE trip_elements SET dismissed_at = ?, updated_at = datetime('now') WHERE id = ?`, [value, elementId]);
  }

  async syncLegs(elementId: string, legs: FlightLegInput[]): Promise<FlightLeg[]> {
    const db = await this.db;
    const element = await this.getElementById(elementId);
    if (!element || element.elementType !== 'flight') {
      throw new Error('Flight element not found');
    }
    if (legs.length === 0) {
      throw new Error('A flight needs at least one leg');
    }

    const existingIds = new Set<string>(((element as any).legs ?? []).map((l: FlightLeg) => l.id));
    for (const leg of legs) {
      if (!leg || typeof leg !== 'object') {
        throw new Error('Each leg must be an object');
      }
      if (!leg.departureAirport?.trim() || !leg.arrivalAirport?.trim()) {
        throw new Error('Each leg needs departure and arrival airports');
      }
      if (!leg.departureDatetime || !leg.arrivalDatetime) {
        throw new Error('Each leg needs departure and arrival times');
      }
      if (!Number.isFinite(toEpochMinutes(leg.departureDatetime)) || !Number.isFinite(toEpochMinutes(leg.arrivalDatetime))) {
        throw new Error('Each leg needs valid departure and arrival times');
      }
      if (leg.id && !existingIds.has(leg.id)) {
        throw new Error('Leg does not belong to this element');
      }
    }

    for (let i = 1; i < legs.length; i++) {
      if (toEpochMinutes(legs[i].departureDatetime) < toEpochMinutes(legs[i - 1].arrivalDatetime)) {
        throw new Error(`Leg ${i + 1} departs before the previous leg arrives`);
      }
    }

    await withTransaction(db, async () => {
      const keepIds = new Set(legs.filter(l => l.id).map(l => l.id as string));
      for (const id of existingIds) {
        if (!keepIds.has(id)) {
          await db.run('DELETE FROM flight_legs WHERE id = ?', [id]);
        }
      }

      for (const [index, leg] of legs.entries()) {
        const values = [
          leg.departureAirport.trim().toUpperCase(),
          leg.departureDatetime,
          leg.arrivalAirport.trim().toUpperCase(),
          leg.arrivalDatetime,
          leg.airline?.trim() || null,
          leg.flightNumber?.trim() || null,
          leg.checkPriceUrl?.trim() || null,
        ];
        if (leg.id) {
          await db.run(
            `UPDATE flight_legs SET leg_order = ?, departure_airport = ?, departure_datetime = ?, arrival_airport = ?, arrival_datetime = ?,
                    airline = ?, flight_number = ?, check_price_url = ?, updated_at = datetime('now') WHERE id = ?`,
            [index + 1, ...values, leg.id]
          );
        } else {
          await db.run(
            `INSERT INTO flight_legs (id, element_id, leg_order, departure_airport, departure_datetime, arrival_airport, arrival_datetime,
                                      airline, flight_number, check_price_url, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
            [uuidv4(), elementId, index + 1, ...values]
          );
        }
      }

      await this.recomputeLayovers(elementId);
      await this.refreshFlightTitle(elementId);
    });
    return (((await this.getElementById(elementId)) as any)?.legs ?? []) as FlightLeg[];
  }

  // Keeps a flight's name in sync with its legs; leaves the name alone when the title can't be derived.
  private async refreshFlightTitle(elementId: string): Promise<void> {
    const db = await this.db;
    const legs = await db.all(
      `SELECT departure_airport as departureAirport, arrival_airport as arrivalAirport
       FROM flight_legs WHERE element_id = ? ORDER BY leg_order ASC`,
      [elementId]
    );
    const title = flightTitle(legs);
    if (title) {
      await db.run(`UPDATE trip_elements SET name = ? WHERE id = ?`, [title, elementId]);
    }
  }

  private async recomputeLayovers(elementId: string, onlyMissing = false): Promise<void> {
    const db = await this.db;
    const legs = await db.all(
      `SELECT id, departure_datetime as dep, arrival_datetime as arr, layover_minutes_after as layover
       FROM flight_legs WHERE element_id = ? ORDER BY leg_order ASC`,
      [elementId]
    );
    for (let i = 0; i < legs.length; i++) {
      if (onlyMissing && legs[i].layover !== null) continue;
      let minutes: number | null = null;
      if (i < legs.length - 1) {
        const diff = toEpochMinutes(legs[i + 1].dep) - toEpochMinutes(legs[i].arr);
        minutes = Number.isFinite(diff) && diff >= 0 ? Math.round(diff) : null;
      }
      await db.run('UPDATE flight_legs SET layover_minutes_after = ? WHERE id = ?', [minutes, legs[i].id]);
    }
  }

  async getLegOwnership(legId: string): Promise<{ elementId: string; tripId: string } | null> {
    const db = await this.db;
    const row = await db.get(
      `SELECT fl.element_id as elementId, te.trip_id as tripId
       FROM flight_legs fl
       JOIN trip_elements te ON te.id = fl.element_id
       WHERE fl.id = ?`,
      [legId]
    );

    return row ? { elementId: row.elementId, tripId: row.tripId } : null;
  }
}
