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

function Harness({ previous, extraTravelers, addonsPerPerson, extras, showPoints }: {
  previous?: JourneyPrice[]; extraTravelers?: number; addonsPerPerson?: number; extras?: React.ReactNode; showPoints?: boolean;
}) {
  const [value, setValue] = useState<JourneyGridValue>(() => gridFromBooking(null, ['out', 'back'], ['dad', 'mom']));
  return (
    <JourneyPriceGrid value={value} onChange={setValue} flights={flights} travelers={people} previous={previous}
      extraTravelers={extraTravelers} addonsPerPerson={addonsPerPerson} extras={extras} showPoints={showPoints} />
  );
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

  it('hides the points inputs when showPoints is false', () => {
    renderWithMantine(<Harness showPoints={false} />);
    expect(screen.queryByLabelText('MCI → SAN points')).toBeNull();
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '5.60' } });
    expect(screen.getByText('Total (2 travelers): $11.20')).toBeTruthy();
  });

  it('hides per-traveler points inputs too', () => {
    renderWithMantine(<Harness showPoints={false} />);
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    expect(screen.getByLabelText('Mom MCI → SAN cash')).toBeTruthy();
    expect(screen.queryByLabelText('Mom MCI → SAN points')).toBeNull();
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

  it('flags a previous price that varied by traveler', () => {
    const prev = (cash: number | null, points: number | null): JourneyPrice[] => [
      { elementId: 'out', priceCash: cash, pricePoints: points, travelerPrices: [{ participantId: 'mom', priceCash: 5.6, pricePoints: 0 }] },
    ];
    const { unmount } = renderWithMantine(<Harness previous={prev(5.6, 12000)} />);
    expect(screen.getByText('Was 12,000 pts + $5.60/person (varies)')).toBeTruthy();
    unmount();
    renderWithMantine(<Harness previous={prev(null, null)} />);
    expect(screen.getByText('Was: varies by traveler')).toBeTruthy();
  });

  it('hides traveler rows when unchecked and totals the default for every traveler', () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    fireEvent.change(screen.getByLabelText('Mom MCI → SAN points'), { target: { value: '0' } });
    expect(screen.getByText('Total (2 travelers): 12,000 pts')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    expect(screen.queryByLabelText('Mom MCI → SAN points')).toBeNull();
    expect(screen.getByText('Total (2 travelers): 24,000 pts')).toBeTruthy();
  });

  it('keeps overrides across an off and on round trip', () => {
    renderWithMantine(<Harness />);
    fireEvent.change(screen.getByLabelText('MCI → SAN points'), { target: { value: '12000' } });
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    fireEvent.change(screen.getByLabelText('Mom MCI → SAN points'), { target: { value: '0' } });
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    fireEvent.click(screen.getByLabelText('Adjust per traveler'));
    expect((screen.getByLabelText('Mom MCI → SAN points') as HTMLInputElement).value).toBe('0');
    expect(screen.getByText('Total (2 travelers): 12,000 pts')).toBeTruthy();
  });

  it('counts travelers who are not created yet', () => {
    renderWithMantine(<Harness extraTravelers={1} />);
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '10' } });
    expect(screen.getByText('Total (3 travelers): $30.00')).toBeTruthy();
  });

  it('includes per-person add-ons in the total and renders extras above it', () => {
    renderWithMantine(<Harness addonsPerPerson={68.44} extras={<p>Add-ons here</p>} />);
    fireEvent.change(screen.getByLabelText('MCI → SAN cash'), { target: { value: '724.99' } });
    expect(screen.getByText('Total (2 travelers): $1,586.86')).toBeTruthy();
    expect(screen.getByText('Add-ons here')).toBeTruthy();
  });

  it('prompts to tick a flight when there are none', () => {
    renderWithMantine(<JourneyPriceGrid value={{ journeys: [], perTraveler: false }} onChange={() => {}} flights={flights} travelers={people} />);
    expect(screen.getByText('Tick a flight to enter its price')).toBeTruthy();
  });
  it('uses rowLabel for rows that are not flights', () => {
    const value = gridFromBooking(null, ['__self__'], ['dad']);
    renderWithMantine(<JourneyPriceGrid value={value} onChange={() => {}} flights={[]} travelers={[people[0]]} rowLabel={() => 'Per person'} />);
    expect(screen.getByText('Per person')).toBeTruthy();
    expect(screen.getByLabelText('Per person cash')).toBeTruthy();
  });
});
