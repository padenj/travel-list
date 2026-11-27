/* @vitest-environment jsdom */
import { describe, it, expect, afterEach } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { JourneyPrice, TripElement, TripParticipant } from '../types/trip';
import { JourneyPriceGrid } from '../components/JourneyPriceGrid';
import { JourneyGridValue, gridFromBooking } from '../utils/journeyPrices';

const flight = (id: string, name: string): TripElement => ({
  id, tripId: 't', elementType: 'flight', name, sortPosition: 0, createdAt: '', updatedAt: '',
});
const flights = [flight('out', 'MCI → SAN'), flight('back', 'SAN → MCI')];
const people: TripParticipant[] = [
  { id: 'dad', tripId: 't', displayName: 'Dad', createdAt: '' },
  { id: 'mom', tripId: 't', displayName: 'Mom', createdAt: '' },
];

function Harness({ previous, extraTravelers }: { previous?: JourneyPrice[]; extraTravelers?: number }) {
  const [value, setValue] = useState<JourneyGridValue>(() => gridFromBooking(null, ['out', 'back'], ['dad', 'mom']));
  return <JourneyPriceGrid value={value} onChange={setValue} flights={flights} travelers={people} previous={previous} extraTravelers={extraTravelers} />;
}

describe('JourneyPriceGrid', () => {
  afterEach(() => cleanup());

  it('enters one price per journey and totals it for every traveler', () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '5.60' } });
    fireEvent.change(screen.getByLabelText('SAN → MCI cash'), { target: { value: '5.60' } });
    expect(screen.getByText('Total (2 travelers): 24,000 pts + $22.40')).toBeTruthy();
  });

  it('adjusts one traveler without changing the others', () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    expect(screen.queryByLabelText('Mom MCI → SAN points')).toBeNull();
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    const mom = screen.getByLabelText('Mom MCI → SAN points') as HTMLInputElement;
    expect(mom.value).toBe('12000');
    fireEvent.change(mom, { target: { value: '0' } });
    expect(screen.getByText('Total (2 travelers): 12,000 pts')).toBeTruthy();
  });

  it('shows what was paid per person before', () => {
    renderWithMantine(<Harness previous={[{ elementId: 'out', priceCash: 5.6, pricePoints: 15000, travelerPrices: [] }]} />);
    expect(screen.getByText('Was 15,000 pts + $5.60/person')).toBeTruthy();
  });

  it('counts travelers who are not created yet', () => {
    renderWithMantine(<Harness extraTravelers={1} />);
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '10' } });
    expect(screen.getByText('Total (3 travelers): $30.00')).toBeTruthy();
  });

  it('prompts to tick a flight when there are none', () => {
    renderWithMantine(<JourneyPriceGrid value={{ journeys: [], perTraveler: false }} onChange={() => {}} flights={flights} travelers={people} />);
    expect(screen.getByText('Tick a flight to enter its price')).toBeTruthy();
  });
});
