import { Router, Request, Response } from 'express';
import { TripRepository } from '../repositories/tripRepository';
import { TripElementRepository, type TripElement } from '../repositories/tripElementRepository';
import { TripElementConfirmationRepository } from '../repositories/tripElementConfirmationRepository';
import { TripParticipantRepository } from '../repositories/tripParticipantRepository';
import { Booking, BookingRepository, BookingConflictError, pickBookingInput } from '../repositories/bookingRepository';
import { LodgingRoomRepository, RoomConflictError } from '../repositories/lodgingRoomRepository';
import { SingleBookingElementService, SingleBookingType, isSingleBookingType } from '../services/singleBookingElementService';
import { ActivityService, ACTIVITY_SELF } from '../services/activityService';
import { validateActivity } from '../utils/activityValidation';
import { BookingLifecycleService, BookingStateError } from '../services/bookingLifecycleService';
import { CancelInput, parseCancelInput } from '../utils/cancelInput';
import { BookingService } from '../services/bookingService';
import { parseFirstTransaction } from '../utils/firstTransaction';
import { JourneyPriceInput, journeyDues, journeyPricesError, normalizeJourneyPrices, pruneJourneyPrices } from '../utils/journeyPrices';
import { BookingAddon, addonsError, normalizeAddons, withAddonDues } from '../utils/bookingAddons';
import { BookingTransactionRepository } from '../repositories/bookingTransactionRepository';
import { PaymentMethodRepository } from '../repositories/paymentMethodRepository';
import { FlightTravelerSeatRepository } from '../repositories/flightTravelerSeatRepository';
import { authMiddleware } from '../middleware';
import { tripAccessMiddleware } from '../middleware/tripAccessMiddleware';
import { lookupFlightStatsAutofill } from '../services/flightStatsLookupService';
import { getDb } from '../db';
import { PackingListRepository } from '../repositories';
import {
  TripDestinationRepository,
  DestinationConflictError,
  DestinationValidationError,
} from '../repositories/tripDestinationRepository';
import { splitListIntoTrip, notify } from '../services/tripSplitService';
import {
  createDestination,
  updateDestination,
  deleteDestinationTx,
  LastDestinationError,
  createTripWithFirstDestination,
  applyTripRenameTx,
  copyTrip,
} from '../services/tripListService';
import { withTransaction } from '../utils/transaction';
import { validateStay, validateRoom, validateBookingFields } from '../utils/lodgingValidation';
import { validateCarRental, driverIds } from '../utils/carRentalValidation';

export const tripRouter = Router();

const tripRepository = new TripRepository();
const tripElementRepository = new TripElementRepository();
const tripElementConfirmationRepository = new TripElementConfirmationRepository();
const tripParticipantRepository = new TripParticipantRepository();
const bookingRepository = new BookingRepository();
const bookingTransactionRepository = new BookingTransactionRepository();
const paymentMethodRepository = new PaymentMethodRepository();
const flightTravelerSeatRepository = new FlightTravelerSeatRepository();
const lodgingRoomRepository = new LodgingRoomRepository();
const singleBookingService = new SingleBookingElementService();
const activityService = new ActivityService();
const bookingService = new BookingService();
const bookingLifecycleService = new BookingLifecycleService();

const tripDestinationRepository = new TripDestinationRepository();
const packingListRepository = new PackingListRepository();

function sendDestinationError(res: Response, error: unknown, fallback: string) {
  if (error instanceof DestinationConflictError) {
    return res.status(409).json({ error: 'member_in_other_destination', memberId: error.memberId, destinationId: error.destinationId });
  }
  if (error instanceof LastDestinationError) {
    return res.status(409).json({ error: 'last_destination' });
  }
  if (error instanceof DestinationValidationError) {
    return res.status(error.message === 'not_found' ? 404 : 400).json({ error: error.message });
  }
  return res.status(500).json({ error: fallback });
}

// List trips for authenticated user's family
tripRouter.get('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const trips = await tripRepository.getTripsByFamily((req as any).user.familyId);
    res.json(trips);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch trips' });
  }
});

// Create trip (dates optional); it starts with one destination named after it
tripRouter.post('/', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { name, description, tripType, startDate, endDate, status, memberIds } = req.body || {};
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Missing required field: name' });
    }
    const familyId = (req as any).user.familyId;
    let members: string[] = Array.isArray(memberIds) ? memberIds : [];
    if (members.length === 0) {
      const db = await getDb();
      members = ((await db.all(`SELECT id FROM users WHERE familyId = ? AND deleted_at IS NULL`, [familyId])) as { id: string }[])
        .map(u => u.id);
    }
    const { tripId } = await createTripWithFirstDestination({
      familyId,
      name: name.trim(),
      description,
      tripType,
      startDate,
      endDate,
      status,
      memberIds: members,
    });
    res.status(201).json(await tripRepository.getTripById(tripId));
  } catch (error) {
    if (error instanceof DestinationValidationError) return res.status(400).json({ error: error.message });
    res.status(500).json({ error: 'Failed to create trip' });
  }
});

// Get trip detail
tripRouter.get('/:tripId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const trip = await tripRepository.getTripById(req.trip!.id);
    if (!trip) {
      return res.status(404).json({ error: 'Trip not found' });
    }
    res.json(trip);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch trip' });
  }
});

// Update trip; a new name flows to destinations that carried the old one and to every list label
tripRouter.put('/:tripId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  const body = req.body || {};
  if ('name' in body && (typeof body.name !== 'string' || !body.name.trim())) {
    return res.status(400).json({ error: 'name must be a non-empty string' });
  }
  try {
    const db = await getDb();
    const oldName = req.trip!.name;
    const updates = 'name' in body ? { ...body, name: body.name.trim() } : body;
    const changed = await withTransaction(db, async () => {
      await tripRepository.updateTrip(req.trip!.id, updates);
      return 'name' in updates && updates.name !== oldName
        ? applyTripRenameTx(db, req.trip!.id, oldName, updates.name)
        : [];
    });
    notify(changed, 'destination');
    res.json(await tripRepository.getTripById(req.trip!.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to update trip' });
  }
});

// Delete trip with its destinations and lists
tripRouter.delete('/:tripId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const lists = (await tripDestinationRepository.listForTrip(req.trip!.id)).map(d => d.packingListId);
    await tripRepository.deleteTrip(req.trip!.id);
    notify(lists, 'destination');
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete trip' });
  }
});

// Copy a trip's destinations and lists into a new dateless trip
tripRouter.post('/:tripId/copy', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  const { name, includeOneOffs } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'name is required' });
  try {
    const tripId = await copyTrip({
      sourceTripId: req.trip!.id,
      familyId: req.trip!.family_id,
      name: name.trim(),
      includeOneOffs: includeOneOffs === true,
    });
    return res.status(201).json({
      trip: await tripRepository.getTripById(tripId),
      destinations: await tripDestinationRepository.listForTrip(tripId),
    });
  } catch (error) {
    return sendDestinationError(res, error, 'Failed to copy trip');
  }
});

