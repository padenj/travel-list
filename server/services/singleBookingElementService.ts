import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { TripElement, TripElementRepository } from '../repositories/tripElementRepository';
import { Booking, BookingRepository, CreateBookingInput, UpdateBookingInput } from '../repositories/bookingRepository';
import { LodgingRoomRepository } from '../repositories/lodgingRoomRepository';
import { BookingService } from './bookingService';
import { FirstTransaction } from '../utils/firstTransaction';

// Element types that always own exactly one booking: stays and car rentals.
export type SingleBookingType = 'hotel' | 'car_rental';

export function isSingleBookingType(type: unknown): type is SingleBookingType {
  return type === 'hotel' || type === 'car_rental';
}

export interface SingleBookingInput {
  name?: string;
  notes?: string | null;
  typeSpecificData?: Record<string, unknown>;
  booking?: UpdateBookingInput & { status?: 'planned' | 'booked' };
  firstTransaction?: FirstTransaction | null;
}

// Booking fields a duplicated element keeps. Confirmation/itinerary numbers, booking notes, coupons and payments are not copied.
const DUPLICATED_BOOKING_FIELDS = [
  'advertisedPriceCash', 'advertisedPricePoints', 'loyaltyProgramId', 'bookingSite', 'advertisedIncludesTaxes', 'payAt',
  'advertisedRateCash', 'advertisedRatePoints', 'dueAtBookingCash', 'dueAtBookingPoints', 'dueLaterCash', 'dueLaterNotes',
  'refundability', 'cancelBy', 'cancellationPolicy', 'rateNotes',
] as const;

// Car fields a duplicated car rental does not keep: the car actually received belongs to the original rental.
const NOT_DUPLICATED_CAR_FIELDS = new Set(['actualMakeModel', 'actualColor', 'actualPlate', 'destinationName']);

function duplicatedBookingFields(booking: Booking | null): Partial<CreateBookingInput> {
  const out: Record<string, unknown> = {};
  if (booking) for (const key of DUPLICATED_BOOKING_FIELDS) out[key] = (booking as unknown as Record<string, unknown>)[key];
  return out as Partial<CreateBookingInput>;
}

function duplicatedDetails(source: TripElement): Record<string, unknown> {
  if (source.elementType === 'car_rental') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source.carRentalDetails ?? {})) {
      if (!NOT_DUPLICATED_CAR_FIELDS.has(key)) out[key] = value;
    }
    return out;
  }
  const h = (source as any).hotelDetails ?? {};
  return {
    address: h.address, phone: h.phone, website: h.website,
    checkInDate: h.checkInDate, checkInTime: h.checkInTime, checkOutDate: h.checkOutDate, checkOutTime: h.checkOutTime,
    destinationId: h.destinationId, amenities: h.amenities, otherAmenities: h.otherAmenities,
  };
}

// A stay or car rental and its single booking are always written in one transaction.
export class SingleBookingElementService {
  private elements = new TripElementRepository();
  private bookings = new BookingRepository();
  private bookingService = new BookingService();
  private rooms = new LodgingRoomRepository();

  async create(tripId: string, elementType: SingleBookingType, input: SingleBookingInput): Promise<TripElement> {
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType, name: input.name, notes: input.notes ?? undefined, typeSpecificData: input.typeSpecificData,
      } as any);
      await this.bookingService.createBooking(
        tripId, { ...(input.booking ?? {}), elementIds: [element.id], travelerIds: [] } as any, input.firstTransaction ?? null,
      );
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }

  async update(tripId: string, elementId: string, input: SingleBookingInput): Promise<TripElement> {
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

  // Copies a stay or car rental as a new planned alternative with the same name, details, rooms and prices.
  async duplicate(tripId: string, elementId: string): Promise<TripElement> {
    const source = await this.elements.getElementById(elementId);
    if (!source || !isSingleBookingType(source.elementType)) throw new Error('Element not found');
    const booking = source.bookingId ? await this.bookings.getBookingById(source.bookingId) : null;
    const db = await getDb();
    const id = await withTransaction(db, async () => {
      const element = await this.elements.createElement(tripId, {
        elementType: source.elementType, name: source.name, notes: source.notes ?? undefined,
        typeSpecificData: duplicatedDetails(source),
      });
      for (const room of source.rooms ?? []) {
        await this.rooms.createRoom(element.id, {
          roomType: room.roomType, beds: room.beds, description: room.description,
          amenities: room.amenities, otherAmenities: room.otherAmenities, travelerIds: room.travelerIds,
        });
      }
      await this.bookings.createBooking(tripId, {
        ...duplicatedBookingFields(booking), elementIds: [element.id], travelerIds: [], status: 'planned',
      }, booking?.loyaltyProgramId ?? null);
      return element.id;
    });
    return (await this.elements.getElementById(id))!;
  }
}
