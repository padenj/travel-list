import { Booking } from '../types/trip';
import { JourneyGridValue } from './journeyPrices';
import { formatMoney } from './money';
import { hasPoints } from './pointsToggle';
import { PickerValue, loyaltyProgramPayload, pickerFromId } from './pickerValue';

/** A flight booking's references and advertised per-person price, as typed. */
export interface FlightBookingInfo {
  bookingSite: string;
  siteItineraryNumber: string;
  confirmationNumber: string;
  loyaltyProgram: PickerValue;
  advertisedCash: string;
  advertisedPoints: string;
}

const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const textOrNull = (v: string) => v.trim() || null;
const numOrNull = (v: string) => (v.trim() ? Number(v) : null);
const round2 = (n: number) => Math.round(n * 100) / 100;

export function flightInfoFrom(b?: Booking | null): FlightBookingInfo {
  return {
    bookingSite: b?.bookingSite ?? '',
    siteItineraryNumber: b?.siteItineraryNumber ?? '',
    confirmationNumber: b?.confirmationNumber ?? '',
    loyaltyProgram: pickerFromId(b?.loyaltyProgramId),
    advertisedCash: str(b?.advertisedPriceCash),
    advertisedPoints: str(b?.advertisedPricePoints),
  };
}

export function validateFlightInfo(info: FlightBookingInfo): string | null {
  const cash = Number(info.advertisedCash);
  if (info.advertisedCash.trim() && (!Number.isFinite(cash) || cash < 0)) return 'Amounts must be 0 or more';
  const points = Number(info.advertisedPoints);
  if (info.advertisedPoints.trim() && (!Number.isInteger(points) || points < 0)) return 'Points must be a whole number, 0 or more';
  return null;
}

export const flightInfoHasPoints = (info: FlightBookingInfo): boolean => hasPoints(info.advertisedPoints);

export function flightInfoWithoutPoints(info: FlightBookingInfo): FlightBookingInfo {
  return { ...info, advertisedPoints: '' };
}

// `references: false` (a new planned booking) sends no itinerary or confirmation number.
export function flightInfoPayload(info: FlightBookingInfo, { references = true }: { references?: boolean } = {}) {
  return {
    bookingSite: textOrNull(info.bookingSite),
    siteItineraryNumber: references ? textOrNull(info.siteItineraryNumber) : null,
    confirmationNumber: references ? textOrNull(info.confirmationNumber) : null,
    ...loyaltyProgramPayload(info.loyaltyProgram),
    advertisedPriceCash: numOrNull(info.advertisedCash),
    advertisedPricePoints: numOrNull(info.advertisedPoints),
  };
}

// "Fare $724.99/person vs advertised $725.00 (-$0.01)"; '' unless both are entered. Fare = Σ the flights' cash per person.
export function fareComparison(grid: JourneyGridValue, advertisedCash: string): string {
  const advertised = Number(advertisedCash);
  if (!advertisedCash.trim() || !Number.isFinite(advertised)) return '';
  const cash = grid.journeys.map(j => j.price.cash.trim()).filter(Boolean).map(Number);
  if (cash.length === 0 || cash.some(n => !Number.isFinite(n))) return '';
  const fare = round2(cash.reduce((sum, n) => sum + n, 0));
  const diff = round2(fare - advertised);
  const delta = diff === 0 ? 'same' : `${diff > 0 ? '+' : '-'}${formatMoney(Math.abs(diff))}`;
  return `Fare ${formatMoney(fare)}/person vs advertised ${formatMoney(advertised)} (${delta})`;
}

// "7212345 / PRABC1": the booking site's itinerary # then the airline's confirmation #.
export function bookingReference(b: Pick<Booking, 'siteItineraryNumber' | 'confirmationNumber'>): string {
  return [b.siteItineraryNumber, b.confirmationNumber].filter(Boolean).join(' / ');
}