// List elements for trip
tripRouter.get('/:tripId/elements', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const elements = await tripElementRepository.getElementsByTrip(req.trip!.id);
    res.json(elements);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch elements' });
  }
});

// Lookup flight details from FlightStats (POC)
tripRouter.post('/:tripId/flight-autofill', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { airlineCode, flightNumber, flightDate } = req.body || {};
    if (!airlineCode || !flightNumber || !flightDate) {
      return res.status(400).json({ error: 'Missing required fields: airlineCode, flightNumber, flightDate' });
    }

    const details = await lookupFlightStatsAutofill({
      airlineCode: String(airlineCode),
      flightNumber: String(flightNumber),
      flightDate: String(flightDate),
    });
    return res.json(details);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Flight lookup failed';
    return res.status(502).json({ error: message });
  }
});

const BOOKING_KIND_ERROR = 'A booking covers flights only, exactly one stay, exactly one car rental or exactly one activity';

// Element types that own at most one active booking: stays, car rentals and activities.
type OneBookingType = SingleBookingType | 'activity';

const ELEMENT_NOUN: Record<OneBookingType, string> = { hotel: 'stay', car_rental: 'car rental', activity: 'activity' };

const SINGLE_BOOKING_TRAVELERS_ERROR: Record<SingleBookingType, string> = {
  hotel: 'Stay travelers are set on rooms',
  car_rental: 'Car drivers are set on the car rental',
};

async function bookingKind(elementIds: string[]): Promise<'flight' | OneBookingType | 'invalid'> {
  const types: string[] = [];
  for (const id of new Set(elementIds)) {
    const el = await tripElementRepository.getElementById(id);
    if (!el) return 'invalid';
    types.push(el.elementType);
  }
  if (types.length > 0 && types.every(t => t === 'flight')) return 'flight';
  const only = types[0];
  if (types.length === 1 && (isSingleBookingType(only) || only === 'activity')) return only;
  return 'invalid';
}

// Validates a stay's or car rental's own fields. On a partial update, `element` supplies the stored dates.
function singleElementError(
  type: SingleBookingType, data: any, opts: { partial: boolean; element?: TripElement },
): string | null {
  if (type === 'hotel') {
    const h = (opts.element as any)?.hotelDetails;
    return validateStay(data, {
      partial: opts.partial,
      existing: opts.partial ? { checkInDate: h?.checkInDate ?? null, checkOutDate: h?.checkOutDate ?? null } : undefined,
    });
  }
  const c = opts.element?.carRentalDetails;
  return validateCarRental(data, {
    partial: opts.partial,
    existing: c ? { pickupDate: c.pickupDate, pickupTime: c.pickupTime, returnDate: c.returnDate, returnTime: c.returnTime } : undefined,
  });
}

async function checkStayDestination(tripId: string, destinationId: unknown): Promise<boolean> {
  if (destinationId == null || destinationId === '') return true;
  const db = await getDb();
  const row = await db.get(
    'SELECT id FROM trip_destinations WHERE id = ? AND trip_id = ? AND deleted_at IS NULL',
    [destinationId, tripId]
  );
  return Boolean(row);
}

// Stays, car rentals and activities own one active booking; returns an error if `elementId` already has another one.
async function singleBookingError(elementId: string, bookingId: string | null, type: OneBookingType): Promise<string | null> {
  const existing = await bookingRepository.getBookingIdForElement(elementId);
  return existing && existing !== bookingId ? `This ${ELEMENT_NOUN[type]} already has a booking` : null;
}

async function foreignTravelerError(tripId: string, travelerIds: unknown): Promise<string | null> {
  if (!Array.isArray(travelerIds)) return null;
  for (const id of travelerIds) {
    const p = await tripParticipantRepository.getParticipantById(id);
    if (!p || p.tripId !== tripId) return 'Traveler not found';
  }
  return null;
}

function activityTravelersError(travelerIds: unknown): string | null {
  if (travelerIds === undefined) return null;
  if (!Array.isArray(travelerIds)) return 'travelerIds must be an array';
  if (travelerIds.some(id => typeof id !== 'string')) return 'travelerIds must be strings';
  if (new Set(travelerIds).size !== travelerIds.length) return 'travelerIds must not repeat';
  return null;
}

// Booking fields an activity accepts: the stay fields plus travelers and per-person prices.
function activityBookingInput(b: any) {
  return {
    ...pickBookingInput(b ?? {}),
    ...(b?.travelerIds !== undefined ? { travelerIds: b.travelerIds } : {}),
    ...(b?.journeyPrices !== undefined ? { journeyPrices: b.journeyPrices } : {}),
  };
}

// Create element
tripRouter.post('/:tripId/elements', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { elementType, name, bookingReference, bookingUrl, priceCash, pricePoints, loyaltyProgram, totalCash, totalPoints, notes, sortPosition, typeSpecificData } = req.body;
    if (!elementType || (!name && elementType !== 'flight' && elementType !== 'activity')) {
      return res.status(400).json({ error: 'Missing required fields: elementType, name' });
    }
    if (isSingleBookingType(elementType)) {
      const elementError = singleElementError(elementType, { name, ...(typeSpecificData ?? {}) }, { partial: false });
      if (elementError) return res.status(400).json({ error: elementError });
      if (!(await checkStayDestination(req.trip!.id, typeSpecificData?.destinationId))) {
        return res.status(404).json({ error: 'Destination not found' });
      }
      const driverError = await foreignTravelerError(req.trip!.id, driverIds(typeSpecificData?.drivers));
      if (driverError) return res.status(404).json({ error: driverError });
      const bookingError = validateBookingFields(req.body.booking ?? {});
      if (bookingError) return res.status(400).json({ error: bookingError });
      const { status, error: statusError } = parseCreateStatus({ ...(req.body.booking ?? {}), firstTransaction: req.body.firstTransaction });
      if (statusError) return res.status(400).json({ error: statusError });
      const first = parseFirstTransaction(req.body.firstTransaction, req.body.booking ?? {});
      if (first.error) return res.status(400).json({ error: first.error });
      if (first.value) {
        const methodError = await paymentMethodError(req.trip!.family_id, first.value.paymentMethodId);
        if (methodError) return res.status(400).json({ error: methodError });
      }
      const created = await singleBookingService.create(req.trip!.id, elementType, {
        name, notes, typeSpecificData, booking: { ...pickBookingInput(req.body.booking ?? {}), status }, firstTransaction: first.value,
      });
      return res.status(201).json(created);
    }
    if (elementType === 'activity') {
      const activityError = validateActivity({ name, ...(typeSpecificData ?? {}) }, { partial: false });
      if (activityError) return res.status(400).json({ error: activityError });
      const booking = req.body.booking ?? {};
      const bookingError = validateBookingFields(booking);
      if (bookingError) return res.status(400).json({ error: bookingError });
      const travelerError = activityTravelersError(booking.travelerIds);
      if (travelerError) return res.status(400).json({ error: travelerError });
      const foreign = await foreignTravelerError(req.trip!.id, booking.travelerIds);
      if (foreign) return res.status(404).json({ error: foreign });
      const { status, error: statusError } = parseCreateStatus({ ...booking, firstTransaction: req.body.firstTransaction });
      if (statusError) return res.status(400).json({ error: statusError });
      const prices = checkJourneyPrices(booking.journeyPrices, 'activity', [ACTIVITY_SELF], booking.travelerIds ?? []);
      if (prices.error) return res.status(400).json({ error: prices.error });
      const first = parseFirstTransaction(req.body.firstTransaction, prices.dues ?? booking);
      if (first.error) return res.status(400).json({ error: first.error });
      if (first.value) {
        const methodError = await paymentMethodError(req.trip!.family_id, first.value.paymentMethodId);
        if (methodError) return res.status(400).json({ error: methodError });
      }
      const activity = await activityService.createActivity(req.trip!.id, {
        name, notes, typeSpecificData, booking: { ...activityBookingInput(booking), status }, firstTransaction: first.value,
      });
      return res.status(201).json(activity);
    }
    const element = await tripElementRepository.createElement(req.trip!.id, {
      elementType,
      name,
      bookingReference,
      bookingUrl,
      priceCash,
      pricePoints,
      loyaltyProgram,
      totalCash,
      totalPoints,
      notes,
      sortPosition,
      typeSpecificData,
    });
    res.status(201).json(element);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create element' });
  }
});

