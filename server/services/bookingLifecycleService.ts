import { getDb } from '../db';
import { withTransaction } from '../utils/transaction';
import { Booking, BookingRepository, CreateBookingInput, UpdateBookingInput } from '../repositories/bookingRepository';
import { TransactionRepository } from '../repositories/transactionRepository';
import { TripElementRepository } from '../repositories/tripElementRepository';
import { BookingService } from './bookingService';
import { CancelInput } from '../utils/cancelInput';
import { FirstTransaction } from '../utils/firstTransaction';
import { isSingleBookingType } from './singleBookingElementService';

export class BookingStateError extends Error {
  constructor(message: string, public status: 400 | 404 | 409 = 400) {
    super(message);
    this.name = 'BookingStateError';
  }
}

// Fields for the replacement booking; flights and travelers default to the old booking's.
export type RebookBookingInput = Omit<CreateBookingInput, 'elementIds' | 'travelerIds' | 'status' | 'replacesBookingId'> & {
  travelerIds?: string[];
};

// Status changes on bookings. Each operation runs in one DB transaction.
export class BookingLifecycleService {
  private bookings = new BookingRepository();
  private transactions = new TransactionRepository();
  private elements = new TripElementRepository();
  private bookingService = new BookingService();

  private async load(id: string): Promise<Booking> {
    const booking = await this.bookings.getBookingById(id);
    if (!booking) throw new BookingStateError('Booking not found', 404);
    return booking;
  }

  private async cancelInTx(booking: Booking, input: CancelInput): Promise<void> {
    if (booking.status !== 'booked') throw new BookingStateError('Only booked bookings can be cancelled');
    if (input.refund) {
      if (input.refund.amountCash > booking.actualTotalCash + 0.005 || input.refund.amountPoints > booking.actualTotalPoints) {
        throw new BookingStateError('Refund is more than was paid');
      }
      const { paymentMethodName, ...refund } = input.refund;
      await this.transactions.addTransaction(booking.id, {
        kind: 'refund', ...refund, ...(paymentMethodName ? { paymentMethodId: undefined, paymentMethodName } : {}),
      });
    }
    await this.bookings.setStatus(booking.id, 'cancelled', input.cancelledAt);
  }

  async cancel(id: string, input: CancelInput): Promise<Booking> {
    const db = await getDb();
    await withTransaction(db, async () => this.cancelInTx(await this.load(id), input));
    return this.load(id);
  }

  async uncancel(id: string): Promise<Booking> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const booking = await this.load(id);
      if (booking.status !== 'cancelled') throw new BookingStateError('Only cancelled bookings can be restored');
      if (await this.bookings.findReplacementId(id)) {
        throw new BookingStateError('This booking was rebooked, so it cannot be restored', 409);
      }
      for (const elementId of booking.elementIds) {
        const element = await this.elements.getElementById(elementId);
        const type = element?.elementType;
        if ((isSingleBookingType(type) || type === 'activity') && (await this.bookings.getBookingIdForElement(elementId))) {
          const noun = type === 'hotel' ? 'stay' : type === 'car_rental' ? 'car rental' : 'activity';
          throw new BookingStateError(`This ${noun} already has a booking`, 409);
        }
      }
      await this.bookings.assertNoTravelerConflicts(booking.tripId, booking.elementIds, booking.travelerIds, id);
      await this.bookings.setStatus(id, 'booked', null);
    });
    return this.load(id);
  }

  async rebook(id: string, cancel: CancelInput, input: RebookBookingInput, first: FirstTransaction | null): Promise<Booking> {
    const db = await getDb();
    const newId = await withTransaction(db, async () => {
      if (await this.bookings.findReplacementId(id)) throw new BookingStateError('This booking was already rebooked', 409);
      const old = await this.load(id);
      await this.cancelInTx(old, cancel);
      const created = await this.bookingService.createBooking(old.tripId, {
        ...input,
        elementIds: old.elementIds,
        travelerIds: input.travelerIds ?? old.travelerIds,
        status: 'booked',
        replacesBookingId: id,
      }, first, old.loyaltyProgramId);
      return created.id;
    });
    return this.load(newId);
  }

  async markBooked(id: string, updates: UpdateBookingInput, first: FirstTransaction | null): Promise<Booking> {
    const db = await getDb();
    await withTransaction(db, async () => {
      const booking = await this.load(id);
      if (booking.status !== 'planned') throw new BookingStateError('Only planned bookings can be marked as booked');
      if (Object.keys(updates).length > 0) await this.bookings.updateBooking(id, updates);
      await this.bookings.setStatus(id, 'booked', null);
      if (first) {
        await this.transactions.addTransaction(id, {
          amountCash: first.amountCash, amountPoints: first.amountPoints,
          transactionDate: first.transactionDate, paymentMethodId: first.paymentMethodId,
          ...(first.paymentMethodName ? { paymentMethodId: undefined, paymentMethodName: first.paymentMethodName } : {}),
        });
      }
    });
    return this.load(id);
  }
}
