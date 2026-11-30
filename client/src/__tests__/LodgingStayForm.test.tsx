/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { LodgingStayForm } from '../components/LodgingStayForm';
import { emptyStayDraft } from '../utils/stayDraft';

describe('LodgingStayForm', () => {
  afterEach(() => cleanup());

  it('shows booking and cancellation fields for a booked stay', () => {
    renderWithMantine(<LodgingStayForm draft={emptyStayDraft()} onChange={() => {}} destinations={[]} />);
    expect(screen.getByLabelText('Hotel confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Site itinerary #')).toBeTruthy();
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
    expect(screen.getByText("What you'll pay")).toBeTruthy();
  });

  it('hides booking-only fields for a planned stay and titles the price "Estimated price"', () => {
    renderWithMantine(<LodgingStayForm draft={emptyStayDraft()} onChange={() => {}} destinations={[]} planned />);
    expect(screen.getByLabelText('Hotel name')).toBeTruthy();
    expect(screen.getByLabelText('Check-in date')).toBeTruthy();
    expect(screen.queryByLabelText('Hotel confirmation #')).toBeNull();
    expect(screen.queryByLabelText('Site itinerary #')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Booking site' })).toBeNull();
    expect(screen.queryByLabelText('Cancel by date')).toBeNull();
    expect(screen.getByText('Estimated price')).toBeTruthy();
    expect(screen.getByLabelText('Due at booking (cash)')).toBeTruthy();
  });
});
