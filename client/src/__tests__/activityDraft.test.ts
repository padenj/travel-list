// client/src/__tests__/activityDraft.test.ts
import { describe, it, expect } from 'vitest';
import { Booking, ExpenseCategory, TripElement } from '../types/trip';
import {
  ACTIVITY_SELF, activityDues, activityHasPoints, activityWithoutPoints, activityPayload, draftFromActivity, emptyActivityDraft, setActivityKind, setActivityTravelers,
  shownCategoryId, validateActivityDraft,
} from '../utils/activityDraft';

const filled = () => ({ ...emptyActivityDraft('ticket'), name: 'Hamilton', startDate: '2027-05-08' });

const element: TripElement = {
  id: 'a1', tripId: 't', elementType: 'activity', name: 'Inca Trail', sortPosition: 0, createdAt: '', updatedAt: '', notes: 'Passport',
  bookingId: 'b1',
  activityDetails: {
    kind: 'tour', locationName: 'Cusco', address: null, startDate: '2027-05-10', startTime: '05:00', endDate: '2027-05-13', endTime: null,
    durationValue: 4, durationUnit: 'days', quantity: 2, sourceType: 'website', website: 'https://tours.example',
  },
};

const booking: Booking = {
  id: 'b1', tripId: 't', confirmationNumber: 'AE-1', advertisedPriceCash: 1600, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a1'], travelerIds: ['dad', 'mom'], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', bookingSite: 'Alpaca', dueAtBookingCash: 1500, dueLaterCash: 100, dueLaterNotes: 'Tips',
  journeyPrices: [{ elementId: 'a1', priceCash: 750, pricePoints: null, travelerPrices: [] }],
  refundability: 'partial', cancelBy: '2027-04-01T12:00',
};

