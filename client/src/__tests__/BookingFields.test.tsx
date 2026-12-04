/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { BookingSection, CancellationSection, PriceSection } from '../components/BookingFields';
import { BookingDraft, emptyBookingDraft } from '../utils/bookingDraft';
import { BookingLabels, CAR_LABELS } from '../utils/bookingLabels';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

function Harness({ labels, planned }: { labels?: BookingLabels; planned?: boolean }) {
  const [draft, setDraft] = useState<BookingDraft>(emptyBookingDraft);
  return (
    <>
      <BookingSection draft={draft} onChange={setDraft} labels={labels} />
      <PriceSection draft={draft} onChange={setDraft} labels={labels} planned={planned} />
      <CancellationSection draft={draft} onChange={setDraft} />
    </>
  );
}

describe('BookingFields', () => {
  afterEach(() => cleanup());

  it('uses the stay wording by default', () => {
    renderWithMantine(<Harness />);
    expect(screen.getByLabelText('Hotel confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Nightly (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Due at check-in (cash)')).toBeTruthy();
  });

  it('uses the car wording with CAR_LABELS', () => {
    renderWithMantine(<Harness labels={CAR_LABELS} />);
    expect(screen.getByLabelText('Rental confirmation #')).toBeTruthy();
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.getByLabelText('Daily (cash)')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Use points'));
    expect(screen.getByLabelText('Daily (points)')).toBeTruthy();
    expect(screen.getByText('Daily is optional; shown as total ÷ days when blank.')).toBeTruthy();
    expect(screen.getByLabelText('Due at pickup (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Pickup note')).toBeTruthy();
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
  });

  it('hides what you will pay when planned', () => {
    renderWithMantine(<Harness labels={CAR_LABELS} planned />);
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
  });
});
