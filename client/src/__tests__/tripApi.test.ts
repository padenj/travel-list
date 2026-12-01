/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.mock('../api', () => ({ getAuthToken: () => 'token' }));

import { tripApi, ApiConflictError } from '../api/tripApi';

function stubFetch(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  }));
}

describe('tripApi error handling', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('throws the server error message', async () => {
    stubFetch(409, { error: 'Alice is already on booking ABC123 for DEN → MCO' });
    await expect(tripApi.updateBooking('t1', 'b1', { travelerIds: ['p1'] }))
      .rejects.toThrow('Alice is already on booking ABC123 for DEN → MCO');
  });

  it('falls back to the status code when the body has no error', async () => {
    stubFetch(500, {});
    await expect(tripApi.listBookings('t1')).rejects.toThrow('API Error: 500');
  });

  it('surfaces the server message when deleting a booking fails', async () => {
    stubFetch(404, { error: 'Booking not found' });
    await expect(tripApi.deleteBooking('t1', 'b1')).rejects.toThrow('Booking not found');
  });
});

describe('tripApi destinations', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('throws ApiConflictError carrying the body on 409', async () => {
    stubFetch(409, { error: 'member_in_other_destination', memberId: 'u1', destinationId: 'd1' });
    const error = await tripApi.createDestination('t1', { name: 'Paris', memberIds: ['u1'] }).catch(e => e);
    expect(error).toBeInstanceOf(ApiConflictError);
    expect(error.message).toBe('member_in_other_destination');
    expect(error.body).toEqual({ error: 'member_in_other_destination', memberId: 'u1', destinationId: 'd1' });
  });

  it('posts the split payload', async () => {
    stubFetch(201, { destinations: [], skippedCount: 0 });
    const payload = { sourceListId: 'l1', destinations: [{ name: 'A', memberIds: ['u1'] }, { name: 'B', memberIds: ['u2'] }], sharedItemsDestinationIndex: 1 };
    await expect(tripApi.splitList('t1', payload)).resolves.toEqual({ destinations: [], skippedCount: 0 });
    const [url, init] = (fetch as any).mock.calls[0];
    expect(url).toBe('/api/trips/t1/split');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(payload);
  });

  it('deletes a destination without parsing an empty body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204, json: () => Promise.reject(new Error('no body')) }));
    await expect(tripApi.deleteDestination('t1', 'd1', { deleteList: true })).resolves.toBeUndefined();
    expect(JSON.parse((fetch as any).mock.calls[0][1].body)).toEqual({ deleteList: true });
  });

  it('posts a trip copy', async () => {
    stubFetch(201, { trip: { id: 't2' }, destinations: [] });
    await expect(tripApi.copyTrip('t1', { name: 'Again', includeOneOffs: true }))
      .resolves.toEqual({ trip: { id: 't2' }, destinations: [] });
    const [url, init] = (fetch as any).mock.calls[0];
    expect(url).toBe('/api/trips/t1/copy');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ name: 'Again', includeOneOffs: true });
  });

  it('sends moveFrom and sharedItemsTo when creating a destination', async () => {
    stubFetch(201, { id: 'd2' });
    await tripApi.createDestination('t1', { name: 'Rome', memberIds: ['u1'], moveFrom: true, sharedItemsTo: 'new' });
    expect(JSON.parse((fetch as any).mock.calls[0][1].body)).toEqual({ name: 'Rome', memberIds: ['u1'], moveFrom: true, sharedItemsTo: 'new' });
  });

  it('surfaces the server error when deleting a trip fails', async () => {
    stubFetch(404, { error: 'Trip not found' });
    await expect(tripApi.deleteTrip('t1')).rejects.toThrow('Trip not found');
  });

  it('deletes a trip without parsing an empty body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204, json: () => Promise.reject(new Error('no body')) }));
    await expect(tripApi.deleteTrip('t1')).resolves.toBeUndefined();
  });
});

