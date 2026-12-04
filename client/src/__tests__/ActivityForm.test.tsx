// client/src/__tests__/ActivityForm.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ActivityForm } from '../components/ActivityForm';
import { ActivityDraft, emptyActivityDraft } from '../utils/activityDraft';
import { TripParticipant } from '../types/trip';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));
vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: {
    list: vi.fn().mockResolvedValue([
      { id: 'tickets', name: 'Tickets', position: 0, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'fun', name: 'Activities / Entertainment', position: 1, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
      { id: 'gas', name: 'Gas', position: 2, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '' },
    ]),
  },
}));

const people: TripParticipant[] = [
  { id: 'dad', tripId: 't', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 't', displayName: 'Mom', createdAt: '' },
];

let latest: ActivityDraft;

function Harness({ planned = false, participants = people, paymentShown }: { planned?: boolean; participants?: TripParticipant[]; paymentShown?: boolean }) {
  const [draft, setDraft] = useState(() => emptyActivityDraft('ticket'));
  latest = draft;
  return <ActivityForm draft={draft} onChange={setDraft} participants={participants} planned={planned} paymentShown={paymentShown} />;
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
// Mantine's Select keeps its listbox mounted in tests, so the label matches the list too.
const categoryInput = () => screen.getByRole('textbox', { name: 'Category' }) as HTMLInputElement;

describe('ActivityForm', { timeout: 30000 }, () => {
  afterEach(() => cleanup());

  it('changes labels and defaults with the kind', async () => {
    renderWithMantine(<Harness />);
    expect(input('Tickets')).toBeTruthy();
    expect(input('Due at venue (cash)')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    expect(input('Party size')).toBeTruthy();
    expect(screen.getByText("Leave blank if you'll pay on the day.")).toBeTruthy();
    expect(screen.queryByLabelText('Due on arrival (cash)')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Add a price' }));
    expect(input('Due on arrival (cash)')).toBeTruthy();
    await userEvent.click(screen.getByRole('radio', { name: 'Tour' }));
    expect(input('People')).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Days' }) as HTMLInputElement).checked).toBe(true);
    expect(latest.kind).toBe('tour');
  });

  it('keeps the ticket count in step with travelers until it is edited', async () => {
    renderWithMantine(<Harness />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    expect(input('Tickets').value).toBe('2');
    expect(latest.travelerIds).toEqual(['dad', 'mom']);
    fireEvent.change(input('Tickets'), { target: { value: '3' } });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    expect(input('Tickets').value).toBe('3');
  });

  it('offers a per-person price once travelers are chosen', async () => {
    renderWithMantine(<Harness />);
    expect(screen.queryByRole('radio', { name: 'Per person' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Per person' }));
    expect(input('Per person cash')).toBeTruthy();
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
    expect(latest.pricing).toBe('perPerson');
  });

  it('hides what you pay and cancellation when planned', () => {
    renderWithMantine(<Harness planned />);
    expect(input('Quote total (cash)')).toBeTruthy();
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
    expect(screen.queryByLabelText('Cancellation policy')).toBeNull();
  });

  it('hides points until "Use points" is ticked, and unticking clears them', async () => {
    renderWithMantine(<Harness />);
    expect(screen.queryByLabelText('Quote total (points)')).toBeNull();
    expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
    await userEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(input('Quote total (points)'), { target: { value: '5000' } });
    fireEvent.change(input('Due at booking (points)'), { target: { value: '5000' } });
    expect(latest.pricePoints).toBe('5000');
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Quote total (points)')).toBeNull();
    expect(latest.pricePoints).toBe('');
    expect(latest.price.atBookingPoints).toBe('');
  });

  it('hides the per-person points too, and clears them when unticked', async () => {
    renderWithMantine(<Harness />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Per person' }));
    expect(screen.queryByLabelText('Per person points')).toBeNull();
    await userEvent.click(screen.getByLabelText('Use points'));
    fireEvent.change(input('Per person points'), { target: { value: '300' } });
    expect(latest.grid.journeys[0].price.points).toBe('300');
    await userEvent.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Per person points')).toBeNull();
    expect(latest.grid.journeys[0].price.points).toBe('');
  });

  it('offers "Use points" only once a reservation price is shown', async () => {
    renderWithMantine(<Harness />);
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    expect(screen.queryByLabelText('Use points')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Add a price' }));
    expect(screen.getAllByLabelText('Use points')).toHaveLength(1);
  });

  it('offers "Use points" for a reservation with the price hidden when a payment is shown', async () => {
    renderWithMantine(<Harness paymentShown />);
    await userEvent.click(screen.getByRole('radio', { name: 'Reservation' }));
    expect(screen.getByRole('button', { name: 'Add a price' })).toBeTruthy();
    expect(screen.getAllByLabelText('Use points')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Add a price' }));
    expect(screen.getAllByLabelText('Use points')).toHaveLength(1);
  });

  it('explains where travelers come from when the trip has none', () => {
    renderWithMantine(<Harness participants={[]} />);
    expect(screen.getByText("Add travelers to the trip to choose who's going.")).toBeTruthy();
  });

  it('defaults the category by kind until one is picked', async () => {
    renderWithMantine(<Harness />);
    // Role queries over the full form are slow (~1.5s locally), so the default 1s waitFor flakes on CI.
    await waitFor(() => expect(categoryInput().value).toBe('Tickets'), { timeout: 10000 });
    await userEvent.click(screen.getByRole('radio', { name: 'Tour' }));
    expect(categoryInput().value).toBe('Activities / Entertainment');
    await userEvent.click(categoryInput());
    await userEvent.click(await screen.findByRole('option', { name: 'Gas' }));
    expect(latest).toMatchObject({ categoryId: 'gas', categoryEdited: true });
    await userEvent.click(screen.getByRole('radio', { name: 'Ticket' }));
    expect(categoryInput().value).toBe('Gas');
  });
});
