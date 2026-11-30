// Per-person flight prices: one default per journey (flight element), optional per-traveler overrides.
export interface TravelerPrice { participantId: string; priceCash: number | null; pricePoints: number | null }
export interface JourneyPrice { elementId: string; priceCash: number | null; pricePoints: number | null; travelerPrices: TravelerPrice[] }

export interface TravelerPriceInput { participantId: string; priceCash?: number | null; pricePoints?: number | null }
export interface JourneyPriceInput {
  elementId: string;
  priceCash?: number | null;
  pricePoints?: number | null;
  travelerPrices?: TravelerPriceInput[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

function amountError(p: any): string | null {
  if (p.priceCash != null && (typeof p.priceCash !== 'number' || !Number.isFinite(p.priceCash) || p.priceCash < 0)) {
    return 'Amounts must be 0 or more';
  }
  if (p.pricePoints != null && (!Number.isInteger(p.pricePoints) || p.pricePoints < 0)) {
    return 'Points must be a whole number, 0 or more';
  }
  return null;
}

// `elementIds` / `travelerIds` are the booking's flights and travelers after the request is applied.
export function journeyPricesError(value: unknown, elementIds: string[], travelerIds: string[]): string | null {
  if (!Array.isArray(value)) return 'journeyPrices must be an array';
  const journeys = new Set<string>();
  for (const j of value) {
    if (!j || typeof j !== 'object' || Array.isArray(j)) return 'journeyPrices must be an array of objects';
    if (!elementIds.includes(j.elementId)) return 'Price is for a flight that is not on this booking';
    if (journeys.has(j.elementId)) return 'Each flight may have one price';
    journeys.add(j.elementId);
    const err = amountError(j);
    if (err) return err;
    if (j.travelerPrices === undefined) continue;
    if (!Array.isArray(j.travelerPrices)) return 'travelerPrices must be an array';
    const travelers = new Set<string>();
    for (const t of j.travelerPrices) {
      if (!t || !travelerIds.includes(t.participantId)) return 'Price is for a traveler who is not on this booking';
      if (travelers.has(t.participantId)) return 'Each traveler may have one price per flight';
      travelers.add(t.participantId);
      const tErr = amountError(t);
      if (tErr) return tErr;
    }
  }
  return null;
}

// Call after `journeyPricesError` returned null. Overrides equal to the journey default are dropped.
export function normalizeJourneyPrices(value: JourneyPriceInput[]): JourneyPrice[] {
  return value.map(j => {
    const priceCash = numOrNull(j.priceCash);
    const pricePoints = numOrNull(j.pricePoints);
    const travelerPrices = (j.travelerPrices ?? [])
      .map(t => ({ participantId: t.participantId, priceCash: numOrNull(t.priceCash), pricePoints: numOrNull(t.pricePoints) }))
      .filter(t => t.priceCash !== priceCash || t.pricePoints !== pricePoints);
    return { elementId: j.elementId, priceCash, pricePoints, travelerPrices };
  });
}

export function pruneJourneyPrices(prices: JourneyPrice[], elementIds: string[], travelerIds: string[]): JourneyPrice[] {
  return prices
    .filter(j => elementIds.includes(j.elementId))
    .map(j => ({ ...j, travelerPrices: j.travelerPrices.filter(t => travelerIds.includes(t.participantId)) }));
}

// What everyone on the booking pays: Σ over journeys and travelers of (override ?? journey default).
export function journeyDues(prices: JourneyPrice[], travelerIds: string[]): { dueAtBookingCash: number | null; dueAtBookingPoints: number | null } {
  let cash = 0;
  let points = 0;
  let anyCash = false;
  let anyPoints = false;
  for (const j of prices) {
    for (const t of travelerIds) {
      const override = j.travelerPrices.find(x => x.participantId === t);
      const c = override ? override.priceCash : j.priceCash;
      const p = override ? override.pricePoints : j.pricePoints;
      if (c != null) { cash += c; anyCash = true; }
      if (p != null) { points += p; anyPoints = true; }
    }
  }
  return { dueAtBookingCash: anyCash ? round2(cash) : null, dueAtBookingPoints: anyPoints ? points : null };
}
