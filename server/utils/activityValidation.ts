// server/utils/activityValidation.ts
export const ACTIVITY_KINDS = ['ticket', 'reservation', 'tour'] as const;
export const ACTIVITY_SOURCES = ['direct', 'website', 'app', 'phone', 'other'] as const;
export const DURATION_UNITS = ['hours', 'days'] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ActivitySchedule {
  startDate?: string | null;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  durationValue?: number | null;
  durationUnit?: string | null;
}

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const blank = (v: unknown) => v === undefined || v === null || v === '';

// Returns the first error (spec §4.2) or null. On a partial update, fields that were not sent come from `existing`.
export function validateActivity(
  data: Record<string, unknown>, opts: { partial: boolean; existing?: ActivitySchedule },
): string | null {
  const { partial } = opts;
  const existing = (opts.existing ?? {}) as Record<string, unknown>;
  const sent = (k: string) => !partial || has(data, k);

  if (sent('name') && (typeof data.name !== 'string' || !data.name.trim())) return 'Name is required';
  if (sent('kind') && !ACTIVITY_KINDS.includes(data.kind as any)) return 'Kind must be ticket, reservation or tour';
  if (sent('startDate') && blank(data.startDate)) return 'Start date is required';
  if (!blank(data.startDate) && (typeof data.startDate !== 'string' || !DATE_RE.test(data.startDate))) return 'Start date must be YYYY-MM-DD';
  if (!blank(data.endDate) && (typeof data.endDate !== 'string' || !DATE_RE.test(data.endDate))) return 'End date must be YYYY-MM-DD';
  for (const key of ['startTime', 'endTime']) {
    const v = data[key];
    if (!blank(v) && (typeof v !== 'string' || !TIME_RE.test(v))) return 'Times must be HH:MM';
  }

  const pick = (k: string) => (has(data, k) ? (blank(data[k]) ? null : data[k]) : (existing[k] ?? null));
  const startDate = pick('startDate') as string | null;
  const endDate = pick('endDate') as string | null;
  const startTime = pick('startTime') as string | null;
  const endTime = pick('endTime') as string | null;
  if (startDate && endDate && endDate < startDate) return "End date can't be before the start date";
  if ((!endDate || endDate === startDate) && startTime && endTime && endTime < startTime) {
    return "End time can't be before the start time";
  }

  if (!blank(data.durationValue)) {
    const n = data.durationValue;
    if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return 'Duration must be more than 0';
  }
  if (!blank(data.durationUnit) && !DURATION_UNITS.includes(data.durationUnit as any)) return 'Duration unit must be hours or days';
  const durationValue = pick('durationValue') as number | null;
  const durationUnit = pick('durationUnit') as string | null;
  if (durationValue != null && durationUnit == null) return 'Duration unit must be hours or days';
  if (durationUnit === 'days' && durationValue != null && !Number.isInteger(durationValue)) return 'Days must be a whole number';

  if (!blank(data.quantity) && !(Number.isInteger(data.quantity) && (data.quantity as number) >= 1)) {
    return 'Quantity must be a whole number, 1 or more';
  }
  if (!blank(data.sourceType) && !ACTIVITY_SOURCES.includes(data.sourceType as any)) {
    return 'Source must be direct, website, app, phone or other';
  }
  return null;
}
