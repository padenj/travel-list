/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../api/tripApi', () => ({
  tripApi: { updateTrip: vi.fn(), updateElement: vi.fn() },
}));

import { renderWithMantine } from '../test-utils/renderWithMantine';
import { tripApi } from '../api/tripApi';
import { TripNotesTab } from '../components/TripNotesTab';
import { AttentionIcon } from '../components/AttentionIcon';
import { Trip, TripElement } from '../types/trip';

const trip = { id: 't1', familyId: 'f', name: 'Cabo', notes: 'Pack light', createdAt: '', updatedAt: '' } as Trip;
const el = (over: Partial<TripElement>) => ({
  id: 'e1', tripId: 't1', elementType: 'hotel', name: 'Resort', sortPosition: 0, createdAt: '', updatedAt: '', ...over,
}) as TripElement;

const renderTab = (elements: TripElement[], onChanged = vi.fn()) =>
  renderWithMantine(<TripNotesTab tripId="t1" trip={trip} elements={elements} onChanged={onChanged} onOpenElement={vi.fn()} />);

describe('TripNotesTab', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows general notes and only elements with notes or a flag, flagged first', () => {
    renderTab([
      el({ id: 'a', name: 'Plain note', notes: 'hello' }),
      el({ id: 'b', name: 'No note' }),
      el({ id: 'c', name: 'Flagged', needsAttention: true }),
    ]);
    expect((screen.getByLabelText('General trip notes') as HTMLTextAreaElement).value).toBe('Pack light');
    expect(screen.queryByText('No note')).toBeNull();
    const names = screen.getAllByTestId(/element-note-/).map(n => n.getAttribute('data-testid'));
    expect(names).toEqual(['element-note-c', 'element-note-a']);
  });

  it('saves general notes on blur', async () => {
    (tripApi.updateTrip as any).mockResolvedValue({});
    const onChanged = vi.fn();
    renderTab([], onChanged);
    const box = screen.getByLabelText('General trip notes');
    fireEvent.change(box, { target: { value: 'New text' } });
    fireEvent.blur(box);
    await waitFor(() => expect(tripApi.updateTrip).toHaveBeenCalledWith('t1', { notes: 'New text' }));
    expect(onChanged).toHaveBeenCalled();
  });

  it('saves an element note on blur and toggles needs attention', async () => {
    (tripApi.updateElement as any).mockResolvedValue({});
    renderTab([el({ notes: 'Book spa' })]);
    const note = screen.getByLabelText('Note for Resort');
    fireEvent.change(note, { target: { value: 'Book spa and dinner' } });
    fireEvent.blur(note);
    await waitFor(() => expect(tripApi.updateElement).toHaveBeenCalledWith('t1', 'e1', { notes: 'Book spa and dinner' }));
    fireEvent.click(screen.getByLabelText('Needs attention'));
    await waitFor(() => expect(tripApi.updateElement).toHaveBeenCalledWith('t1', 'e1', { needsAttention: true }));
  });
});

describe('AttentionIcon', () => {
  it('exposes the note, falling back to a default', () => {
    const { unmount } = renderWithMantine(<AttentionIcon note="Call hotel" />);
    expect(screen.getByLabelText('Needs attention: Call hotel')).toBeTruthy();
    unmount();
    renderWithMantine(<AttentionIcon note="" />);
    expect(screen.getByLabelText('Needs attention: Needs attention')).toBeTruthy();
  });
});
