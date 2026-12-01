/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    getTrip: vi.fn(),
    listElements: vi.fn(),
    listParticipants: vi.fn(),
    listBookings: vi.fn(),
    listBookingTransactions: vi.fn(),
    listTripTransactions: vi.fn(),
    listDestinations: vi.fn(),
    createElement: vi.fn(),
    updateElement: vi.fn(),
    deleteElement: vi.fn(),
    syncLegs: vi.fn(),
    dismissElement: vi.fn(),
    restoreElement: vi.fn(),
    duplicateElement: vi.fn(),
    uncancelBooking: vi.fn(),
    createParticipant: vi.fn(),
  },
}));

vi.mock('../components/TripParticipantsPanel', () => ({
  TripParticipantsPanel: () => <div>participants panel</div>,
}));
vi.mock('../components/TripPackingSection', () => ({
  default: ({ onChanged }: { onChanged?: () => void }) => (
    <div>
      packing section
      <button type="button" onClick={() => onChanged?.()}>mock packing changed</button>
    </div>
  ),
}));
vi.mock('../components/ExpensesTab', () => ({
  ExpensesTab: ({ refreshKey, onOpenBooking, onTotalChange }: {
    refreshKey: number; onOpenBooking: (id: string) => void; onTotalChange?: (total: number) => void;
  }) => (
    <div>
      {`expenses tab ${refreshKey}`}
      <button type="button" onClick={() => onOpenBooking('el-1')}>mock open booking</button>
      <button type="button" onClick={() => onTotalChange?.(12)}>mock total changed</button>
    </div>
  ),
}));
vi.mock('../components/BookingCard', () => ({
  BookingCard: ({ elementId, bookings, onBookingsChanged }: { elementId: string; bookings: any[]; onBookingsChanged: () => void }) => (
    <div>
      booking card {elementId}
      <span>{`${bookings.length} trip bookings`}</span>
      <button type="button" onClick={() => onBookingsChanged()}>mock bookings changed</button>
    </div>
  ),
}));
vi.mock('../components/LodgingRoomsTab', () => ({
  LodgingRoomsTab: ({ stay, initialFormOpen }: { stay: { id: string }; initialFormOpen?: boolean }) => (
    <div>{`rooms tab ${stay.id}${initialFormOpen ? ' form open' : ''}`}</div>
  ),
}));
vi.mock('../components/BookingPaymentsTab', () => ({
  BookingPaymentsTab: ({ booking }: { booking: { id: string } | null }) => <div>{`payments tab ${booking?.id ?? 'none'}`}</div>,
}));
vi.mock('../components/FlightSeatGrid', () => ({
  FlightSeatGrid: ({ legId }: { legId: string }) => <div>seat grid {legId}</div>,
}));
const mockLeg = {
  flightCode: 'WN123', date: '2026-09-12', departureTime: '08:00', arrivalTime: '11:00', arrivalDayOffset: 0,
  departureAirport: 'DEN', arrivalAirport: 'SJD', checkPriceUrl: '',
};

vi.mock('../components/FlightLegsEditor', () => ({
  FlightLegsEditor: ({ legs, onChange }: { legs: any[]; onChange: (legs: any[]) => void }) => (
    <div>
      <span>legs in editor: {legs.length}</span>
      <button type="button" onClick={() => onChange([{ ...mockLeg }])}>mock fill leg</button>
      <button
        type="button"
        onClick={() =>
          onChange([
            { ...mockLeg, flightCode: 'WN100', date: '2026-11-10', departureTime: '08:00', arrivalTime: '10:00', arrivalAirport: 'DAL' },
            { ...mockLeg, flightCode: 'WN200', date: '2026-11-10', departureTime: '12:15', arrivalTime: '14:00', departureAirport: 'DAL' },
          ])
        }
      >
        mock two legs
      </button>
    </div>
  ),
}));

import { tripApi } from '../api/tripApi';
import { TripDetailPage } from '../pages/TripDetailPage';

const api = tripApi as any;