describe('activityDraft', () => {
  it('carries the loyalty program', () => {
    const draft = { ...emptyActivityDraft(), loyaltyProgram: { id: 'lp1' } };
    expect(activityPayload(draft, false).booking.loyaltyProgramId).toBe('lp1');
    expect(emptyActivityDraft().loyaltyProgram).toBeNull();
  });

  it('defaults the duration unit by kind', () => {
    expect(emptyActivityDraft('tour').durationUnit).toBe('days');
    expect(emptyActivityDraft('ticket').durationUnit).toBe('hours');
    expect(setActivityKind(emptyActivityDraft('ticket'), 'tour').durationUnit).toBe('days');
    const typed = { ...emptyActivityDraft('ticket'), durationValue: '3' };
    expect(setActivityKind(typed, 'tour').durationUnit).toBe('hours');
  });

  it('keeps a ticket quantity in step with travelers until it is edited', () => {
    let d = setActivityTravelers(filled(), ['dad', 'mom']);
    expect(d.quantity).toBe('2');
    d = setActivityTravelers({ ...d, quantity: '3', quantityEdited: true }, ['dad']);
    expect(d.quantity).toBe('3');
    const r = setActivityTravelers(emptyActivityDraft('reservation'), ['dad']);
    expect(r.quantity).toBe('');
    expect(d.grid.journeys.map(j => j.elementId)).toEqual([ACTIVITY_SELF]);
  });

  it.each([
    [{ name: ' ' }, 'Title is required'],
    [{ startDate: '' }, 'Start date is required'],
    [{ endDate: '2027-05-07' }, "End date can't be before the start date"],
    [{ startTime: '20:00', endTime: '19:00' }, "End time can't be before the start time"],
    [{ durationValue: '0' }, 'Duration must be more than 0'],
    [{ durationValue: '1.5', durationUnit: 'days' as const }, 'Days must be a whole number'],
    [{ quantity: '0' }, 'Quantity must be a whole number, 1 or more'],
    [{ priceCash: '-1' }, 'Amounts must be 0 or more'],
    [{ pricePoints: '1.5' }, 'Points must be a whole number, 0 or more'],
    [{ cancelTime: '12:00' }, 'Add a cancel-by date for the time'],
  ])('validates %o', (patch, message) => {
    expect(validateActivityDraft({ ...filled(), ...patch }, false)).toBe(message);
  });

  it('skips what-you-pay checks when planned', () => {
    const d = { ...filled(), price: { atBookingCash: '-5', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' }, cancelTime: '12:00' };
    expect(validateActivityDraft(d, false)).toBe('Amounts must be 0 or more');
    expect(validateActivityDraft(d, true)).toBeNull();
  });

  it('builds a booked payload with one total', () => {
    const d = {
      ...setActivityTravelers(filled(), ['dad']),
      startTime: '19:30', locationName: ' Theatre ', sourceType: 'website' as const, bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1',
      priceCash: '200', rateNotes: 'Row F', price: { atBookingCash: '199', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' },
      notes: '',
    };
    expect(activityPayload(d, false)).toEqual({
      elementType: 'activity', name: 'Hamilton', notes: null,
      typeSpecificData: {
        kind: 'ticket', startDate: '2027-05-08', startTime: '19:30', endDate: null, endTime: null, durationValue: null, durationUnit: null,
        locationName: 'Theatre', address: null, quantity: 1, sourceType: 'website', website: null,
      },
      booking: {
        bookingSite: 'Ticketmaster', confirmationNumber: 'TM-1', siteItineraryNumber: null, loyaltyProgramId: null, advertisedPriceCash: 200,
        advertisedPricePoints: null, rateNotes: 'Row F', refundability: null, cancelBy: null, cancellationPolicy: null,
        travelerIds: ['dad'], dueAtBookingCash: 199, dueAtBookingPoints: null, dueLaterCash: null, dueLaterNotes: null, journeyPrices: [],
      },
    });
  });

  it('builds a per-person payload and derives the dues', () => {
    let d = setActivityTravelers({ ...emptyActivityDraft('tour'), name: 'Trek', startDate: '2027-05-10' }, ['dad', 'mom']);
    d = {
      ...d, pricing: 'perPerson', durationValue: '4',
      grid: { ...d.grid, journeys: [{ ...d.grid.journeys[0], price: { cash: '750', points: '' } }] },
      price: { atBookingCash: '999', atBookingPoints: '', atCheckInCash: '100', checkInNotes: 'Tips' },
    };
    expect(activityDues(d)).toEqual({ dueAtBookingCash: 1500, dueAtBookingPoints: null });
    const { booking: b, typeSpecificData } = activityPayload(d, false);
    expect(typeSpecificData).toMatchObject({ durationValue: 4, durationUnit: 'days' });
    expect(b.journeyPrices).toEqual([{ elementId: ACTIVITY_SELF, priceCash: 750, pricePoints: null }]);
    expect(b).toMatchObject({ dueLaterCash: 100, dueLaterNotes: 'Tips' });
    expect(b).not.toHaveProperty('dueAtBookingCash');
  });

  it('uses one total when per person is chosen without travelers', () => {
    const d = { ...filled(), pricing: 'perPerson' as const, price: { atBookingCash: '40', atBookingPoints: '', atCheckInCash: '', checkInNotes: '' } };
    expect(activityPayload(d, false).booking).toMatchObject({ dueAtBookingCash: 40, journeyPrices: [] });
  });

  it('omits dues and per-person prices when planned', () => {
    const b = activityPayload({ ...filled(), priceCash: '120' }, true).booking;
    expect(b).toMatchObject({ advertisedPriceCash: 120, travelerIds: [] });
    for (const key of ['dueAtBookingCash', 'dueAtBookingPoints', 'dueLaterCash', 'dueLaterNotes', 'journeyPrices']) {
      expect(b).not.toHaveProperty(key);
    }
  });

  it('round-trips an activity and its booking', () => {
    const d = draftFromActivity(element, booking);
    expect(d).toMatchObject({
      kind: 'tour', name: 'Inca Trail', startDate: '2027-05-10', startTime: '05:00', endDate: '2027-05-13', durationValue: '4',
      durationUnit: 'days', locationName: 'Cusco', quantity: '2', quantityEdited: true, travelerIds: ['dad', 'mom'],
      sourceType: 'website', bookingSite: 'Alpaca', confirmationNumber: 'AE-1', priceCash: '1600', pricing: 'perPerson',
      refundability: 'partial', cancelDate: '2027-04-01', cancelTime: '12:00', notes: 'Passport',
    });
    expect(d.grid.journeys).toEqual([{ elementId: ACTIVITY_SELF, price: { cash: '750', points: '' }, travelers: expect.any(Object) }]);
    expect(d.price).toMatchObject({ atCheckInCash: '100', checkInNotes: 'Tips' });
    const payload = activityPayload(d, false);
    expect(payload.booking.journeyPrices).toEqual([{ elementId: ACTIVITY_SELF, priceCash: 750, pricePoints: null }]);
    expect(payload.booking.cancelBy).toBe('2027-04-01T12:00');
  });

  it('starts an old activity with no details or booking', () => {
    const d = draftFromActivity({ ...element, activityDetails: null, notes: undefined }, null);
    expect(d).toMatchObject({ kind: 'ticket', startDate: '', pricing: 'total', travelerIds: [], notes: '' });
  });

  describe('category', () => {
    const cats = [
      { id: 'tickets', name: 'Tickets', systemKey: null, archived: false },
      { id: 'fun', name: 'Activities / Entertainment', systemKey: null, archived: false },
      { id: 'food', name: 'Food', systemKey: null, archived: true },
      { id: 'gas', name: 'Gas', systemKey: null, archived: false },
    ] as ExpenseCategory[];

    it('shows the kind default until edited, and only sends an edited category', () => {
      const draft = emptyActivityDraft('ticket');
      expect(shownCategoryId(draft, cats)).toBe('tickets');
      expect(shownCategoryId({ ...draft, kind: 'tour' }, cats)).toBe('fun');
      expect(shownCategoryId({ ...draft, kind: 'reservation' }, cats)).toBeNull();
      expect(activityPayload(draft, false).booking).not.toHaveProperty('categoryId');

      const edited = { ...draft, categoryId: 'gas', categoryEdited: true };
      expect(shownCategoryId(edited, cats)).toBe('gas');
      expect(activityPayload(edited, false).booking.categoryId).toBe('gas');
      expect(activityPayload({ ...draft, categoryId: null, categoryEdited: true }, false).booking.categoryId).toBeNull();
    });

    it('keeps an existing booking category', () => {
      expect(draftFromActivity(element, { ...booking, categoryId: 'gas' })).toMatchObject({ categoryId: 'gas', categoryEdited: true });
      expect(draftFromActivity(element, null)).toMatchObject({ categoryId: null, categoryEdited: false });
    });
  });
});

describe('activity draft points', () => {
  it('detects points in the quote, due at booking and per-person grid, and clears them', () => {
    const base = emptyActivityDraft('ticket');
    expect(activityHasPoints(base)).toBe(false);
    expect(activityHasPoints({ ...base, pricePoints: '100' })).toBe(true);
    expect(activityHasPoints({ ...base, price: { ...base.price, atBookingPoints: '100' } })).toBe(true);
    const grid = { ...base.grid, journeys: base.grid.journeys.map(j => ({ ...j, price: { cash: '5', points: '100' } })) };
    expect(activityHasPoints({ ...base, grid })).toBe(true);
    const cleared = activityWithoutPoints({ ...base, pricePoints: '100', priceCash: '9', price: { ...base.price, atBookingPoints: '100' }, grid });
    expect(activityHasPoints(cleared)).toBe(false);
    expect(cleared.priceCash).toBe('9');
    expect(cleared.grid.journeys[0].price.cash).toBe('5');
  });
});