// Get element detail
tripRouter.get('/:tripId/elements/:elementId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    res.json(element);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch element' });
  }
});

// Update element
tripRouter.put('/:tripId/elements/:elementId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    if (isSingleBookingType(element.elementType)) {
      const { name, typeSpecificData, booking } = req.body ?? {};
      if (name !== undefined || typeSpecificData !== undefined) {
        const elementError = singleElementError(
          element.elementType,
          { ...(name !== undefined ? { name } : {}), ...(typeSpecificData ?? {}) },
          { partial: true, element },
        );
        if (elementError) return res.status(400).json({ error: elementError });
        if (typeSpecificData && !(await checkStayDestination(req.trip!.id, typeSpecificData.destinationId))) {
          return res.status(404).json({ error: 'Destination not found' });
        }
        const driverError = await foreignTravelerError(req.trip!.id, driverIds(typeSpecificData?.drivers));
        if (driverError) return res.status(404).json({ error: driverError });
      }
      if (booking !== undefined) {
        const current = element.bookingId ? await bookingRepository.getBookingById(element.bookingId) : null;
        if (current?.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
        const bookingError = validateBookingFields(booking);
        if (bookingError) return res.status(400).json({ error: bookingError });
      }
      const { booking: _ignored, firstTransaction: _notOnUpdate, ...elementUpdates } = req.body ?? {};
      const updated = await singleBookingService.update(req.trip!.id, element.id, {
        ...elementUpdates, ...(booking !== undefined ? { booking: pickBookingInput(booking) } : {}),
      });
      return res.json(updated);
    }
    if (element.elementType === 'activity') {
      const { name, typeSpecificData, booking } = req.body ?? {};
      if (name !== undefined || typeSpecificData !== undefined) {
        const a = element.activityDetails;
        const activityError = validateActivity(
          { ...(name !== undefined ? { name } : {}), ...(typeSpecificData ?? {}) },
          { partial: true, existing: a ?? undefined },
        );
        if (activityError) return res.status(400).json({ error: activityError });
      }
      if (booking !== undefined) {
        const current = element.bookingId ? await bookingRepository.getBookingById(element.bookingId) : null;
        if (current?.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
        if (booking?.status !== undefined) return res.status(400).json({ error: 'Use the booking actions to change status' });
        const bookingError = validateBookingFields(booking);
        if (bookingError) return res.status(400).json({ error: bookingError });
        const travelerError = activityTravelersError(booking.travelerIds);
        if (travelerError) return res.status(400).json({ error: travelerError });
        const foreign = await foreignTravelerError(req.trip!.id, booking.travelerIds);
        if (foreign) return res.status(404).json({ error: foreign });
        const travelerIds = booking.travelerIds ?? current?.travelerIds ?? [];
        const prices = checkJourneyPrices(booking.journeyPrices, 'activity', [ACTIVITY_SELF, element.id], travelerIds);
        if (prices.error) return res.status(400).json({ error: prices.error });
      }
      const { booking: _ignored, firstTransaction: _notOnUpdate, ...elementUpdates } = req.body ?? {};
      const updated = await activityService.updateActivity(req.trip!.id, element.id, {
        ...elementUpdates, ...(booking !== undefined ? { booking: activityBookingInput(booking) } : {}),
      });
      return res.json(updated);
    }
    const updated = await tripElementRepository.updateElement(req.params.elementId, req.body);
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update element' });
  }
});

async function findRoomForTrip(tripId: string, roomId: string) {
  const room = await lodgingRoomRepository.getRoom(roomId);
  if (!room) return null;
  const element = await tripElementRepository.getElementById(room.elementId);
  return element && element.tripId === tripId ? room : null;
}

function sendRoomError(res: Response, error: unknown, fallback: string) {
  if (error instanceof RoomConflictError) return res.status(409).json({ error: error.message });
  return res.status(500).json({ error: fallback });
}

tripRouter.post('/:tripId/elements/:elementId/rooms', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) return res.status(404).json({ error: 'Element not found' });
    if (element.elementType !== 'hotel') return res.status(400).json({ error: 'Rooms are only for stays' });
    const body = req.body ?? {};
    const roomError = validateRoom(body);
    if (roomError) return res.status(400).json({ error: roomError });
    const travelerError = await foreignTravelerError(req.trip!.id, body.travelerIds);
    if (travelerError) return res.status(404).json({ error: travelerError });
    const room = await lodgingRoomRepository.createRoom(element.id, {
      roomType: body.roomType, beds: body.beds, description: body.description,
      amenities: body.amenities, otherAmenities: body.otherAmenities, travelerIds: body.travelerIds,
    });
    res.status(201).json(room);
  } catch (error) {
    sendRoomError(res, error, 'Failed to add room');
  }
});

tripRouter.put('/:tripId/rooms/:roomId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const room = await findRoomForTrip(req.trip!.id, req.params.roomId);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    const body = req.body ?? {};
    const roomError = validateRoom(body);
    if (roomError) return res.status(400).json({ error: roomError });
    const travelerError = await foreignTravelerError(req.trip!.id, body.travelerIds);
    if (travelerError) return res.status(404).json({ error: travelerError });
    const input: Record<string, unknown> = {};
    for (const key of ['roomType', 'beds', 'description', 'amenities', 'otherAmenities', 'travelerIds']) {
      if (key in body) input[key] = body[key];
    }
    res.json(await lodgingRoomRepository.updateRoom(room.id, input));
  } catch (error) {
    sendRoomError(res, error, 'Failed to update room');
  }
});

