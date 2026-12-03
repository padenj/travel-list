import { AIRPORT_CODES_BY_TIME_ZONE } from './airportTimezoneData';

let zoneByAirport: Map<string, string> | null = null;

function zoneIndex(): Map<string, string> {
  if (!zoneByAirport) {
    zoneByAirport = new Map();
    for (const [zone, codes] of Object.entries(AIRPORT_CODES_BY_TIME_ZONE)) {
      for (let i = 0; i + 3 <= codes.length; i += 3) zoneByAirport.set(codes.slice(i, i + 3), zone);
    }
  }
  return zoneByAirport;
}

/** IANA time zone for an IATA airport code, or null when the airport is unknown. */
export function airportTimeZone(code?: string | null): string | null {
  const clean = (code ?? '').trim().toUpperCase();
  return clean ? zoneIndex().get(clean) ?? null : null;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(zone, f);
  }
  return f;
}

// Milliseconds the zone is ahead of UTC at the given instant.
function zoneOffsetMs(utcMs: number, zone: string): number {
  const parts: Record<string, number> = {};
  for (const p of formatterFor(zone).formatToParts(new Date(utcMs))) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Converts an airport-local "YYYY-MM-DDTHH:mm" wall-clock value to a UTC epoch (ms). */
export function localToUtcMs(local: string, zone: string): number | null {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  try {
    // Two passes settle the offset around DST transitions.
    const guess = wall - zoneOffsetMs(wall, zone);
    return wall - zoneOffsetMs(guess, zone);
  } catch {
    return null;
  }
}

/** Real elapsed minutes between two airport-local wall-clock times, or null when either zone is unknown. */
export function minutesBetweenAirports(
  departureAirport: string | null | undefined, departureLocal: string,
  arrivalAirport: string | null | undefined, arrivalLocal: string,
): number | null {
  const fromZone = airportTimeZone(departureAirport);
  const toZone = airportTimeZone(arrivalAirport);
  if (!fromZone || !toZone) return null;
  const from = localToUtcMs(departureLocal, fromZone);
  const to = localToUtcMs(arrivalLocal, toZone);
  return from === null || to === null ? null : Math.round((to - from) / 60000);
}
