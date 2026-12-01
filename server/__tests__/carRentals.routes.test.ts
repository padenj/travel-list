import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { makeTripApp, type TripApp } from './helpers/tripApp';

describe('car rental routes', () => {
  let t: TripApp;
  beforeEach(async () => { vi.resetModules(); t = await makeTripApp(); });
  afterEach(async () => { await t.closeDb(); });

  describe('create and update', () => {
    it('creates a car with drivers, its booking and a first payment', async () => {
      const jen = await t.traveler('Jen');
      const card = await t.paymentMethod();
      const res = await t.car(
        { bookingSite: 'Expedia', siteItineraryNumber: '72', dueAtBookingCash: 100, dueLaterCash: 280 },
        { carClass: 'mystery', drivers: [{ participantId: jen, isPrimary: true }] },
        { firstTransaction: { transactionDate: '2026-12-01', paymentMethodId: card } },
      );
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        elementType: 'car_rental', name: 'Hertz',
        carRentalDetails: { carClass: 'mystery', pickupAirportCode: 'MCO', returnSameAsPickup: true, drivers: [{ participantId: jen, isPrimary: true }] },
      });
      expect(await t.stayBooking(res.body.id)).toMatchObject({
        id: res.body.bookingId, status: 'booked', bookingSite: 'Expedia', dueLaterCash: 280, actualTotalCash: 100, travelerIds: [],
      });
      const listed = (await t.get('/elements')).body.find((e: { id: string }) => e.id === res.body.id);
      expect(listed.carRentalDetails.carClass).toBe('mystery');
    });

    it('validates the car, its drivers and its destination', async () => {
      const expectError = async (res: request.Response, status: number, error: string) => {
        expect(res.status).toBe(status);
        expect(res.body.error).toBe(error);
      };
      await expectError(await t.car({}, {}, { name: '  ' }), 400, 'Rental company is required');
      await expectError(await t.car({}, { returnDate: '2026-12-31' }), 400, 'Return must be after pickup');
      await expectError(await t.car({}, { carClass: 'tank' }), 400, 'Unknown car class');
      await expectError(await t.car({}, { pickupLocationType: 'boat' }), 400, 'Unknown location type');
      await expectError(await t.car({}, { drivers: [{ participantId: 'a', isPrimary: true }, { participantId: 'b', isPrimary: true }] }), 400, 'Only one primary driver');
      await expectError(await t.car({}, { drivers: [{ participantId: 'nope' }] }), 404, 'Traveler not found');
      await expectError(await t.car({}, { destinationId: 'nope' }), 404, 'Destination not found');
    });

    it('updates against the stored dates and keeps the other fields', async () => {
      const id = (await t.car()).body.id;
      const early = await t.put(`/elements/${id}`, { typeSpecificData: { returnDate: '2026-12-30' } });
      expect(early.status).toBe(400);
      expect(early.body.error).toBe('Return must be after pickup');
      const ok = await t.put(`/elements/${id}`, {
        name: 'Avis', typeSpecificData: { exampleModel: 'Kia K5', actualPlate: 'XYZ 9' }, booking: { confirmationNumber: 'R-1' },
      });
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ name: 'Avis', carRentalDetails: { exampleModel: 'Kia K5', actualPlate: 'XYZ 9', pickupAirportCode: 'MCO' } });
      expect(await t.stayBooking(id)).toMatchObject({ confirmationNumber: 'R-1' });
      const foreign = await t.put(`/elements/${id}`, { typeSpecificData: { drivers: [{ participantId: 'nope' }] } });
      expect(foreign.status).toBe(404);
    });

    it('clears the car destination when the destination is deleted', async () => {
      const d1 = (await t.post('/destinations', { name: 'Orlando', memberIds: [t.seed.dad] })).body.id;
      await t.post('/destinations', { name: 'Tampa', memberIds: [t.seed.mom] });
      const id = (await t.car({}, { destinationId: d1 })).body.id;
      expect((await t.get(`/elements/${id}`)).body.carRentalDetails.destinationName).toBe('Orlando');
      const del = await request(t.app).delete(`/api/trips/${t.tripId}/destinations/${d1}`).set('Authorization', t.auth).send({ deleteList: true });
      expect(del.status).toBe(204);
      expect((await t.get(`/elements/${id}`)).body.carRentalDetails.destinationId).toBeNull();
    });

    it('drops a deleted traveler from the drivers', async () => {
      const jen = await t.traveler('Jen');
      const id = (await t.car({}, { drivers: [{ participantId: jen, isPrimary: true }] })).body.id;
      expect((await t.del(`/participants/${jen}`)).status).toBeLessThan(300);
      expect((await t.get(`/elements/${id}`)).body.carRentalDetails.drivers).toEqual([]);
    });
  });

  describe('bookings', () => {
    it('allows one booking per car, no travelers and no mixing with flights', async () => {
      const id = (await t.car()).body.id;
      const jen = await t.traveler('Jen');
      const flight = await t.flight();
      const second = await t.post('/bookings', { elementIds: [id] });
      expect(second.status).toBe(400);
      expect(second.body.error).toBe('This car rental already has a booking');
      const mixed = await t.post('/bookings', { elementIds: [id, flight], travelerIds: [jen] });
      expect(mixed.status).toBe(400);
      expect(mixed.body.error).toBe('A booking covers flights only, exactly one stay, exactly one car rental or exactly one activity');
      const booking = await t.stayBooking(id);
      const travelers = await t.patch(`/bookings/${booking.id}`, { travelerIds: [jen] });
      expect(travelers.status).toBe(400);
      expect(travelers.body.error).toBe('Car drivers are set on the car rental');
    });

    it('marks a planned car booked, rebooks it and cancels it', async () => {
      const id = (await t.car({ status: 'planned', dueLaterCash: 300 })).body.id;
      const planned = await t.stayBooking(id);
      expect(planned.status).toBe('planned');
      const booked = await t.post(`/bookings/${planned.id}/book`, { confirmationNumber: 'R-1' });
      expect(booked.body).toMatchObject({ status: 'booked', confirmationNumber: 'R-1' });
      const jen = await t.traveler('Jen');
      const withTravelers = await t.post(`/bookings/${planned.id}/rebook`, { cancel: { cancelledAt: '2026-12-02' }, booking: { travelerIds: [jen] } });
      expect(withTravelers.status).toBe(400);
      expect(withTravelers.body.error).toBe('Car drivers are set on the car rental');
      const rebooked = await t.post(`/bookings/${planned.id}/rebook`, { cancel: { cancelledAt: '2026-12-02' }, booking: { confirmationNumber: 'R-2', dueLaterCash: 250 } });
      expect(rebooked.status).toBe(201);
      expect((await t.get(`/elements/${id}`)).body.bookingId).toBe(rebooked.body.id);
      const cancelled = await t.post(`/bookings/${rebooked.body.id}/cancel`, { cancelledAt: '2026-12-03' });
      expect(cancelled.body.status).toBe('cancelled');
      expect((await t.get(`/elements/${id}`)).body.bookingId).toBe(rebooked.body.id);
    });

    it('cannot restore a cancelled car booking once the car has another booking', async () => {
      const id = (await t.car()).body.id;
      const first = await t.stayBooking(id);
      await t.post(`/bookings/${first.id}/cancel`, { cancelledAt: '2026-12-02' });
      expect((await t.post('/bookings', { elementIds: [id] })).status).toBe(201);
      const restore = await t.post(`/bookings/${first.id}/uncancel`);
      expect(restore.status).toBe(409);
      expect(restore.body.error).toBe('This car rental already has a booking');
    });
  });

  it('duplicates a car as a planned alternative', async () => {
    const jen = await t.traveler('Jen');
    const id = (await t.car(
      { confirmationNumber: 'R-1', dueLaterCash: 300 },
      { actualMakeModel: 'Nissan Altima', drivers: [{ participantId: jen, isPrimary: true }] },
    )).body.id;
    const copy = await t.post(`/elements/${id}/duplicate`);
    expect(copy.status).toBe(201);
    expect(copy.body.carRentalDetails).toMatchObject({ pickupAirportCode: 'MCO', actualMakeModel: null, drivers: [{ participantId: jen, isPrimary: true }] });
    expect(await t.stayBooking(copy.body.id)).toMatchObject({ status: 'planned', dueLaterCash: 300, confirmationNumber: null });
  });
});
