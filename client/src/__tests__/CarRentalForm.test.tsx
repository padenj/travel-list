/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { CarRentalForm } from '../components/CarRentalForm';
import { tripApi } from '../api/tripApi';
import { CarDraft, emptyCarDraft } from '../utils/carDraft';
import { TripDestination, TripParticipant } from '../types/trip';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

vi.mock('../api/tripApi', () => ({ tripApi: { createParticipant: vi.fn() } }));

const person = (id: string, displayName: string): TripParticipant => ({ id, tripId: 't1', displayName, createdAt: '' });
const travelers = [person('p1', 'Mom'), person('p2', 'Dad')];
const orlando: TripDestination = { id: 'd1', tripId: 't1', name: 'Orlando', color: null, position: 0, packingListId: 'l1', memberIds: [] };

let latest: CarDraft;
function Harness({ planned, showActualCar, destinations = [] }: { planned?: boolean; showActualCar?: boolean; destinations?: TripDestination[] }) {
  const [draft, setDraft] = useState<CarDraft>(emptyCarDraft);
  const [people, setPeople] = useState(travelers);
  latest = draft;
  return (
    <CarRentalForm
      tripId="t1" draft={draft} onChange={setDraft} destinations={destinations} participants={people} onParticipantsChanged={setPeople}
      planned={planned} showActualCar={showActualCar}
    />
  );
}

const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;