tripRouter.delete('/:tripId/rooms/:roomId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const room = await findRoomForTrip(req.trip!.id, req.params.roomId);
    if (!room) return res.status(404).json({ error: 'Room not found' });
    await lodgingRoomRepository.deleteRoom(room.id);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete room' });
  }
});

// Replace/update the legs of a flight element (update by id, insert new, delete missing)
tripRouter.put('/:tripId/elements/:elementId/legs', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id || element.elementType !== 'flight') {
      return res.status(404).json({ error: 'Flight element not found' });
    }
    const legs = req.body?.legs;
    if (!Array.isArray(legs)) {
      return res.status(400).json({ error: 'legs array is required' });
    }
    const saved = await tripElementRepository.syncLegs(req.params.elementId, legs);
    res.json(saved);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to save legs' });
  }
});

// Delete element
tripRouter.delete('/:tripId/elements/:elementId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    await withTransaction(await getDb(), async () => {
      await tripElementRepository.deleteElement(req.params.elementId);
      await bookingRepository.recomputeDuesForElement(req.params.elementId);
    });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete element' });
  }
});

const today = () => new Date().toISOString().slice(0, 10);

async function findTripElement(tripId: string, elementId: string) {
  const element = await tripElementRepository.getElementById(elementId);
  return element && element.tripId === tripId && !element.deletedAt ? element : null;
}

tripRouter.post('/:tripId/elements/:elementId/dismiss', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await findTripElement(req.trip!.id, req.params.elementId);
    if (!element) return res.status(404).json({ error: 'Element not found' });
    const bookings = await bookingRepository.getBookingsForTrip(req.trip!.id, element.id);
    if (bookings.some(b => b.status === 'booked')) {
      return res.status(409).json({ error: 'Cancel the booking before marking this as not booking' });
    }
    await tripElementRepository.setDismissedAt(element.id, today());
    res.json(await tripElementRepository.getElementById(element.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to dismiss element' });
  }
});

tripRouter.post('/:tripId/elements/:elementId/restore', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await findTripElement(req.trip!.id, req.params.elementId);
    if (!element) return res.status(404).json({ error: 'Element not found' });
    await tripElementRepository.setDismissedAt(element.id, null);
    res.json(await tripElementRepository.getElementById(element.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to restore element' });
  }
});

tripRouter.post('/:tripId/elements/:elementId/duplicate', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await findTripElement(req.trip!.id, req.params.elementId);
    if (!element) return res.status(404).json({ error: 'Element not found' });
    if (!isSingleBookingType(element.elementType)) return res.status(400).json({ error: 'Only stays and car rentals can be duplicated' });
    res.status(201).json(await singleBookingService.duplicate(req.trip!.id, element.id));
  } catch (error) {
    sendRoomError(res, error, 'Failed to duplicate element');
  }
});

// Add confirmation to element
tripRouter.post('/:tripId/elements/:elementId/confirmations', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    const { confirmationNumber, label, legId, participantId } = req.body;
    if (!confirmationNumber) {
      return res.status(400).json({ error: 'Missing required field: confirmationNumber' });
    }
    const conf = await tripElementConfirmationRepository.addConfirmation(req.params.elementId, {
      confirmationNumber,
      label,
      legId,
      participantId,
    });
    res.status(201).json(conf);
  } catch (error) {
    res.status(500).json({ error: 'Failed to add confirmation' });
  }
});

// Get confirmations for element
tripRouter.get('/:tripId/elements/:elementId/confirmations', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    const confirmations = await tripElementConfirmationRepository.getConfirmationsForElement(req.params.elementId);
    res.json(confirmations);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch confirmations' });
  }
});

// Update confirmation
tripRouter.put('/:tripId/elements/:elementId/confirmations/:confirmationId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    const confirmations = await tripElementConfirmationRepository.getConfirmationsForElement(req.params.elementId);
    const confirmation = confirmations.find(c => c.id === req.params.confirmationId);
    if (!confirmation) {
      return res.status(404).json({ error: 'Confirmation not found' });
    }
    const updated = await tripElementConfirmationRepository.updateConfirmation(req.params.confirmationId, req.body);
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update confirmation' });
  }
});

// Delete confirmation
tripRouter.delete('/:tripId/elements/:elementId/confirmations/:confirmationId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const element = await tripElementRepository.getElementById(req.params.elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    const confirmations = await tripElementConfirmationRepository.getConfirmationsForElement(req.params.elementId);
    const confirmation = confirmations.find(c => c.id === req.params.confirmationId);
    if (!confirmation) {
      return res.status(404).json({ error: 'Confirmation not found' });
    }
    await tripElementConfirmationRepository.deleteConfirmation(req.params.confirmationId);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete confirmation' });
  }
});

// ===== Participants =====

tripRouter.get('/:tripId/participants', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const participants = await tripParticipantRepository.getParticipantsForTrip(req.trip!.id);
    res.json(participants);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch participants' });
  }
});

tripRouter.post('/:tripId/participants', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { displayName, userId } = req.body;
    if (!displayName) {
      return res.status(400).json({ error: 'Missing required field: displayName' });
    }
    const participant = await tripParticipantRepository.createParticipant(req.trip!.id, { displayName, userId });
    res.status(201).json(participant);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create participant' });
  }
});

tripRouter.patch('/:tripId/participants/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const participant = await tripParticipantRepository.getParticipantById(req.params.id);
    if (!participant || participant.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Participant not found' });
    }
    const updated = await tripParticipantRepository.updateParticipant(req.params.id, req.body);
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Failed to update participant' });
  }
});

tripRouter.delete('/:tripId/participants/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const participant = await tripParticipantRepository.getParticipantById(req.params.id);
    if (!participant || participant.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Participant not found' });
    }
    await tripParticipantRepository.deleteParticipant(req.params.id);
    res.status(204).send();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to delete participant';
    res.status(409).json({ error: message });
  }
});

// ===== Bookings =====

// Returns an error message when any id does not belong to the trip.
async function findForeignBookingRef(tripId: string, elementIds: string[] = [], travelerIds: string[] = []): Promise<string | null> {
  for (const elementId of elementIds) {
    const element = await tripElementRepository.getElementById(elementId);
    if (!element || element.tripId !== tripId) return `Element not found: ${elementId}`;
  }
  for (const participantId of travelerIds) {
    const participant = await tripParticipantRepository.getParticipantById(participantId);
    if (!participant || participant.tripId !== tripId) return `Participant not found: ${participantId}`;
  }
  return null;
}

function sendBookingError(res: Response, error: unknown, fallback: string) {
  if (error instanceof BookingConflictError) {
    return res.status(409).json({ error: error.message });
  }
  return res.status(500).json({ error: fallback });
}

const CANCELLED_READ_ONLY = 'A cancelled booking cannot be edited';

