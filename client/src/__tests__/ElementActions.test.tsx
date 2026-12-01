/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ElementActions } from '../components/ElementActions';
import { tripApi } from '../api/tripApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { Booking, TripElement } from '../types/trip';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    deleteElement: vi.fn(), dismissElement: vi.fn(), restoreElement: vi.fn(), duplicateElement: vi.fn(),
    uncancelBooking: vi.fn(), cancelBooking: vi.fn(), rebookBooking: vi.fn(), markBooked: vi.fn(),
  },
}));
vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

const element: TripElement = { id: 'c1', tripId: 't1', elementType: 'car_rental', name: 'Hertz', sortPosition: 0, createdAt: '', updatedAt: '' };
const booking: Booking = {
  id: 'b1', tripId: 't1', confirmationNumber: 'R-1', advertisedPriceCash: null, advertisedPricePoints: null, loyaltyProgramId: null,
  notes: null, createdAt: '', updatedAt: '', elementIds: ['c1'], travelerIds: [], actualTotalCash: 0, actualTotalPoints: 0,
};

function renderActions(props: Partial<React.ComponentProps<typeof ElementActions>> = {}) {
  return renderWithMantine(
    <ElementActions
      tripId="t1" element={element} booking={booking} participants={[]} noun="car rental" cancelLabel="Cancel rental"
      confirmingDelete={false} onConfirmingDeleteChange={() => {}} onError={() => {}} onDialogChange={() => {}}
      onChanged={() => {}} onDeleted={() => {}} {...props}
    />,
  );
}

describe('ElementActions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(paymentMethodApi.list).mockResolvedValue([]);
    vi.mocked(loyaltyProgramApi.list).mockResolvedValue([]);
  });
  afterEach(() => cleanup());

  it('uses the noun in the buttons, the delete prompt and the errors', async () => {
    vi.mocked(tripApi.deleteElement).mockRejectedValue('nope');
    const onError = vi.fn();
    const onConfirmingDeleteChange = vi.fn();
    renderActions({ confirmingDelete: true, onError, onConfirmingDeleteChange });
    expect(screen.getByRole('button', { name: 'Cancel rental' })).toBeTruthy();
    expect(screen.getByText('Delete this car rental?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(onError).toHaveBeenLastCalledWith('Failed to delete car rental'));
    expect(onConfirmingDeleteChange).toHaveBeenCalledWith(false);
  });

  it('reports an open booking dialog', async () => {
    const onDialogChange = vi.fn();
    renderActions({ onDialogChange });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel rental' }));
    expect(await screen.findByRole('dialog', { name: 'Cancel booking R-1' })).toBeTruthy();
    expect(onDialogChange).toHaveBeenLastCalledWith(true);
  });

  it('duplicates and dismisses', async () => {
    const copy = { ...element, id: 'c2' };
    vi.mocked(tripApi.duplicateElement).mockResolvedValue(copy);
    vi.mocked(tripApi.dismissElement).mockResolvedValue({} as any);
    const onDuplicated = vi.fn();
    const onChanged = vi.fn();
    renderActions({ booking: { ...booking, status: 'planned' }, onDuplicated, onChanged });
    expect(screen.getByText('Planned')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(onDuplicated).toHaveBeenCalledWith(copy));
    await userEvent.click(screen.getByRole('button', { name: 'Not booking this' }));
    await waitFor(() => expect(tripApi.dismissElement).toHaveBeenCalledWith('t1', 'c1'));
    expect(onChanged).toHaveBeenCalled();
  });
});