describe('CarRentalForm', { timeout: 30000 }, () => {
  beforeEach(() => vi.mocked(tripApi.createParticipant).mockReset());
  afterEach(() => cleanup());

  it('picks a class, drivers and a primary driver', async () => {
    renderWithMantine(<Harness />);
    await userEvent.click(radio("Agent's choice"));
    expect(latest.carClass).toBe('mystery');

    expect(screen.queryByRole('radio', { name: 'Primary driver: Mom' })).toBeNull();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mom' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dad' }));
    expect(radio('Primary driver: Mom').checked).toBe(true);
    expect(radio('Primary driver: Dad').checked).toBe(false);
    await userEvent.click(radio('Primary driver: Dad'));
    expect(latest.drivers).toEqual([{ participantId: 'p1', isPrimary: false }, { participantId: 'p2', isPrimary: true }]);
  });

  it('adds a new traveler as a driver, reusing a matching name', async () => {
    vi.mocked(tripApi.createParticipant).mockResolvedValue(person('p3', 'Grandma'));
    renderWithMantine(<Harness />);
    await userEvent.type(screen.getByLabelText('+ New traveler'), 'Grandma');
    await userEvent.click(screen.getByRole('button', { name: 'Add driver' }));
    await waitFor(() => expect(tripApi.createParticipant).toHaveBeenCalledWith('t1', { displayName: 'Grandma' }));
    expect((await screen.findByRole('checkbox', { name: 'Grandma' }) as HTMLInputElement).checked).toBe(true);
    expect(latest.drivers).toEqual([{ participantId: 'p3', isPrimary: true }]);
    expect((screen.getByLabelText('+ New traveler') as HTMLInputElement).value).toBe('');

    await userEvent.type(screen.getByLabelText('+ New traveler'), ' mom ');
    await userEvent.click(screen.getByRole('button', { name: 'Add driver' }));
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Mom' }) as HTMLInputElement).checked).toBe(true));
    expect(tripApi.createParticipant).toHaveBeenCalledTimes(1);
  });

  it('ignores a second Enter while a traveler is being added, and keeps edits made meanwhile', async () => {
    let resolve: (p: TripParticipant) => void = () => {};
    vi.mocked(tripApi.createParticipant).mockReturnValue(new Promise<TripParticipant>(r => { resolve = r; }));
    renderWithMantine(<Harness />);
    await userEvent.type(screen.getByLabelText('+ New traveler'), 'Grandma');
    await userEvent.keyboard('{Enter}{Enter}');
    expect(tripApi.createParticipant).toHaveBeenCalledTimes(1);

    await userEvent.type(screen.getByLabelText('Notes'), 'Child seat');
    resolve(person('p3', 'Grandma'));
    expect((await screen.findByRole('checkbox', { name: 'Grandma' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Mom' })).toBeTruthy();
    expect(latest.notes).toBe('Child seat');
    expect(latest.drivers).toEqual([{ participantId: 'p3', isPrimary: true }]);
    expect(tripApi.createParticipant).toHaveBeenCalledTimes(1);
  });

  it('shows an error when adding a traveler fails and stays usable', async () => {
    vi.mocked(tripApi.createParticipant).mockRejectedValueOnce(new Error('Server down'));
    renderWithMantine(<Harness />);
    await userEvent.type(screen.getByLabelText('+ New traveler'), 'Grandma');
    await userEvent.click(screen.getByRole('button', { name: 'Add driver' }));
    expect(await screen.findByText('Server down')).toBeTruthy();
    expect((screen.getByLabelText('+ New traveler') as HTMLInputElement).value).toBe('Grandma');
    expect(latest.drivers).toEqual([]);

    vi.mocked(tripApi.createParticipant).mockResolvedValueOnce(person('p3', 'Grandma'));
    await userEvent.keyboard('{Enter}');
    expect((await screen.findByRole('checkbox', { name: 'Grandma' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByText('Server down')).toBeNull();
    expect(tripApi.createParticipant).toHaveBeenCalledTimes(2);
  });

  it('shows the airport code for airport locations only', async () => {
    renderWithMantine(<Harness />);
    expect(screen.queryByLabelText('Pickup airport')).toBeNull();
    await userEvent.click(radio('On airport'));
    await userEvent.type(screen.getByLabelText('Pickup airport'), 'mco');
    expect(latest).toMatchObject({ pickupLocationType: 'on_airport', pickupAirportCode: 'MCO' });
    await userEvent.click(radio('Shuttle'));
    expect(screen.getByLabelText('Pickup airport')).toBeTruthy();
    await userEvent.click(radio('Not airport'));
    expect(screen.queryByLabelText('Pickup airport')).toBeNull();
  });

  it('defaults the return date and shows return fields for a one-way rental', async () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('Pickup date'), { target: { value: '2027-03-01' } });
    expect((screen.getByLabelText('Return date') as HTMLInputElement).value).toBe('2027-03-02');
    expect(screen.queryByLabelText('Return address')).toBeNull();
    const same = screen.getByRole('checkbox', { name: 'Return to the same location' }) as HTMLInputElement;
    expect(same.checked).toBe(true);
    await userEvent.click(same);
    expect(screen.getByLabelText('Return address')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Return location' })).toBeTruthy();
    expect(latest.returnSameAsPickup).toBe(false);
  });

  it('uses the car booking wording, and hides booking and cancellation when planned', () => {
    renderWithMantine(<Harness />);
    expect(screen.getByLabelText('Rental confirmation #')).toBeTruthy();
    expect(screen.getByLabelText('Daily (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Due at pickup (cash)')).toBeTruthy();
    expect(screen.getByLabelText('Cancel by date')).toBeTruthy();
    expect(screen.queryByLabelText('Actual make and model')).toBeNull();
    cleanup();
    renderWithMantine(<Harness planned />);
    expect(screen.queryByLabelText('Rental confirmation #')).toBeNull();
    expect(screen.queryByLabelText('Cancel by date')).toBeNull();
    expect(screen.queryByText("What you'll pay")).toBeNull();
    expect(screen.getByLabelText('Total (cash)')).toBeTruthy();
  });

  it('shows the actual car and the destination when asked', () => {
    renderWithMantine(<Harness showActualCar destinations={[orlando]} />);
    expect(screen.getByLabelText('Actual make and model')).toBeTruthy();
    expect(screen.getByLabelText('Color')).toBeTruthy();
    expect(screen.getByLabelText('Plate')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Destination' })).toBeTruthy();
    cleanup();
    renderWithMantine(<Harness />);
    expect(screen.queryByRole('textbox', { name: 'Destination' })).toBeNull();
  });
});
