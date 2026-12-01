// client/src/__tests__/AddActivityDialog.test.tsx
/* @vitest-environment jsdom */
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
});