// Validates `journeyPrices` against the booking's flights/activity and travelers after the request; returns the dues they imply.
// An activity's empty list means "one total", so its dues come from the request body.
function checkJourneyPrices(
  value: unknown, kind: string, elementIds: string[], travelerIds: string[],
): { error?: string; dues?: { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } } {
  if (value === undefined) return {};
  if (kind !== 'flight' && kind !== 'activity') return { error: 'Prices per person are only for flights and activities' };
  const error = journeyPricesError(value, elementIds, travelerIds);
  if (error) return { error };
  if (kind === 'activity' && (value as unknown[]).length === 0) return {};
  return { dues: journeyDues(normalizeJourneyPrices(value as JourneyPriceInput[]), travelerIds) };
}

// Validates `addons` (flights only). `value` is the normalized list, or undefined when the request leaves add-ons alone.
function checkAddons(value: unknown, kind: string): { error?: string; value?: BookingAddon[] } {
  if (value === undefined) return {};
  const error = addonsError(value, kind);
  return error ? { error } : { value: normalizeAddons(value as BookingAddon[]) };
}

// A flight booking's dues once the request is applied: its per-person prices plus add-ons for every traveler.
function flightDuesWithAddons(
  body: any, current: Booking | null, elementIds: string[], travelerIds: string[], addons: BookingAddon[],
): { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } {
  const prices = body.journeyPrices !== undefined
    ? normalizeJourneyPrices(body.journeyPrices as JourneyPriceInput[])
    : pruneJourneyPrices(current?.journeyPrices ?? [], elementIds, travelerIds);
  return withAddonDues(journeyDues(prices, travelerIds), addons, travelerIds.length);
}

function parseCreateStatus(body: any): { status?: 'planned' | 'booked'; error?: string } {
  const status = body?.status ?? 'booked';
  if (status !== 'planned' && status !== 'booked') return { error: "Status must be 'planned' or 'booked'" };
  if (status === 'planned' && body?.firstTransaction != null) return { error: 'Planned bookings cannot record a payment' };
  return { status };
}

tripRouter.get('/:tripId/bookings', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const elementId = typeof req.query.elementId === 'string' ? req.query.elementId : undefined;
    const bookings = await bookingRepository.getBookingsForTrip(req.trip!.id, elementId);
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

tripRouter.post('/:tripId/bookings', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const { elementIds, travelerIds } = req.body;
    if (!Array.isArray(elementIds) || elementIds.length === 0) {
      return res.status(400).json({ error: 'At least one elementId is required' });
    }
    if (travelerIds !== undefined && !Array.isArray(travelerIds)) {
      return res.status(400).json({ error: 'travelerIds must be an array' });
    }
    const foreign = await findForeignBookingRef(req.trip!.id, elementIds, travelerIds);
    if (foreign) {
      return res.status(404).json({ error: foreign });
    }
    const kind = await bookingKind(elementIds);
    if (kind === 'invalid') {
      return res.status(400).json({ error: BOOKING_KIND_ERROR });
    }
    if (kind === 'flight' && (!travelerIds || travelerIds.length === 0)) {
      return res.status(400).json({ error: 'At least one travelerId is required' });
    }
    if (isSingleBookingType(kind)) {
      if (travelerIds?.length) return res.status(400).json({ error: SINGLE_BOOKING_TRAVELERS_ERROR[kind] });
      const singleError = await singleBookingError(elementIds[0], null, kind);
      if (singleError) return res.status(400).json({ error: singleError });
    }
    if (kind === 'activity') {
      const activityError = await singleBookingError(elementIds[0], null, 'activity');
      if (activityError) return res.status(400).json({ error: activityError });
    }
    const fieldsError = validateBookingFields(req.body);
    if (fieldsError) return res.status(400).json({ error: fieldsError });
    const { status, error: statusError } = parseCreateStatus(req.body);
    if (statusError) return res.status(400).json({ error: statusError });
    const prices = checkJourneyPrices(req.body.journeyPrices, kind, elementIds, travelerIds ?? []);
    if (prices.error) return res.status(400).json({ error: prices.error });
    const addons = checkAddons(req.body.addons, kind);
    if (addons.error) return res.status(400).json({ error: addons.error });
    const dues = addons.value?.length
      ? flightDuesWithAddons(req.body, null, elementIds, travelerIds ?? [], addons.value)
      : prices.dues ?? req.body;
    const first = parseFirstTransaction(req.body.firstTransaction, dues);
    if (first.error) return res.status(400).json({ error: first.error });
    if (first.value) {
      const methodError = await paymentMethodError(req.trip!.family_id, first.value.paymentMethodId);
      if (methodError) return res.status(400).json({ error: methodError });
    }
    const booking = await bookingService.createBooking(req.trip!.id, {
      ...pickBookingInput(req.body), elementIds, travelerIds: travelerIds ?? [], status,
      ...(req.body.journeyPrices !== undefined ? { journeyPrices: req.body.journeyPrices } : {}),
      ...(addons.value !== undefined ? { addons: addons.value } : {}),
    } as any, first.value);
    res.status(201).json(booking);
  } catch (error) {
    sendBookingError(res, error, 'Failed to create booking');
  }
});

tripRouter.get('/:tripId/bookings/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.id);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    res.json(booking);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch booking' });
  }
});

tripRouter.patch('/:tripId/bookings/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.id);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (req.body?.status !== undefined) {
      return res.status(400).json({ error: 'Use the booking actions to change status' });
    }
    if (booking.status === 'cancelled' && Object.keys(req.body ?? {}).some(k => k !== 'notes')) {
      return res.status(400).json({ error: CANCELLED_READ_ONLY });
    }
    const { elementIds, travelerIds } = req.body ?? {};
    if (elementIds !== undefined && (!Array.isArray(elementIds) || elementIds.length === 0)) {
      return res.status(400).json({ error: 'At least one elementId is required' });
    }
    if (travelerIds !== undefined && !Array.isArray(travelerIds)) {
      return res.status(400).json({ error: 'travelerIds must be an array' });
    }
    const foreign = await findForeignBookingRef(req.trip!.id, elementIds, travelerIds);
    if (foreign) {
      return res.status(404).json({ error: foreign });
    }
    // A booking whose elements are all soft-deleted has no kind left to enforce.
    const kindIds: string[] = elementIds ?? booking.elementIds;
    const kind = kindIds.length === 0 ? 'flight' : await bookingKind(kindIds);
    if (kind === 'invalid') {
      return res.status(400).json({ error: BOOKING_KIND_ERROR });
    }
    if (kind === 'flight' && travelerIds !== undefined && travelerIds.length === 0) {
      return res.status(400).json({ error: 'At least one travelerId is required' });
    }
    if (isSingleBookingType(kind)) {
      if (travelerIds?.length) return res.status(400).json({ error: SINGLE_BOOKING_TRAVELERS_ERROR[kind] });
      if (elementIds !== undefined) {
        const singleError = await singleBookingError(elementIds[0], booking.id, kind);
        if (singleError) return res.status(400).json({ error: singleError });
      }
    }
    if (kind === 'activity' && elementIds !== undefined) {
      const activityError = await singleBookingError(elementIds[0], booking.id, 'activity');
      if (activityError) return res.status(400).json({ error: activityError });
    }
    const fieldsError = validateBookingFields(req.body ?? {});
    if (fieldsError) return res.status(400).json({ error: fieldsError });
    const prices = checkJourneyPrices(req.body?.journeyPrices, kind, elementIds ?? booking.elementIds, travelerIds ?? booking.travelerIds);
    if (prices.error) return res.status(400).json({ error: prices.error });
    const addons = checkAddons(req.body?.addons, kind);
    if (addons.error) return res.status(400).json({ error: addons.error });
    const updates: Record<string, unknown> = { ...pickBookingInput(req.body ?? {}) };
    if (elementIds !== undefined) updates.elementIds = elementIds;
    if (travelerIds !== undefined) updates.travelerIds = travelerIds;
    if (req.body?.journeyPrices !== undefined) updates.journeyPrices = req.body.journeyPrices;
    if (addons.value !== undefined) updates.addons = addons.value;
    const updated = await bookingRepository.updateBooking(req.params.id, updates);
    res.json(updated);
  } catch (error) {
    sendBookingError(res, error, 'Failed to update booking');
  }
});