const flightEl = (over: any = {}) => ({
  id: 'el-1',
  tripId: 'trip-1',
  elementType: 'flight',
  name: 'Delta 45',
  sortPosition: 0,
  createdAt: '',
  updatedAt: '',
  legs: [
    {
      id: 'leg-1',
      elementId: 'el-1',
      legOrder: 1,
      departureAirport: 'DEN',
      departureDatetime: '2026-09-01T08:00',
      arrivalAirport: 'SJD',
      arrivalDatetime: '2026-09-01T11:00',
      airline: 'DL',
      flightNumber: '45',
      createdAt: '',
      updatedAt: '',
    },
  ],
  ...over,
});

const twoLegFlight = () =>
  flightEl({
    id: 'el-7',
    name: 'DEN → DAL → SJD',
    legs: [
      { id: 'leg-1', elementId: 'el-7', legOrder: 1, departureAirport: 'DEN', departureDatetime: '2026-11-10T08:00', arrivalAirport: 'DAL', arrivalDatetime: '2026-11-10T10:00', airline: 'WN', flightNumber: '100', layoverMinutesAfter: 135, createdAt: '', updatedAt: '' },
      { id: 'leg-2', elementId: 'el-7', legOrder: 2, departureAirport: 'DAL', departureDatetime: '2026-11-10T12:15', arrivalAirport: 'SJD', arrivalDatetime: '2026-11-10T14:00', airline: 'WN', flightNumber: '200', createdAt: '', updatedAt: '' },
    ],
  });

const activityEl = (over: any = {}) => ({
  id: 'a-1', tripId: 'trip-1', elementType: 'activity', name: 'Hamilton', sortPosition: 3, createdAt: '', updatedAt: '', bookingId: 'b-9',
  activityDetails: {
    kind: 'ticket', locationName: 'Richard Rodgers Theatre', address: null, startDate: '2026-09-02', startTime: '19:30',
    endDate: null, endTime: null, durationValue: null, durationUnit: null, quantity: 2, sourceType: null, website: null,
  },
  ...over,
});

