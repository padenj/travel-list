// client/src/__tests__/AddActivityDialog.test.tsx
/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { AddActivityDialog } from '../components/AddActivityDialog';
import { tripApi } from '../api/tripApi';

vi.mock('../api/tripApi', () => ({ tripApi: { createElement: vi.fn() } }));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/expenseCategoryApi', () => ({ expenseCategoryApi: { list: vi.fn().mockResolvedValue([]) } }));

const people = [{ id: 'dad', tripId: 't1', displayName: 'Dad', createdAt: '' }];

function renderDialog(onCreated = vi.fn()) {
  renderWithMantine(<AddActivityDialog tripId="t1" opened participants={people} onClose={() => {}} onCreated={onCreated} />);
  return onCreated;
}

async function fillBasics() {
  await userEvent.type(screen.getByLabelText(/^Title/), 'Hamilton');
  fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: '2027-05-08' } });
}

describe('AddActivityDialog', { timeout: 30000 }, () => {
  beforeEach(() => vi.mocked(tripApi.createElement).mockReset());
  afterEach(() => cleanup());

  it('requires a title', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    expect(await screen.findByText('Title is required')).toBeTruthy();
    expect(tripApi.createElement).not.toHaveBeenCalled();
  });

  it('creates a booked ticket', async () => {
    const created = { id: 'a1', elementType: 'activity', name: 'Hamilton' };
    vi.mocked(tripApi.createElement).mockResolvedValue(created as any);
    const onCreated = renderDialog();
    await fillBasics();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '199');
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created));
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1];
    expect(payload).toMatchObject({
      elementType: 'activity', name: 'Hamilton',
      typeSpecificData: { kind: 'ticket', startDate: '2027-05-08', quantity: 1 },
      booking: { status: 'booked', travelerIds: ['dad'], dueAtBookingCash: 199, journeyPrices: [] },
    });
    expect(payload.firstTransaction).toMatchObject({ transactionDate: expect.any(String) });
  });

  it('omits the first payment when unchecked', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'a1' } as any);
    renderDialog();
    await fillBasics();
    await userEvent.type(screen.getByLabelText('Due at booking (cash)'), '50');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Also record payment' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    expect(vi.mocked(tripApi.createElement).mock.calls[0][1]).not.toHaveProperty('firstTransaction');
  });

  it('creates a planned reservation with only a quote', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'a2' } as any);
    renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    await fillBasics();
    await userEvent.click(screen.getByRole('button', { name: 'Add a price' }));
    await userEvent.type(screen.getByLabelText('Quote total (cash)'), '80');
    expect(screen.queryByRole('checkbox', { name: 'Also record payment' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
    await waitFor(() => expect(tripApi.createElement).toHaveBeenCalled());
    const payload = vi.mocked(tripApi.createElement).mock.calls[0][1];
    expect(payload).toMatchObject({ typeSpecificData: { kind: 'reservation' }, booking: { status: 'planned', advertisedPriceCash: 80 } });
    expect(payload.booking).not.toHaveProperty('dueAtBookingCash');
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

  it('reaches payment points for a booked reservation whose price is hidden', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    expect(screen.getByRole('button', { name: 'Add a price' })).toBeTruthy();
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
  });

  it('offers no "Use points" for a planned reservation with the price hidden', async () => {
    renderDialog();
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Planned' }));
    expect(screen.queryByLabelText('Use points')).toBeNull();
  });

  it('sends no points, not even in the first payment, after "Use points" is unticked', async () => {
    vi.mocked(tripApi.createElement).mockResolvedValue({ id: 'a1' } as any);
    renderDialog();
    await fillBasics();
    await userEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(screen.getByLabelText('Due at booking (points)'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '100' } });
    expect((screen.getByLabelText('Amount (points)') as HTMLInputElement).value).toBe('5000');
    await userEvent.click(screen.getByLabelText('Use points'));
    await userEvent.click(screen.getByRole('button', { name: 'Save activity' }));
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
          <AddActivityDialog tripId="t1" opened={opened} participants={people} onClose={() => {}} onCreated={() => {}} />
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