tripRouter.delete('/:tripId/bookings/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.id);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    await bookingRepository.deleteBooking(req.params.id);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete booking' });
  }
});

tripRouter.post('/:tripId/bookings/:id/elements', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.id);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (booking.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
    const { elementId } = req.body;
    if (!elementId) {
      return res.status(400).json({ error: 'Missing required field: elementId' });
    }
    const element = await tripElementRepository.getElementById(elementId);
    if (!element || element.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Element not found' });
    }
    if ((await bookingKind([...booking.elementIds, elementId])) === 'invalid') {
      return res.status(400).json({ error: BOOKING_KIND_ERROR });
    }
    if (isSingleBookingType(element.elementType) || element.elementType === 'activity') {
      const singleError = await singleBookingError(elementId, booking.id, element.elementType);
      if (singleError) return res.status(400).json({ error: singleError });
    }
    await bookingRepository.linkElement(req.params.id, elementId);
    res.json(await bookingRepository.getBookingById(req.params.id));
  } catch (error) {
    sendBookingError(res, error, 'Failed to link element to booking');
  }
});

tripRouter.delete('/:tripId/bookings/:id/elements/:elementId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.id);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (booking.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
    await bookingRepository.unlinkElement(req.params.id, req.params.elementId);
    res.json(await bookingRepository.getBookingById(req.params.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to unlink element from booking' });
  }
});

tripRouter.post('/:tripId/bookings/:id/travelers', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.id);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (booking.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
    const { participantId } = req.body;
    if (!participantId) {
      return res.status(400).json({ error: 'Missing required field: participantId' });
    }
    const participant = await tripParticipantRepository.getParticipantById(participantId);
    if (!participant || participant.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Participant not found' });
    }
    await bookingRepository.addTraveler(req.params.id, participantId);
    res.json(await bookingRepository.getBookingById(req.params.id));
  } catch (error) {
    sendBookingError(res, error, 'Failed to add traveler to booking');
  }
});

tripRouter.delete('/:tripId/bookings/:id/travelers/:participantId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.id);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (booking.status === 'cancelled') return res.status(400).json({ error: CANCELLED_READ_ONLY });
    await bookingRepository.removeTraveler(req.params.id, req.params.participantId);
    res.json(await bookingRepository.getBookingById(req.params.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove traveler from booking' });
  }
});

function sendLifecycleError(res: Response, error: unknown, fallback: string) {
  if (error instanceof BookingStateError) return res.status(error.status).json({ error: error.message });
  return sendBookingError(res, error, fallback);
}

async function findTripBooking(tripId: string, id: string) {
  const booking = await bookingRepository.getBookingById(id);
  return booking && booking.tripId === tripId ? booking : null;
}

// Parses a cancellation and checks its refund's payment method belongs to the family.
async function parseCancel(familyId: string, body: unknown): Promise<{ value?: CancelInput; error?: string }> {
  const parsed = parseCancelInput(body);
  if (parsed.error || !parsed.value) return { error: parsed.error };
  if (parsed.value.refund) {
    const methodError = await paymentMethodError(familyId, parsed.value.refund.paymentMethodId);
    if (methodError) return { error: methodError };
  }
  return { value: parsed.value };
}

tripRouter.post('/:tripId/bookings/:id/cancel', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findTripBooking(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Booking not found' });
    const cancel = await parseCancel(req.trip!.family_id, req.body);
    if (cancel.error) return res.status(400).json({ error: cancel.error });
    res.json(await bookingLifecycleService.cancel(req.params.id, cancel.value!));
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to cancel booking');
  }
});

tripRouter.post('/:tripId/bookings/:id/uncancel', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    if (!(await findTripBooking(req.trip!.id, req.params.id))) return res.status(404).json({ error: 'Booking not found' });
    res.json(await bookingLifecycleService.uncancel(req.params.id));
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to undo cancellation');
  }
});

// The dues the booking will have once `body` is applied, so the first payment matches them.
function duesAfterUpdate(body: any, current: Booking | null, travelerIds: string[]): { dueAtBookingCash?: unknown; dueAtBookingPoints?: unknown } {
  // Changing travelers re-derives dues from the existing per-person prices.
  if (current && body.travelerIds !== undefined && current.journeyPrices.length > 0) {
    return journeyDues(pruneJourneyPrices(current.journeyPrices, current.elementIds, travelerIds), travelerIds);
  }
  return {
    dueAtBookingCash: 'dueAtBookingCash' in body ? body.dueAtBookingCash : current?.dueAtBookingCash,
    dueAtBookingPoints: 'dueAtBookingPoints' in body ? body.dueAtBookingPoints : current?.dueAtBookingPoints,
  };
}

