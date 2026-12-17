import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, Container, Group, Loader, Tabs, Text } from '@mantine/core';
import { Booking, Trip, TripDestination, TripElement, TripParticipant } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { buildFlightRows, flightTotals } from '../utils/flightRows';
import { buildLodgingRows, lodgingTotals, stayBooking } from '../utils/lodgingRows';
import { elementStatus } from '../utils/elementStatus';
import { TripHeader } from '../components/TripHeader';
import { TripTravelersStrip } from '../components/TripTravelersStrip';
import TripPackingSection from '../components/TripPackingSection';
import { FlightsSection } from '../components/FlightsSection';
import { ElementDialog, ElementDialogTab } from '../components/ElementDialog';
import { FlightDetailsTab } from '../components/FlightDetailsTab';
import { FlightSeatsTab } from '../components/FlightSeatsTab';
import { TripNotesTab } from '../components/TripNotesTab';
import { AttentionIcon } from '../components/AttentionIcon';
import { AddElementDialog } from '../components/AddElementDialog';
import { BookingCard } from '../components/BookingCard';
import { LodgingSection } from '../components/LodgingSection';
import { AddLodgingDialog } from '../components/AddLodgingDialog';
import { activityTotals, buildActivityRows } from '../utils/activityRows';
import { ActivitiesSection } from '../components/ActivitiesSection';
import { AddActivityDialog } from '../components/AddActivityDialog';
import { ActivityDetailsTab } from '../components/ActivityDetailsTab';
import { LodgingDetailsTab } from '../components/LodgingDetailsTab';
import { LodgingRoomsTab } from '../components/LodgingRoomsTab';
import { BookingPaymentsTab } from '../components/BookingPaymentsTab';
import { CarRentalSection } from '../components/CarRentalSection';
import { AddCarRentalDialog } from '../components/AddCarRentalDialog';
import { CarDetailsTab } from '../components/CarDetailsTab';
import { buildCarRows, carTotals } from '../utils/carRows';
import { carTitle } from '../utils/carRental';
import { singleBooking } from '../utils/bookingRows';
import { CAR_LABELS } from '../utils/bookingLabels';
import { activityBookingLabels } from '../utils/activityLabels';
import { ExpensesTab } from '../components/ExpensesTab';
import { formatMoney } from '../utils/money';
import { round2 } from '../utils/transactionMath';
import '../styles/trips.css';

type TripTab = 'itinerary' | 'expenses' | 'packing' | 'notes';
const TRIP_TABS: TripTab[] = ['itinerary', 'expenses', 'packing', 'notes'];

