/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../api/tripApi', () => ({
  tripApi: {
    listTrips: vi.fn(),
    createTrip: vi.fn(),
  },
}));

import { renderWithMantine } from '../test-utils/renderWithMantine';
import { tripApi } from '../api/tripApi';
import { TripsPage } from '../pages/TripsPage';

describe('TripsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a create trip button', async () => {
    (tripApi.listTrips as any).mockResolvedValue([]);

    renderWithMantine(<TripsPage />);

    expect(await screen.findByRole('button', { name: /create trip/i })).toBeTruthy();
  });

  it('creates a trip from the inline create form', async () => {
    (tripApi.listTrips as any)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'trip-1',
          familyId: 'fam-1',
          name: 'Cabo',
          startDate: '2099-09-01',
          endDate: '2099-09-08',
          createdAt: '',
          updatedAt: '',
        },
      ]);
    (tripApi.createTrip as any).mockResolvedValue({
      id: 'trip-1',
      familyId: 'fam-1',
      name: 'Cabo',
      startDate: '2099-09-01',
      endDate: '2099-09-08',
      createdAt: '',
      updatedAt: '',
    });

    renderWithMantine(<TripsPage />);

    fireEvent.click(await screen.findByRole('button', { name: /create trip/i }));
    fireEvent.change(screen.getByPlaceholderText(/trip name/i), { target: { value: 'Cabo' } });
    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: '2099-09-01' } });
    fireEvent.change(screen.getByLabelText(/end date/i), { target: { value: '2099-09-08' } });
    fireEvent.click(screen.getByRole('button', { name: /save trip/i }));

    await waitFor(() => {
      expect(tripApi.createTrip).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Cabo',
          startDate: '2099-09-01',
          endDate: '2099-09-08',
        })
      );
    });
    expect(await screen.findByText('Cabo')).toBeTruthy();
  });

  it('shows an inline error and keeps the Create Trip button when loading fails', async () => {
    (tripApi.listTrips as any).mockRejectedValue(new Error('Boom'));

    renderWithMantine(<TripsPage />);

    expect(await screen.findByText('Boom')).toBeTruthy();
    expect(screen.getByRole('button', { name: /create trip/i })).toBeTruthy();
  });

  it('creates a trip with only a name', async () => {
    (tripApi.listTrips as any).mockResolvedValue([]);
    (tripApi.createTrip as any).mockResolvedValue({ id: 'trip-2', familyId: 'fam-1', name: 'Weekend', startDate: null, endDate: null, createdAt: '', updatedAt: '' });

    renderWithMantine(<TripsPage />);

    fireEvent.click(await screen.findByRole('button', { name: /create trip/i }));
    fireEvent.change(screen.getByPlaceholderText(/trip name/i), { target: { value: '  Weekend ' } });
    fireEvent.click(screen.getByRole('button', { name: /save trip/i }));

    await waitFor(() => expect(tripApi.createTrip).toHaveBeenCalledWith({ name: 'Weekend' }));
  });

  it('requires a name', async () => {
    (tripApi.listTrips as any).mockResolvedValue([]);

    renderWithMantine(<TripsPage />);

    fireEvent.click(await screen.findByRole('button', { name: /create trip/i }));
    fireEvent.click(screen.getByRole('button', { name: /save trip/i }));

    expect(await screen.findByText('Trip name is required')).toBeTruthy();
    expect(tripApi.createTrip).not.toHaveBeenCalled();
  });

  it('saves a trip with only a start date', async () => {
    (tripApi.listTrips as any).mockResolvedValue([]);

    renderWithMantine(<TripsPage />);

    fireEvent.click(await screen.findByRole('button', { name: /create trip/i }));
    fireEvent.change(screen.getByPlaceholderText(/trip name/i), { target: { value: 'Cabo' } });
    fireEvent.change(screen.getByLabelText(/start date/i), { target: { value: '2099-09-01' } });
    fireEvent.click(screen.getByRole('button', { name: /save trip/i }));

    await waitFor(() => expect(tripApi.createTrip).toHaveBeenCalledWith({ name: 'Cabo', startDate: '2099-09-01' }));
  });

  it('puts upcoming trips by start date first and past trips in a collapsed section', async () => {
    (tripApi.listTrips as any).mockResolvedValue([
      { id: 'a', familyId: 'f', name: 'Later', startDate: '2099-10-01', endDate: null, createdAt: '', updatedAt: '' },
      { id: 'b', familyId: 'f', name: 'Old', startDate: '2020-01-01', endDate: '2020-01-05', createdAt: '', updatedAt: '' },
      { id: 'c', familyId: 'f', name: 'Soon', startDate: '2099-09-01', endDate: '2099-09-05', createdAt: '', updatedAt: '' },
    ]);
    renderWithMantine(<TripsPage />);
    const soon = await screen.findByText('Soon');
    const later = screen.getByText('Later');
    expect(soon.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: /show past trips \(1\)/i }).getAttribute('aria-expanded')).toBe('false');
  });

  it('lists dateless trips under a "No dates" heading after dated trips', async () => {
    (tripApi.listTrips as any).mockResolvedValue([
      { id: 'trip-3', familyId: 'fam-1', name: 'Weekend', startDate: null, endDate: null, createdAt: '', updatedAt: '' },
      { id: 'trip-1', familyId: 'fam-1', name: 'Cabo', startDate: '2099-09-01', endDate: '2099-09-08', createdAt: '', updatedAt: '' },
    ]);

    renderWithMantine(<TripsPage />);

    const heading = await screen.findByText('No dates');
    const cabo = screen.getByText('Cabo');
    const weekend = screen.getByText('Weekend');
    expect(cabo.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(weekend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Sep 1 – Sep 8, 2099')).toBeTruthy();
  });

  it('does not show a "No dates" heading when every trip has dates', async () => {
    (tripApi.listTrips as any).mockResolvedValue([
      { id: 'trip-1', familyId: 'fam-1', name: 'Cabo', startDate: '2099-09-01', endDate: '2099-09-08', createdAt: '', updatedAt: '' },
    ]);

    renderWithMantine(<TripsPage />);

    expect(await screen.findByText('Cabo')).toBeTruthy();
    expect(screen.queryByText('No dates')).toBeNull();
  });
});