// Validates booking fields shared by rebook and mark-as-booked. `current` is the booking being updated (null for a rebook,
// whose new booking starts empty); `travelerIds` is the booking's travelers after the request.
async function lifecycleBookingError(
  tripId: string, familyId: string, kind: string, body: any, elementIds: string[], travelerIds: string[], current: Booking | null,
): Promise<{ error?: string; first?: ReturnType<typeof parseFirstTransaction>['value'] }> {
  if (body.status !== undefined) return { error: 'Use the booking actions to change status' };
  if (body.elementIds !== undefined) return { error: 'A rebooked booking keeps the same flights, stay, car rental or activity' };
  if (body.travelerIds !== undefined) {
    if (!Array.isArray(body.travelerIds)) return { error: 'travelerIds must be an array' };
    if (isSingleBookingType(kind)) return { error: SINGLE_BOOKING_TRAVELERS_ERROR[kind] };
    if (kind === 'flight' && body.travelerIds.length === 0) return { error: 'At least one travelerId is required' };
    if (body.travelerIds.some((id: unknown) => typeof id !== 'string')) return { error: 'travelerIds must be strings' };
    if (new Set(body.travelerIds).size !== body.travelerIds.length) return { error: 'travelerIds must not repeat' };
    const foreign = await findForeignBookingRef(tripId, [], body.travelerIds);
    if (foreign) return { error: foreign };
  }
  const fieldsError = validateBookingFields(body);
  if (fieldsError) return { error: fieldsError };
  const prices = checkJourneyPrices(body.journeyPrices, kind, elementIds, travelerIds);
  if (prices.error) return { error: prices.error };
  const addons = checkAddons(body.addons, kind);
  if (addons.error) return { error: addons.error };
  const addonList = addons.value ?? current?.addons ?? [];
  const dues = kind === 'flight' && (addonList.length > 0 || (current?.addons.length ?? 0) > 0)
    ? flightDuesWithAddons(body, current, elementIds, travelerIds, addonList)
    : prices.dues ?? duesAfterUpdate(body, current, travelerIds);
  const first = parseFirstTransaction(body.firstTransaction, dues);
  if (first.error) return { error: first.error };
  if (first.value) {
    const methodError = await paymentMethodError(familyId, first.value.paymentMethodId);
    if (methodError) return { error: methodError };
  }
  return { first: first.value };
}

function lifecycleBookingInput(body: any): Record<string, unknown> {
  return {
    ...pickBookingInput(body),
    ...(body.travelerIds !== undefined ? { travelerIds: body.travelerIds } : {}),
    ...(body.journeyPrices !== undefined ? { journeyPrices: body.journeyPrices } : {}),
    ...(body.addons !== undefined ? { addons: normalizeAddons(body.addons) } : {}),
  };
}

tripRouter.post('/:tripId/bookings/:id/rebook', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const old = await findTripBooking(req.trip!.id, req.params.id);
    if (!old) return res.status(404).json({ error: 'Booking not found' });
    const cancel = await parseCancel(req.trip!.family_id, req.body?.cancel);
    if (cancel.error) return res.status(400).json({ error: cancel.error });
    const body = req.body?.booking;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'booking must be an object' });
    const kind = await bookingKind(old.elementIds);
    const checked = await lifecycleBookingError(
      req.trip!.id, req.trip!.family_id, kind, body, old.elementIds, body.travelerIds ?? old.travelerIds, null,
    );
    if (checked.error) return res.status(400).json({ error: checked.error });
    const created = await bookingLifecycleService.rebook(req.params.id, cancel.value!, lifecycleBookingInput(body) as any, checked.first ?? null);
    res.status(201).json(created);
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to rebook');
  }
});

tripRouter.post('/:tripId/bookings/:id/book', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await findTripBooking(req.trip!.id, req.params.id);
    if (!booking) return res.status(404).json({ error: 'Booking not found' });
    const body = req.body ?? {};
    const kind = await bookingKind(booking.elementIds);
    const checked = await lifecycleBookingError(
      req.trip!.id, req.trip!.family_id, kind, body, booking.elementIds, body.travelerIds ?? booking.travelerIds,
      booking,
    );
    if (checked.error) return res.status(400).json({ error: checked.error });
    const updated = await bookingLifecycleService.markBooked(req.params.id, lifecycleBookingInput(body) as any, checked.first ?? null);
    res.json(updated);
  } catch (error) {
    sendLifecycleError(res, error, 'Failed to mark as booked');
  }
});

// Returns an error message, or null when `value` is acceptable for this trip's family.
// An archived method is only accepted when it is the transaction's current method (`current`).
async function paymentMethodError(familyId: string, value: unknown, current: string | null = null): Promise<string | null> {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return 'Unknown payment method';
  const method = await paymentMethodRepository.getById(familyId, value);
  if (!method) return 'Unknown payment method';
  if (method.archived && value !== current) return 'Payment method is archived';
  return null;
}

const TRANSACTION_UPDATE_KEYS = ['amountCash', 'amountPoints', 'transactionDate', 'notes', 'paymentMethodId'] as const;

// ===== Booking transactions =====

tripRouter.get('/:tripId/bookings/:bookingId/transactions', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.bookingId);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const transactions = await bookingTransactionRepository.getTransactionsForBooking(req.params.bookingId);
    res.json(transactions);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

tripRouter.post('/:tripId/bookings/:bookingId/transactions', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.bookingId);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const { kind, amountCash, amountPoints, transactionDate, notes, paymentMethodId } = req.body;
    if (kind !== undefined && kind !== 'payment' && kind !== 'refund') {
      return res.status(400).json({ error: "kind must be 'payment' or 'refund'" });
    }
    const methodError = await paymentMethodError(req.trip!.family_id, paymentMethodId);
    if (methodError) return res.status(400).json({ error: methodError });
    const transaction = await bookingTransactionRepository.addTransaction(req.params.bookingId, {
      kind,
      amountCash,
      amountPoints,
      transactionDate,
      notes,
      paymentMethodId,
    });
    res.status(201).json(transaction);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to add transaction';
    res.status(400).json({ error: message });
  }
});

tripRouter.patch('/:tripId/bookings/:bookingId/transactions/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.bookingId);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const existing = await bookingTransactionRepository.getTransactionById(req.params.id);
    if (!existing || existing.bookingId !== req.params.bookingId) {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    const methodError = await paymentMethodError(req.trip!.family_id, req.body.paymentMethodId, existing.paymentMethodId);
    if (methodError) return res.status(400).json({ error: methodError });
    const updates: Record<string, unknown> = {};
    for (const key of TRANSACTION_UPDATE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(req.body, key)) updates[key] = req.body[key];
    }
    const updated = await bookingTransactionRepository.updateTransaction(req.params.id, updates);
    res.json(updated);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update transaction';
    res.status(400).json({ error: message });
  }
});

tripRouter.delete('/:tripId/bookings/:bookingId/transactions/:id', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const booking = await bookingRepository.getBookingById(req.params.bookingId);
    if (!booking || booking.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    const transactions = await bookingTransactionRepository.getTransactionsForBooking(req.params.bookingId);
    if (!transactions.some((transaction) => transaction.id === req.params.id)) {
      return res.status(404).json({ error: 'Transaction not found' });
    }
    await bookingTransactionRepository.deleteTransaction(req.params.id);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete transaction' });
  }
});

// ===== Flight seats =====

tripRouter.get('/:tripId/legs/:legId/seats', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const ownership = await tripElementRepository.getLegOwnership(req.params.legId);
    if (!ownership || ownership.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Leg not found' });
    }
    const seats = await flightTravelerSeatRepository.getSeatsForLeg(req.params.legId);
    res.json(seats);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch seats' });
  }
});

