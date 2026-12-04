/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { AddLodgingDialog } from '../components/AddLodgingDialog';
import { tripApi } from '../api/tripApi';

vi.mock('../api/tripApi', () => ({ tripApi: { createElement: vi.fn() } }));

vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

describe('AddLodgingDialog', { timeout: 30000 }, () => {
  beforeEach(() => vi.mocked(tripApi.createElement).mockReset());
  afterEach(() => cleanup());

  it('requires a name', async () => {
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    expect(await screen.findByText('Hotel name is required')).toBeTruthy();
    expect(tripApi.createElement).not.toHaveBeenCalled();
  });

  it('defaults check-out to check-in + 1 and creates the stay', async () => {
    const created = { id: 'h1', elementType: 'hotel', name: 'Casa' };
    vi.mocked(tripApi.createElement).mockResolvedValue(created as any);
    const onCreated = vi.fn();
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={onCreated} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    expect((screen.getByLabelText('Check-out date') as HTMLInputElement).value).toBe('2027-03-02');
    expect(screen.queryByRole('textbox', { name: 'Destination' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    expect(tripApi.createElement).toHaveBeenCalledWith('t1', expect.objectContaining({
      elementType: 'hotel', name: 'Casa',
      typeSpecificData: expect.objectContaining({ checkInDate: '2027-03-01', checkOutDate: '2027-03-02', destinationId: null }),
    }));
  });

  it('shows the destination select when the trip has destinations', () => {
    renderWithMantine(<AddLodgingDialog tripId="t1" opened
      destinations={[{ id: 'd1', tripId: 't1', name: 'Paris', color: null, position: 0, packingListId: 'p', memberIds: [] }]}
      onClose={() => {}} onCreated={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Destination' })).toBeTruthy();
  });

  it('shows server errors inline', async () => {
    vi.mocked(tripApi.createElement).mockRejectedValueOnce(new Error('Destination not found'));
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    expect(await screen.findByText('Destination not found')).toBeTruthy();
  });

  it('sends the booking fields with the stay', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    await userEvent.click(screen.getByRole('checkbox', { name: '3 PM' }));
    await userEvent.click(screen.getByRole('checkbox', { name: '11 AM' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Booking site' }), 'Expedia');
    await userEvent.type(screen.getByLabelText('Site itinerary #'), '7231004');
    await userEvent.type(screen.getByLabelText('Hotel confirmation #'), 'H-88213');
    await userEvent.type(screen.getByLabelText('Nightly (cash)'), '403');
    await userEvent.type(screen.getByLabelText('Total (cash)'), '1612');
    await userEvent.type(screen.getByLabelText('Rate options'), 'Pay now');
    await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '1430');
    await userEvent.type(screen.getByLabelText('Due at check-in (cash)'), '182.40');
    await userEvent.type(screen.getByLabelText('Check-in note'), 'Resort fee');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Pool' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.typeSpecificData).toMatchObject({ checkInTime: '15:00', checkOutTime: '11:00', amenities: ['pool'] });
    expect(payload.booking).toMatchObject({
      bookingSite: 'Expedia', siteItineraryNumber: '7231004', confirmationNumber: 'H-88213',
      advertisedRateCash: 403, advertisedPriceCash: 1612, rateNotes: 'Pay now', dueAtBookingCash: 1430, dueLaterCash: 182.4, dueLaterNotes: 'Resort fee',
    });
    expect(payload.booking).not.toHaveProperty('status');
    expect(payload.booking).not.toHaveProperty('payAt');
    expect(payload.booking).not.toHaveProperty('advertisedIncludesTaxes');
  });

  it('creates a planned stay without booking-only fields or a payment', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    expect((screen.getByRole('radio', { name: 'Booked' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByLabelText('Hotel confirmation #')).toBeTruthy();

    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.getByText('Quote')).toBeTruthy();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Maybe Inn');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Total (cash)'), { target: { value: '747' } });
    expect(screen.queryByLabelText('Also record payment')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.firstTransaction).toBeUndefined();
    expect(payload.booking).toMatchObject({
      status: 'planned', confirmationNumber: null, bookingSite: null, siteItineraryNumber: null, refundability: null, cancelBy: null,
      advertisedPriceCash: 747,
    });
    expect(payload.booking).not.toHaveProperty('dueAtBookingCash');
  });

  it('starts as Booked again after saving a planned stay', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Maybe Inn');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    await waitFor(() => expect((screen.getByRole('radio', { name: 'Booked' }) as HTMLInputElement).checked).toBe(true));
  });

  it('saves a planned stay even if a hidden cancel-by time has no date', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Maybe Inn');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.click(screen.getByRole('textbox', { name: 'Cancel by time other' }));
    fireEvent.click(screen.getByRole('option', { name: '6 PM' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    expect(await screen.findByText('Add a cancel-by date for the time')).toBeTruthy();
    expect(tripApi.createElement).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    expect(screen.queryByText('Add a cancel-by date for the time')).toBeNull();
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking).toMatchObject({ status: 'planned', cancelBy: null });
  });

  it('closes without asking when nothing was entered', async () => {
    const onClose = vi.fn();
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={onClose} onCreated={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('asks before discarding typed values', async () => {
    const onClose = vi.fn();
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={onClose} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Hotel name') as HTMLInputElement).value).toBe('Casa');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('offers "Also record payment" for a booked stay and follows the due at booking', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    expect((screen.getByLabelText('Also record payment') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '500' } });
    expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('500');
    fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2027-01-05' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.firstTransaction).toEqual({ transactionDate: '2027-01-05', paymentMethodId: null });
  });

  it('records a different amount than the due at booking', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '746.58' } });
    fireEvent.change(screen.getByLabelText('Due at check-in (cash)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2027-01-05' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking).toMatchObject({ dueAtBookingCash: 746.58, dueLaterCash: 100 });
    expect(payload.firstTransaction).toEqual({ transactionDate: '2027-01-05', paymentMethodId: null, amountCash: 500, amountPoints: 0 });
  });

  it('blocks saving a typed zero payment', async () => {
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '0' } });
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    expect((await screen.findAllByText('Enter a payment amount')).length).toBeGreaterThan(0);
    expect(tripApi.createElement).not.toHaveBeenCalled();
  });

  it('skips the first payment when unchecked', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at booking (cash)'), { target: { value: '500' } });
    fireEvent.click(screen.getByLabelText('Also record payment'));
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    expect((vi.mocked(tripApi.createElement).mock.calls[0][1] as any).firstTransaction).toBeUndefined();
  });

  it('sends no payment for a pay-at-property stay unless an amount is typed', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    fireEvent.change(screen.getByLabelText('Due at check-in (cash)'), { target: { value: '820.49' } });
    fireEvent.change(screen.getByLabelText('Check-in note'), { target: { value: 'PHP 52,275.00' } });
    expect((screen.getByLabelText('Also record payment') as HTMLInputElement).checked).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1] as any;
    expect(payload.booking).toMatchObject({ dueAtBookingCash: null, dueLaterCash: 820.49, dueLaterNotes: 'PHP 52,275.00' });
    expect(payload.firstTransaction).toBeUndefined();
  });

  it('hides points for the price and the first payment until "Use points" is ticked', async () => {
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Due at booking (points)')).toBeTruthy();
    expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  });

  it('sends no points, not even in the first payment, after "Use points" is unticked', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'h1' } as any);
    renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
    await userEvent.type(screen.getByLabelText('Hotel name'), 'Casa');
    fireEvent.change(screen.getByLabelText('Check-in date'), { target: { value: '2027-03-01' } });
    await userEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('Due at booking (points)'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '100' } });
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('5000');
    await userEvent.click(screen.getByLabelText('Use points'));
    await userEvent.click(screen.getByRole('button', { name: 'Save stay' }));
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
          <AddLodgingDialog tripId="t1" opened={opened} destinations={[]} onClose={() => {}} onCreated={() => {}} />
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
