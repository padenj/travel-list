import {
  Trip, TripElement, TripElementConfirmation, FlightAutofillLookupInput, FlightAutofillDetails,
  TripParticipant, Booking, CreateBookingPayload, BookingTransaction, AddBookingTransactionPayload, FlightTravelerSeat,
  FlightLeg, FlightLegPayload, RoomPayload, LodgingRoom, ActivityBookingPayload, FirstTransactionPayload,
  TripDestination, DestinationWritePayload, SplitListPayload, SplitResult, CopyTripPayload, CopyTripResult,
  CancelPayload, RebookPayload, MarkBookedPayload, TripTransaction, TransactionPayload, EstimatedRate, CashBalance, CashCountResult,
} from '../types/trip';
import { getAuthToken } from '../api';

const API_BASE = '/api/trips';

export type TripElementWritePayload = Omit<Partial<TripElement>, 'notes'> & {
  notes?: string | null;
  typeSpecificData?: Record<string, unknown>;
  booking?: ActivityBookingPayload;
  firstTransaction?: FirstTransactionPayload;
};

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getAuthToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export class ApiConflictError extends Error {
  constructor(message: string, public body: any) {
    super(message);
    this.name = 'ApiConflictError';
  }
}

async function handleResponse(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const message = body?.error || `API Error: ${response.status}`;
    if (response.status === 409) throw new ApiConflictError(message, body);
    throw new Error(message);
  }
  return response.json();
}

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body ?? {}),
  });
  return handleResponse(response);
}

