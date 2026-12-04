import { BOOKING_SITES } from './lodging';

// Wording that differs between a stay's booking and a car rental's booking.
export interface BookingLabels {
  /** Booking section field: "Hotel confirmation #". */
  confirmation: string;
  /** Prefix on the details booking line: "Hotel H-1". */
  confirmationShort: string;
  /** Quote rate fields: "Nightly (cash)". */
  rateUnit: string;
  /** Rate suffix: "$95/nt". */
  rateSuffix: string;
  rateHelp: string;
  rateNotesPlaceholder: string;
  /** When the rest is paid: "Due at check-in", "Remaining $X at check-in". */
  later: string;
  laterNotePlaceholder: string;
  sites: string[];
}

export const CAR_BOOKING_SITES = [
  'Expedia', 'Direct', 'Costco Travel', 'Priceline', 'Kayak', 'AutoSlash', 'Chase Travel', 'Amex Travel', 'Capital One Travel',
];

export const FLIGHT_BOOKING_SITES = [
  'Expedia', 'Direct', 'Google Flights', 'Priceline', 'Kayak', 'Chase Travel', 'Amex Travel', 'Capital One Travel',
];

export const STAY_LABELS: BookingLabels = {
  confirmation: 'Hotel confirmation #',
  confirmationShort: 'Hotel',
  rateUnit: 'Nightly',
  rateSuffix: '/nt',
  rateHelp: 'Nightly is optional; shown as total ÷ nights when blank.',
  rateNotesPlaceholder: 'e.g. Breakfast buffet +$18/nt · Fully refundable · Pay now',
  later: 'check-in',
  laterNotePlaceholder: 'e.g. Resort fee $10/nt or PHP 52,275.00',
  sites: BOOKING_SITES,
};

export const CAR_LABELS: BookingLabels = {
  confirmation: 'Rental confirmation #',
  confirmationShort: 'Rental',
  rateUnit: 'Daily',
  rateSuffix: '/day',
  rateHelp: 'Daily is optional; shown as total ÷ days when blank.',
  rateNotesPlaceholder: 'e.g. Unlimited miles · Pay at counter · Free cancellation',
  later: 'pickup',
  laterNotePlaceholder: 'e.g. Taxes and fees at the counter',
  sites: CAR_BOOKING_SITES,
};

export function capitalize(text: string): string {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}
