/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ActivitiesSection } from '../components/ActivitiesSection';
import type { ActivityRow } from '../utils/activityRows';

const row = (over: Partial<ActivityRow> = {}): ActivityRow => ({
  id: 'a1', name: 'Hamilton', kind: 'ticket', startDate: '2027-05-08', startTime: '19:30',
  whenLabel: 'Sat, May 8 · 7:30 PM', location: 'Richard Rodgers Theatre', whoLabel: 'Dad, Mom · 2 tickets',
  priceLabel: '$300.00', confirmation: 'TM-1', status: 'booked', deadline: null, paid: null, remaining: null, ...over,
});

describe('ActivitiesSection', () => {
  afterEach(() => cleanup());

  it('shows the header, rows, kind badges and sub-line', async () => {
    const onOpen = vi.fn();
    renderWithMantine(
      <ActivitiesSection
        rows={[
          row(),
          row({ id: 'a2', name: 'Dinner at Lupa', kind: 'reservation', status: 'planned', whenLabel: 'Sun, May 9 · 8:00 PM', priceLabel: '—', confirmation: '—', location: '', whoLabel: 'party of 4' }),
        ]}
        totalLabel="$300.00"
        paidLabel="$150.00"
        onOpen={onOpen}
      />,
    );
    const section = screen.getByRole('region', { name: 'Activities' });
    expect(section.textContent).toContain('Activities (2)');
    expect(screen.getByText('Total $300.00 · Paid $150.00')).toBeTruthy();
    expect(screen.getByText('Ticket')).toBeTruthy();
    expect(screen.getByText('Reservation')).toBeTruthy();
    expect(screen.getByText('Planned')).toBeTruthy();
    expect(screen.getByText('Richard Rodgers Theatre')).toBeTruthy();
    expect(screen.getByText('Dad, Mom · 2 tickets')).toBeTruthy();
    expect(screen.getByText('Sat, May 8 · 7:30 PM')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Open Dinner at Lupa' }));
    expect(onOpen).toHaveBeenCalledWith('a2');
  });

  it('shows the deadline, paid and remaining', () => {
    renderWithMantine(
      <ActivitiesSection
        rows={[row({ deadline: { label: 'Cancel by May 1', state: 'soon' }, paid: 'Paid $150.00', remaining: '$150.00 at venue' })]}
        totalLabel="" onOpen={vi.fn()}
      />,
    );
    expect(screen.getByText('Cancel by May 1')).toBeTruthy();
    expect(screen.getByText('Paid $150.00')).toBeTruthy();
    expect(screen.getByText('$150.00 at venue')).toBeTruthy();
  });

  it('hides archived rows behind a toggle', async () => {
    renderWithMantine(
      <ActivitiesSection
        rows={[row(), row({ id: 'a3', name: 'Bus tour', kind: 'tour', status: 'cancelled' })]}
        totalLabel="" onOpen={vi.fn()}
      />,
    );
    expect(screen.getByRole('region', { name: 'Activities' }).textContent).toContain('Activities (1)');
    expect(screen.queryByRole('button', { name: 'Open Bus tour' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(screen.getByRole('button', { name: 'Open Bus tour' })).toBeTruthy();
  });
});
