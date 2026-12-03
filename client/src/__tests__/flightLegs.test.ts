import { describe, it, expect } from 'vitest';
import { FlightLeg } from '../types/trip';
import {
  ArrivalDayOffset, FlightLegDraft, addDays, applyLookup, autoArrivalOffset, draftFlightMinutes, draftLayover, draftToPayload, emptyLegDraft,
  formatClock, formatFlightCode, formatLegLine, legFlightMinutes, legToDraft, legToPayload, parseFlightCode, validateDraft,
} from '../utils/flightLegs';
import { airportTimeZone, localToUtcMs } from '../utils/airportTime';

const leg = (over: Partial<FlightLeg> = {}): FlightLeg => ({
  id: 'l1', elementId: 'e1', legOrder: 1,
  departureAirport: 'DEN', departureDatetime: '2026-08-29T08:00',
  arrivalAirport: 'DAL', arrivalDatetime: '2026-08-29T10:00',
  airline: 'WN', flightNumber: '1234', createdAt: '', updatedAt: '',
  ...over,
});

const draft = (over: Partial<FlightLegDraft> = {}): FlightLegDraft => ({
  flightCode: 'WN1234', date: '2026-08-29', departureTime: '08:00', arrivalTime: '10:00', arrivalDayOffset: 0,
  departureAirport: 'DEN', arrivalAirport: 'DAL', checkPriceUrl: '',
  ...over,
});

// PR102: 15:15 in Manila (UTC+8) lands 12:10 the same calendar day in Los Angeles (UTC-8).
const mnlLax = (over: Partial<FlightLegDraft> = {}) => draft({
  flightCode: 'PR102', date: '2026-12-21', departureAirport: 'MNL', departureTime: '15:15', arrivalAirport: 'LAX', arrivalTime: '12:10', ...over,
});

// Just after midnight in Tokyo (UTC+9) lands the previous calendar day in Honolulu (UTC-10).
const hndHnl = (over: Partial<FlightLegDraft> = {}) => draft({
  flightCode: 'HA864', date: '2026-12-22', departureAirport: 'HND', departureTime: '00:05', arrivalAirport: 'HNL', arrivalTime: '12:05', arrivalDayOffset: -1, ...over,
});

describe('parseFlightCode', () => {
  it.each([
    ['WN1234', { airline: 'WN', flightNumber: '1234' }],
    ['wn 1234', { airline: 'WN', flightNumber: '1234' }],
    ['WN-1234', { airline: 'WN', flightNumber: '1234' }],
    ['B61234', { airline: 'B6', flightNumber: '1234' }],
    ['9K123', { airline: '9K', flightNumber: '123' }],
    ['SWA1234', { airline: 'SWA', flightNumber: '1234' }],
    ['1234', { flightNumber: '1234' }],
    ['DELTA', { flightNumber: 'DELTA' }],
    ['', {}],
  ])('parses %s', (input, expected) => {
    expect(parseFlightCode(input)).toEqual(expected);
  });

  it('formats airline + number back into one code', () => {
    expect(formatFlightCode('WN', '1234')).toBe('WN1234');
    expect(formatFlightCode(undefined, '1234')).toBe('1234');
    expect(formatFlightCode()).toBe('');
  });

  it('does not double the airline prefix for legacy flight numbers that already include it', () => {
    expect(formatFlightCode('WN', 'WN123')).toBe('WN123');
    expect(formatFlightCode('wn', 'WN123')).toBe('WN123');
    expect(formatFlightCode('WN', '1234')).toBe('WN1234');
  });
});

describe('dates and offsets', () => {
  it('adds days across month ends', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDays('2026-08-29', 0)).toBe('2026-08-29');
  });

  it('auto-sets +1 when arrival is earlier than departure and back to same day otherwise (unknown time zones)', () => {
    const unknown = (departureTime: string, arrivalTime: string, arrivalDayOffset: ArrivalDayOffset) =>
      autoArrivalOffset(draft({ departureAirport: 'ZZZ', departureTime, arrivalTime, arrivalDayOffset }));
    expect(unknown('23:00', '01:30', 0)).toBe(1);
    expect(unknown('08:00', '10:00', 1)).toBe(0);
    expect(unknown('08:00', '', 1)).toBe(1);
    expect(unknown('23:00', '01:30', 2)).toBe(2);
    expect(unknown('23:00', '01:30', -1)).toBe(-1);
  });

  it('defaults a new leg from the previous one', () => {
    expect(emptyLegDraft()).toEqual(draft({ flightCode: '', date: '', departureTime: '', arrivalTime: '', departureAirport: '', arrivalAirport: '' }));
    const next = emptyLegDraft(draft({ date: '2026-08-31', arrivalAirport: 'DAL', arrivalDayOffset: 1 }));
    expect(next).toMatchObject({ date: '2026-09-01', departureAirport: 'DAL', arrivalAirport: '', flightCode: '' });
  });
});

