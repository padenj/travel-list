import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { closeDb } from '../db';
import { seedFamilyTrip } from '../test-utils/destinationFixtures';
import { BookingRepository, BookingConflictError } from '../repositories/bookingRepository';
import { BookingTransactionRepository } from '../repositories/bookingTransactionRepository';
import { TripElementRepository } from '../repositories/tripElementRepository';
import { TripParticipantRepository } from '../repositories/tripParticipantRepository';
import { BookingLifecycleService, BookingStateError } from './bookingLifecycleService';

describe('BookingLifecycleService', () => {
  let service: BookingLifecycleService;
  let bookings: BookingRepository;
  let txns: BookingTransactionRepository;
  let elements: TripElementRepository;
  let tripId: string;
  let out: string;
  let back: string;
  let dad: string;
  let mom: string;

  beforeEach(async () => {
    // Repositories cache the DB handle at construction, so build them per test.
    service = new BookingLifecycleService();
    bookings = new BookingRepository();
    txns = new BookingTransactionRepository();
    elements = new TripElementRepository();
    ({ tripId } = await seedFamilyTrip());
    out = (await elements.createElement(tripId, { elementType: 'flight', name: 'Out' })).id;
    back = (await elements.createElement(tripId, { elementType: 'flight', name: 'Back' })).id;
    const participants = new TripParticipantRepository();
    dad = (await participants.createParticipant(tripId, { displayName: 'Dad' })).id;
    mom = (await participants.createParticipant(tripId, { displayName: 'Mom' })).id;
  });
  afterEach(async () => { await closeDb(); });

  const paidFlight = async () => {
    const b = await bookings.createBooking(tripId, {
      confirmationNumber: 'OLD1', elementIds: [out, back], travelerIds: [dad, mom],
      journeyPrices: [{ elementId: out, priceCash: 120 }, { elementId: back, priceCash: 120 }],
    });
    await txns.addTransaction(b.id, { amountCash: 480, transactionDate: '2027-01-01' });
    return b;
  };
  const stay = async (status: 'planned' | 'booked' = 'booked') => {
    const el = await elements.createElement(tripId, {
      elementType: 'hotel', name: 'Casa', typeSpecificData: { checkInDate: '2027-03-01', checkOutDate: '2027-03-03' },
    });
    const b = await bookings.createBooking(tripId, { elementIds: [el.id], travelerIds: [], status, dueAtBookingCash: 300 });
    return { elementId: el.id, booking: b };
  };

  describe('cancel', () => {
    it('cancels and records the refund', async () => {
      const b = await paidFlight();
      const cancelled = await service.cancel(b.id, {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 460, amountPoints: 0, transactionDate: '2027-01-06', paymentMethodId: null, notes: 'Fee $20' },
      });
      expect(cancelled).toMatchObject({ status: 'cancelled', cancelledAt: '2027-01-05', actualTotalCash: 20, refundedCash: 460 });
      const list = await txns.getTransactionsForBooking(b.id);
      expect(list.find(t => t.kind === 'refund')).toMatchObject({ amountCash: 460, transactionDate: '2027-01-06', notes: 'Fee $20' });
    });

    it('cancels without a refund', async () => {
      const b = await paidFlight();
      expect(await service.cancel(b.id, { cancelledAt: '2027-01-05', refund: null })).toMatchObject({ status: 'cancelled', actualTotalCash: 480 });
    });

    it('rejects non-booked bookings and refunds above net paid, leaving the booking unchanged', async () => {
      const { booking: planned } = await stay('planned');
      await expect(service.cancel(planned.id, { cancelledAt: '2027-01-05', refund: null }))
        .rejects.toMatchObject({ message: 'Only booked bookings can be cancelled', status: 400 });
      const b = await paidFlight();
      await expect(service.cancel(b.id, {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 480.01, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: null },
      })).rejects.toBeInstanceOf(BookingStateError);
      expect((await bookings.getBookingById(b.id))!.status).toBe('booked');
      await expect(service.cancel('nope', { cancelledAt: '2027-01-05', refund: null })).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('uncancel', () => {
    it('restores a cancelled booking and keeps the refund', async () => {
      const b = await paidFlight();
      await service.cancel(b.id, {
        cancelledAt: '2027-01-05',
        refund: { amountCash: 100, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: null },
      });
      expect(await service.uncancel(b.id)).toMatchObject({ status: 'booked', cancelledAt: null, refundedCash: 100 });
    });

    it('rejects bookings that are not cancelled', async () => {
      const b = await paidFlight();
      await expect(service.uncancel(b.id)).rejects.toMatchObject({ message: 'Only cancelled bookings can be restored', status: 400 });
    });

    it('409 when the booking was rebooked', async () => {
      const b = await paidFlight();
      await service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, { journeyPrices: [] }, null);
      await expect(service.uncancel(b.id)).rejects.toMatchObject({ status: 409 });
    });

    it('409 when the stay already has another booking', async () => {
      const { elementId, booking } = await stay();
      await service.cancel(booking.id, { cancelledAt: '2027-01-05', refund: null });
      await bookings.createBooking(tripId, { elementIds: [elementId], travelerIds: [] });
      await expect(service.uncancel(booking.id)).rejects.toMatchObject({ message: 'This stay already has a booking', status: 409 });
    });

    it('rejects when a traveler is now on another booking for the flight', async () => {
      const b = await paidFlight();
      await service.cancel(b.id, { cancelledAt: '2027-01-05', refund: null });
      await bookings.createBooking(tripId, { elementIds: [out], travelerIds: [mom] });
      await expect(service.uncancel(b.id)).rejects.toBeInstanceOf(BookingConflictError);
    });
  });

  describe('rebook', () => {
    it('cancels the old booking and creates a linked replacement', async () => {
      const b = await paidFlight();
      const next = await service.rebook(
        b.id,
        { cancelledAt: '2027-01-05', refund: { amountCash: 480, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: null } },
        { confirmationNumber: 'NEW1', journeyPrices: [{ elementId: out, priceCash: 100 }, { elementId: back, priceCash: 110 }] },
        { transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 420, amountPoints: 0 },
      );
      expect(next).toMatchObject({
        status: 'booked', replacesBookingId: b.id, confirmationNumber: 'NEW1',
        dueAtBookingCash: 420, actualTotalCash: 420,
      });
      expect([...next.travelerIds].sort()).toEqual([dad, mom].sort());
      expect([...next.elementIds].sort()).toEqual([out, back].sort());
      expect((await bookings.getBookingById(b.id))!).toMatchObject({ status: 'cancelled', actualTotalCash: 0 });
    });

    it('can rebook with fewer travelers', async () => {
      const b = await paidFlight();
      const next = await service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, { travelerIds: [dad] }, null);
      expect(next.travelerIds).toEqual([dad]);
    });

    it('rebooks a stay on the same element without travelers', async () => {
      const { elementId, booking } = await stay();
      const next = await service.rebook(booking.id, { cancelledAt: '2027-01-05', refund: null }, { dueAtBookingCash: 250 }, null);
      expect(next).toMatchObject({ elementIds: [elementId], travelerIds: [], dueAtBookingCash: 250 });
      expect((await elements.getElementById(elementId))!.bookingId).toBe(next.id);
    });

    it('rolls everything back when creating the new booking fails', async () => {
      const b = await paidFlight();
      await expect(service.rebook(
        b.id,
        { cancelledAt: '2027-01-05', refund: { amountCash: 100, amountPoints: 0, transactionDate: '2027-01-05', paymentMethodId: null, notes: null } },
        {},
        { transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 0, amountPoints: 0 },
      )).rejects.toThrow();
      expect(await bookings.getBookingById(b.id)).toMatchObject({ status: 'booked', actualTotalCash: 480 });
      expect((await txns.getTransactionsForBooking(b.id)).some(t => t.kind === 'refund')).toBe(false);
      expect((await bookings.getBookingsForTrip(tripId))).toHaveLength(1);
    });

    it('409 when already rebooked', async () => {
      const b = await paidFlight();
      await service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, {}, null);
      await expect(service.rebook(b.id, { cancelledAt: '2027-01-05', refund: null }, {}, null))
        .rejects.toMatchObject({ message: 'This booking was already rebooked', status: 409 });
    });
  });

  describe('markBooked', () => {
    it('books a planned booking, applies fields, records payment and clears dismissed', async () => {
      const { elementId, booking } = await stay('planned');
      await elements.setDismissedAt(elementId, '2027-01-01');
      const booked = await service.markBooked(booking.id, { confirmationNumber: 'H1', dueAtBookingCash: 280 },
        { transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 280, amountPoints: 0 });
      expect(booked).toMatchObject({ status: 'booked', confirmationNumber: 'H1', dueAtBookingCash: 280, actualTotalCash: 280 });
      expect((await elements.getElementById(elementId))!.dismissedAt).toBeNull();
    });

    it('rejects bookings that are not planned', async () => {
      const b = await paidFlight();
      await expect(service.markBooked(b.id, {}, null))
        .rejects.toMatchObject({ message: 'Only planned bookings can be marked as booked', status: 400 });
    });
  });
});
