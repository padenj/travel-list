import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { TripElement, TripElementRepository } from '../repositories/tripElementRepository';
import { Booking, BookingRepository, CreateBookingInput, UpdateBookingInput } from '../repositories/bookingRepository';
import { LodgingRoomRepository } from '../repositories/lodgingRoomRepository';
import { BookingService } from './bookingService';
import { FirstTransaction } from '../utils/firstTransaction';

export interface StayInput {
  name?: string;
  notes?: string | null;
  typeSpecificData?: Record<string, unknown>;
  booking?: UpdateBookingInput & { status?: 'planned' | 'booked' };
  firstTransaction?: FirstTransaction | null;
}

// Booking fields a duplicated stay keeps. Confirmation/itinerary numbers, booking notes, coupons and payments are not copied.
const DUPLICATED_BOOKING_FIELDS = [
  'advertisedPriceCash', 'advertisedPricePoints', 'loyaltyProgram', 'bookingSite', 'advertisedIncludesTaxes', 'payAt',
  'advertisedRateCash', 'advertisedRatePoints', 'dueAtBookingCash', 'dueAtBookingPoints', 'dueLaterCash', 'dueLaterNotes',
  'refundability', 'cancelBy', 'cancellationPolicy', 'rateNotes',
] as const;

function duplicatedBookingFields(booking: Booking | null): Partial<CreateBookingInput> {
  const out: Record<string, unknown> = {};
  if (booking) for (const key of DUPLICATED_BOOKING_FIELDS) out[key] = (booking as unknown as Record<string, unknown>)[key];
  return out as Partial<CreateBookingInput>;
}

// A stay (hotel element) always owns exactly one booking; both are written in one transaction.
export class StayService {
  private elements = new TripElementRepository();
  private bookings = new BookingRepository();
  private bookingService = new BookingService();
  private rooms = new LodgingRoomRepository();

  async createStay(tripId: string, input: StayInput): Promise<TripElement> {
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType: 'hotel', name: input.name, notes: input.notes ?? undefined, typeSpecificData: input.typeSpecificData,
      } as any);
      await this.bookingService.createBooking(
        tripId, { ...(input.booking ?? {}), elementIds: [element.id], travelerIds: [] } as any, input.firstTransaction ?? null,
      );
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }

  async updateStay(tripId: string, elementId: string, input: StayInput): Promise<TripElement> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const { booking, firstTransaction: _ignored, ...elementUpdates } = input;
      if (Object.keys(elementUpdates).length > 0) {
        await this.elements.updateElement(elementId, elementUpdates as any);
      }
      if (booking !== undefined) {
        const bookingId = await this.bookings.getBookingIdForElement(elementId);
        if (bookingId) await this.bookings.updateBooking(bookingId, booking);
        else await this.bookings.createBooking(tripId, { ...booking, elementIds: [elementId], travelerIds: [] } as any);
      }
    });
    return (await this.elements.getElementById(elementId))!;
  }

  // Copies a stay as a new planned alternative with the same name, hotel details, rooms and prices.
  async duplicateStay(tripId: string, elementId: string): Promise<TripElement> {
    const source = await this.elements.getElementById(elementId);
    if (!source || source.elementType !== 'hotel') throw new Error('Stay not found');
    const h = (source as any).hotelDetails ?? {};
    const booking = source.bookingId ? await this.bookings.getBookingById(source.bookingId) : null;
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType: 'hotel', name: source.name, notes: source.notes ?? undefined,
        typeSpecificData: {
          address: h.address, phone: h.phone, website: h.website,
          checkInDate: h.checkInDate, checkInTime: h.checkInTime, checkOutDate: h.checkOutDate, checkOutTime: h.checkOutTime,
          destinationId: h.destinationId, amenities: h.amenities, otherAmenities: h.otherAmenities,
        },
      });
      for (const room of source.rooms ?? []) {
        await this.rooms.createRoom(element.id, {
          roomType: room.roomType, beds: room.beds, description: room.description,
          amenities: room.amenities, otherAmenities: room.otherAmenities, travelerIds: room.travelerIds,
        });
      }
      await this.bookings.createBooking(tripId, {
        ...duplicatedBookingFields(booking), elementIds: [element.id], travelerIds: [], status: 'planned',
      });
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }
}
