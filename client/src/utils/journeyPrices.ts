import { Booking, JourneyPrice, JourneyPricePayload, TripElement } from '../types/trip';
import { formatPrice } from './flightRows';
import { hasPoints } from './pointsToggle';

export interface PriceDraft { cash: string; points: string }

export interface JourneyRow {
  elementId: string;
  price: PriceDraft;
  /** Per-traveler values; only used when `perTraveler` is on. */
  travelers: Record<string, PriceDraft>;
}

export interface JourneyGridValue {
  journeys: JourneyRow[];
  perTraveler: boolean;
}

const EMPTY: PriceDraft = { cash: '', points: '' };
const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const round2 = (n: number) => Math.round(n * 100) / 100;
const same = (a: PriceDraft, b: PriceDraft) => a.cash === b.cash && a.points === b.points;

function parse(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function gridFromBooking(booking: Booking | null | undefined, elementIds: string[], travelerIds: string[]): JourneyGridValue {
  const prices = booking?.journeyPrices ?? [];
  const journeys = elementIds.map(elementId => {
    const p = prices.find(j => j.elementId === elementId);
    const price = p ? { cash: str(p.priceCash), points: str(p.pricePoints) } : { ...EMPTY };
    const travelers: Record<string, PriceDraft> = {};
    for (const t of travelerIds) {
      const o = p?.travelerPrices.find(x => x.participantId === t);
      travelers[t] = o ? { cash: str(o.priceCash), points: str(o.pricePoints) } : { ...price };
    }
    return { elementId, price, travelers };
  });
  return { journeys, perTraveler: prices.some(j => j.travelerPrices.length > 0) };
}

// Re-shapes the grid after flights/travelers are ticked or unticked; keeps what was typed.
export function syncGrid(value: JourneyGridValue, elementIds: string[], travelerIds: string[]): JourneyGridValue {
  const journeys = elementIds.map(elementId => {
    const row = value.journeys.find(j => j.elementId === elementId) ?? { elementId, price: { ...EMPTY }, travelers: {} };
    const travelers: Record<string, PriceDraft> = {};
    for (const t of travelerIds) travelers[t] = row.travelers[t] ?? { ...row.price };
    return { ...row, travelers };
  });
  return { ...value, journeys };
}

// Folds an edit made on a synced (narrowed) copy back into the full grid, so values typed for
// currently unticked flights/travelers aren't lost.
export function mergeGrid(full: JourneyGridValue, edited: JourneyGridValue): JourneyGridValue {
  const editedIds = new Set(edited.journeys.map(j => j.elementId));
  const journeys = edited.journeys.map(row => {
    const old = full.journeys.find(j => j.elementId === row.elementId);
    return old ? { ...row, travelers: { ...old.travelers, ...row.travelers } } : row;
  });
  return { ...edited, journeys: [...journeys, ...full.journeys.filter(j => !editedIds.has(j.elementId))] };
}

// Sets a journey's default; travelers that still matched the old default follow it.
export function setJourneyDefault(value: JourneyGridValue, elementId: string, price: PriceDraft): JourneyGridValue {
  return {
    ...value,
    journeys: value.journeys.map(j => {
      if (j.elementId !== elementId) return j;
      const travelers: Record<string, PriceDraft> = {};
      for (const [t, p] of Object.entries(j.travelers)) travelers[t] = same(p, j.price) ? { ...price } : p;
      return { ...j, price, travelers };
    }),
  };
}

export function setTravelerPrice(value: JourneyGridValue, elementId: string, travelerId: string, price: PriceDraft): JourneyGridValue {
  return {
    ...value,
    journeys: value.journeys.map(j => (j.elementId === elementId ? { ...j, travelers: { ...j.travelers, [travelerId]: price } } : j)),
  };
}

function effective(value: JourneyGridValue, row: JourneyRow, travelerId: string): PriceDraft {
  return value.perTraveler && row.travelers[travelerId] ? row.travelers[travelerId] : row.price;
}

export function validateGrid(value: JourneyGridValue): string | null {
  const drafts = value.journeys.flatMap(j => [j.price, ...(value.perTraveler ? Object.values(j.travelers) : [])]);
  for (const d of drafts) {
    if (d.cash.trim()) {
      const n = Number(d.cash);
      if (!Number.isFinite(n) || n < 0) return 'Amounts must be 0 or more';
    }
  }
  for (const d of drafts) {
    if (d.points.trim()) {
      const n = Number(d.points);
      if (!Number.isInteger(n) || n < 0) return 'Points must be a whole number, 0 or more';
    }
  }
  return null;
}

// Mirrors the server: Σ journeys × travelers; each of cash/points is null when nothing was entered.
export function gridDues(value: JourneyGridValue, travelerIds: string[]): { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } {
  let cash = 0;
  let points = 0;
  let anyCash = false;
  let anyPoints = false;
  for (const row of value.journeys) {
    for (const t of travelerIds) {
      const d = effective(value, row, t);
      const c = parse(d.cash);
      const p = parse(d.points);
      if (c != null) { cash += c; anyCash = true; }
      if (p != null) { points += p; anyPoints = true; }
    }
  }
  return { dueAtBookingCash: anyCash ? round2(cash) : null, dueAtBookingPoints: anyPoints ? points : null };
}

export function gridTotals(value: JourneyGridValue, travelerIds: string[]): { cash: number; points: number; label: string } {
  const dues = gridDues(value, travelerIds);
  const cash = dues.dueAtBookingCash ?? 0;
  const points = dues.dueAtBookingPoints ?? 0;
  return { cash, points, label: formatPrice(cash, points) };
}

export function gridPayload(value: JourneyGridValue): JourneyPricePayload[] {
  return value.journeys.map(row => {
    const payload: JourneyPricePayload = { elementId: row.elementId, priceCash: parse(row.price.cash), pricePoints: parse(row.price.points) };
    if (!value.perTraveler) return payload;
    const travelerPrices = Object.entries(row.travelers)
      .filter(([, d]) => !same(d, row.price))
      .map(([participantId, d]) => ({ participantId, priceCash: parse(d.cash), pricePoints: parse(d.points) }));
    return travelerPrices.length ? { ...payload, travelerPrices } : payload;
  });
}

// "12,000 pts + $5.60 (varies)"; 'Varies' when only overrides carry a price; '' when nothing is set.
export function journeyPriceLabel(j: JourneyPrice): string {
  const base = formatPrice(j.priceCash, j.pricePoints);
  if (!base) return j.travelerPrices.length ? 'Varies' : '';
  return j.travelerPrices.length ? `${base} (varies)` : base;
}

// Off ignores (and doesn't send) overrides but keeps them, so toggling back on restores them.
export function setPerTraveler(value: JourneyGridValue, on: boolean): JourneyGridValue {
  return { ...value, perTraveler: on };
}

// "MCI → SAN 12,000 pts + $5.60/person" for each priced journey.
export function journeyPriceLines(booking: Booking, elements: TripElement[]): { elementId: string; text: string }[] {
  return (booking.journeyPrices ?? []).flatMap(j => {
    const label = journeyPriceLabel(j);
    if (!label) return [];
    const name = elements.find(e => e.id === j.elementId)?.name ?? 'Flight';
    return [{ elementId: j.elementId, text: `${name} ${label}/person` }];
  });
}

// A grid has points when any journey default or per-traveler price does.
export function gridHasPoints(value: JourneyGridValue): boolean {
  return value.journeys.some(j => hasPoints(j.price.points, ...Object.values(j.travelers).map(t => t.points)));
}

export function gridWithoutPoints(value: JourneyGridValue): JourneyGridValue {
  return {
    ...value,
    journeys: value.journeys.map(j => ({
      ...j,
      price: { ...j.price, points: '' },
      travelers: Object.fromEntries(Object.entries(j.travelers).map(([id, p]) => [id, { ...p, points: '' }])),
    })),
  };
}