export const tripApi = {
  // Trip CRUD
  listTrips: async (): Promise<Trip[]> => {
    const response = await fetch(`${API_BASE}`, { headers: authHeaders() });
    return handleResponse(response);
  },

  getTrip: async (tripId: string): Promise<Trip> => {
    const response = await fetch(`${API_BASE}/${tripId}`, { headers: authHeaders() });
    return handleResponse(response);
  },

  createTrip: async (trip: Partial<Trip>): Promise<Trip> => {
    const response = await fetch(`${API_BASE}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(trip),
    });
    return handleResponse(response);
  },

  updateTrip: async (tripId: string, updates: Partial<Trip>): Promise<Trip> => {
    const response = await fetch(`${API_BASE}/${tripId}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    return handleResponse(response);
  },

  deleteTrip: async (tripId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) await handleResponse(response);
  },

  copyTrip: async (tripId: string, payload: CopyTripPayload): Promise<CopyTripResult> => {
    const response = await fetch(`${API_BASE}/${tripId}/copy`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  // Element CRUD
  listElements: async (tripId: string): Promise<TripElement[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements`, { headers: authHeaders() });
    return handleResponse(response);
  },

  getElement: async (tripId: string, elementId: string): Promise<TripElement> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}`, { headers: authHeaders() });
    return handleResponse(response);
  },

  createElement: async (tripId: string, element: TripElementWritePayload): Promise<TripElement> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(element),
    });
    return handleResponse(response);
  },

  updateElement: async (tripId: string, elementId: string, updates: TripElementWritePayload): Promise<TripElement> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    return handleResponse(response);
  },

  syncLegs: async (tripId: string, elementId: string, legs: FlightLegPayload[]): Promise<FlightLeg[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}/legs`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ legs }),
    });
    return handleResponse(response);
  },

  deleteElement: async (tripId: string, elementId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      throw new Error(`Failed to delete element: ${response.status}`);
    }
  },

  // "Not booking this" / undo; duplicate copies a stay as a new planned alternative.
  dismissElement: (tripId: string, elementId: string): Promise<TripElement> =>
    postJson(`${API_BASE}/${tripId}/elements/${elementId}/dismiss`),
  restoreElement: (tripId: string, elementId: string): Promise<TripElement> =>
    postJson(`${API_BASE}/${tripId}/elements/${elementId}/restore`),
  duplicateElement: (tripId: string, elementId: string): Promise<TripElement> =>
    postJson(`${API_BASE}/${tripId}/elements/${elementId}/duplicate`),

  lookupFlightAutofill: async (tripId: string, payload: FlightAutofillLookupInput): Promise<FlightAutofillDetails> => {
    const response = await fetch(`${API_BASE}/${tripId}/flight-autofill`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  // Confirmations
  listConfirmations: async (tripId: string, elementId: string): Promise<TripElementConfirmation[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}/confirmations`, { headers: authHeaders() });
    return handleResponse(response);
  },

  addConfirmation: async (tripId: string, elementId: string, confirmation: Partial<TripElementConfirmation>): Promise<TripElementConfirmation> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}/confirmations`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(confirmation),
    });
    return handleResponse(response);
  },

  updateConfirmation: async (tripId: string, elementId: string, confirmationId: string, updates: Partial<TripElementConfirmation>): Promise<TripElementConfirmation> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}/confirmations/${confirmationId}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    return handleResponse(response);
  },

  deleteConfirmation: async (tripId: string, elementId: string, confirmationId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}/confirmations/${confirmationId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      throw new Error(`Failed to delete confirmation: ${response.status}`);
    }
  },

  // Participants
  listParticipants: async (tripId: string): Promise<TripParticipant[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/participants`, { headers: authHeaders() });
    return handleResponse(response);
  },

  createParticipant: async (tripId: string, participant: { displayName: string; userId?: string }): Promise<TripParticipant> => {
    const response = await fetch(`${API_BASE}/${tripId}/participants`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(participant),
    });
    return handleResponse(response);
  },

  updateParticipant: async (tripId: string, participantId: string, updates: Partial<TripParticipant>): Promise<TripParticipant> => {
    const response = await fetch(`${API_BASE}/${tripId}/participants/${participantId}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    return handleResponse(response);
  },

  deleteParticipant: async (tripId: string, participantId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/participants/${participantId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Failed to delete participant: ${response.status}`);
    }
  },

  // Bookings
  listBookings: async (tripId: string, elementId?: string): Promise<Booking[]> => {
    const url = elementId
      ? `${API_BASE}/${tripId}/bookings?elementId=${encodeURIComponent(elementId)}`
      : `${API_BASE}/${tripId}/bookings`;
    const response = await fetch(url, { headers: authHeaders() });
    return handleResponse(response);
  },

  getBooking: async (tripId: string, bookingId: string): Promise<Booking> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}`, { headers: authHeaders() });
    return handleResponse(response);
  },

  createBooking: async (tripId: string, booking: CreateBookingPayload): Promise<Booking> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(booking),
    });
    return handleResponse(response);
  },

  updateBooking: async (tripId: string, bookingId: string, updates: Partial<CreateBookingPayload>): Promise<Booking> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    return handleResponse(response);
  },

  deleteBooking: async (tripId: string, bookingId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.error || `Failed to delete booking: ${response.status}`);
    }
  },

  cancelBooking: (tripId: string, bookingId: string, payload: CancelPayload): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/cancel`, payload),
  uncancelBooking: (tripId: string, bookingId: string): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/uncancel`),
  // Returns the new booking.
  rebookBooking: (tripId: string, bookingId: string, payload: RebookPayload): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/rebook`, payload),
  markBooked: (tripId: string, bookingId: string, payload: MarkBookedPayload): Promise<Booking> =>
    postJson(`${API_BASE}/${tripId}/bookings/${bookingId}/book`, payload),

  createRoom: async (tripId: string, elementId: string, payload: RoomPayload): Promise<LodgingRoom> => {
    const response = await fetch(`${API_BASE}/${tripId}/elements/${elementId}/rooms`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  updateRoom: async (tripId: string, roomId: string, payload: RoomPayload): Promise<LodgingRoom> => {
    const response = await fetch(`${API_BASE}/${tripId}/rooms/${roomId}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  deleteRoom: async (tripId: string, roomId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/rooms/${roomId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.error || `Failed to delete room: ${response.status}`);
    }
  },

  linkBookingElement: async (tripId: string, bookingId: string, elementId: string): Promise<Booking> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/elements`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ elementId }),
    });
    return handleResponse(response);
  },

  unlinkBookingElement: async (tripId: string, bookingId: string, elementId: string): Promise<Booking> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/elements/${elementId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    return handleResponse(response);
  },

  addBookingTraveler: async (tripId: string, bookingId: string, participantId: string): Promise<Booking> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/travelers`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ participantId }),
    });
    return handleResponse(response);
  },

  removeBookingTraveler: async (tripId: string, bookingId: string, participantId: string): Promise<Booking> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/travelers/${participantId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    return handleResponse(response);
  },

  // Booking transactions
  listBookingTransactions: async (tripId: string, bookingId: string): Promise<BookingTransaction[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/transactions`, { headers: authHeaders() });
    return handleResponse(response);
  },

  addBookingTransaction: async (tripId: string, bookingId: string, transaction: AddBookingTransactionPayload): Promise<BookingTransaction> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/transactions`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(transaction),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `API Error: ${response.status}`);
    }
    return response.json();
  },

  updateBookingTransaction: async (tripId: string, bookingId: string, transactionId: string, updates: Partial<AddBookingTransactionPayload>): Promise<BookingTransaction> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/transactions/${transactionId}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(updates),
    });
    return handleResponse(response);
  },

  deleteBookingTransaction: async (tripId: string, bookingId: string, transactionId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/bookings/${bookingId}/transactions/${transactionId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (!response.ok) {
      throw new Error(`Failed to delete transaction: ${response.status}`);
    }
  },

  // Trip ledger: booking payments/refunds plus manual expenses and withdrawals
  listTripTransactions: async (tripId: string): Promise<TripTransaction[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions`, { headers: authHeaders() });
    return handleResponse(response);
  },

  createTripTransaction: async (tripId: string, payload: TransactionPayload): Promise<TripTransaction> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  updateTripTransaction: async (tripId: string, id: string, payload: TransactionPayload): Promise<TripTransaction> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions/${id}`, {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  deleteTripTransaction: async (tripId: string, id: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/transactions/${id}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.error || `Failed to delete transaction: ${response.status}`);
    }
  },

  // Cash on hand per currency (USD always listed)
  getCash: async (tripId: string): Promise<CashBalance[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/cash`, { headers: authHeaders() });
    return handleResponse(response);
  },

  setCashStart: async (
    tripId: string, currency: string, body: { amount: number; exchangeRate: number | null; date: string },
  ): Promise<CashBalance> => {
    const response = await fetch(`${API_BASE}/${tripId}/cash/${currency}/start`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    return handleResponse(response);
  },

  countCash: async (
    tripId: string, currency: string, body: { counted: number; date: string; categoryId?: string },
  ): Promise<CashCountResult> => postJson(`${API_BASE}/${tripId}/cash/${currency}/count`, body),

  deleteCashEntry: async (tripId: string, entryId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/cash/entries/${entryId}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) await handleResponse(response);
  },

  // Estimated exchange rates, used until a foreign expense's USD value is entered
  listEstimatedRates: async (tripId: string): Promise<EstimatedRate[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/estimated-rates`, { headers: authHeaders() });
    return handleResponse(response);
  },

  setEstimatedRate: async (tripId: string, currency: string, rate: number): Promise<EstimatedRate[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/estimated-rates/${currency}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ rate }),
    });
    return handleResponse(response);
  },

  deleteEstimatedRate: async (tripId: string, currency: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/estimated-rates/${currency}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) await handleResponse(response);
  },

  // Flight seats
  listSeatsForLeg: async (tripId: string, legId: string): Promise<FlightTravelerSeat[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/legs/${legId}/seats`, { headers: authHeaders() });
    return handleResponse(response);
  },

  assignSeat: async (tripId: string, legId: string, participantId: string, seatNumber: string): Promise<FlightTravelerSeat> => {
    const response = await fetch(`${API_BASE}/${tripId}/legs/${legId}/seats/${participantId}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ seatNumber }),
    });
    return handleResponse(response);
  },

  removeSeat: async (tripId: string, legId: string, participantId: string): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/legs/${legId}/seats/${participantId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (!response.ok) {
      throw new Error(`Failed to remove seat: ${response.status}`);
    }
  },

  // Destinations (multi-destination packing)
  listDestinations: async (tripId: string): Promise<TripDestination[]> => {
    const response = await fetch(`${API_BASE}/${tripId}/destinations`, { headers: authHeaders() });
    return handleResponse(response);
  },

  createDestination: async (tripId: string, payload: DestinationWritePayload): Promise<TripDestination> => {
    const response = await fetch(`${API_BASE}/${tripId}/destinations`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  updateDestination: async (tripId: string, destinationId: string, payload: DestinationWritePayload): Promise<TripDestination> => {
    const response = await fetch(`${API_BASE}/${tripId}/destinations/${destinationId}`, {
      method: 'PUT',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },

  deleteDestination: async (
    tripId: string,
    destinationId: string,
    options: { moveSharedItemsTo?: string; deleteList?: boolean } = {}
  ): Promise<void> => {
    const response = await fetch(`${API_BASE}/${tripId}/destinations/${destinationId}`, {
      method: 'DELETE',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(options),
    });
    if (!response.ok) await handleResponse(response);
  },

  splitList: async (tripId: string, payload: SplitListPayload): Promise<SplitResult> => {
    const response = await fetch(`${API_BASE}/${tripId}/split`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    return handleResponse(response);
  },
};
