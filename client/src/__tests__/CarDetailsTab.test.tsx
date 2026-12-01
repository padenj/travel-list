/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CarDetailsTab } from '../components/CarDetailsTab';
import { tripApi } from '../api/tripApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { Booking, CarRentalDetails, TripElement, TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    updateElement: vi.fn(), deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(), duplicateElement: vi.fn(),
    uncancelBooking: vi.fn(), cancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(), createParticipant: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const details: CarRentalDetails = {
  carClass: 'midsize', exampleModel: 'Toyota Corolla or similar',
  pickupDate: '2027-03-01', pickupTime: '10:30', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
  pickupAddress: '1 Airport Blvd\nOrlando, FL', pickupPhone: '+1 407',
  returnSameAsPickup: true, returnDate: '2027-03-05', returnTime: '09:00',
  returnLocationType: null, returnAirportCode: null, returnAddress: null, returnPhone: null,
  actualMakeModel: 'Toyota Camry', actualColor: 'Silver', actualPlate: 'ABC 1234',
  destinationId: 'd1', destinationName: 'Orlando',
  drivers: [{ participantId: 'p1', isPrimary: true }, { participantId: 'p2', isPrimary: false }],
};
const element: TripElement = {
  id: 'c1', tripId: 't1', elementType: 'car_rental', name: 'Hertz', sortPosition: 0, createdAt: '', updatedAt: '', notes: 'Gold counter',
  carRentalDetails: details, bookingId: 'b1',
};
const booking: Booking = {
  id: 'b1', tripId: 't1', confirmationNumber: 'R-1', advertisedPriceCash: 380, advertisedPricePoints: null, loyaltyProgramId: 'lp1', loyaltyProgramName: 'Gold Plus',
  notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
  bookingSite: 'Expedia', siteItineraryNumber: '72', advertisedRateCash: 95, rateNotes: 'Unlimited miles',
  dueLaterCash: 380, dueLaterNotes: 'Taxes at the counter', refundability: 'free', cancelBy: '2027-02-27',
};
const people: TripParticipant[] = [
  { id: 'p1', tripId: 't1', displayName: 'Jen', createdAt: '' },
  { id: 'p2', tripId: 't1', displayName: 'Mike', createdAt: '' },
];

function renderTab(props: Partial<React.ComponentProps<typeof CarDetailsTab>> = {}) {
  return renderWithMantine(
    <CarDetailsTab tripId="t1" element={element} booking={booking} destinations={[]} participants={people} onParticipantsChanged={() => {}}
      onChanged={() => {}} onDeleted={() => {}} onEditingChange={() => {}} onDirtyChange={() => {}} {...props} />,
  );
}

describe('CarDetailsTab', { timeout: 30000 }, () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([]);
    vi.mocked(loyaltyProgramApi.list).mockResolvedValue([]);
  });
  afterEach(() => cleanup());

  it('shows the car, drivers, pickup and return', () => {
    renderTab();
    expect(screen.getByText('Mar 1 → Mar 5 · 4 days')).toBeTruthy();
    expect(screen.getByText('Midsize · Toyota Corolla or similar')).toBeTruthy();
    expect(screen.getByText('Drivers: Jen (primary), Mike')).toBeTruthy();
    expect(screen.getByText('Orlando')).toBeTruthy();
    expect(screen.getByText('Mon, Mar 1 · 10:30 AM')).toBeTruthy();
    expect(screen.getByText('MCO · On airport')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open in Maps' }).getAttribute('href')).toContain(encodeURIComponent('1 Airport Blvd'));
    expect(screen.getByRole('link', { name: '+1 407' }).getAttribute('href')).toBe('tel:+1 407');
    expect(screen.getByText('Fri, Mar 5 · 9:00 AM')).toBeTruthy();
    expect(screen.getByText('Same location')).toBeTruthy();
    expect(screen.getByText('Silver Toyota Camry · ABC 1234')).toBeTruthy();
    expect(screen.getByText('Gold counter')).toBeTruthy();
  });

  it('shows the booking with the car wording', () => {
    renderTab();
    expect(screen.getByText('Expedia 72 · Rental R-1')).toBeTruthy();
    expect(screen.getByText('Loyalty: Gold Plus')).toBeTruthy();
    expect(screen.getByText('Quote $380 total · $95/day · Unlimited miles')).toBeTruthy();
    expect(screen.getByText('Total $380.00 · At pickup $380.00 (Taxes at the counter)')).toBeTruthy();
    expect(screen.getByText('Free cancel until Feb 27')).toBeTruthy();
  });

  it('shows a one-way return location', () => {
    renderTab({ element: { ...element, carRentalDetails: { ...details, returnSameAsPickup: false, returnLocationType: 'shuttle', returnAirportCode: 'TPA' } } });
    expect(screen.queryByText('Same location')).toBeNull();
    expect(screen.getByText('TPA · Shuttle')).toBeTruthy();
  });

  it('edits and saves', async () => {
    vi.mocked(tripApi.updateElement).mockResolvedValue({} as any);
    const onChanged = vi.fn();
    const onDirtyChange = vi.fn();
    renderTab({ onChanged, onDirtyChange });
    await userEvent.click(screen.getByRole('button', { name: 'Edit car rental' }));
    expect((screen.getByLabelText('Actual make and model') as HTMLInputElement).value).toBe('Toyota Camry');
    await userEvent.clear(screen.getByLabelText('Plate'));
    await userEvent.type(screen.getByLabelText('Plate'), 'XYZ 9');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(tripApi.updateElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.updateElement).mock.calls[0][2] as any;
    expect(payload).not.toHaveProperty('elementType');
    expect(payload.typeSpecificData).toMatchObject({ actualPlate: 'XYZ 9', drivers: details.drivers });
    expect(payload.booking).toMatchObject({ confirmationNumber: 'R-1', dueLaterCash: 380 });
    expect(onChanged).toHaveBeenCalled();
  });

  it('confirms before deleting', async () => {
    vi.mocked(tripApi.deleteElement).mockResolvedValue(undefined as any);
    const onDeleted = vi.fn();
    renderTab({ onDeleted });
    await userEvent.click(screen.getByRole('button', { name: 'Delete car rental' }));
    expect(screen.getByText('Delete this car rental?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
  });

  it('booked car: Rebook and Cancel rental', async () => {
    renderTab();
    expect(screen.getByRole('button', { name: 'Rebook' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel rental' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking R-1' })).toBeTruthy();
  });

  it('planned car: Mark as booked, and the edit form has no booking fields', async () => {
    renderTab({ booking: { ...booking, status: 'planned', confirmationNumber: null } });
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mark as booked' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel rental' })).toBeNull();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Edit car rental' }));
    expect(screen.queryByLabelText('Rental confirmation #')).toBeNull();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
  });
});
