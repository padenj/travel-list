/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { PriceEntry } from '../components/PriceEntry';
import { PriceEntryValue, emptyPriceEntry } from '../utils/priceEntry';
import { CAR_LABELS } from '../utils/bookingLabels';

function Harness({ initial = emptyPriceEntry(), onValue, showPoints }: { initial?: PriceEntryValue; onValue?: (v: PriceEntryValue) => void; showPoints?: boolean }) {
  const [value, setValue] = useState(initial);
  return <PriceEntry value={value} showPoints={showPoints} onChange={next => { setValue(next); onValue?.(next); }} />;
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('PriceEntry', () => {
  afterEach(() => cleanup());

  it('enters due at booking and at check-in as the site shows them', () => {
    renderWithMantine(<Harness />);
    expect(screen.getByText("What you'll pay")).toBeTruthy();
    type('Due at booking (cash)', '746.58');
    type('Due at check-in (cash)', '100');
    type('Check-in note', 'Resort fee $10/nt');
    expect(screen.getByText('Total $846.58 · At booking $746.58 · At check-in $100.00 (Resort fee $10/nt)')).toBeTruthy();
  });

  it('hides due-at-booking points when showPoints is false', () => {
    renderWithMantine(<Harness showPoints={false} />);
    expect(screen.getByLabelText('Due at booking (cash)')).toBeTruthy();
    expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
  });

  it('pay at property: nothing at booking', () => {
    const onValue = vi.fn();
    renderWithMantine(<Harness onValue={onValue} />);
    type('Due at check-in (cash)', '820.49');
    type('Check-in note', 'PHP 52,275.00');
    expect(onValue).toHaveBeenLastCalledWith({ atBookingCash: '', atBookingPoints: '', atCheckInCash: '820.49', checkInNotes: 'PHP 52,275.00' });
    expect(screen.getByText('Total $820.49 · At check-in $820.49 (PHP 52,275.00)')).toBeTruthy();
  });

  it('shows points with cash taxes', () => {
    renderWithMantine(<Harness />);
    type('Due at booking (points)', '9000');
    type('Due at booking (cash)', '1250');
    type('Due at check-in (cash)', '39.60');
    expect(screen.getByText('Total 9,000 pts + $1,289.60 · At booking 9,000 pts + $1,250.00 · At check-in $39.60')).toBeTruthy();
  });

  it('has no Pay at toggle', () => {
    renderWithMantine(<Harness />);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByText('Pay at')).toBeNull();
  });

  it('shows a problem instead of the preview', () => {
    renderWithMantine(<Harness />);
    type('Due at booking (points)', '1.5');
    expect(screen.getByText('Points must be a whole number, 0 or more')).toBeTruthy();
  });

  it('uses the car wording', () => {
    function CarHarness() {
      const [value, setValue] = useState(emptyPriceEntry);
      return <PriceEntry value={value} onChange={setValue} labels={CAR_LABELS} />;
    }
    renderWithMantine(<CarHarness />);
    type('Due at pickup (cash)', '280');
    type('Pickup note', 'Taxes at the counter');
    expect(screen.getByText('Total $280.00 · At pickup $280.00 (Taxes at the counter)')).toBeTruthy();
    expect(screen.queryByLabelText('Due at check-in (cash)')).toBeNull();
  });
});
