// server/services/activityService.ts
import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { TripElement, TripElementRepository } from '../repositories/tripElementRepository';
import { BookingRepository, UpdateBookingInput } from '../repositories/bookingRepository';
import { BookingService } from './bookingService';
import { FirstTransaction } from '../utils/firstTransaction';
import { JourneyPriceInput } from '../utils/journeyPrices';

// Per-person prices sent before the activity exists use this id; it is replaced with the activity's id.
export const ACTIVITY_SELF = '__self__';

export interface ActivityInput {
  name?: string;
  notes?: string | null;
  typeSpecificData?: Record<string, unknown>;
  booking?: UpdateBookingInput & { status?: 'planned' | 'booked' };
  firstTransaction?: FirstTransaction | null;
}

function withElementId<T extends { journeyPrices?: JourneyPriceInput[] }>(booking: T, elementId: string): T {
  if (!booking.journeyPrices) return booking;
  return {
    ...booking,
    journeyPrices: booking.journeyPrices.map(j => (j.elementId === ACTIVITY_SELF ? { ...j, elementId } : j)),
  };
}

// An activity owns at most one active booking; both are written in one transaction (like SingleBookingElementService, but travelers and per-person prices are allowed).
export class ActivityService {
  private elements = new TripElementRepository();
  private bookings = new BookingRepository();
  private bookingService = new BookingService();

  async createActivity(tripId: string, input: ActivityInput): Promise<TripElement> {
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType: 'activity', name: input.name, notes: input.notes ?? undefined, typeSpecificData: input.typeSpecificData,
      } as any);
      const booking = withElementId(input.booking ?? {}, element.id);
      await this.bookingService.createBooking(
        tripId, { ...booking, elementIds: [element.id], travelerIds: booking.travelerIds ?? [] } as any, input.firstTransaction ?? null,
      );
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }

  async updateActivity(tripId: string, elementId: string, input: ActivityInput): Promise<TripElement> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const { booking, firstTransaction: _ignored, ...elementUpdates } = input;
      if (Object.keys(elementUpdates).length > 0) {
        await this.elements.updateElement(elementId, elementUpdates as any);
      }
      if (booking !== undefined) {
        const updates = withElementId(booking, elementId);
        const bookingId = await this.bookings.getBookingIdForElement(elementId);
        if (bookingId) await this.bookings.updateBooking(bookingId, updates);
        else await this.bookings.createBooking(tripId, { ...updates, elementIds: [elementId], travelerIds: updates.travelerIds ?? [] } as any);
      }
    });
    return (await this.elements.getElementById(elementId))!;
  }
}
