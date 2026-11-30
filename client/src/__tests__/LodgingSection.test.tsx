/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { LodgingSection } from '../components/LodgingSection';
import { LodgingRow } from '../utils/lodgingRows';

const rows: LodgingRow[] = [
  { id: 'h1', name: 'Hyatt Ziva', checkInDate: '2027-03-01', dateLabel: 'Mar 1 → Mar 5 · 4 nts', nights: 4,
    priceLabel: '$1,612.00 ($403.00/nt)', confirmation: '7231004 / H-88213', roomCount: 2, status: 'booked',
    destination: { name: 'Cabo', color: '#ff8800' }, deadline: { label: 'Free cancel until Feb 27', state: 'soon' }, paid: 'Paid $1,430.00', remaining: 'Remaining $182.40 at check-in' },
  { id: 'h2', name: 'Airport Inn', checkInDate: '2027-03-05', dateLabel: 'Mar 5 → Mar 6 · 1 nt', nights: 1,
    priceLabel: '—', confirmation: '—', roomCount: 0, status: 'booked', destination: null, deadline: { label: 'Cancel by Feb 1', state: 'passed' }, paid: null, remaining: null },
];

describe('LodgingSection', () => {
  afterEach(() => cleanup());

  it('renders the band, rows, chips and deadline states', () => {
    renderWithMantine(<LodgingSection rows={rows} totalLabel="$1,612.00" onOpen={() => {}} />);
    const section = screen.getByRole('region', { name: 'Lodging' });
    expect(within(section).getByText(/Lodging \(2\)/)).toBeTruthy();
    expect(within(section).getByText('Total $1,612.00')).toBeTruthy();
    const first = within(section).getByRole('button', { name: 'Open Hyatt Ziva' });
    expect(within(first).getByText('Mar 1 → Mar 5 · 4 nts')).toBeTruthy();
    expect(within(first).getByText('$1,612.00 ($403.00/nt)')).toBeTruthy();
    expect(within(first).getByText('7231004 / H-88213')).toBeTruthy();
    expect(within(first).getByText('2 rooms')).toBeTruthy();
    expect(within(first).getByText('Cabo')).toBeTruthy();
    expect(within(first).getByText('Free cancel until Feb 27').getAttribute('data-state')).toBe('soon');
    const second = within(section).getByRole('button', { name: 'Open Airport Inn' });
    expect(within(second).queryByText(/rooms?$/)).toBeNull();
    expect(within(second).getByText('Cancel by Feb 1').getAttribute('data-state')).toBe('passed');
  });

  it('opens on click and Enter', () => {
    const onOpen = vi.fn();
    renderWithMantine(<LodgingSection rows={rows} totalLabel="" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Hyatt Ziva' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open Airport Inn' }), { key: 'Enter' });
    expect(onOpen.mock.calls).toEqual([['h1'], ['h2']]);
  });

  it('shows what was paid next to the total, or alone', () => {
    renderWithMantine(<LodgingSection rows={rows} totalLabel="$1,846.58" paidLabel="$1,246.58" onOpen={() => {}} />);
    expect(within(screen.getByRole('region', { name: 'Lodging' })).getByText('Total $1,846.58 · Paid $1,246.58')).toBeTruthy();
    cleanup();
    renderWithMantine(<LodgingSection rows={rows} totalLabel="" paidLabel="$20.00" onOpen={() => {}} />);
    expect(screen.getByText('Paid $20.00')).toBeTruthy();
    expect(screen.queryByText(/^Total/)).toBeNull();
  });

  it('shows the remaining amount on the sub-line', () => {
    renderWithMantine(<LodgingSection rows={rows} totalLabel="" onOpen={() => {}} />);
    const row = screen.getByRole('button', { name: 'Open Hyatt Ziva' });
    expect(within(row).getByText('Remaining $182.40 at check-in')).toBeTruthy();
    const inn = screen.getByRole('button', { name: 'Open Airport Inn' });
    expect(within(inn).queryByText(/Remaining/)).toBeNull();
  });

  it('shows the sub-line when only a remaining amount is present', () => {
    const only: LodgingRow[] = [{ ...rows[1], deadline: null, remaining: 'Remaining $50.00 at check-in' }];
    renderWithMantine(<LodgingSection rows={only} totalLabel="" onOpen={() => {}} />);
    expect(screen.getByText('Remaining $50.00 at check-in')).toBeTruthy();
  });

  it('shows what was paid before the remaining amount', () => {
    renderWithMantine(<LodgingSection rows={rows} totalLabel="" onOpen={() => {}} />);
    const row = screen.getByRole('button', { name: 'Open Hyatt Ziva' });
    const paid = within(row).getByText('Paid $1,430.00');
    const remaining = within(row).getByText('Remaining $182.40 at check-in');
    expect(paid.compareDocumentPosition(remaining) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Open Airport Inn' })).queryByText(/^Paid/)).toBeNull();
  });

  it('shows the sub-line when only a paid amount is present', () => {
    const only: LodgingRow[] = [{ ...rows[1], deadline: null, paid: 'Paid $20.00' }];
    renderWithMantine(<LodgingSection rows={only} totalLabel="" onOpen={() => {}} />);
    expect(screen.getByText('Paid $20.00')).toBeTruthy();
  });

  it('badges planned stays and moves cancelled stays under Archived', () => {
    const more: LodgingRow[] = [
      { ...rows[1], id: 'h3', name: 'Maybe Inn', status: 'planned', deadline: null },
      { ...rows[1], id: 'h4', name: 'Old Inn', status: 'cancelled', deadline: null },
    ];
    renderWithMantine(<LodgingSection rows={[...rows, ...more]} totalLabel="" onOpen={() => {}} />);
    expect(screen.getByText(/Lodging \(3\)/)).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Open Maybe Inn' })).getByText('Planned')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open Old Inn' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(within(screen.getByRole('button', { name: 'Open Old Inn' })).getByText('Cancelled')).toBeTruthy();
  });
});