describe('leg <-> draft <-> payload', () => {
  it('splits a stored leg into a draft', () => {
    expect(legToDraft(leg())).toEqual(draft({ id: 'l1' }));
  });

  it('computes the arrival-day offset and hides TBD airports', () => {
    const d = legToDraft(leg({ departureAirport: 'TBD', departureDatetime: '2026-08-31T23:00', arrivalDatetime: '2026-09-01T01:30' }));
    expect(d).toMatchObject({ date: '2026-08-31', departureTime: '23:00', arrivalTime: '01:30', arrivalDayOffset: 1, departureAirport: '' });
  });

  it('round-trips an arrival on the previous calendar day', () => {
    const stored = leg({ departureAirport: 'HND', departureDatetime: '2026-12-22T00:05', arrivalAirport: 'HNL', arrivalDatetime: '2026-12-21T12:05' });
    const d = legToDraft(stored);
    expect(d.arrivalDayOffset).toBe(-1);
    expect(draftToPayload(d)).toMatchObject({ departureDatetime: '2026-12-22T00:05', arrivalDatetime: '2026-12-21T12:05' });
    expect(formatLegLine(stored)).toBe('WN1234 · HND 12:05a → HNL 12:05p -1');
  });

  it('recombines a draft into a payload, splitting the flight code', () => {
    expect(draftToPayload(draft({ id: 'l1', date: '2026-08-31', departureTime: '23:00', arrivalTime: '01:30', arrivalDayOffset: 1, departureAirport: 'den', checkPriceUrl: ' https://x ' }))).toEqual({
      id: 'l1',
      departureAirport: 'DEN',
      departureDatetime: '2026-08-31T23:00',
      arrivalAirport: 'DAL',
      arrivalDatetime: '2026-09-01T01:30',
      airline: 'WN',
      flightNumber: '1234',
      checkPriceUrl: 'https://x',
    });
  });

  it('round-trips leg -> draft -> payload', () => {
    const stored = leg({ departureDatetime: '2026-08-31T23:00', arrivalDatetime: '2026-09-01T01:30' });
    expect(draftToPayload(legToDraft(stored))).toMatchObject({
      id: 'l1', departureDatetime: '2026-08-31T23:00', arrivalDatetime: '2026-09-01T01:30', airline: 'WN', flightNumber: '1234',
    });
  });

  it('blanks out the times for placeholder legs with matching departure/arrival datetimes', () => {
    const d = legToDraft(leg({
      departureAirport: 'TBD', arrivalAirport: 'TBD',
      departureDatetime: '2026-09-05T00:00:00Z', arrivalDatetime: '2026-09-05T00:00:00Z',
    }));
    expect(d).toMatchObject({ date: '2026-09-05', departureTime: '', arrivalTime: '', arrivalDayOffset: 0 });
    expect(validateDraft({ ...d, departureAirport: 'DEN', arrivalAirport: 'MCO' })).toBe('Enter the departure and arrival times');
  });

  it('round-trips a legacy leg whose flight number already includes the airline prefix', () => {
    const stored = leg({ airline: 'WN', flightNumber: 'WN123' });
    expect(draftToPayload(legToDraft(stored))).toMatchObject({ airline: 'WN', flightNumber: '123' });
  });

  it('passes untouched legs through unchanged, including TBD placeholders', () => {
    expect(legToPayload(leg({ departureAirport: 'TBD', departureDatetime: '2026-09-05T00:00:00Z', airline: undefined, flightNumber: '721' }))).toEqual({
      id: 'l1',
      departureAirport: 'TBD',
      departureDatetime: '2026-09-05T00:00:00Z',
      arrivalAirport: 'DAL',
      arrivalDatetime: '2026-08-29T10:00',
      airline: undefined,
      flightNumber: '721',
      checkPriceUrl: undefined,
    });
  });
});

describe('validateDraft', () => {
  it('accepts a complete draft', () => {
    expect(validateDraft(draft())).toBeNull();
  });

  it('reports the first missing piece', () => {
    expect(validateDraft(draft({ date: '' }))).toBe('Enter the flight date');
    expect(validateDraft(draft({ arrivalAirport: ' ' }))).toBe('Enter both airport codes');
    expect(validateDraft(draft({ departureTime: '' }))).toBe('Enter the departure and arrival times');
  });

  it('rejects an arrival before departure once both time zones are applied', () => {
    expect(validateDraft(draft({ departureTime: '23:00', arrivalTime: '01:30' }))).toBe('Arrival is before departure — check the arrival day');
    expect(validateDraft(draft({ departureTime: '23:00', arrivalTime: '01:30', arrivalDayOffset: 1 }))).toBeNull();
    // DEN 08:00 MDT is 14:00Z; DAL 08:30 CDT is 13:30Z.
    expect(validateDraft(draft({ departureTime: '08:00', arrivalTime: '08:30' }))).toBe('Arrival is before departure — check the arrival day');
  });

  it('accepts a same-day arrival that is earlier on the clock when crossing the date line', () => {
    expect(validateDraft(mnlLax())).toBeNull();
  });

  it('accepts an arrival on the previous calendar day', () => {
    expect(validateDraft(hndHnl())).toBeNull();
  });

  it('rejects an arrival day that makes the flight longer than a day', () => {
    expect(validateDraft(mnlLax({ arrivalDayOffset: 1 }))).toBe('Flight time would be 36h 55m — check the arrival day');
  });

  it('falls back to the clock times when an airport time zone is unknown', () => {
    expect(validateDraft(draft({ departureAirport: 'ZZZ', departureTime: '23:00', arrivalTime: '01:30' }))).toBeNull();
    expect(validateDraft(draft({ departureAirport: 'ZZZ', departureTime: '08:00', arrivalTime: '08:30' }))).toBeNull();
  });
});

