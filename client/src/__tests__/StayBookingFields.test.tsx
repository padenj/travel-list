/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { PriceSection as StayPriceSection } from '../components/BookingFields';
import { StayDraft, emptyStayDraft } from '../utils/stayDraft';

function Harness({ planned, onValue, initial }: { planned?: boolean; onValue?: (d: StayDraft) => void; initial?: StayDraft }) {
  const [draft, setDraft] = useState(() => initial ?? emptyStayDraft());
  return <StayPriceSection draft={draft} planned={planned} onChange={next => { setDraft(next); onValue?.(next); }} />;
}

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('StayPriceSection', () => {
  afterEach(() => cleanup());

  it('shows the quote and what you will pay, without the old toggles', () => {
    renderWithMantine(<Harness />);
    fireEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByText('Quote')).toBeTruthy();
    for (const label of ['Total (cash)', 'Total (points)', 'Nightly (cash)', 'Nightly (points)', 'Rate options',
      'Due at booking (cash)', 'Due at booking (points)', 'Due at check-in (cash)', 'Check-in note']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.getByText("What you'll pay")).toBeTruthy();
    expect(screen.getByText('Nightly is optional; shown as total ÷ nights when blank.')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Includes taxes & fees' })).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('hides every points input until "Use points" is ticked, and unticking clears them', () => {
    const onValue = vi.fn();
    renderWithMantine(<Harness onValue={onValue} />);
    for (const label of ['Total (points)', 'Nightly (points)', 'Due at booking (points)']) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: '+ Coupon' }));
    expect(screen.queryByLabelText('Coupon savings pts 1')).toBeNull();

    fireEvent.click(screen.getByLabelText('Use points'));
    for (const label of ['Total (points)', 'Nightly (points)', 'Due at booking (points)', 'Coupon savings pts 1']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    type('Total (points)', '90000');
    type('Coupon savings pts 1', '300');
    expect(onValue).toHaveBeenLastCalledWith(expect.objectContaining({ pricePoints: '90000' }));

    fireEvent.click(screen.getByLabelText('Use points'));
    expect(screen.queryByLabelText('Total (points)')).toBeNull();
    expect(onValue).toHaveBeenLastCalledWith(expect.objectContaining({
      pricePoints: '',
      coupons: [expect.objectContaining({ savingsPoints: '' })],
    }));
  });

  it('starts ticked when the draft already has points', () => {
    renderWithMantine(<Harness initial={{ ...emptyStayDraft(), pricePoints: '90000' }} />);
    expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Total (points)') as HTMLInputElement).value).toBe('90000');
  });

  it('enters an Expedia "Pay now" stay', () => {
    const onValue = vi.fn();
    renderWithMantine(<Harness onValue={onValue} />);
    type('Total (cash)', '747');
    type('Nightly (cash)', '111');
    type('Rate options', 'Breakfast buffet +$18/nt · Fully refundable · Pay now');
    type('Due at booking (cash)', '746.58');
    type('Due at check-in (cash)', '100');
    type('Check-in note', 'Resort fee $10/nt');
    expect(screen.getByText('Total $846.58 · At booking $746.58 · At check-in $100.00 (Resort fee $10/nt)')).toBeTruthy();
    expect(onValue).toHaveBeenLastCalledWith(expect.objectContaining({
      priceCash: '747', rateCash: '111', rateNotes: 'Breakfast buffet +$18/nt · Fully refundable · Pay now',
      price: { atBookingCash: '746.58', atBookingPoints: '', atCheckInCash: '100', checkInNotes: 'Resort fee $10/nt' },
    }));
  });

  it('planned stays show only the quote', () => {
    renderWithMantine(<Harness planned />);
    expect(screen.getByText('Quote')).toBeTruthy();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Rate options')).toBeTruthy();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
  });
});
