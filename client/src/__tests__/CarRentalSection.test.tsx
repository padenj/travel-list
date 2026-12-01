/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CarRentalSection } from '../components/CarRentalSection';
import { CarRow } from '../utils/carRows';

const rows: CarRow[] = [
  { id: 'c1', name: 'Hertz · Midsize', pickupDate: '2027-03-01', dateLabel: 'Mar 1 → Mar 5 · 4 days', days: 4, locationLabel: 'MCO · On airport',
    priceLabel: '$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)', confirmation: '72 / R-1', status: 'booked',
    destination: { name: 'Orlando', color: '#ff8800' }, deadline: { label: 'Free cancel until Feb 27', state: 'soon' },
    paid: 'Paid $350.00', remaining: 'Remaining $62.00 at pickup' },
  { id: 'c2', name: 'Fox', pickupDate: '2027-03-05', dateLabel: 'Mar 5 → Mar 6 · 1 day', days: 1, locationLabel: 'MCO → TPA · Shuttle',
    priceLabel: 'Quote $95 ($95/day)', confirmation: '—', status: 'planned', destination: null, deadline: null, paid: null, remaining: null },
  { id: 'c3', name: 'Avis', pickupDate: '2027-03-07', dateLabel: '', days: null, locationLabel: '',
    priceLabel: '—', confirmation: '—', status: 'cancelled', destination: null, deadline: null, paid: null, remaining: null },
];

describe('CarRentalSection', () => {
  afterEach(() => cleanup());

  it('renders the band, rows and sub-lines', () => {
    renderWithMantine(<CarRentalSection rows={rows} totalLabel="$412.00" paidLabel="$350.00" onOpen={() => {}} />);
    const section = screen.getByRole('region', { name: 'Cars' });
    expect(within(section).getByText(/Cars \(2\)/)).toBeTruthy();
    expect(within(section).getByText('Total $412.00 · Paid $350.00')).toBeTruthy();
    const first = within(section).getByRole('button', { name: 'Open Hertz · Midsize' });
    expect(within(first).getByText('Mar 1 → Mar 5 · 4 days')).toBeTruthy();
    expect(within(first).getByText('$412.00 total · $350.00 at booking · $62.00 at pickup ($103.00/day)')).toBeTruthy();
    expect(within(first).getByText('72 / R-1')).toBeTruthy();
    expect(within(first).getByText('MCO · On airport')).toBeTruthy();
    expect(within(first).getByText('Orlando')).toBeTruthy();
    expect(within(first).getByText('Free cancel until Feb 27').getAttribute('data-state')).toBe('soon');
    expect(within(first).getByText('Paid $350.00')).toBeTruthy();
    expect(within(first).getByText('Remaining $62.00 at pickup')).toBeTruthy();
    const second = within(section).getByRole('button', { name: 'Open Fox' });
    expect(within(second).getByText('Planned')).toBeTruthy();
    expect(within(second).getByText('MCO → TPA · Shuttle')).toBeTruthy();
  });

  it('hides archived cars until asked', () => {
    renderWithMantine(<CarRentalSection rows={rows} totalLabel="" onOpen={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Open Avis' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(screen.getByRole('button', { name: 'Open Avis' })).toBeTruthy();
  });

  it('opens on click and Enter', () => {
    const onOpen = vi.fn();
    renderWithMantine(<CarRentalSection rows={rows} totalLabel="" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Hertz · Midsize' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Open Fox' }), { key: 'Enter' });
    expect(onOpen.mock.calls).toEqual([['c1'], ['c2']]);
  });
});