describe('time zones', () => {
  it('maps IATA codes to IANA time zones', () => {
    expect(airportTimeZone('MNL')).toBe('Asia/Manila');
    expect(airportTimeZone(' lax ')).toBe('America/Los_Angeles');
    expect(airportTimeZone('ZZZ')).toBeNull();
    expect(airportTimeZone('')).toBeNull();
  });

  it('converts airport-local wall-clock times to UTC, honoring DST', () => {
    expect(localToUtcMs('2026-12-21T15:15', 'Asia/Manila')).toBe(Date.parse('2026-12-21T07:15:00Z'));
    expect(localToUtcMs('2026-12-21T12:10', 'America/Los_Angeles')).toBe(Date.parse('2026-12-21T20:10:00Z'));
    expect(localToUtcMs('2026-07-01T12:00', 'America/Los_Angeles')).toBe(Date.parse('2026-07-01T19:00:00Z'));
    expect(localToUtcMs('nope', 'America/Los_Angeles')).toBeNull();
  });

  it('computes the real flight time across time zones and the date line', () => {
    expect(draftFlightMinutes(mnlLax())).toBe(12 * 60 + 55);
    expect(draftFlightMinutes(hndHnl())).toBe(7 * 60);
    expect(draftFlightMinutes(draft())).toBe(60);
    expect(draftFlightMinutes(draft({ departureAirport: 'ZZZ' }))).toBeNull();
    expect(draftFlightMinutes(draft({ arrivalTime: '' }))).toBeNull();
    expect(legFlightMinutes(leg({
      departureAirport: 'MNL', departureDatetime: '2026-12-21T15:15', arrivalAirport: 'LAX', arrivalDatetime: '2026-12-21T12:10',
    }))).toBe(12 * 60 + 55);
  });

  it('picks the arrival day from the time zones when both airports are known', () => {
    expect(autoArrivalOffset(mnlLax({ arrivalDayOffset: 1 }))).toBe(0);
    expect(autoArrivalOffset(hndHnl({ arrivalDayOffset: 0 }))).toBe(-1);
    expect(autoArrivalOffset(draft({ departureAirport: 'DEN', arrivalAirport: 'MCO', departureTime: '23:00', arrivalTime: '04:30' }))).toBe(1);
    expect(autoArrivalOffset(draft({ departureAirport: 'DEN', arrivalAirport: 'MCO', departureTime: '23:00', arrivalTime: '04:30', arrivalDayOffset: 2 }))).toBe(1);
  });
});

describe('applyLookup', () => {
  it('fills airports, date, times and offset from FlightStats details', () => {
    const result = applyLookup(draft({ flightCode: 'wn1234', departureAirport: '', arrivalAirport: '', departureTime: '', arrivalTime: '' }), {
      airlineCode: 'WN', flightNumber: '1234', flightDate: '2026-08-31',
      departureAirport: 'DEN', arrivalAirport: 'MCO',
      departureDatetime: '2026-08-31T22:10:00.000', arrivalDatetime: '2026-09-01T03:05:00.000',
      sourceUrl: 'https://flightstats',
    });
    expect(result).toMatchObject({
      flightCode: 'WN1234', date: '2026-08-31', departureTime: '22:10', arrivalTime: '03:05', arrivalDayOffset: 1,
      departureAirport: 'DEN', arrivalAirport: 'MCO',
    });
  });

  it('keeps existing values when the lookup has none', () => {
    const before = draft();
    expect(applyLookup(before, { airlineCode: 'WN', flightNumber: '1234', flightDate: '2026-08-29', sourceUrl: '' })).toEqual(before);
  });
});

describe('display helpers', () => {
  it('formats clock times compactly', () => {
    expect(formatClock('2026-08-29T08:00')).toBe('8:00a');
    expect(formatClock('2026-08-29T12:05')).toBe('12:05p');
    expect(formatClock('00:30')).toBe('12:30a');
    expect(formatClock('')).toBe('');
  });

  it('formats a leg line with a next-day suffix', () => {
    expect(formatLegLine(leg())).toBe('WN1234 · DEN 8:00a → DAL 10:00a');
    expect(formatLegLine(leg({ airline: undefined, flightNumber: undefined, departureDatetime: '2026-08-31T23:00', arrivalDatetime: '2026-09-01T01:30' })))
      .toBe('DEN 11:00p → DAL 1:30a +1');
  });

  it('computes the layover between two drafts', () => {
    expect(draftLayover(draft(), draft({ departureTime: '12:15' }))).toBe(135);
    expect(draftLayover(draft(), draft({ departureTime: '' }))).toBeNull();
  });
});
