/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { AdvertisedPriceFields, BookingAddonsEditor, FlightBookingSection } from '../components/FlightBookingFields';
import { AddonDraft } from '../utils/bookingAddons';
import { FlightBookingInfo, flightInfoFrom } from '../utils/flightBookingInfo';

let info: FlightBookingInfo;
let addons: AddonDraft[];

function InfoHarness({ planned = false, showPoints }: { planned?: boolean; showPoints?: boolean }) {
  const [value, setValue] = useState(flightInfoFrom(undefined));
  info = value;
  return (
    <>
      <FlightBookingSection value={value} onChange={setValue} planned={planned} />
      <AdvertisedPriceFields value={value} onChange={setValue} comparison="Fare $724.99/person vs advertised $725.00 (-$0.01)" showPoints={showPoints} />
    </>
  );
}

function AddonsHarness() {
  const [value, setValue] = useState<AddonDraft[]>([]);
  addons = value;
  return <BookingAddonsEditor value={value} onChange={setValue} />;
}

describe('FlightBookingFields', () => {
  afterEach(() => cleanup());

  it('edits the booking site, references and advertised price', () => {
    renderWithMantine(<InfoHarness />);
    fireEvent.change(screen.getByLabelText('Booking site'), { target: { value: 'Expedia' } });
    fireEvent.change(screen.getByLabelText('Site itinerary #'), { target: { value: '7212345' } });
    fireEvent.change(screen.getByLabelText('Airline confirmation #'), { target: { value: 'PRABC1' } });
    fireEvent.change(screen.getByLabelText('Advertised per person (cash)'), { target: { value: '725' } });
    expect(info).toMatchObject({ bookingSite: 'Expedia', siteItineraryNumber: '7212345', confirmationNumber: 'PRABC1', advertisedCash: '725' });
    expect(screen.getByText('Fare $724.99/person vs advertised $725.00 (-$0.01)')).toBeTruthy();
  });

  it('hides the advertised points when showPoints is false', () => {
    renderWithMantine(<InfoHarness showPoints={false} />);
    expect(screen.getByLabelText('Advertised per person (cash)')).toBeTruthy();
    expect(screen.queryByLabelText('Advertised per person (points)')).toBeNull();
  });

  it('hides the itinerary and confirmation numbers for a planned booking', () => {
    renderWithMantine(<InfoHarness planned />);
    expect(screen.queryByLabelText('Site itinerary #')).toBeNull();
    expect(screen.queryByLabelText('Airline confirmation #')).toBeNull();
    expect(screen.getByLabelText('Booking site')).toBeTruthy();
  });

  it('adds, edits and removes add-ons', () => {
    renderWithMantine(<AddonsHarness />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add-on' }));
    fireEvent.change(screen.getByLabelText('Add-on 1 name'), { target: { value: 'Trip Protection Plus' } });
    fireEvent.change(screen.getByLabelText('Add-on 1 cash'), { target: { value: '68.44' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Add-on' }));
    expect(addons).toEqual([{ label: 'Trip Protection Plus', cash: '68.44' }, { label: '', cash: '' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove add-on 2' }));
    expect(addons).toEqual([{ label: 'Trip Protection Plus', cash: '68.44' }]);
  });
});