const activityBooking = () => ({
  id: 'b-9', tripId: 'trip-1', confirmationNumber: 'TM-1', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['a-1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
  status: 'booked', dueAtBookingCash: 300, dueAtBookingPoints: 0, dueLaterCash: 0,
});

const carEl = (over: any = {}) => ({
  id: 'c-1', tripId: 'trip-1', elementType: 'car_rental', name: 'Hertz', sortPosition: 3, createdAt: '', updatedAt: '', bookingId: 'b-c',
  carRentalDetails: {
    carClass: 'midsize', exampleModel: null, pickupDate: '2026-09-01', pickupTime: null, pickupLocationType: 'on_airport', pickupAirportCode: 'SJD',
    pickupAddress: null, pickupPhone: null, returnSameAsPickup: true, returnDate: '2026-09-05', returnTime: null,
    returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
    actualMakeModel: null, actualColor: null, actualPlate: null, destinationId: null, drivers: [],
  },
  ...over,
});
const carBooking = {
  id: 'b-c', tripId: 'trip-1', elementIds: ['c-1'], travelerIds: [], confirmationNumber: 'R-1', advertisedPriceCash: null, advertisedPricePoints: null,
  loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '', actualTotalCash: 0, actualTotalPoints: 0,
  bookingSite: 'Expedia', siteItineraryNumber: '72', dueLaterCash: 380,
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function renderPage(path = '/trips/trip-1') {
  return renderWithMantine(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/trips/:tripId" element={<><TripDetailPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('TripDetailPage', () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.resetAllMocks();
    api.getTrip.mockResolvedValue({
      id: 'trip-1',
      familyId: 'fam-1',
      name: 'Cabo',
      tripType: 'vacation',
      startDate: '2026-08-29',
      endDate: '2026-09-05',
      createdAt: '',
      updatedAt: '',
    });
    api.listElements.mockResolvedValue([]);
    api.listParticipants.mockResolvedValue([]);
    api.listBookings.mockResolvedValue([]);
    api.listDestinations.mockResolvedValue([]);
    api.listTripTransactions.mockResolvedValue([]);
  });

  it('shows Itinerary, Expenses and Packing tabs and starts on Itinerary', async () => {
    api.listElements.mockResolvedValue([flightEl()]);
    renderPage();
    expect(await screen.findByRole('region', { name: 'Flights' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Itinerary' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /^Expenses/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Packing' })).toBeTruthy();
    expect(screen.queryByText('packing section')).toBeNull();
    expect(screen.queryByText(/expenses tab/)).toBeNull();
  });

  it('opens the tab named in ?tab= and keeps the URL in sync', async () => {
    api.listElements.mockResolvedValue([flightEl()]);
    renderPage('/trips/trip-1?tab=packing');
    expect(await screen.findByText('packing section')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Flights' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Expenses/ }));
    expect(await screen.findByText('expenses tab 0')).toBeTruthy();
    expect(screen.getByTestId('location').textContent).toBe('?tab=expenses');
    fireEvent.click(screen.getByRole('tab', { name: 'Itinerary' }));
    expect(await screen.findByRole('region', { name: 'Flights' })).toBeTruthy();
    expect(screen.getByTestId('location').textContent).toBe('');
  });

  it('falls back to Itinerary for an unknown ?tab=', async () => {
    renderPage('/trips/trip-1?tab=nope');
    expect(await screen.findByRole('button', { name: 'Add a flight' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Itinerary' }).getAttribute('aria-selected')).toBe('true');
  });

  it('shows the trip expense total on the Expenses tab', async () => {
    api.listTripTransactions.mockResolvedValue([{ id: 't1', cost: 900.5 }, { id: 't2', cost: 4.89 }]);
    renderPage('/trips/trip-1?tab=expenses');
    expect(await screen.findByRole('tab', { name: 'Expenses $905.39' })).toBeTruthy();
    expect(api.listTripTransactions).toHaveBeenCalledWith('trip-1');
    fireEvent.click(screen.getByRole('button', { name: 'mock total changed' }));
    expect(await screen.findByRole('tab', { name: 'Expenses $12.00' })).toBeTruthy();
  });

  it('opens a booking from the Expenses tab on the Itinerary tab', async () => {
    api.listElements.mockResolvedValue([flightEl()]);
    renderPage('/trips/trip-1?tab=expenses');
    fireEvent.click(await screen.findByRole('button', { name: 'mock open booking' }));
    expect(await screen.findByRole('dialog', { name: 'Delta 45' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Itinerary' }).getAttribute('aria-selected')).toBe('true');
  });

  it('renders the compact page with header, travelers and flight rows', async () => {
    const p = (id: string, displayName: string) => ({ id, tripId: 'trip-1', displayName, createdAt: '', updatedAt: '' });
    api.listParticipants.mockResolvedValue([p('p1', 'Taylor'), p('p2', 'Sam'), p('p3', 'Alex'), p('p4', 'Jo')]);
    api.listElements.mockResolvedValue([flightEl()]);
    api.listBookings.mockResolvedValue([
      {
        id: 'b-1', tripId: 'trip-1', confirmationNumber: 'ABC123', advertisedPriceCash: 500, advertisedPricePoints: null,
        loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '', elementIds: ['el-1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
      },
    ]);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Cabo' })).toBeTruthy();
    expect(screen.getByText('vacation')).toBeTruthy();
    expect(screen.getByText(/Aug 29 – Sep 5, 2026 · 7 nights/)).toBeTruthy();
    expect(screen.getByText('Taylor')).toBeTruthy();
    expect(screen.getByText('Sam')).toBeTruthy();
    expect(screen.getByText('Alex')).toBeTruthy();
    expect(screen.queryByText('Jo')).toBeNull();
    expect(screen.getByText('+1')).toBeTruthy();
    const flights = screen.getByRole('region', { name: 'Flights' });
    expect(within(flights).getByText('Delta 45')).toBeTruthy();
    expect(within(flights).getByText('ABC123')).toBeTruthy();
  });

  it('shows add buttons for flights, lodging and cars when there are no elements', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Add a flight' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add lodging' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add an activity' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add car rental' }));
    expect(await screen.findByRole('dialog', { name: 'Add car rental' })).toBeTruthy();
  });

  it('hides date text when the trip has no dates', async () => {
    api.getTrip.mockResolvedValue({ id: 'trip-1', familyId: 'fam-1', name: 'Cabo', createdAt: '', updatedAt: '' });
    renderPage();
    await screen.findByRole('heading', { name: 'Cabo' });
    expect(screen.queryByText(/night/i)).toBeNull();
    expect(screen.queryByText(/ – /)).toBeNull();
  });

  it('shows a notice for hidden elements, not counting flights, hotels, cars or activities', async () => {
    // Every current element type has a section; an unknown (e.g. legacy) type is still counted as hidden.
    const other = { id: 'x-1', tripId: 'trip-1', elementType: 'cruise', name: 'Ferry', sortPosition: 1, createdAt: '', updatedAt: '' };
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '',
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    api.listElements.mockResolvedValue([flightEl(), other, hotel, carEl(), activityEl()]);
    renderPage();
    expect(await screen.findByText('1 other element hidden until its section is built')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Lodging' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Cars' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Activities' })).toBeTruthy();
    cleanup();
    api.listElements.mockResolvedValue([flightEl(), other, { ...other, id: 'x-2' }]);
    renderPage();
    expect(await screen.findByText('2 other elements hidden until their sections are built')).toBeTruthy();
  });

  it('shows no hidden notice when every element has a section', async () => {
    api.listElements.mockResolvedValue([flightEl(), carEl(), activityEl()]);
    renderPage();
    expect(await screen.findByRole('region', { name: 'Cars' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Activities' })).toBeTruthy();
    expect(screen.queryByText(/hidden until/)).toBeNull();
  });

  it('shows what was paid in the Flights and Lodging headers and on the stay row', async () => {
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '', bookingId: 'b-2',
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    const money = { tripId: 'trip-1', confirmationNumber: null, advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null, notes: null,
      createdAt: '', updatedAt: '', travelerIds: [], actualTotalPoints: 0 };
    api.listElements.mockResolvedValue([flightEl(), hotel]);
    api.listBookings.mockResolvedValue([
      { ...money, id: 'b-1', elementIds: ['el-1'], dueAtBookingCash: 420, actualTotalCash: 420 },
      { ...money, id: 'b-2', elementIds: ['h-1'], dueAtBookingCash: 746.58, dueLaterCash: 100, actualTotalCash: 500 },
    ]);
    renderPage();
    const flights = await screen.findByRole('region', { name: 'Flights' });
    expect(within(flights).getByText('Total $420.00 · Paid $420.00')).toBeTruthy();
    expect(within(flights).queryByText(/^Paid/)).toBeNull();
    const lodging = screen.getByRole('region', { name: 'Lodging' });
    expect(within(lodging).getByText('Total $846.58 · Paid $500.00')).toBeTruthy();
    const row = within(lodging).getByRole('button', { name: 'Open Resort' });
    expect(within(row).getByText('$846.58 total · $746.58 at booking · $100.00 at check-in ($423.29/nt)')).toBeTruthy();
    expect(within(row).getByText('Paid $500.00')).toBeTruthy();
  });

  it('opens a stay with Details, Rooms and Payments tabs', async () => {
    const user = userEvent.setup();
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '', bookingId: 'b-1',
      rooms: [{ id: 'r-1', elementId: 'h-1', position: 0, roomType: null, beds: [], description: null, amenities: [], otherAmenities: null, travelerIds: [] }],
      hotelDetails: { address: '1 Beach Rd', phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    api.listElements.mockResolvedValue([hotel]);
    api.listBookings.mockResolvedValue([{ id: 'b-1', tripId: 'trip-1', elementIds: ['h-1'], travelerIds: [], confirmationNumber: 'H-1', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null, notes: null,
      createdAt: '', updatedAt: '', actualTotalCash: 0, actualTotalPoints: 0, bookingSite: 'Expedia', siteItineraryNumber: '7231004' }]);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Resort' }));
    const dialog = await screen.findByRole('dialog', { name: 'Resort' });
    expect(within(dialog).getByRole('tab', { name: /Details/ })).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: /Rooms/ })).toBeTruthy();
    expect(within(dialog).queryByRole('tab', { name: /Seats/ })).toBeNull();
    expect(within(dialog).getByRole('link', { name: 'Open in Maps' })).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: /Payments/ })).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: /Rooms/ }).textContent).toContain('1');
    expect(within(dialog).getByText('Expedia 7231004 · Hotel H-1')).toBeTruthy();
    expect(within(dialog).getByText('payments tab b-1')).toBeTruthy();
  });

  it('adds lodging and opens the new stay on the Rooms tab with the form open', async () => {
    const user = userEvent.setup();
    const created = { id: 'h-9', tripId: 'trip-1', elementType: 'hotel', name: 'Casa', sortPosition: 0, createdAt: '', updatedAt: '',
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-02', checkOutTime: null, destinationId: null } };
    api.createElement.mockResolvedValue(created);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Lodging' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add lodging' });
    await user.type(within(dialog).getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(within(dialog).getByLabelText('Check-in date'), { target: { value: '2026-09-01' } });
    api.listElements.mockResolvedValue([created]);
    await user.click(within(dialog).getByRole('button', { name: 'Save stay' }));
    const stayDialog = await screen.findByRole('dialog', { name: 'Casa' });
    expect(within(stayDialog).getByText('rooms tab h-9 form open')).toBeTruthy();
  }, 15000);

  it('creates a flight without a name, closes the dialog and reloads elements', async () => {
    const user = userEvent.setup();
    api.createElement.mockResolvedValue({ id: 'el-2' });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Flight' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add flight' });
    expect(within(dialog).queryByLabelText('Name')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'mock fill leg' }));
    const callsBefore = api.listElements.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Save flight' }));

    await waitFor(() =>
      expect(api.createElement).toHaveBeenCalledWith(
        'trip-1',
        expect.objectContaining({
          elementType: 'flight',
          typeSpecificData: {
            legs: [expect.objectContaining({
              legOrder: 1, airline: 'WN', flightNumber: '123', departureAirport: 'DEN', arrivalAirport: 'SJD',
              departureDatetime: '2026-09-12T08:00', arrivalDatetime: '2026-09-12T11:00',
            })],
          },
        })
      )
    );
    expect(api.createElement.mock.calls[0][1]).not.toHaveProperty('name');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add flight' })).toBeNull());
    expect(api.listElements.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('blocks saving an incomplete leg with an inline message', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Flight' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add flight' });
    await user.click(within(dialog).getByRole('button', { name: 'Save flight' }));
    expect(await within(dialog).findByText('Enter the flight date')).toBeTruthy();
    expect(api.createElement).not.toHaveBeenCalled();
  });

  it('creates a two-leg flight with legOrder 1 and 2', async () => {
    const user = userEvent.setup();
    api.createElement.mockResolvedValue({ id: 'el-5' });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Flight' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add flight' });
    await user.click(within(dialog).getByRole('button', { name: 'mock two legs' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save flight' }));

    await waitFor(() =>
      expect(api.createElement).toHaveBeenCalledWith(
        'trip-1',
        expect.objectContaining({
          typeSpecificData: {
            legs: [
              expect.objectContaining({ legOrder: 1, departureAirport: 'DEN', arrivalAirport: 'DAL' }),
              expect.objectContaining({ legOrder: 2, departureAirport: 'DAL', arrivalAirport: 'SJD' }),
            ],
          },
        })
      )
    );
  });

  it('opens a dialog with Details, Bookings and Seats tabs', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([twoLegFlight()]);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Open DEN → DAL → SJD' }));
    const dialog = await screen.findByRole('dialog', { name: 'DEN → DAL → SJD' });
    expect(within(dialog).getByRole('tab', { name: 'Details' })).toBeTruthy();
    expect(within(dialog).getByText(/Layover: 2h 15m/)).toBeTruthy();

    await user.click(within(dialog).getByRole('tab', { name: /Bookings/ }));
    expect(await within(dialog).findByText('booking card el-7')).toBeTruthy();

    await user.click(within(dialog).getByRole('tab', { name: 'Seats' }));
    expect(await within(dialog).findByText('seat grid leg-1')).toBeTruthy();
    expect(within(dialog).getByText('seat grid leg-2')).toBeTruthy();
  });

  it('passes trip bookings to the Bookings tab and reloads them on change', async () => {
    const user = userEvent.setup();
    const booking = {
      id: 'b1', tripId: 'trip-1', confirmationNumber: 'ABC', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
      notes: null, createdAt: '', updatedAt: '', elementIds: ['el-7'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
    };
    api.listElements.mockResolvedValue([twoLegFlight()]);
    api.listBookings.mockResolvedValue([booking]);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Open DEN → DAL → SJD' }));
    const dialog = await screen.findByRole('dialog', { name: 'DEN → DAL → SJD' });
    await user.click(within(dialog).getByRole('tab', { name: /Bookings/ }));
    expect(await within(dialog).findByText('1 trip bookings')).toBeTruthy();

    api.listBookings.mockResolvedValue([booking, { ...booking, id: 'b2' }]);
    await user.click(within(dialog).getByRole('button', { name: 'mock bookings changed' }));
    expect(await within(dialog).findByText('2 trip bookings')).toBeTruthy();
  });

  it('refetches participants when the packing section reports a change', async () => {
    const user = userEvent.setup();
    api.listParticipants.mockResolvedValue([{ id: 'p1', displayName: 'Taylor' }]);
    renderPage('/trips/trip-1?tab=packing');
    await screen.findByText('packing section');
    const before = api.listParticipants.mock.calls.length;
    api.listParticipants.mockResolvedValue([{ id: 'p1', displayName: 'Taylor' }, { id: 'p2', displayName: 'Sam' }]);
    await user.click(screen.getByRole('button', { name: 'mock packing changed' }));
    await waitFor(() => expect(api.listParticipants.mock.calls.length).toBeGreaterThan(before));
  });

  it('edits a leg inline through syncLegs only and keeps the dialog open', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([twoLegFlight()]);
    api.syncLegs.mockResolvedValue([]);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Open DEN → DAL → SJD' }));
    const dialog = await screen.findByRole('dialog', { name: 'DEN → DAL → SJD' });
    await user.click(within(dialog).getByRole('button', { name: 'Edit leg 2' }));
    const code = within(dialog).getByLabelText('Flight #');
    await user.clear(code);
    await user.type(code, 'WN201');
    await user.click(within(dialog).getByRole('button', { name: 'Save leg' }));

    await waitFor(() =>
      expect(api.syncLegs).toHaveBeenCalledWith('trip-1', 'el-7', [
        expect.objectContaining({ id: 'leg-1', airline: 'WN', flightNumber: '100' }),
        expect.objectContaining({ id: 'leg-2', airline: 'WN', flightNumber: '201', departureAirport: 'DAL', arrivalAirport: 'SJD' }),
      ])
    );
    expect(api.updateElement).not.toHaveBeenCalled();
    expect(await screen.findByRole('dialog', { name: 'DEN → DAL → SJD' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save leg' })).toBeNull());
  });

  it('edits notes inline and clears them when emptied', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([flightEl({ notes: 'Window seats' })]);
    api.updateElement.mockResolvedValue({});
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Open Delta 45' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delta 45' });
    await user.click(within(dialog).getByRole('button', { name: /edit notes/i }));
    const notes = within(dialog).getByLabelText('Notes');
    await user.clear(notes);
    await user.click(within(dialog).getByRole('button', { name: 'Save notes' }));

    await waitFor(() => expect(api.updateElement).toHaveBeenCalledWith('trip-1', 'el-1', { notes: null }));
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: 'Save notes' })).toBeNull());
  });

  it('focuses the notes textarea when the notes editor opens', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([flightEl({ notes: 'Window seats' })]);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Open Delta 45' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delta 45' });
    await user.click(within(dialog).getByRole('button', { name: /edit notes/i }));

    const notes = within(dialog).getByLabelText('Notes');
    expect(document.activeElement).toBe(notes);
  });

  it('deletes a flight after confirming and closes the dialog', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([flightEl()]);
    api.deleteElement.mockResolvedValue(undefined);
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Open Delta 45' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delta 45' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete flight' }));
    api.listElements.mockResolvedValue([]);
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(api.deleteElement).toHaveBeenCalledWith('trip-1', 'el-1'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delta 45' })).toBeNull());
  });

  it('disables the Confirm delete button while the delete request is in flight', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([flightEl()]);
    let resolveDelete: (value: unknown) => void;
    api.deleteElement.mockReturnValue(new Promise(resolve => { resolveDelete = resolve; }));
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Open Delta 45' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delta 45' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete flight' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect((within(dialog).getByRole('button', { name: 'Confirm' }) as HTMLButtonElement).disabled).toBe(true));

    resolveDelete!(undefined);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delta 45' })).toBeNull());
  });

  it('shows an inline error with Retry when loading fails', async () => {
    const user = userEvent.setup();
    api.getTrip.mockRejectedValueOnce(new Error('boom'));
    renderPage();

    expect(await screen.findByText('boom')).toBeTruthy();
    const retry = screen.getByRole('button', { name: 'Retry' });
    const callsBefore = api.getTrip.mock.calls.length;
    await user.click(retry);

    await waitFor(() => expect(api.getTrip.mock.calls.length).toBe(callsBefore + 1));
    expect(await screen.findByRole('heading', { name: 'Cabo' })).toBeTruthy();
  });

  it('asks before closing a stay with unsaved edits', async () => {
    const user = userEvent.setup();
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '',
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    api.listElements.mockResolvedValue([hotel]);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Resort' }));
    const dialog = await screen.findByRole('dialog', { name: 'Resort' });
    await user.click(within(dialog).getByRole('button', { name: 'Edit stay' }));
    await user.type(within(dialog).getByLabelText('Hotel name'), ' Spa');
    await user.click(dialog.querySelector('.mantine-Modal-close') as HTMLElement);
    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByRole('dialog', { name: 'Resort' })).toBeTruthy();
    expect((within(dialog).getByLabelText('Hotel name') as HTMLInputElement).value).toBe('Resort Spa');
    await user.click(dialog.querySelector('.mantine-Modal-close') as HTMLElement);
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Resort' })).toBeNull());
  }, 15000);

  it('dismisses a planned flight and offers Restore', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([flightEl()]);
    api.dismissElement.mockResolvedValue({});
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Delta 45' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delta 45' });
    expect(within(dialog).getByText('Planned')).toBeTruthy();
    api.listElements.mockResolvedValue([flightEl({ dismissedAt: '2027-01-05' })]);
    await user.click(within(dialog).getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(api.dismissElement).toHaveBeenCalledWith('trip-1', 'el-1'));
    expect(await within(dialog).findByRole('button', { name: 'Restore' })).toBeTruthy();
    expect(within(dialog).getByText('Not booking')).toBeTruthy();
  });

  it('duplicates a stay and opens the copy', async () => {
    const user = userEvent.setup();
    const hotel = { id: 'h-1', tripId: 'trip-1', elementType: 'hotel', name: 'Resort', sortPosition: 2, createdAt: '', updatedAt: '', bookingId: 'b-1', rooms: [],
      hotelDetails: { address: null, phone: null, website: null, checkInDate: '2026-09-01', checkInTime: null, checkOutDate: '2026-09-03', checkOutTime: null, destinationId: null } };
    const hotelBooking = { id: 'b-1', tripId: 'trip-1', elementIds: ['h-1'], travelerIds: [], confirmationNumber: 'H-1', advertisedPriceCash: null,
      advertisedPricePoints: null, loyaltyProgramId: null, notes: null, createdAt: '', updatedAt: '', actualTotalCash: 0, actualTotalPoints: 0 };
    const copy = { ...hotel, id: 'h-2', bookingId: 'b-2' };
    api.listElements.mockResolvedValue([hotel]);
    api.listBookings.mockResolvedValue([hotelBooking]);
    api.duplicateElement.mockResolvedValue(copy);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Resort' }));
    const dialog = await screen.findByRole('dialog', { name: 'Resort' });
    api.listElements.mockResolvedValue([hotel, copy]);
    api.listBookings.mockResolvedValue([hotelBooking, { ...hotelBooking, id: 'b-2', elementIds: ['h-2'], status: 'planned', confirmationNumber: null }]);
    await user.click(within(dialog).getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(api.duplicateElement).toHaveBeenCalledWith('trip-1', 'h-1'));
    expect(await screen.findByText('payments tab b-2')).toBeTruthy();
  }, 15000);

  it('shows activities and opens one on Details with a Payments tab', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([activityEl()]);
    api.listBookings.mockResolvedValue([activityBooking()]);
    renderPage();
    const section = await screen.findByRole('region', { name: 'Activities' });
    expect(within(section).getByText('Richard Rodgers Theatre')).toBeTruthy();
    expect(screen.queryByText(/hidden until/)).toBeNull();
    await user.click(within(section).getByRole('button', { name: 'Open Hamilton' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hamilton' });
    expect(within(dialog).getByRole('tab', { name: /Details/ })).toBeTruthy();
    await user.click(within(dialog).getByRole('tab', { name: /Payments/ }));
    expect(await within(dialog).findByText('payments tab b-9')).toBeTruthy();
  });

  it('adds a planned activity from the Add menu and opens it', async () => {
    const user = userEvent.setup();
    const created = activityEl({ id: 'a-9', name: 'Dinner at Lupa', bookingId: 'b-10' });
    api.createElement.mockResolvedValue(created);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Activity' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add activity' });
    await user.click(within(dialog).getByRole('radio', { name: 'Planned' }));
    await user.type(within(dialog).getByLabelText(/^Title/), 'Dinner at Lupa');
    fireEvent.change(within(dialog).getByLabelText(/^Start date/), { target: { value: '2026-09-02' } });
    api.listElements.mockResolvedValue([created]);
    await user.click(within(dialog).getByRole('button', { name: 'Save activity' }));
    await waitFor(() =>
      expect(api.createElement).toHaveBeenCalledWith('trip-1', expect.objectContaining({
        elementType: 'activity', name: 'Dinner at Lupa', booking: expect.objectContaining({ status: 'planned' }),
      })),
    );
    expect(await screen.findByRole('dialog', { name: 'Dinner at Lupa' })).toBeTruthy();
  }, 15000);

  it('shows cars in their own section with totals', async () => {
    api.listElements.mockResolvedValue([carEl()]);
    api.listBookings.mockResolvedValue([carBooking]);
    renderPage();
    const cars = await screen.findByRole('region', { name: 'Cars' });
    expect(within(cars).getByText('Total $380.00')).toBeTruthy();
    const row = within(cars).getByRole('button', { name: 'Open Hertz · Midsize' });
    expect(within(row).getByText('Sep 1 → Sep 5 · 4 days')).toBeTruthy();
    expect(within(row).getByText('SJD · On airport')).toBeTruthy();
    expect(within(row).getByText('72 / R-1')).toBeTruthy();
    expect(within(row).getByText('Remaining $380.00 at pickup')).toBeTruthy();
  });

  it('opens a car with Details and Payments tabs', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([carEl()]);
    api.listBookings.mockResolvedValue([carBooking]);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Hertz · Midsize' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hertz · Midsize' });
    expect(within(dialog).getByRole('tab', { name: /Details/ })).toBeTruthy();
    expect(within(dialog).getByRole('tab', { name: /Payments/ })).toBeTruthy();
    expect(within(dialog).queryByRole('tab', { name: /Rooms/ })).toBeNull();
    expect(within(dialog).queryByRole('tab', { name: /Seats/ })).toBeNull();
    expect(within(dialog).getByText('Expedia 72 · Rental R-1')).toBeTruthy();
    expect(within(dialog).getByText('payments tab b-c')).toBeTruthy();
  });

  it('asks before closing a car with unsaved edits', async () => {
    const user = userEvent.setup();
    api.listElements.mockResolvedValue([carEl()]);
    api.listBookings.mockResolvedValue([carBooking]);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Open Hertz · Midsize' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hertz · Midsize' });
    await user.click(within(dialog).getByRole('button', { name: 'Edit car rental' }));
    await user.type(within(dialog).getByLabelText('Example model'), 'Kia K5');
    await user.click(dialog.querySelector('.mantine-Modal-close') as HTMLElement);
    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Hertz · Midsize' })).toBeNull());
  }, 15000);

  it('adds a car rental from the Add menu and opens it', async () => {
    const user = userEvent.setup();
    const created = carEl({ id: 'c-9', bookingId: null, carRentalDetails: { ...carEl().carRentalDetails, carClass: null } });
    api.createElement.mockResolvedValue(created);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Car rental' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add car rental' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Rental company' }), 'Hertz');
    fireEvent.change(within(dialog).getByLabelText('Pickup date'), { target: { value: '2026-09-01' } });
    api.listElements.mockResolvedValue([created]);
    await user.click(within(dialog).getByRole('button', { name: 'Save car rental' }));
    await waitFor(() => expect(api.createElement).toHaveBeenCalled());
    expect(api.createElement.mock.calls[0][1]).toMatchObject({ elementType: 'car_rental', name: 'Hertz' });
    expect(await screen.findByRole('dialog', { name: 'Hertz' })).toBeTruthy();
  }, 15000);
});