tripRouter.put('/:tripId/legs/:legId/seats/:participantId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const ownership = await tripElementRepository.getLegOwnership(req.params.legId);
    if (!ownership || ownership.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Leg not found' });
    }
    const participant = await tripParticipantRepository.getParticipantById(req.params.participantId);
    if (!participant || participant.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Participant not found' });
    }
    const { seatNumber } = req.body;
    if (!seatNumber) {
      return res.status(400).json({ error: 'Missing required field: seatNumber' });
    }
    const seat = await flightTravelerSeatRepository.upsertSeat(req.params.legId, req.params.participantId, seatNumber);
    res.json(seat);
  } catch (error) {
    res.status(500).json({ error: 'Failed to assign seat' });
  }
});

tripRouter.delete('/:tripId/legs/:legId/seats/:participantId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const ownership = await tripElementRepository.getLegOwnership(req.params.legId);
    if (!ownership || ownership.tripId !== req.trip!.id) {
      return res.status(404).json({ error: 'Leg not found' });
    }
    await flightTravelerSeatRepository.deleteSeat(req.params.legId, req.params.participantId);
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Failed to remove seat' });
  }
});

// Destinations: one packing list per group of travelers
tripRouter.get('/:tripId/destinations', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    res.json(await tripDestinationRepository.listForTrip(req.trip!.id));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch destinations' });
  }
});

tripRouter.post('/:tripId/destinations', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  const { name, memberIds, itemGroupIds, packingListId, moveFrom, sharedItemsTo } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'name is required' });
  if (!Array.isArray(memberIds) || memberIds.length === 0) return res.status(400).json({ error: 'memberIds is required' });
  if (sharedItemsTo !== undefined && sharedItemsTo !== 'existing' && sharedItemsTo !== 'new') {
    return res.status(400).json({ error: 'invalid_shared_items_to' });
  }
  const groupIds: string[] = Array.isArray(itemGroupIds) ? itemGroupIds : [];
  try {
    if (groupIds.length > 0) {
      const db = await getDb();
      const placeholders = groupIds.map(() => '?').join(',');
      const found = await db.all(
        `SELECT id FROM templates WHERE family_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
        [req.trip!.family_id, ...groupIds]
      );
      if (found.length !== new Set(groupIds).size) return res.status(400).json({ error: 'invalid_item_groups' });
    }
    const { destinationId, touchedListIds } = await createDestination({
      tripId: req.trip!.id,
      familyId: req.trip!.family_id,
      name: name.trim(),
      memberIds,
      packingListId: typeof packingListId === 'string' && packingListId ? packingListId : undefined,
      moveFrom: moveFrom === true,
      sharedItemsTo,
    });
    const destination = (await tripDestinationRepository.getById(destinationId))!;
    if (groupIds.length > 0) {
      const current = await packingListRepository.getTemplatesForPackingList(destination.packingListId);
      await packingListRepository.setTemplatesForPackingList(destination.packingListId, Array.from(new Set([...current, ...groupIds])));
      for (const groupId of groupIds) {
        await packingListRepository.reconcilePackingListAgainstTemplate(destination.packingListId, groupId);
      }
    }
    const tripLists = (await tripDestinationRepository.listForTrip(req.trip!.id)).map(d => d.packingListId);
    notify([...touchedListIds, ...tripLists], moveFrom === true ? 'move' : 'destination');
    return res.status(201).json(destination);
  } catch (error) {
    return sendDestinationError(res, error, 'Failed to create destination');
  }
});

tripRouter.put('/:tripId/destinations/:destinationId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const existing = await tripDestinationRepository.getById(req.params.destinationId);
    if (!existing || existing.tripId !== req.trip!.id) return res.status(404).json({ error: 'Destination not found' });
    const { name, color, position, memberIds, moveFrom } = req.body || {};
    if (memberIds !== undefined && (!Array.isArray(memberIds) || memberIds.length === 0)) {
      return res.status(400).json({ error: 'memberIds must be a non-empty array' });
    }
    const touched = await updateDestination({
      destinationId: existing.id,
      familyId: req.trip!.family_id,
      name: typeof name === 'string' && name.trim() ? name.trim() : undefined,
      color: typeof color === 'string' ? color : undefined,
      position: typeof position === 'number' ? position : undefined,
      memberIds,
      moveFrom: moveFrom === true,
    });
    notify(touched, moveFrom === true ? 'move' : 'destination');
    return res.json(await tripDestinationRepository.getById(existing.id));
  } catch (error) {
    return sendDestinationError(res, error, 'Failed to update destination');
  }
});

tripRouter.delete('/:tripId/destinations/:destinationId', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  try {
    const existing = await tripDestinationRepository.getById(req.params.destinationId);
    if (!existing || existing.tripId !== req.trip!.id) return res.status(404).json({ error: 'Destination not found' });
    const { moveSharedItemsTo, deleteList } = req.body || {};
    const siblings = await tripDestinationRepository.listForTrip(existing.tripId);
    if (siblings.length <= 1) return res.status(409).json({ error: 'last_destination' });
    const db = await getDb();
    const { count } = await db.get(`SELECT COUNT(*) AS count FROM packing_list_items WHERE packing_list_id = ?`, [existing.packingListId]);
    if (count > 0 && !moveSharedItemsTo && !deleteList) {
      return res.status(409).json({ error: 'destination_has_items', itemCount: count });
    }
    let target: Awaited<ReturnType<typeof tripDestinationRepository.getById>> | null = null;
    if (moveSharedItemsTo) {
      target = await tripDestinationRepository.getById(moveSharedItemsTo);
      if (!target || target.tripId !== existing.tripId || target.id === existing.id) {
        return res.status(400).json({ error: 'invalid_target_destination' });
      }
    }
    const moved = await withTransaction(db, () =>
      deleteDestinationTx(db, {
        destination: existing,
        familyId: req.trip!.family_id,
        moveSharedItemsToListId: target ? target.packingListId : null,
        deleteList: deleteList === true,
      })
    );
    const remainingLists = (await tripDestinationRepository.listForTrip(existing.tripId)).map(d => d.packingListId);
    notify([existing.packingListId, ...remainingLists], moved > 0 ? 'move' : 'destination');
    return res.status(204).send();
  } catch (error) {
    return sendDestinationError(res, error, 'Failed to delete destination');
  }
});

tripRouter.post('/:tripId/split', authMiddleware, tripAccessMiddleware, async (req: Request, res: Response) => {
  const { sourceListId, destinations, sharedItemsDestinationIndex } = req.body || {};
  if (typeof sourceListId !== 'string' || !sourceListId) return res.status(400).json({ error: 'sourceListId is required' });
  try {
    const result = await splitListIntoTrip({
      tripId: req.trip!.id,
      tripName: req.trip!.name,
      familyId: req.trip!.family_id,
      sourceListId,
      destinations,
      sharedItemsDestinationIndex: Number(sharedItemsDestinationIndex ?? 0),
    });
    return res.status(201).json(result);
  } catch (error) {
    return sendDestinationError(res, error, 'Failed to split list');
  }
});