describe('room api', () => {
  it('creates, updates and deletes rooms', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'r1' }) });
    vi.stubGlobal('fetch', fetchMock);
    await tripApi.createRoom('t1', 'h1', { roomType: 'suite', travelerIds: [] });
    expect(fetchMock).toHaveBeenLastCalledWith('/api/trips/t1/elements/h1/rooms', expect.objectContaining({ method: 'POST' }));
    await tripApi.updateRoom('t1', 'r1', { description: 'x' });
    expect(fetchMock).toHaveBeenLastCalledWith('/api/trips/t1/rooms/r1', expect.objectContaining({ method: 'PUT' }));
    await tripApi.deleteRoom('t1', 'r1');
    expect(fetchMock).toHaveBeenLastCalledWith('/api/trips/t1/rooms/r1', expect.objectContaining({ method: 'DELETE' }));
    vi.unstubAllGlobals();
  });

  it('surfaces the 409 room conflict message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'Dad is already in another room of this stay' }) }));
    await expect(tripApi.createRoom('t1', 'h1', { travelerIds: ['p1'] })).rejects.toThrow('Dad is already in another room of this stay');
    vi.unstubAllGlobals();
  });
});

describe('tripApi booking lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());

  const lastCall = () => (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];

  it('posts cancel, rebook and book payloads', async () => {
    stubFetch(200, { id: 'b1' });
    await tripApi.cancelBooking('t1', 'b1', { cancelledAt: '2027-01-05', refund: { amountCash: 460 } });
    expect(lastCall()[0]).toBe('/api/trips/t1/bookings/b1/cancel');
    expect(lastCall()[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ cancelledAt: '2027-01-05', refund: { amountCash: 460 } }) });

    stubFetch(201, { id: 'b2' });
    await tripApi.rebookBooking('t1', 'b1', { cancel: { cancelledAt: '2027-01-05' }, booking: { confirmationNumber: 'N' } });
    expect(lastCall()[0]).toBe('/api/trips/t1/bookings/b1/rebook');

    stubFetch(200, { id: 'b1' });
    await tripApi.markBooked('t1', 'b1', { confirmationNumber: 'N' });
    expect(lastCall()[0]).toBe('/api/trips/t1/bookings/b1/book');
  });

  it('throws ApiConflictError when undo cancel conflicts', async () => {
    stubFetch(409, { error: 'This stay already has a booking' });
    await expect(tripApi.uncancelBooking('t1', 'b1')).rejects.toBeInstanceOf(ApiConflictError);
  });

  it('posts element dismiss, restore and duplicate', async () => {
    for (const [fn, path] of [
      [tripApi.dismissElement, 'dismiss'], [tripApi.restoreElement, 'restore'], [tripApi.duplicateElement, 'duplicate'],
    ] as const) {
      stubFetch(200, { id: 'e2' });
      await fn('t1', 'e1');
      expect(lastCall()[0]).toBe(`/api/trips/t1/elements/e1/${path}`);
      expect(lastCall()[1]).toMatchObject({ method: 'POST' });
    }
  });
});

describe('tripApi trip transactions', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists, creates and updates trip transactions', async () => {
    stubFetch(200, [{ id: 't1' }]);
    expect(await tripApi.listTripTransactions('trip-1')).toEqual([{ id: 't1' }]);
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/trips/trip-1/transactions');

    stubFetch(201, { id: 't2' });
    await tripApi.createTripTransaction('trip-1', { kind: 'expense', item: 'Lunch', categoryId: 'food', amountCash: 10 });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('/api/trips/trip-1/transactions');
    expect(init).toMatchObject({ method: 'POST' });
    expect(JSON.parse((init as RequestInit).body as string)).toMatchObject({ item: 'Lunch' });

    stubFetch(200, { id: 't2' });
    await tripApi.updateTripTransaction('trip-1', 't2', { notes: 'x' });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/trips/trip-1/transactions/t2');
  });

  it('surfaces the server message when a delete fails', async () => {
    stubFetch(404, { error: 'Transaction not found' });
    await expect(tripApi.deleteTripTransaction('trip-1', 't9')).rejects.toThrow('Transaction not found');
    stubFetch(204, undefined);
    await expect(tripApi.deleteTripTransaction('trip-1', 't1')).resolves.toBeUndefined();
  });
});
