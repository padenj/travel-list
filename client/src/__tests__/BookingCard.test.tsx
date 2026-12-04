/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { Booking, TripElement, TripParticipant } from '../types/trip';
import { makeBookingTransaction } from '../test-utils/transactions';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    createBooking: vi.fn(),
    updateBooking: vi.fn(),
    deleteBooking: vi.fn(),
    createParticipant: vi.fn(),
    listBookingTransactions: vi.fn(),
    addBookingTransaction: vi.fn(),
    deleteBookingTransaction: vi.fn(),
    updateBookingTransaction: vi.fn(),
    cancelBooking: vi.fn(), uncancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(),
  },
}));

vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { tripApi } from '../api/tripApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { BookingCard } from '../components/BookingCard';

const api = tripApi as any;

const leg = (id: string, elementId: string, from: string, dep: string, to: string, arr: string, code: [string, string]) => ({
  id, elementId, legOrder: 1, departureAirport: from, departureDatetime: dep, arrivalAirport: to, arrivalDatetime: arr,
  airline: code[0], flightNumber: code[1], createdAt: '', updatedAt: '',
});

const elements: TripElement[] = [
  {
    id: 'el-1', tripId: 'trip-1', elementType: 'flight', name: 'DEN → MCO', sortPosition: 0, createdAt: '', updatedAt: '',
    legs: [
      leg('l1', 'el-1', 'DEN', '2026-08-29T08:00', 'DAL', '2026-08-29T10:00', ['WN', '1234']),
      leg('l2', 'el-1', 'DAL', '2026-08-29T11:30', 'MCO', '2026-08-29T15:05', ['WN', '567']),
    ],
  },
  {
    id: 'el-2', tripId: 'trip-1', elementType: 'flight', name: 'MCO → DEN', sortPosition: 1, createdAt: '', updatedAt: '',
    legs: [leg('l3', 'el-2', 'MCO', '2026-09-05T18:00', 'DEN', '2026-09-05T20:10', ['WN', '890'])],
  },
  { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Diamante', sortPosition: 2, createdAt: '', updatedAt: '' },
];

const participants: TripParticipant[] = [
  { id: 'p1', tripId: 'trip-1', displayName: 'Alice', createdAt: '' },
  { id: 'p2', tripId: 'trip-1', displayName: 'Bob', createdAt: '' },
  { id: 'p3', tripId: 'trip-1', displayName: 'Carol', createdAt: '' },
];

function makeBooking(extra: Partial<Booking> = {}): Booking {
  return {
    id: 'b1', tripId: 'trip-1', confirmationNumber: 'ABC123', advertisedPriceCash: 412, advertisedPricePoints: null,
    loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '',
    elementIds: ['el-1', 'el-2'], travelerIds: ['p1'], actualTotalCash: 0, actualTotalPoints: 0,
    ...extra,
  };
}

const b1 = makeBooking();
const b2 = makeBooking({ id: 'b2', confirmationNumber: 'XYZ999', elementIds: ['el-2'], travelerIds: ['p2'] });

function renderCard(props: Partial<React.ComponentProps<typeof BookingCard>> = {}) {
  const handlers = {
    onBookingsChanged: vi.fn(),
    onParticipantsChanged: vi.fn(),
    onEditingChange: vi.fn(),
  };
  renderWithMantine(
    <BookingCard
      tripId="trip-1"
      elementId="el-1"
      elements={elements}
      participants={participants}
      bookings={[b1, b2]}
      refreshKey={0}
      {...handlers}
      {...props}
    />
  );
  return handlers;
}

const checkbox = (name: string) => screen.getByLabelText(name) as HTMLInputElement;

describe('BookingCard', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.resetAllMocks();
    api.listBookingTransactions.mockResolvedValue([]);
    vi.mocked(paymentMethodApi.list).mockResolvedValue([]);
    vi.mocked(loyaltyProgramApi.list).mockResolvedValue([]);
    api.createBooking.mockResolvedValue({});
    api.updateBooking.mockResolvedValue({});
    api.deleteBooking.mockResolvedValue(undefined);
  });

  it('shows only this flight\'s bookings with what they cover and every leg', async () => {
    renderCard();
    expect(screen.getByText('ABC123')).toBeTruthy();
    expect(screen.queryByText('XYZ999')).toBeNull();
    expect(screen.getByText('Covers: DEN → MCO (Aug 29) · MCO → DEN (Sep 5)')).toBeTruthy();
    expect(screen.getByText('WN1234 · DEN 8:00a → DAL 10:00a')).toBeTruthy();
    expect(screen.getByText('WN567 · DAL 11:30a → MCO 3:05p')).toBeTruthy();
    expect(screen.getByText('WN890 · MCO 6:00p → DEN 8:10p')).toBeTruthy();
    await screen.findAllByText(/no transactions yet/i);
  });

  it('lists travelers not booked on this flight', async () => {
    renderCard();
    expect(screen.getByText('Not booked: Bob, Carol')).toBeTruthy();
    await screen.findAllByText(/no transactions yet/i);
  });

  it('creates a booking with smart defaults and blocks already-booked travelers', async () => {
    const user = userEvent.setup();
    const { onBookingsChanged, onEditingChange } = renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    expect(onEditingChange).toHaveBeenLastCalledWith(true);

    expect(checkbox('DEN → MCO · Aug 29 · 2 legs').checked).toBe(true);
    expect(checkbox('MCO → DEN · Sep 5 · 1 leg').checked).toBe(false);
    expect(screen.queryByLabelText(/Diamante/)).toBeNull();
    expect(checkbox('Alice (on ABC123)').disabled).toBe(true);
    expect(checkbox('Alice (on ABC123)').checked).toBe(false);
    expect(checkbox('Bob').checked).toBe(true);
    expect(checkbox('Carol').checked).toBe(true);

    await user.type(screen.getByLabelText('Airline confirmation #'), 'NEW1');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));

    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', {
      confirmationNumber: 'NEW1', loyaltyProgramId: null, notes: null, status: 'booked',
      bookingSite: null, siteItineraryNumber: null, advertisedPriceCash: null, advertisedPricePoints: null,
      journeyPrices: [{ elementId: 'el-1', priceCash: null, pricePoints: null }], addons: [],
      elementIds: ['el-1'], travelerIds: ['p2', 'p3'],
    }));
    expect(onBookingsChanged).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save booking' })).toBeNull());
    expect(onEditingChange).toHaveBeenLastCalledWith(false);
  });

  it('marks a checked traveler who is booked on another selected flight', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.click(checkbox('MCO → DEN · Sep 5 · 1 leg'));
    const bob = checkbox('Bob (on XYZ999)');
    expect(bob.checked).toBe(true);
    expect(bob.disabled).toBe(false);
  });

  it('edits a booking in place and saves flights and travelers in one call', async () => {
    const user = userEvent.setup();
    const { onBookingsChanged } = renderCard();
    await user.click(screen.getByRole('button', { name: 'Edit booking' }));

    expect((screen.getByLabelText('Airline confirmation #') as HTMLInputElement).value).toBe('ABC123');
    expect(checkbox('Alice').checked).toBe(true);
    expect(checkbox('Alice').disabled).toBe(false);
    expect(checkbox('Bob (on XYZ999)').disabled).toBe(true);

    await user.click(checkbox('MCO → DEN · Sep 5 · 1 leg'));
    expect(checkbox('Bob').disabled).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Save booking' }));

    await waitFor(() => expect(api.updateBooking).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      confirmationNumber: 'ABC123', elementIds: ['el-1'], travelerIds: ['p1'],
    })));
    expect(onBookingsChanged).toHaveBeenCalled();
  });

  it('shows a conflict from the server inline and keeps the form open', async () => {
    const user = userEvent.setup();
    api.updateBooking.mockRejectedValue(new Error('Alice is already on booking XYZ999 for MCO → DEN'));
    renderCard();
    await user.click(screen.getByRole('button', { name: 'Edit booking' }));
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    expect(await screen.findByText('Alice is already on booking XYZ999 for MCO → DEN')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save booking' })).toBeTruthy();
  });

  it('deletes a booking after confirming, naming its transactions', async () => {
    const user = userEvent.setup();
    api.listBookingTransactions.mockResolvedValue([
      makeBookingTransaction({ id: 't1', amountCash: 400, cost: 400, transactionDate: '2026-01-01' }),
      makeBookingTransaction({ id: 't2', amountCash: 12, cost: 12, transactionDate: '2026-01-02' }),
    ]);
    const { onBookingsChanged } = renderCard();
    await screen.findByText('$400.00');
    await user.click(screen.getByRole('button', { name: 'Delete booking' }));
    expect(screen.getByText('Delete booking ABC123 and its 2 transactions?')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.deleteBooking).toHaveBeenCalledWith('trip-1', 'b1'));
    expect(onBookingsChanged).toHaveBeenCalled();
  });

  it('creates a new traveler once even when saving is retried', async () => {
    const user = userEvent.setup();
    api.createParticipant.mockResolvedValue({ id: 'p4', tripId: 'trip-1', displayName: 'Dave', createdAt: '' });
    api.createBooking.mockRejectedValueOnce(new Error('Network down')).mockResolvedValueOnce({});
    const { onParticipantsChanged } = renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('+ New traveler'), 'Dave');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    expect(await screen.findByText('Network down')).toBeTruthy();
    expect(onParticipantsChanged).toHaveBeenCalledWith([...participants, expect.objectContaining({ id: 'p4' })]);

    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledTimes(2));
    expect(api.createParticipant).toHaveBeenCalledTimes(1);
    expect(api.createBooking.mock.calls[1][1].travelerIds).toEqual(['p2', 'p3', 'p4']);
  });

  it('shows an empty message when the flight has no bookings', () => {
    renderCard({ bookings: [b2] });
    expect(screen.getByText('No bookings yet for this flight')).toBeTruthy();
    expect(screen.getByText('Not booked: Alice, Bob, Carol')).toBeTruthy();
  });

  it('drops a flight that no longer exists from elementIds when editing and saving', async () => {
    const user = userEvent.setup();
    const stale = makeBooking({
      id: 'b-stale', confirmationNumber: 'STALE1',
      elementIds: ['el-1', 'el-deleted'], travelerIds: ['p3'],
    });
    renderCard({ bookings: [stale] });

    await user.click(screen.getByRole('button', { name: 'Edit booking' }));
    await user.click(screen.getByRole('button', { name: 'Save booking' }));

    await waitFor(() => expect(api.updateBooking).toHaveBeenCalledWith('trip-1', 'b-stale', expect.objectContaining({
      elementIds: ['el-1'],
    })));
  });

  it('allows only one booking form open at a time', async () => {
    const user = userEvent.setup();
    const first = makeBooking({ id: 'b-first', confirmationNumber: 'AAA111', elementIds: ['el-1'], travelerIds: ['p2'] });
    const second = makeBooking({ id: 'b-second', confirmationNumber: 'BBB222', elementIds: ['el-1'], travelerIds: ['p3'] });
    renderCard({ bookings: [first, second] });

    expect(screen.getByRole('button', { name: '+ Booking' })).toBeTruthy();
    const editButtons = screen.getAllByRole('button', { name: 'Edit booking' });
    expect(editButtons).toHaveLength(2);

    await user.click(editButtons[0]);

    expect(screen.queryByRole('button', { name: '+ Booking' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Edit booking' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Delete booking' }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: '+ Booking' })).toBeTruthy();
    const editButtonsAfter = screen.getAllByRole('button', { name: 'Edit booking' });
    expect(editButtonsAfter).toHaveLength(2);
    editButtonsAfter.forEach(btn => expect((btn as HTMLButtonElement).disabled).toBe(false));
  });

  it('saves one per-person price per ticked flight', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
    expect(screen.getByLabelText('Advertised per person (cash)')).toBeTruthy();
    await user.click(screen.getByLabelText('Use points'));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points'), '12000');
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '5.60');
    expect(screen.getByText('Total (2 travelers): 24,000 pts + $11.20')).toBeTruthy();
    await user.click(screen.getByLabelText('Also record payment'));
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: 12000 }],
    })));
    expect(api.createBooking.mock.calls[0][1]).not.toHaveProperty('firstTransaction');
  }, 15000);

  it('records the first payment with a new flight booking', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '206.10');
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('412.2');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      firstTransaction: expect.objectContaining({ paymentMethodId: null }),
    })));
  }, 15000);

  it('records an edited first payment amount with a new flight booking', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '206.10');
    await user.clear(screen.getByLabelText('Amount (cash)'));
    await user.type(screen.getByLabelText('Amount (cash)'), '400');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      firstTransaction: expect.objectContaining({ amountCash: 400, amountPoints: 0 }),
    })));
  }, 15000);

  it('creates a planned booking without a confirmation number or payment', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.click(screen.getByRole('radio', { name: 'Planned' }));
    expect(screen.queryByLabelText('Airline confirmation #')).toBeNull();
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '150');
    expect(screen.queryByLabelText('Also record payment')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      status: 'planned', confirmationNumber: null, journeyPrices: [{ elementId: 'el-1', priceCash: 150, pricePoints: null }],
    })));
    expect(api.createBooking.mock.calls[0][1]).not.toHaveProperty('firstTransaction');
  }, 15000);

  it('prefills per-person prices when editing and still shows what is owed', async () => {
    const user = userEvent.setup();
    const priced = makeBooking({
      dueAtBookingCash: 754.4, dueLaterCash: 70,
      journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] }],
    });
    renderCard({ bookings: [priced, b2] });
    expect(screen.getByText('Remaining $824.40 (incl. $754.40 due at booking)')).toBeTruthy();
    await user.click(screen.getAllByRole('button', { name: /edit booking/i })[0]);
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points') as HTMLInputElement).value).toBe('12000');
    expect(screen.queryByLabelText('Also record payment')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.updateBooking).toHaveBeenCalledWith('trip-1', 'b1', expect.objectContaining({
      journeyPrices: [
        { elementId: 'el-1', priceCash: 5.6, pricePoints: 12000 },
        { elementId: 'el-2', priceCash: null, pricePoints: null },
      ],
    })));
  }, 15000);

  it('hides every points input until "Use points" is ticked', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    expect(screen.queryByLabelText('DEN → MCO · Aug 29 · 2 legs points')).toBeNull();
    expect(screen.queryByLabelText('Advertised per person (points)')).toBeNull();
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    await user.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points')).toBeTruthy();
    expect(screen.getByLabelText('Advertised per person (points)')).toBeTruthy();
    expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
  }, 15000);

  it('unticking "Use points" clears the typed points', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.click(screen.getByLabelText('Use points'));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points'), '12000');
    await user.type(screen.getByLabelText('Advertised per person (points)'), '750');
    await user.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('DEN → MCO · Aug 29 · 2 legs points')).toBeNull();
    await user.click(screen.getByLabelText('Use points'));
    expect((screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Advertised per person (points)') as HTMLInputElement).value).toBe('');
  }, 15000);

  it('unticking "Use points" also clears points copied into an edited first payment', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.click(screen.getByLabelText('Use points'));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points'), '12000');
    await user.clear(screen.getByLabelText('Amount (cash)'));
    await user.type(screen.getByLabelText('Amount (cash)'), '400');
    await user.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalled());
    const payload = api.createBooking.mock.calls[0][1];
    expect(payload.firstTransaction.amountPoints).toBeFalsy();
    expect(payload.journeyPrices[0].pricePoints).toBeFalsy();
  }, 20000);

  it('records a cash-only first payment that includes the add-on', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '724.99');
    await user.click(screen.getByRole('button', { name: '+ Add-on' }));
    await user.type(screen.getByLabelText('Add-on 1 name'), 'Trip protection');
    await user.type(screen.getByLabelText('Add-on 1 cash'), '68.44');
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('1586.86');
    expect(screen.getByText('Total (2 travelers): $1,586.86')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalled());
    const payload = api.createBooking.mock.calls[0][1];
    expect(payload.journeyPrices).toEqual([expect.objectContaining({ elementId: 'el-1', priceCash: 724.99 })]);
    expect(payload.journeyPrices[0].pricePoints).toBeFalsy();
    expect(payload.advertisedPricePoints).toBeFalsy();
    expect(payload.firstTransaction).toEqual({ transactionDate: expect.any(String), paymentMethodId: null });
  }, 20000);

  it('sends no points when an edited cash-only first payment is saved', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '100');
    await user.clear(screen.getByLabelText('Amount (cash)'));
    await user.type(screen.getByLabelText('Amount (cash)'), '50');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalled());
    expect(api.createBooking.mock.calls[0][1].firstTransaction.amountPoints).toBeFalsy();
    expect(api.createBooking.mock.calls[0][1].journeyPrices[0].pricePoints).toBeFalsy();
  }, 20000);

  it('records an Expedia booking: site, itinerary #, advertised price, fare and add-ons', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('Booking site'), 'Expedia');
    await user.type(screen.getByLabelText('Site itinerary #'), '7212345');
    await user.type(screen.getByLabelText('Airline confirmation #'), 'PRABC1');
    await user.type(screen.getByLabelText('Advertised per person (cash)'), '725');
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '724.99');
    expect(screen.getByText('Fare $724.99/person vs advertised $725.00 (-$0.01)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '+ Add-on' }));
    await user.type(screen.getByLabelText('Add-on 1 name'), 'Trip Protection Plus');
    await user.type(screen.getByLabelText('Add-on 1 cash'), '68.44');
    expect(screen.getByText('Total (2 travelers): $1,586.86')).toBeTruthy();
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('1586.86');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedPriceCash: 725,
      journeyPrices: [{ elementId: 'el-1', priceCash: 724.99, pricePoints: null }],
      addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
    })));
  }, 20000);

  it('blocks an add-on without a name', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.click(screen.getByRole('button', { name: '+ Add-on' }));
    await user.type(screen.getByLabelText('Add-on 1 cash'), '10');
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    expect(await screen.findByText('Each add-on needs a name')).toBeTruthy();
    expect(api.createBooking).not.toHaveBeenCalled();
  }, 15000);

  it('keeps an older booking\'s totals when no per-person prices are entered', async () => {
    const user = userEvent.setup();
    renderCard({ bookings: [makeBooking({ dueAtBookingCash: 754.4 }), b2] });
    await user.click(screen.getAllByRole('button', { name: /edit booking/i })[0]);
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.updateBooking).toHaveBeenCalled());
    expect(api.updateBooking.mock.calls[0][2]).not.toHaveProperty('journeyPrices');
  }, 15000);

  it('shows a legacy booking\'s stored total and says per-person prices replace it', async () => {
    const user = userEvent.setup();
    renderCard({ bookings: [makeBooking({ dueAtBookingCash: 754.4, dueLaterCash: 70 }), b2] });
    await user.click(screen.getAllByRole('button', { name: /edit booking/i })[0]);
    expect(screen.getByText('Current total $824.40 (entered as a total). Entering per-person prices or add-ons replaces it.')).toBeTruthy();
  }, 15000);

  it('does not show the legacy total line for a booking with per-person prices', async () => {
    const user = userEvent.setup();
    const priced = makeBooking({
      dueAtBookingCash: 11.2,
      journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: null, travelerPrices: [] }],
    });
    renderCard({ bookings: [priced, b2] });
    await user.click(screen.getAllByRole('button', { name: /edit booking/i })[0]);
    expect(screen.queryByText(/entered as a total/)).toBeNull();
  }, 15000);

  it('keeps a price typed for a flight that is unticked and ticked again', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '5');
    await user.click(checkbox('MCO → DEN · Sep 5 · 1 leg'));
    await user.click(checkbox('DEN → MCO · Aug 29 · 2 legs'));
    await user.type(screen.getByLabelText('MCO → DEN · Sep 5 · 1 leg cash'), '7');
    await user.click(checkbox('DEN → MCO · Aug 29 · 2 legs'));
    expect((screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash') as HTMLInputElement).value).toBe('5');
    expect((screen.getByLabelText('MCO → DEN · Sep 5 · 1 leg cash') as HTMLInputElement).value).toBe('7');
  }, 15000);

  it('sends no first payment after switching from Booked with "Also record payment" to Planned', async () => {
    const user = userEvent.setup();
    renderCard();
    await user.click(screen.getByRole('button', { name: '+ Booking' }));
    await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '150');
    await user.click(screen.getByLabelText('Also record payment'));
    await user.click(screen.getByRole('radio', { name: 'Planned' }));
    await user.click(screen.getByRole('button', { name: 'Save booking' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith('trip-1', expect.objectContaining({ status: 'planned' })));
    expect(api.createBooking.mock.calls[0][1]).not.toHaveProperty('firstTransaction');
  }, 15000);

  it('shows per-person prices, and Rebook / Cancel booking on a booked booking', async () => {
    const user = userEvent.setup();
    renderCard({ bookings: [makeBooking({ journeyPrices: [{ elementId: 'el-1', priceCash: 5.6, pricePoints: 12000, travelerPrices: [] }] })] });
    expect(screen.getByText('DEN → MCO 12,000 pts + $5.60/person')).toBeTruthy();
    expect(screen.queryByText('Planned')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking ABC123' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(screen.getByRole('button', { name: 'Rebook' }));
    expect(await screen.findByRole('dialog', { name: 'Rebook ABC123' })).toBeTruthy();
  }, 15000);

  it('offers Mark as booked on a planned booking and hides Remaining', async () => {
    const user = userEvent.setup();
    renderCard({ bookings: [makeBooking({ status: 'planned', confirmationNumber: null, dueAtBookingCash: 100 })] });
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.queryByText(/Remaining/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rebook' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Mark as booked' }));
    expect(await screen.findByRole('dialog', { name: 'Mark as booked' })).toBeTruthy();
  }, 15000);

  it('a cancelled booking: status line, undo, late refunds and notes-only edit', async () => {
    const user = userEvent.setup();
    api.uncancelBooking.mockResolvedValue({});
    const { onBookingsChanged } = renderCard({ bookings: [makeBooking({ status: 'cancelled', cancelledAt: '2027-01-05' })] });
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.getByText('Paid $0.00 · Cancelled Jan 5, 2027')).toBeTruthy();
    expect(await screen.findByRole('button', { name: '+ Refund' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Edit booking' }));
    expect(screen.queryByLabelText('Airline confirmation #')).toBeNull();
    await user.type(screen.getByLabelText('Booking notes'), 'Fee $20');
    await user.click(screen.getByRole('button', { name: 'Save notes' }));
    await waitFor(() => expect(api.updateBooking).toHaveBeenCalledWith('trip-1', 'b1', { notes: 'Fee $20' }));

    await user.click(screen.getByRole('button', { name: 'Undo cancel' }));
    await waitFor(() => expect(api.uncancelBooking).toHaveBeenCalledWith('trip-1', 'b1'));
    expect(onBookingsChanged).toHaveBeenCalled();
  }, 15000);

  it('shows why undo cancel failed', async () => {
    const user = userEvent.setup();
    api.uncancelBooking.mockRejectedValue(new Error('This booking was rebooked'));
    renderCard({ bookings: [makeBooking({ status: 'cancelled', cancelledAt: '2027-01-05' })] });
    await user.click(screen.getByRole('button', { name: 'Undo cancel' }));
    expect(await screen.findByText('This booking was rebooked')).toBeTruthy();
  });

  it('shows only the current booking of a rebook chain, with savings and previous bookings', async () => {
    const user = userEvent.setup();
    const old = makeBooking({
      id: 'b-old', confirmationNumber: 'OLD111', status: 'cancelled', cancelledAt: '2027-01-05', elementIds: ['el-1'],
      dueAtBookingCash: 480, actualTotalCash: 20, refundedCash: 460,
    });
    const current = makeBooking({
      id: 'b-new', confirmationNumber: 'NEW222', replacesBookingId: 'b-old', elementIds: ['el-1'],
      dueAtBookingCash: 420, actualTotalCash: 420,
    });
    renderCard({ bookings: [old, current] });
    expect(screen.getByText('NEW222')).toBeTruthy();
    expect(screen.queryByText('OLD111')).toBeNull();
    expect(screen.getByText('Rebooked 1× · Saved $40.00 (fees $20.00)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Previous bookings (1)' }));
    expect(screen.getByText('OLD111')).toBeTruthy();
    expect(screen.getByText('Paid $480.00 · Refunded $460.00 · Cancelled Jan 5, 2027')).toBeTruthy();
  }, 15000);

  it('lists active bookings before cancelled ones', () => {
    const cancelled = makeBooking({ id: 'b-c', confirmationNumber: 'CCC', status: 'cancelled', cancelledAt: '2027-01-05' });
    const booked = makeBooking({ id: 'b-b', confirmationNumber: 'BBB', travelerIds: ['p2'] });
    renderCard({ bookings: [cancelled, booked] });
    const names = screen.getAllByText(/^(BBB|CCC)$/).map(n => n.textContent);
    expect(names).toEqual(['BBB', 'CCC']);
  });

  it('shows the booking site, itinerary # with the confirmation, and add-ons', async () => {
    renderCard({ bookings: [makeBooking({
      bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1',
      addons: [{ label: 'Trip Protection Plus', priceCash: 68.44 }],
    })] });
    expect(screen.getByText('7212345 / PRABC1')).toBeTruthy();
    expect(screen.getByText('Expedia')).toBeTruthy();
    expect(screen.getByText('Trip Protection Plus $68.44/person')).toBeTruthy();
    await screen.findAllByText(/no transactions yet/i);
  });
});