export function TripDetailPage() {
  const { tripId } = useParams<{ tripId: string }>();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [elements, setElements] = useState<TripElement[]>([]);
  const [participants, setParticipants] = useState<TripParticipant[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [destinations, setDestinations] = useState<TripDestination[]>([]);
  const [addingLodging, setAddingLodging] = useState(false);
  const [addingCar, setAddingCar] = useState(false);
  const [addingActivity, setAddingActivity] = useState(false);
  const [openRoomForm, setOpenRoomForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadError, setReloadError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingDetails, setEditingDetails] = useState(false);
  const [editingBookings, setEditingBookings] = useState(false);
  const [detailsDirty, setDetailsDirty] = useState(false);
  const [roomsDirty, setRoomsDirty] = useState(false);
  const [editingPayments, setEditingPayments] = useState(false);
  const [paymentCount, setPaymentCount] = useState(0);
  const [bookingsVersion, setBookingsVersion] = useState(0);
  const [participantsVersion, setParticipantsVersion] = useState(0);
  const [expenseTotal, setExpenseTotal] = useState<number | null>(null);
  const [expenseAddRequest, setExpenseAddRequest] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as TripTab | null;
  const tab: TripTab = tabParam && TRIP_TABS.includes(tabParam) ? tabParam : 'itinerary';
  const setTab = (next: TripTab) => {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      if (next === 'itinerary') params.delete('tab');
      else params.set('tab', next);
      return params;
    }, { replace: true });
  };

  // Silent reload keeps open dialogs mounted; only the first load shows the spinner.
  const load = useCallback(async (id: string, initial = false) => {
    try {
      if (initial) setLoading(true);
      const [tripData, elementsData, participantsData, bookingsData, destinationsData] = await Promise.all([
        tripApi.getTrip(id),
        tripApi.listElements(id),
        tripApi.listParticipants(id),
        tripApi.listBookings(id),
        tripApi.listDestinations(id),
      ]);
      setTrip(tripData);
      setElements(elementsData);
      setParticipants(participantsData);
      setBookings(bookingsData);
      setDestinations(destinationsData);
      setLoadError(null);
      setReloadError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load trip';
      if (initial) setLoadError(message);
      else setReloadError(message);
    } finally {
      if (initial) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tripId) load(tripId, true);
  }, [tripId, load]);

  const reload = useCallback(async () => {
    if (tripId) await load(tripId);
  }, [tripId, load]);

  // Bumping bookingsVersion makes each booking's transaction list refetch too.
  const reloadBookings = useCallback(async () => {
    if (!tripId) return;
    try {
      setBookings(await tripApi.listBookings(tripId));
      setBookingsVersion(v => v + 1);
    } catch (err) {
      setReloadError(err instanceof Error ? err.message : 'Failed to reload bookings');
    }
  }, [tripId]);

  // Cancel, rebook, mark booked, dismiss and duplicate change elements and bookings together.
  const reloadAll = useCallback(async () => {
    await reload();
    setBookingsVersion(v => v + 1);
  }, [reload]);

  const handleParticipantsFromBooking = (next: TripParticipant[]) => {
    setParticipants(next);
    setParticipantsVersion(v => v + 1);
  };

  // The Expenses tab label shows the trip's USD total; the tab itself reports changes made inside it.
  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    (async () => {
      try {
        const list = await tripApi.listTripTransactions(tripId);
        if (alive) setExpenseTotal(round2(list.reduce((sum, t) => sum + t.cost, 0)));
      } catch {
        // The label just stays "Expenses".
      }
    })();
    return () => { alive = false; };
  }, [tripId, elements, bookingsVersion]);

  const rows = useMemo(() => buildFlightRows(elements, bookings), [elements, bookings]);
  const totals = useMemo(() => flightTotals(elements, bookings), [elements, bookings]);
  const lodgingRows = useMemo(() => buildLodgingRows(elements, bookings, destinations), [elements, bookings, destinations]);
  const lodgingTotal = useMemo(() => lodgingTotals(elements, bookings), [elements, bookings]);
  const carRows = useMemo(() => buildCarRows(elements, bookings, destinations), [elements, bookings, destinations]);
  const carTotal = useMemo(() => carTotals(elements, bookings), [elements, bookings]);
  const activityRows = useMemo(() => buildActivityRows(elements, bookings, participants), [elements, bookings, participants]);
  const activityTotal = useMemo(() => activityTotals(elements, bookings), [elements, bookings]);
  const hiddenCount = elements.filter(e => !['flight', 'hotel', 'car_rental', 'activity'].includes(e.elementType)).length;
  const attention = new Map(elements.filter(e => e.needsAttention).map(e => [e.id, e.notes ?? ''] as const));
  const selected = elements.find(e => e.id === selectedId) ?? null;
  const selectedBookingCount = selected ? bookings.filter(b => b.elementIds.includes(selected.id)).length : 0;

  const openElement = (id: string | null, roomForm = false) => {
    setOpenRoomForm(roomForm);
    setDetailsDirty(false);
    setRoomsDirty(false);
    setEditingPayments(false);
    setPaymentCount(0);
    setSelectedId(id);
  };

  if (loading) {
    return <Container size="lg" py="md"><Loader size="sm" aria-label="Loading" /></Container>;
  }

  if (loadError) {
    return (
      <Container size="lg" py="md">
        <Alert color="red" title="Couldn't load trip">{loadError}</Alert>
        <Button mt="sm" variant="default" onClick={() => tripId && load(tripId, true)}>Retry</Button>
      </Container>
    );
  }

  if (!trip || !tripId) {
    return <Container size="lg" py="md"><Text>Trip not found</Text></Container>;
  }

  const flightTabs = (el: TripElement): ElementDialogTab[] => [
    {
      value: 'details',
      label: 'Details',
      content: (
        <FlightDetailsTab
          key={el.id}
          tripId={tripId}
          element={el}
          status={elementStatus(el, bookings)}
          onChanged={reload}
          onDeleted={async () => {
            openElement(null);
            await reload();
          }}
          onEditingChange={setEditingDetails}
        />
      ),
    },
    {
      value: 'bookings',
      label: 'Bookings',
      count: selectedBookingCount,
      content: (
        <BookingCard
          tripId={tripId}
          elementId={el.id}
          elements={elements}
          participants={participants}
          bookings={bookings}
          onParticipantsChanged={handleParticipantsFromBooking}
          refreshKey={bookingsVersion}
          onBookingsChanged={reloadAll}
          onEditingChange={setEditingBookings}
          initialFormOpen={openRoomForm}
        />
      ),
    },
    {
      value: 'seats',
      label: 'Seats',
      content: <FlightSeatsTab tripId={tripId} element={el} travelers={participants} />,
    },
  ];

  const hotelTabs = (el: TripElement): ElementDialogTab[] => {
    const booking = stayBooking(el, bookings);
    return [
      {
        value: 'details',
        label: 'Details',
        content: (
          <LodgingDetailsTab
            key={el.id}
            tripId={tripId}
            element={el}
            booking={booking}
            destinations={destinations}
            participants={participants}
            onChanged={reloadAll}
            onDeleted={async () => {
              openElement(null);
              await reload();
            }}
            onDuplicated={async created => {
              await reload();
              openElement(created.id);
            }}
            onEditingChange={setEditingDetails}
            onDirtyChange={setDetailsDirty}
          />
        ),
      },
      {
        value: 'rooms',
        label: 'Rooms',
        count: el.rooms?.length ?? 0,
        content: (
          <LodgingRoomsTab
            key={el.id}
            tripId={tripId}
            stay={el}
            participants={participants}
            onParticipantsChanged={handleParticipantsFromBooking}
            onRoomsChanged={reload}
            onEditingChange={setEditingBookings}
            onDirtyChange={setRoomsDirty}
            initialFormOpen={openRoomForm}
          />
        ),
      },
      {
        value: 'payments',
        label: 'Payments',
        count: paymentCount,
        content: (
          <BookingPaymentsTab
            key={el.id}
            tripId={tripId}
            booking={booking}
            bookings={bookings}
            elements={elements}
            refreshKey={bookingsVersion}
            onChanged={reloadBookings}
            onCountChange={setPaymentCount}
            onEditingChange={setEditingPayments}
          />
        ),
      },
    ];
  };

  const carTabs = (el: TripElement): ElementDialogTab[] => {
    const booking = singleBooking(el, bookings);
    return [
      {
        value: 'details',
        label: 'Details',
        content: (
          <CarDetailsTab
            key={el.id}
            tripId={tripId}
            element={el}
            booking={booking}
            destinations={destinations}
            participants={participants}
            onParticipantsChanged={handleParticipantsFromBooking}
            onChanged={reloadAll}
            onDeleted={async () => {
              openElement(null);
              await reload();
            }}
            onDuplicated={async created => {
              await reload();
              openElement(created.id);
            }}
            onEditingChange={setEditingDetails}
            onDirtyChange={setDetailsDirty}
          />
        ),
      },
      {
        value: 'payments',
        label: 'Payments',
        count: paymentCount,
        content: (
          <BookingPaymentsTab
            key={el.id}
            tripId={tripId}
            booking={booking}
            bookings={bookings}
            elements={elements}
            refreshKey={bookingsVersion}
            onChanged={reloadBookings}
            onCountChange={setPaymentCount}
            onEditingChange={setEditingPayments}
            labels={CAR_LABELS}
            noun="car rental"
          />
        ),
      },
    ];
  };

  const activityTabs = (el: TripElement): ElementDialogTab[] => {
    const booking = singleBooking(el, bookings);
    return [
      {
        value: 'details',
        label: 'Details',
        content: (
          <ActivityDetailsTab
            key={el.id}
            tripId={tripId}
            element={el}
            booking={booking}
            participants={participants}
            onChanged={reloadAll}
            onDeleted={async () => {
              openElement(null);
              await reload();
            }}
            onEditingChange={setEditingDetails}
            onDirtyChange={setDetailsDirty}
          />
        ),
      },
      {
        value: 'payments',
        label: 'Payments',
        count: paymentCount,
        content: (
          <BookingPaymentsTab
            key={el.id}
            tripId={tripId}
            booking={booking}
            bookings={bookings}
            elements={elements}
            refreshKey={bookingsVersion}
            onChanged={reloadBookings}
            onCountChange={setPaymentCount}
            onEditingChange={setEditingPayments}
            noun="activity"
            labels={activityBookingLabels(el)}
            emptyText="Save the activity to start recording payments."
          />
        ),
      },
    ];
  };

  const tabsFor = (el: TripElement): ElementDialogTab[] => {
    if (el.elementType === 'hotel') return hotelTabs(el);
    if (el.elementType === 'car_rental') return carTabs(el);
    if (el.elementType === 'activity') return activityTabs(el);
    return flightTabs(el);
  };
  // Stays, car rentals and activities each own one booking and keep their tabs mounted while open.
  const singleBookingType = (el: TripElement) => ['hotel', 'car_rental', 'activity'].includes(el.elementType);

  return (
    <Container size="lg" py="md">
      <TripHeader
        trip={trip}
        onAddFlight={() => setAdding(true)}
        onAddLodging={() => setAddingLodging(true)}
        onAddCarRental={() => setAddingCar(true)}
        onAddActivity={() => setAddingActivity(true)}
        onAddExpense={tab === 'expenses' ? () => setExpenseAddRequest(n => n + 1) : undefined}
      />
      <TripTravelersStrip
        tripId={tripId}
        participants={participants}
        refreshKey={participantsVersion}
        onParticipantsChanged={setParticipants}
      />
      {reloadError && (
        <Alert color="red" mt="sm" withCloseButton onClose={() => setReloadError(null)}>{reloadError}</Alert>
      )}

      <Tabs value={tab} onChange={v => setTab((v as TripTab) ?? 'itinerary')} keepMounted={false} mt="md">
        <Tabs.List>
          <Tabs.Tab value="itinerary">Itinerary</Tabs.Tab>
          <Tabs.Tab value="expenses">{expenseTotal === null ? 'Expenses' : `Expenses ${formatMoney(expenseTotal)}`}</Tabs.Tab>
          <Tabs.Tab value="packing">Packing</Tabs.Tab>
          <Tabs.Tab value="notes">Trip Notes</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="itinerary">
          {rows.length === 0 && lodgingRows.length === 0 && carRows.length === 0 && activityRows.length === 0 ? (
            <Group mt="md" gap="xs">
              <Button variant="light" onClick={() => setAdding(true)}>Add a flight</Button>
              <Button variant="light" onClick={() => setAddingLodging(true)}>Add lodging</Button>
              <Button variant="light" onClick={() => setAddingCar(true)}>Add car rental</Button>
              <Button variant="light" onClick={() => setAddingActivity(true)}>Add an activity</Button>
            </Group>
          ) : (
            <>
              {rows.length > 0 && (
                <FlightsSection rows={rows} totalLabel={totals.label} paidLabel={totals.paidLabel} attention={attention} onOpen={id => openElement(id)} />
              )}
              {lodgingRows.length > 0 && (
                <LodgingSection rows={lodgingRows} totalLabel={lodgingTotal.label} paidLabel={lodgingTotal.paidLabel} attention={attention} onOpen={id => openElement(id)} />
              )}
              {carRows.length > 0 && (
                <CarRentalSection rows={carRows} totalLabel={carTotal.label} paidLabel={carTotal.paidLabel} attention={attention} onOpen={id => openElement(id)} />
              )}
              {activityRows.length > 0 && (
                <ActivitiesSection rows={activityRows} totalLabel={activityTotal.label} paidLabel={activityTotal.paidLabel} attention={attention} onOpen={id => openElement(id)} />
              )}
            </>
          )}

          {hiddenCount > 0 && (
            <Text size="sm" c="dimmed" mt="sm">
              {hiddenCount === 1
                ? '1 other element hidden until its section is built'
                : `${hiddenCount} other elements hidden until their sections are built`}
            </Text>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="expenses" pt="md">
          <ExpensesTab
            tripId={tripId}
            refreshKey={bookingsVersion}
            onOpenBooking={id => { setTab('itinerary'); openElement(id); }}
            onBookingsChanged={reloadBookings}
            onTotalChange={setExpenseTotal}
            addRequest={expenseAddRequest}
          />
        </Tabs.Panel>

        <Tabs.Panel value="packing" pt="md">
          <TripPackingSection trip={trip} onChanged={reload} />
        </Tabs.Panel>

        <Tabs.Panel value="notes" pt="md">
          <TripNotesTab tripId={tripId} trip={trip} elements={elements} onChanged={reload}
            onOpenElement={id => { setTab('itinerary'); openElement(id); }} />
        </Tabs.Panel>
      </Tabs>

      <AddLodgingDialog
        tripId={tripId}
        opened={addingLodging}
        destinations={destinations}
        onClose={() => setAddingLodging(false)}
        onCreated={async created => {
          setAddingLodging(false);
          await reload();
          openElement(created.id, true);
        }}
      />

      <AddCarRentalDialog
        tripId={tripId}
        opened={addingCar}
        destinations={destinations}
        participants={participants}
        onParticipantsChanged={handleParticipantsFromBooking}
        onClose={() => setAddingCar(false)}
        onCreated={async created => {
          setAddingCar(false);
          await reload();
          openElement(created.id);
        }}
      />

      <AddActivityDialog
        tripId={tripId}
        opened={addingActivity}
        participants={participants}
        onClose={() => setAddingActivity(false)}
        onCreated={async created => {
          setAddingActivity(false);
          await reload();
          openElement(created.id);
        }}
      />

      <AddElementDialog
        tripId={tripId}
        opened={adding}
        onClose={() => setAdding(false)}
        onCreated={async created => {
          setAdding(false);
          await reload();
          openElement(created.id, true);
        }}
      />

      {selected && (
        <ElementDialog
          key={selected.id}
          opened
          onClose={() => openElement(null)}
          title={<>{selected.elementType === 'car_rental' ? carTitle(selected) : selected.name}{selected.needsAttention && <AttentionIcon note={selected.notes} />}</>}
          swipeEnabled={!editingDetails && !editingBookings && !editingPayments}
          initialTab={openRoomForm ? (selected.elementType === 'hotel' ? 'rooms' : selected.elementType === 'flight' ? 'bookings' : undefined) : undefined}
          keepMounted={singleBookingType(selected)}
          dirty={singleBookingType(selected) && (detailsDirty || roomsDirty || editingPayments)}
          tabs={tabsFor(selected)}
        />
      )}
    </Container>
  );
}
