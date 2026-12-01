/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { LodgingStayForm } from '../components/LodgingStayForm';
import { emptyStayDraft } from '../utils/stayDraft';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

describe('LodgingStayForm', () => {
  afterEach(() => cleanup());

  it('shows booking and cancellation fields for a booked stay', () => {
    renderWithMantine(<LodgingStayForm draft={emptyStayDraft()} onChange={() => {}} destinations={[]} />);
    expect(screen.getByLabelText('Hotel confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Site itinerary #')).toBeTruthy();
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
    expect(screen.getByText("What you'll pay")).toBeTruthy();
    expect(screen.getByText('Quote')).toBeTruthy();
  });

  it('hides booking-only fields and "What you\'ll pay" for a planned stay', () => {
    renderWithMantine(<LodgingStayForm draft={emptyStayDraft()} onChange={() => {}} destinations={[]} planned />);
    expect(screen.getByLabelText('Hotel name')).toBeTruthy();
    expect(screen.getByLabelText('Check-in date')).toBeTruthy();
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.queryByLabelText('Site itinerary #')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Booking site' })).toBeNull();
    expect(screen.queryByLabelText('Cancel by date')).toBeNull();
    expect(screen.getByText('Quote')).toBeTruthy();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.queryByLabelText('Due at booking (cash)')).toBeNull();
  });
});
