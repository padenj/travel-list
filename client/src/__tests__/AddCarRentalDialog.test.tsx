/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { AddCarRentalDialog } from '../components/AddCarRentalDialog';
import { tripApi } from '../api/tripApi';
import { TripParticipant } from '../types/trip';

vi.mock('../api/tripApi', () => ({ tripApi: { createElement: vi.fn(), createParticipant: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const mom: TripParticipant = { id: 'p1', tripId: 't1', displayName: 'Mom', createdAt: '' };

function renderDialog(props: Partial<React.ComponentProps<typeof AddCarRentalDialog>> = {}) {
  return renderWithMantine(
    <AddCarRentalDialog tripId="t1" opened destinations={[]} participants={[mom]} onParticipantsChanged={() => {}}
      onClose={() => {}} onCreated={() => {}} {...props} />,
  );
}

const fill = async () => {
  await userEvent.type(screen.getByRole('textbox', { name: 'Rental company' }), 'Hertz');
  fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: '2027-03-01' } });
};

describe('AddCarRentalDialog', { timeout: 30000 }, () => {
  beforeEach(() => vi.mocked(tripApi.createElement).mockReset());
  afterEach(() => cleanup());

  it('requires a rental company', async () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Add car rental' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    expect(await screen.findByText('Rental company is required')).toBeTruthy();
    expect(tripApi.createElement).not.toHaveBeenCalled();
  });

  it('creates a booked Expedia car paid at pickup, without a payment', async () => {
    const created = { id: 'c1', elementType: 'car_rental', name: 'Hertz' };
    vi.mocked(tripApi.createElement).mockResolvedValue(created as any);
    const onCreated = vi.fn();
    renderDialog({ onCreated });
    await fill();
    await userEvent.click(screen.getByRole('radio', { name: "Agent's choice" }));
    await userEvent.click(screen.getByRole('radio', { name: 'On airport' }));
    await userEvent.type(screen.getByLabelText('Pickup airport'), 'MCO');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Booking site' }), 'Expedia');
    fireEvent.change(screen.getByLabelText('Due at pickup (cash)'), { target: { value: '380' } });
    expect(screen.queryByLabelText('Actual make and model')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload).toMatchObject({
      elementType: 'car_rental', name: 'Hertz',
      typeSpecificData: {
        carClass: 'mystery', pickupDate: '2027-03-01', returnDate: '2027-03-02', pickupLocationType: 'on_airport', pickupAirportCode: 'MCO',
        returnSameAsPickup: true, drivers: [{ participantId: 'p1', isPrimary: true }],
      },
      booking: { bookingSite: 'Expedia', dueLaterCash: 380 },
    });
    expect(payload.booking).not.toHaveProperty('status');
    expect(payload.firstTransaction).toBeUndefined();
  });

  it('creates a planned car with only the quote', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'c1' } as any);
    renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    expect(screen.queryByLabelText('Rental confirmation #')).toBeNull();
    await fill();
    fireEvent.change(screen.getByLabelText('Total (cash)'), { target: { value: '380' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking).toMatchObject({ status: 'planned', bookingSite: null, confirmationNumber: null, advertisedPriceCash: 380 });
    expect(payload.firstTransaction).toBeUndefined();
  });

  it('asks before discarding typed values', async () => {
    const onClose = vi.fn();
    renderDialog({ onClose });
    await userEvent.type(screen.getByRole('textbox', { name: 'Rental company' }), 'Avis');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('shows server errors inline', async () => {
    vi.mocked(tripApi.createElement).mockRejectedValueOnce(new Error('Traveler not found'));
    renderDialog();
    await fill();
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    expect(await screen.findByText('Traveler not found')).toBeTruthy();
  });

  it('hides points for the price and the first payment until "Use points" is ticked', async () => {
    renderDialog();
    expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Due at booking (points)')).toBeTruthy();
    expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  });

  it('sends no points, not even in the first payment, after "Use points" is unticked', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'c1' } as any);
    renderDialog();
    await fill();
    await userEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('Due at booking (points)'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '100' } });
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('5000');
    await userEvent.click(screen.getByLabelText('Use points'));
    await userEvent.click(screen.getByRole('button', { name: 'Save car rental' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking.dueAtBookingPoints ?? 0).toBe(0);
    expect(payload.firstTransaction).toMatchObject({ amountCash: 100 });
    expect(payload.firstTransaction.amountPoints ?? 0).toBe(0);
  });

  it('forgets the "Use points" tick when the dialog is closed and reopened', async () => {
    // An outside button flips `opened` so the dialog stays mounted, as in the app.
    function Harness() {
      const [opened, setOpened] = useState(true);
      return (
        <>
          <button onClick={() => setOpened(o => !o)}>toggle dialog</button>
          <AddCarRentalDialog tripId="t1" opened={opened} destinations={[]} participants={[mom]} onParticipantsChanged={() => {}}
          onClose={() => {}} onCreated={() => {}} />
        </>
      );
    }
    renderWithMantine(<Harness />);
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Due at booking (points)')).toBeTruthy();
    fireEvent.click(screen.getByText('toggle dialog'));
    await waitFor(() => expect(screen.queryByLabelText('Use points')).toBeNull());
    fireEvent.click(screen.getByText('toggle dialog'));
    await screen.findByLabelText('Use points');
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
  });
});
