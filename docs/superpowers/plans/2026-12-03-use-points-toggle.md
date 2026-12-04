# "Use points" Toggle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hide every points input behind a per-form "Use points" checkbox so price and payment forms are cash-only by default.

**Architecture:** A `usePointsToggle` hook returns a `PointsControl` (`{ show, onChange }`). The checkbox starts ticked only when the form's values already contain non-zero points, and unticking clears every points value in the owning form's drafts. Leaf components (`JourneyPriceGrid`, `AdvertisedPriceFields`, `FirstPaymentFields`, `PriceEntry`, `CouponsEditor`) take `showPoints` (default `true`, so a caller changes nothing until it opts in). Owner components (flight `BookingForm`, `NewBookingFields`, `PriceSection`, the add dialogs, `ActivityForm`, `CancelFields`, `TransactionFormModal`) hold the hook and pass `show` down. No server, API or migration change.

**Tech Stack:** React 18, Mantine 7, TypeScript, Vitest + Testing Library (`renderWithMantine` from `client/src/test-utils/renderWithMantine`).

Spec: `docs/superpowers/specs/2026-12-03-use-points-toggle-design.md`.

## Conventions for every task

- Run client tests from the repo root: `npx vitest --run --maxWorkers=2 --minWorkers=1 <files>` (the machine is loaded; pass both worker flags together).
- New client test files must be added to the `include` list in `vitest.config.ts` (see Task 1).
- Type-check a task with `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "<changed file names>"`. About 103 errors in unrelated files already exist; only errors in files you touched matter.
- Never use `git stash`. Commit messages end with the trailer `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.
- Existing tests that type into a points input in an **owner** component must tick "Use points" first (or rely on the box starting ticked when the fixture already holds points). Fix those tests in the same task that changes the owner.

## File Structure

| File | Change |
| --- | --- |
| `client/src/utils/pointsToggle.ts` | Create: `hasPoints`, `PointsControl`, `usePointsToggle` |
| `client/src/components/PointsToggle.tsx` | Create: the "Use points" checkbox |
| `client/src/utils/journeyPrices.ts` | Add `gridHasPoints`, `gridWithoutPoints` |
| `client/src/utils/priceEntry.ts` | Add `priceEntryWithoutPoints`, `firstPaymentHasPoints`, `firstPaymentWithoutPoints` |
| `client/src/utils/flightBookingInfo.ts` | Add `flightInfoHasPoints`, `flightInfoWithoutPoints` |
| `client/src/utils/bookingDraft.ts` | Add `bookingDraftHasPoints`, `bookingDraftWithoutPoints` |
| `client/src/utils/activityDraft.ts` | Add `activityHasPoints`, `activityWithoutPoints` |
| `client/src/utils/newBookingDraft.ts` | Add `newBookingHasPoints`, `newBookingWithoutPoints` |
| `client/src/components/{JourneyPriceGrid,FlightBookingFields,FirstPaymentFields,PriceEntry,CouponsEditor}.tsx` | `showPoints` prop |
| `client/src/components/BookingFields.tsx`, `LodgingStayForm.tsx`, `CarRentalForm.tsx` | `PriceSection` owns or receives the toggle |
| `client/src/components/{BookingForm,NewBookingFields,AddLodgingDialog,AddCarRentalDialog,AddActivityDialog,ActivityForm,ActivityDetailsTab,CancelFields,TransactionFormModal}.tsx` | Wire the toggle |
| `client/src/components/ComponentUsage.md`, spec | Docs |

---

### Task 1: `usePointsToggle` hook and `PointsToggle` component

**Files:**
- Create: `client/src/utils/pointsToggle.ts`
- Create: `client/src/components/PointsToggle.tsx`
- Create: `client/src/__tests__/pointsToggle.test.tsx`
- Modify: `vitest.config.ts` (add the test to the include list)

- [ ] **Step 1: Record the type-check baseline**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"`
Note the number (about 103). It must not rise by the end of the plan.

- [ ] **Step 2: Write the failing test**

Create `client/src/__tests__/pointsToggle.test.tsx`:

```tsx
/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PointsToggle } from '../components/PointsToggle';

describe('hasPoints', () => {
  it('is true only when a value is a non-zero number', () => {
    expect(hasPoints('12000')).toBe(true);
    expect(hasPoints(5)).toBe(true);
    expect(hasPoints('', '9000')).toBe(true);
    expect(hasPoints('', ' ', '0', 0, null, undefined, 'abc')).toBe(false);
    expect(hasPoints()).toBe(false);
  });
});

interface Props { hasPoints: boolean; resetKey?: unknown }

function setup(initialProps: Props) {
  const clear = vi.fn();
  const hook = renderHook((props: Props) => usePointsToggle({ ...props, clear }), { initialProps });
  return { clear, ...hook };
}

describe('usePointsToggle', () => {
  afterEach(() => cleanup());

  it('starts hidden without points; ticking shows, unticking hides and clears', () => {
    const { result, clear } = setup({ hasPoints: false });
    expect(result.current.show).toBe(false);
    act(() => result.current.onChange(true));
    expect(result.current.show).toBe(true);
    expect(clear).not.toHaveBeenCalled();
    act(() => result.current.onChange(false));
    expect(result.current.show).toBe(false);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('starts shown when points are already there and stays shown if the field is emptied', () => {
    const { result, rerender } = setup({ hasPoints: true });
    expect(result.current.show).toBe(true);
    rerender({ hasPoints: false });
    expect(result.current.show).toBe(true);
  });

  it('hides again after unticking when nothing is left to detect', () => {
    const { result } = setup({ hasPoints: false });
    act(() => result.current.onChange(true));
    act(() => result.current.onChange(false));
    expect(result.current.show).toBe(false);
  });

  it('forgets a tick when the reset key changes', () => {
    const { result, rerender } = setup({ hasPoints: false, resetKey: 'a' });
    act(() => result.current.onChange(true));
    expect(result.current.show).toBe(true);
    rerender({ hasPoints: false, resetKey: 'b' });
    expect(result.current.show).toBe(false);
  });
});

describe('PointsToggle', () => {
  afterEach(() => cleanup());

  it('renders "Use points" reflecting the control and reports clicks', () => {
    const onChange = vi.fn();
    renderWithMantine(<PointsToggle control={{ show: false, onChange }} />);
    const box = screen.getByLabelText('Use points') as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('accepts a custom label and is ticked when shown', () => {
    renderWithMantine(<PointsToggle control={{ show: true, onChange: vi.fn() }} label="Refund includes points" />);
    expect((screen.getByLabelText('Refund includes points') as HTMLInputElement).checked).toBe(true);
  });
});
```

- [ ] **Step 3: Add the test to the vitest include list**

In `vitest.config.ts`, after the line `'client/src/__tests__/ActivityDetailsTab.test.tsx', // Activity details tab and actions` add:

```ts
      'client/src/__tests__/pointsToggle.test.tsx', // "Use points" hook and checkbox
      'client/src/__tests__/newBookingDraft.test.ts', // Rebook / mark-booked draft points helpers
```

(The second file is created in Task 2.)

- [ ] **Step 4: Run it to verify it fails**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/pointsToggle.test.tsx`
Expected: FAIL (cannot resolve `../utils/pointsToggle`).

- [ ] **Step 5: Write the hook**

Create `client/src/utils/pointsToggle.ts`:

```ts
import { useEffect, useState } from 'react';

/** What a form passes to its points inputs and its "Use points" checkbox. */
export interface PointsControl {
  show: boolean;
  onChange: (on: boolean) => void;
}

// True when any value is a non-zero number; blank, zero and non-numeric text don't count.
export function hasPoints(...values: (string | number | null | undefined)[]): boolean {
  return values.some(v => v != null && Number.isFinite(Number(v)) && Number(v) !== 0);
}

interface Options {
  /** Whether the form's values already contain points. */
  hasPoints: boolean;
  /** Empties every points value the form owns; called when the checkbox is unticked. */
  clear: () => void;
  /** A new key forgets an earlier tick (a new edit session, or a dialog that was closed and reopened). */
  resetKey?: unknown;
}

export function usePointsToggle({ hasPoints: detected, clear, resetKey }: Options): PointsControl {
  const [ticked, setTicked] = useState(false);
  const [seenKey, setSeenKey] = useState(resetKey);
  if (!Object.is(seenKey, resetKey)) {
    setSeenKey(resetKey);
    setTicked(false);
  }
  // Once points are found, stay ticked even if the user empties the field.
  useEffect(() => {
    if (detected && !ticked) setTicked(true);
  }, [detected, ticked]);
  return {
    show: detected || ticked,
    onChange: on => {
      setTicked(on);
      if (!on) clear();
    },
  };
}
```

- [ ] **Step 6: Write the checkbox**

Create `client/src/components/PointsToggle.tsx`:

```tsx
import { Checkbox } from '@mantine/core';
import { PointsControl } from '../utils/pointsToggle';

// Points inputs stay hidden until this is ticked; unticking clears them (see usePointsToggle).
export function PointsToggle({ control, label = 'Use points' }: { control: PointsControl; label?: string }) {
  return <Checkbox label={label} checked={control.show} onChange={e => control.onChange(e.currentTarget.checked)} />;
}
```

- [ ] **Step 7: Run to verify it passes**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/pointsToggle.test.tsx`
Expected: PASS (6 tests). If `renderHook` is unavailable, replace the hook tests with a small harness component that renders `control.show` and buttons calling `control.onChange`.

- [ ] **Step 8: Commit**

```bash
git add client/src/utils/pointsToggle.ts client/src/components/PointsToggle.tsx client/src/__tests__/pointsToggle.test.tsx vitest.config.ts
git commit -m "feat: usePointsToggle hook and PointsToggle checkbox

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 2: Pure draft helpers (has points / without points)

**Files:**
- Modify: `client/src/utils/journeyPrices.ts`, `priceEntry.ts`, `flightBookingInfo.ts`, `bookingDraft.ts`, `activityDraft.ts`, `newBookingDraft.ts`
- Test: `client/src/__tests__/journeyPrices.test.ts`, `priceEntry.test.ts`, `flightBookingInfo.test.ts`, `bookingDraft.test.ts`, `activityDraft.test.ts`; create `client/src/__tests__/newBookingDraft.test.ts` (already in the include list from Task 1)

- [ ] **Step 1: Write the failing tests**

Append to `client/src/__tests__/journeyPrices.test.ts` (add `gridHasPoints, gridWithoutPoints` to its existing import from `'../utils/journeyPrices'`):

```ts
describe('grid points', () => {
  const grid: JourneyGridValue = {
    journeys: [{ elementId: 'out', price: { cash: '5', points: '' }, travelers: { dad: { cash: '5', points: '9000' } } }],
    perTraveler: true,
  };

  it('finds points on a journey default or on a traveler', () => {
    expect(gridHasPoints(grid)).toBe(true);
    expect(gridHasPoints({ ...grid, journeys: [{ ...grid.journeys[0], price: { cash: '5', points: '100' }, travelers: {} }] })).toBe(true);
    expect(gridHasPoints({ ...grid, journeys: [{ ...grid.journeys[0], travelers: {} }] })).toBe(false);
  });

  it('empties every points value and keeps cash', () => {
    const cleared = gridWithoutPoints(grid);
    expect(gridHasPoints(cleared)).toBe(false);
    expect(cleared.journeys[0].travelers.dad).toEqual({ cash: '5', points: '' });
    expect(cleared.perTraveler).toBe(true);
  });
});
```

(If `JourneyGridValue` is not yet imported there, add it to the import.)

Append to `client/src/__tests__/priceEntry.test.ts` (add the three new names to its import from `'../utils/priceEntry'`; `emptyPriceEntry` and `emptyFirstPayment` are already exported):

```ts
describe('points helpers', () => {
  it('clears points from a price entry', () => {
    expect(priceEntryWithoutPoints({ ...emptyPriceEntry(), atBookingCash: '10', atBookingPoints: '500' }))
      .toEqual({ ...emptyPriceEntry(), atBookingCash: '10', atBookingPoints: '' });
  });

  it('detects and clears first-payment points', () => {
    const first = { ...emptyFirstPayment(), amountEdited: true, amountCash: '5', amountPoints: '2000' };
    expect(firstPaymentHasPoints(first)).toBe(true);
    expect(firstPaymentHasPoints(emptyFirstPayment())).toBe(false);
    expect(firstPaymentWithoutPoints(first)).toMatchObject({ amountCash: '5', amountPoints: '', amountEdited: true });
  });
});
```

Append to `client/src/__tests__/flightBookingInfo.test.ts` (add `flightInfoHasPoints, flightInfoWithoutPoints` to its import from `'../utils/flightBookingInfo'`; `flightInfoFrom` is already exported there):

```ts
describe('flight info points', () => {
  it('detects and clears the advertised points', () => {
    const info = { ...flightInfoFrom(undefined), advertisedCash: '725', advertisedPoints: '750' };
    expect(flightInfoHasPoints(info)).toBe(true);
    expect(flightInfoHasPoints(flightInfoFrom(undefined))).toBe(false);
    expect(flightInfoWithoutPoints(info)).toMatchObject({ advertisedCash: '725', advertisedPoints: '' });
  });
});
```

Append to `client/src/__tests__/bookingDraft.test.ts` (add `bookingDraftHasPoints, bookingDraftWithoutPoints` to its import from `'../utils/bookingDraft'`; `emptyBookingDraft` is already exported):

```ts
describe('booking draft points', () => {
  const withPoints = {
    ...emptyBookingDraft(),
    ratePoints: '1000', pricePoints: '9000',
    price: { ...emptyBookingDraft().price, atBookingPoints: '9000' },
    coupons: [{ code: 'X', savingsCash: '5', savingsPoints: '300', notes: '' }],
  };

  it('finds points in the quote, rate, due at booking and coupons', () => {
    expect(bookingDraftHasPoints(withPoints)).toBe(true);
    expect(bookingDraftHasPoints(emptyBookingDraft())).toBe(false);
    expect(bookingDraftHasPoints({ ...emptyBookingDraft(), coupons: [{ code: '', savingsCash: '', savingsPoints: '5', notes: '' }] })).toBe(true);
  });

  it('empties every points field and keeps the rest', () => {
    const cleared = bookingDraftWithoutPoints({ ...withPoints, priceCash: '747' });
    expect(bookingDraftHasPoints(cleared)).toBe(false);
    expect(cleared.priceCash).toBe('747');
    expect(cleared.coupons[0]).toMatchObject({ code: 'X', savingsCash: '5', savingsPoints: '' });
  });
});
```

Append to `client/src/__tests__/activityDraft.test.ts` (add `activityHasPoints, activityWithoutPoints` to its import from `'../utils/activityDraft'`; `emptyActivityDraft` is already exported):

```ts
describe('activity draft points', () => {
  it('detects points in the quote, due at booking and per-person grid, and clears them', () => {
    const base = emptyActivityDraft('ticket');
    expect(activityHasPoints(base)).toBe(false);
    expect(activityHasPoints({ ...base, pricePoints: '100' })).toBe(true);
    expect(activityHasPoints({ ...base, price: { ...base.price, atBookingPoints: '100' } })).toBe(true);
    const grid = { ...base.grid, journeys: base.grid.journeys.map(j => ({ ...j, price: { cash: '5', points: '100' } })) };
    expect(activityHasPoints({ ...base, grid })).toBe(true);
    const cleared = activityWithoutPoints({ ...base, pricePoints: '100', priceCash: '9', price: { ...base.price, atBookingPoints: '100' }, grid });
    expect(activityHasPoints(cleared)).toBe(false);
    expect(cleared.priceCash).toBe('9');
    expect(cleared.grid.journeys[0].price.cash).toBe('5');
  });
});
```

Create `client/src/__tests__/newBookingDraft.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { NewBookingDraft, newBookingHasPoints, newBookingWithoutPoints } from '../utils/newBookingDraft';
import { emptyFirstPayment } from '../utils/priceEntry';
import { emptyStayDraft } from '../utils/stayDraft';
import { emptyCarDraft } from '../utils/carDraft';
import { flightInfoFrom } from '../utils/flightBookingInfo';

const flight = (points: string): NewBookingDraft => ({
  kind: 'flight', info: flightInfoFrom(undefined), addons: [], travelerIds: ['dad'],
  grid: { journeys: [{ elementId: 'out', price: { cash: '5', points }, travelers: {} }], perTraveler: false },
  first: emptyFirstPayment(),
});

describe('newBookingHasPoints / newBookingWithoutPoints', () => {
  it('flight: grid, advertised and first-payment points', () => {
    expect(newBookingHasPoints(flight(''))).toBe(false);
    expect(newBookingHasPoints(flight('12000'))).toBe(true);
    const advertised = flight('');
    if (advertised.kind !== 'flight') throw new Error('flight');
    expect(newBookingHasPoints({ ...advertised, info: { ...advertised.info, advertisedPoints: '750' } })).toBe(true);
    expect(newBookingHasPoints({ ...advertised, first: { ...advertised.first, amountEdited: true, amountPoints: '5' } })).toBe(true);

    const full = flight('12000');
    if (full.kind !== 'flight') throw new Error('flight');
    const cleared = newBookingWithoutPoints({ ...full, info: { ...full.info, advertisedPoints: '750' }, first: { ...full.first, amountPoints: '5' } });
    expect(newBookingHasPoints(cleared)).toBe(false);
    if (cleared.kind !== 'flight') throw new Error('flight');
    expect(cleared.grid.journeys[0].price.cash).toBe('5');
  });

  it('stay and car: booking draft and first payment', () => {
    const stay: NewBookingDraft = { kind: 'stay', stay: { ...emptyStayDraft(), pricePoints: '9000' }, first: emptyFirstPayment() };
    expect(newBookingHasPoints(stay)).toBe(true);
    expect(newBookingHasPoints(newBookingWithoutPoints(stay))).toBe(false);
    const car: NewBookingDraft = { kind: 'car', car: emptyCarDraft(), first: { ...emptyFirstPayment(), amountPoints: '1' } };
    expect(newBookingHasPoints(car)).toBe(true);
    expect(newBookingHasPoints(newBookingWithoutPoints(car))).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/journeyPrices.test.ts client/src/__tests__/priceEntry.test.ts client/src/__tests__/flightBookingInfo.test.ts client/src/__tests__/bookingDraft.test.ts client/src/__tests__/activityDraft.test.ts client/src/__tests__/newBookingDraft.test.ts`
Expected: FAIL (the new functions are not exported).

- [ ] **Step 3: Implement**

`client/src/utils/journeyPrices.ts`: add `import { hasPoints } from './pointsToggle';` and, below `setPerTraveler`:

```ts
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
```

`client/src/utils/priceEntry.ts`: add `import { hasPoints } from './pointsToggle';` and, after `emptyFirstPayment`:

```ts
export function priceEntryWithoutPoints(v: PriceEntryValue): PriceEntryValue {
  return { ...v, atBookingPoints: '' };
}

export const firstPaymentHasPoints = (first: FirstPaymentDraft): boolean => hasPoints(first.amountPoints);

export function firstPaymentWithoutPoints(first: FirstPaymentDraft): FirstPaymentDraft {
  return { ...first, amountPoints: '' };
}
```

`client/src/utils/flightBookingInfo.ts`: add `import { hasPoints } from './pointsToggle';` and, after `validateFlightInfo`:

```ts
export const flightInfoHasPoints = (info: FlightBookingInfo): boolean => hasPoints(info.advertisedPoints);

export function flightInfoWithoutPoints(info: FlightBookingInfo): FlightBookingInfo {
  return { ...info, advertisedPoints: '' };
}
```

`client/src/utils/bookingDraft.ts`: add `import { hasPoints } from './pointsToggle';`, add `priceEntryWithoutPoints` to the existing `./priceEntry` import, and after `emptyBookingDraft`:

```ts
export function bookingDraftHasPoints(d: BookingDraft): boolean {
  return hasPoints(d.ratePoints, d.pricePoints, d.price.atBookingPoints, ...d.coupons.map(c => c.savingsPoints));
}

export function bookingDraftWithoutPoints<D extends BookingDraft>(d: D): D {
  return {
    ...d,
    ratePoints: '',
    pricePoints: '',
    price: priceEntryWithoutPoints(d.price),
    coupons: d.coupons.map(c => ({ ...c, savingsPoints: '' })),
  };
}
```

`client/src/utils/activityDraft.ts`: add `import { hasPoints } from './pointsToggle';`, add `priceEntryWithoutPoints` to the `./priceEntry` import and `gridHasPoints, gridWithoutPoints` to the `./journeyPrices` import, and after `activityDues`:

```ts
export function activityHasPoints(d: ActivityDraft): boolean {
  return hasPoints(d.pricePoints, d.price.atBookingPoints) || gridHasPoints(d.grid);
}

export function activityWithoutPoints(d: ActivityDraft): ActivityDraft {
  return { ...d, pricePoints: '', price: priceEntryWithoutPoints(d.price), grid: gridWithoutPoints(d.grid) };
}
```

`client/src/utils/newBookingDraft.ts`: extend the imports (`firstPaymentHasPoints, firstPaymentWithoutPoints` from `./priceEntry`; `gridHasPoints, gridWithoutPoints` from `./journeyPrices`; `flightInfoHasPoints, flightInfoWithoutPoints` from `./flightBookingInfo`; `bookingDraftHasPoints, bookingDraftWithoutPoints` from `./bookingDraft`) and add after `newBookingDues`:

```ts
// The "Use points" box starts ticked when the draft or its first payment already holds points.
export function newBookingHasPoints(d: NewBookingDraft): boolean {
  const own = d.kind === 'stay' ? bookingDraftHasPoints(d.stay)
    : d.kind === 'car' ? bookingDraftHasPoints(d.car)
      : gridHasPoints(d.grid) || flightInfoHasPoints(d.info);
  return own || firstPaymentHasPoints(d.first);
}

export function newBookingWithoutPoints(d: NewBookingDraft): NewBookingDraft {
  const first = firstPaymentWithoutPoints(d.first);
  if (d.kind === 'stay') return { ...d, stay: bookingDraftWithoutPoints(d.stay), first };
  if (d.kind === 'car') return { ...d, car: bookingDraftWithoutPoints(d.car), first };
  return { ...d, grid: gridWithoutPoints(d.grid), info: flightInfoWithoutPoints(d.info), first };
}
```

- [ ] **Step 4: Run to verify they pass, then type-check**

Run the Step 2 command. Expected: PASS.
Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "pointsToggle|journeyPrices|priceEntry|flightBookingInfo|bookingDraft|activityDraft|newBookingDraft"`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add client/src/utils client/src/__tests__
git commit -m "feat: has-points and without-points helpers for booking drafts

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 3: `showPoints` on the leaf components

**Files:**
- Modify: `client/src/components/JourneyPriceGrid.tsx`, `FlightBookingFields.tsx`, `FirstPaymentFields.tsx`, `PriceEntry.tsx`, `CouponsEditor.tsx`
- Test: `client/src/__tests__/JourneyPriceGrid.test.tsx`, `FlightBookingFields.test.tsx`, `FirstPaymentFields.test.tsx`, `PriceEntry.test.tsx`

`showPoints` defaults to `true` so existing callers do not change yet.

- [ ] **Step 1: Write the failing tests**

`JourneyPriceGrid.test.tsx`: add `showPoints` to the `Harness` props and pass it through (`showPoints={showPoints}` on `JourneyPriceGrid`). The destructuring becomes `{ previous, extraTravelers, addonsPerPerson, extras, showPoints }` with `showPoints?: boolean` in the type. Add:

```tsx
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
```

`FlightBookingFields.test.tsx`: make `InfoHarness` take `showPoints?: boolean` and pass `showPoints={showPoints}` to `AdvertisedPriceFields`. Add:

```tsx
it('hides the advertised points when showPoints is false', () => {
  renderWithMantine(<InfoHarness showPoints={false} />);
  expect(screen.getByLabelText('Advertised per person (cash)')).toBeTruthy();
  expect(screen.queryByLabelText('Advertised per person (points)')).toBeNull();
});
```

`FirstPaymentFields.test.tsx`: make `Harness` take `showPoints?: boolean` and pass it to `FirstPaymentFields`. Add:

```tsx
it('shows only the cash amount when showPoints is false', () => {
  renderWithMantine(<Harness dues={{ dueAtBookingCash: 272, dueAtBookingPoints: null }} showPoints={false} />);
  expect(valueOf('Amount (cash)')).toBe('272');
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
});
```

`PriceEntry.test.tsx`: make `Harness` take `showPoints?: boolean` and pass it to `PriceEntry`. Add:

```tsx
it('hides due-at-booking points when showPoints is false', () => {
  renderWithMantine(<Harness showPoints={false} />);
  expect(screen.getByLabelText('Due at booking (cash)')).toBeTruthy();
  expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/JourneyPriceGrid.test.tsx client/src/__tests__/FlightBookingFields.test.tsx client/src/__tests__/FirstPaymentFields.test.tsx client/src/__tests__/PriceEntry.test.tsx`
Expected: the new tests FAIL (points inputs still rendered).

- [ ] **Step 3: Implement**

`JourneyPriceGrid.tsx`: add `/** Hide the points inputs ("Use points" off). */ showPoints?: boolean;` to `JourneyPriceGridProps`, destructure `showPoints = true`, and replace `PriceInputs`:

```tsx
function PriceInputs({ label, value, onChange, showPoints }: { label: string; value: PriceDraft; onChange: (v: PriceDraft) => void; showPoints: boolean }) {
  return (
    <SimpleGrid cols={showPoints ? 2 : 1} spacing="xs">
      {showPoints && (
        <TextInput
          label="Points" aria-label={`${label} points`} type="number" step="1" size="xs"
          value={value.points} onChange={e => onChange({ ...value, points: e.currentTarget.value })}
        />
      )}
      <TextInput
        label="Cash" aria-label={`${label} cash`} type="number" step="0.01" size="xs"
        value={value.cash} onChange={e => onChange({ ...value, cash: e.currentTarget.value })}
      />
    </SimpleGrid>
  );
}
```

Both `<PriceInputs ... />` usages get `showPoints={showPoints}`.

`FlightBookingFields.tsx`: change the `AdvertisedPriceFields` signature to `{ value, onChange, comparison, showPoints = true }: InfoProps & { comparison: string; showPoints?: boolean }`, change `<SimpleGrid cols={2} spacing="xs">` inside it to `cols={showPoints ? 2 : 1}`, and wrap the points `TextInput` in `{showPoints && (...)}`.

`FirstPaymentFields.tsx`: add `/** Hide the points amount ("Use points" off). */ showPoints?: boolean;` to the props, destructure `showPoints = true`, and wrap the "Amount (points)" `TextInput` in `{showPoints && (...)}`.

`PriceEntry.tsx`: add `showPoints?: boolean` (default `true`) and wrap the "Due at booking (points)" `TextInput` in `{showPoints && (...)}`.

`CouponsEditor.tsx`: add `showPoints?: boolean` (default `true`) to the props and wrap the "Coupon savings pts" `TextInput` in `{showPoints && (...)}`.

- [ ] **Step 4: Run to verify they pass, then type-check**

Run the Step 2 command. Expected: PASS (new and existing).
Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "JourneyPriceGrid|FlightBookingFields|FirstPaymentFields|PriceEntry|CouponsEditor"`
Expected: no output.

- [ ] **Step 5: Commit**

```bash
git add client/src/components client/src/__tests__
git commit -m "feat: showPoints prop on the price and payment inputs

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 4: `PriceSection` (stays and cars) owns or receives the toggle

**Files:**
- Modify: `client/src/components/BookingFields.tsx`, `LodgingStayForm.tsx`, `CarRentalForm.tsx`
- Test: `client/src/__tests__/StayBookingFields.test.tsx`, `BookingFields.test.tsx`, plus any stay/car test that types into a points input

`PriceSection` calls `usePointsToggle` itself. A parent that must share the toggle with something outside the form (the first payment in the add dialogs and rebook) passes `pointsToggle`, which wins.

- [ ] **Step 1: Write the failing tests**

In `StayBookingFields.test.tsx`, change `Harness` to accept an initial draft:

```tsx
function Harness({ planned, onValue, initial }: { planned?: boolean; onValue?: (d: StayDraft) => void; initial?: StayDraft }) {
  const [draft, setDraft] = useState(() => initial ?? emptyStayDraft());
  return <StayPriceSection draft={draft} planned={planned} onChange={next => { setDraft(next); onValue?.(next); }} />;
}
```

In the existing test `'shows the quote and what you will pay, without the old toggles'` add `fireEvent.click(screen.getByLabelText('Use points'));` as the first line after `renderWithMantine(<Harness />);` (the points labels are in its list). Note: its final assertion `expect(screen.queryByRole('radio')).toBeNull()` still holds. Then add:

```tsx
it('hides every points input until "Use points" is ticked, and unticking clears them', () => {
  const onValue = vi.fn();
  renderWithMantine(<Harness onValue={onValue} />);
  for (const label of ['Total (points)', 'Nightly (points)', 'Due at booking (points)']) {
    expect(screen.queryByLabelText(label)).toBeNull();
  }
  fireEvent.click(screen.getByRole('button', { name: '+ Coupon' }));
  expect(screen.queryByLabelText('Coupon savings pts 1')).toBeNull();

  fireEvent.click(screen.getByLabelText('Use points'));
  for (const label of ['Total (points)', 'Nightly (points)', 'Due at booking (points)', 'Coupon savings pts 1']) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
  type('Total (points)', '90000');
  type('Coupon savings pts 1', '300');
  expect(onValue).toHaveBeenLastCalledWith(expect.objectContaining({ pricePoints: '90000' }));

  fireEvent.click(screen.getByLabelText('Use points'));
  expect(screen.queryByLabelText('Total (points)')).toBeNull();
  expect(onValue).toHaveBeenLastCalledWith(expect.objectContaining({
    pricePoints: '',
    coupons: [expect.objectContaining({ savingsPoints: '' })],
  }));
});

it('starts ticked when the draft already has points', () => {
  renderWithMantine(<Harness initial={{ ...emptyStayDraft(), pricePoints: '90000' }} />);
  expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(true);
  expect((screen.getByLabelText('Total (points)') as HTMLInputElement).value).toBe('90000');
});
```

In `BookingFields.test.tsx`, in the test `'uses the car wording with CAR_LABELS'`, add `fireEvent.click(screen.getByLabelText('Use points'));` before the `Daily (points)` assertion and add `fireEvent` to the `@testing-library/react` import.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/StayBookingFields.test.tsx client/src/__tests__/BookingFields.test.tsx`
Expected: FAIL (no "Use points" checkbox).

- [ ] **Step 3: Implement `PriceSection`**

In `BookingFields.tsx` add imports:

```tsx
import { BookingDraft, bookingDraftHasPoints, bookingDraftWithoutPoints } from '../utils/bookingDraft';
import { PointsControl, usePointsToggle } from '../utils/pointsToggle';
import { PointsToggle } from './PointsToggle';
```

(replacing the existing `BookingDraft` import from `'../utils/bookingDraft'`). Replace `PriceSection`:

```tsx
// The quote as the booking site shows it, then what is actually paid. A planned element shows only the quote.
// Points inputs sit behind "Use points". A parent that also shows a first payment passes `pointsToggle` to share one checkbox.
export function PriceSection<D extends BookingDraft>(props: SectionProps<D> & { planned?: boolean; pointsToggle?: PointsControl }) {
  const { draft, planned = false, labels = STAY_LABELS } = props;
  const uid = useId();
  const set = useSetter(props);
  const ownToggle = usePointsToggle({
    hasPoints: bookingDraftHasPoints(draft),
    clear: () => props.onChange(bookingDraftWithoutPoints(draft)),
  });
  const points = props.pointsToggle ?? ownToggle;
  return (
    <FormSection title="Price">
      <PointsToggle control={points} />
      <Text size="sm" fw={600}>Quote</Text>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-cash`} label="Total (cash)" type="number" step="0.01" value={draft.priceCash} onChange={e => set('priceCash', e.currentTarget.value)} />
        {points.show && (
          <TextInput id={`${uid}-points`} label="Total (points)" type="number" step="1" value={draft.pricePoints} onChange={e => set('pricePoints', e.currentTarget.value)} />
        )}
      </Group>
      <Group grow gap="xs" align="flex-start">
        <TextInput id={`${uid}-rate-cash`} label={`${labels.rateUnit} (cash)`} type="number" step="0.01" value={draft.rateCash} onChange={e => set('rateCash', e.currentTarget.value)} />
        {points.show && (
          <TextInput id={`${uid}-rate-points`} label={`${labels.rateUnit} (points)`} type="number" step="1" value={draft.ratePoints} onChange={e => set('ratePoints', e.currentTarget.value)} />
        )}
      </Group>
      <Text size="xs" c="dimmed">{labels.rateHelp}</Text>
      <TextInput id={`${uid}-rate-notes`} label="Rate options" placeholder={labels.rateNotesPlaceholder}
        value={draft.rateNotes} onChange={e => set('rateNotes', e.currentTarget.value)} />
      <Text size="sm" fw={600} mt={4}>Coupons</Text>
      <CouponsEditor coupons={draft.coupons} onChange={coupons => set('coupons', coupons)} showPoints={points.show} />
      {!planned && <PriceEntry value={draft.price} onChange={price => set('price', price)} labels={labels} showPoints={points.show} />}
    </FormSection>
  );
}
```

`LodgingStayForm.tsx` and `CarRentalForm.tsx`: add `import { PointsControl } from '../utils/pointsToggle';`, add `/** Shared "Use points" state when a parent also shows a first payment. */ pointsToggle?: PointsControl;` to the props interface, destructure it, and pass `pointsToggle={pointsToggle}` to `<PriceSection ... />`.

- [ ] **Step 4: Run the stay/car test files and fix any that type into points**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/StayBookingFields.test.tsx client/src/__tests__/BookingFields.test.tsx client/src/__tests__/LodgingStayForm.test.tsx client/src/__tests__/CarRentalForm.test.tsx client/src/__tests__/LodgingDetailsTab.test.tsx client/src/__tests__/CarDetailsTab.test.tsx client/src/__tests__/lodgingDrafts.test.ts`
Expected: PASS. For any other failure caused by a missing points input, tick "Use points" in that test first (or give its fixture non-zero points so the box starts ticked).

- [ ] **Step 5: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "BookingFields|LodgingStayForm|CarRentalForm"` (expect no output).

```bash
git add client/src/components client/src/__tests__
git commit -m "feat: Use points checkbox for stay and car prices

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 5: Flight `BookingForm`

**Files:**
- Modify: `client/src/components/BookingForm.tsx`
- Test: `client/src/__tests__/BookingCard.test.tsx`

- [ ] **Step 1: Write the failing tests**

In `BookingCard.test.tsx`, in the existing test `'saves one per-person price per ticked flight'`, add `await user.click(screen.getByLabelText('Use points'));` immediately before the `user.type(... '2 legs points'), '12000')` line. In the existing edit test that expects `'12000'` in the points input (around line 333), add `expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(true);` before that assertion. Then add (use the same `renderCard`/`api` helpers and `user` setup as the neighboring tests):

```tsx
it('hides every points input until "Use points" is ticked', async () => {
  const user = userEvent.setup();
  renderCard();
  await user.click(screen.getByRole('button', { name: '+ Booking' }));
  expect(screen.queryByLabelText('DEN → MCO · Aug 29 · 2 legs points')).toBeNull();
  expect(screen.queryByLabelText('Advertised per person (points)')).toBeNull();
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  await user.click(screen.getByLabelText('Use points'));
  expect(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points')).toBeTruthy();
  expect(screen.getByLabelText('Advertised per person (points)')).toBeTruthy();
  expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
}, 15000);

it('unticking "Use points" clears the typed points', async () => {
  const user = userEvent.setup();
  renderCard();
  await user.click(screen.getByRole('button', { name: '+ Booking' }));
  await user.click(screen.getByLabelText('Use points'));
  await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points'), '12000');
  await user.type(screen.getByLabelText('Advertised per person (points)'), '750');
  await user.click(screen.getByLabelText('Use points'));
  expect(screen.queryByLabelText('DEN → MCO · Aug 29 · 2 legs points')).toBeNull();
  await user.click(screen.getByLabelText('Use points'));
  expect((screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs points') as HTMLInputElement).value).toBe('');
  expect((screen.getByLabelText('Advertised per person (points)') as HTMLInputElement).value).toBe('');
}, 15000);

it('records a cash-only first payment that includes the add-on', async () => {
  const user = userEvent.setup();
  renderCard();
  await user.click(screen.getByRole('button', { name: '+ Booking' }));
  await user.type(screen.getByLabelText('DEN → MCO · Aug 29 · 2 legs cash'), '724.99');
  await user.click(screen.getByRole('button', { name: '+ Add-on' }));
  await user.type(screen.getByLabelText('Add-on 1 name'), 'Trip protection');
  await user.type(screen.getByLabelText('Add-on 1 cash'), '68.44');
  expect((screen.getByLabelText('Amount (cash)') as HTMLInputElement).value).toBe('1586.86');
  expect(screen.getByText('Total (2 travelers): $1,586.86')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Save booking' }));
  await waitFor(() => expect(api.createBooking).toHaveBeenCalled());
  const payload = api.createBooking.mock.calls[0][1];
  expect(payload.journeyPrices).toEqual([expect.objectContaining({ elementId: 'el-1', priceCash: 724.99 })]);
  expect(payload.journeyPrices[0].pricePoints).toBeFalsy();
  expect(payload.firstTransaction).toEqual({ transactionDate: expect.any(String), paymentMethodId: null });
}, 15000);
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/BookingCard.test.tsx`
Expected: FAIL (no "Use points" checkbox).

- [ ] **Step 3: Implement**

In `BookingForm.tsx` add imports:

```tsx
import { PointsToggle } from './PointsToggle';
import { usePointsToggle } from '../utils/pointsToggle';
```

Extend existing imports: `firstPaymentHasPoints, firstPaymentWithoutPoints` from `'../utils/priceEntry'`; `gridHasPoints, gridWithoutPoints` from `'../utils/journeyPrices'`; `flightInfoHasPoints, flightInfoWithoutPoints` from `'../utils/flightBookingInfo'`.

After the `firstPayment` state (all of `info`, `grid`, `firstPayment` are declared by then) add:

```tsx
  const points = usePointsToggle({
    hasPoints: gridHasPoints(grid) || flightInfoHasPoints(info) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      setGrid(gridWithoutPoints(grid));
      setInfo(flightInfoWithoutPoints(info));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
  });
```

Change the pricing JSX:

```tsx
      <Box mt="sm">
        <PointsToggle control={points} />
      </Box>
      <Box mt="sm">
        <AdvertisedPriceFields value={info} onChange={setInfo} comparison={fareComparison(priced, info.advertisedCash)} showPoints={points.show} />
      </Box>
      <Box mt="sm">
        <JourneyPriceGrid
          ...existing props...
          showPoints={points.show}
        />
      </Box>
```

and `<FirstPaymentFields value={firstPayment} onChange={setFirstPayment} dues={dues} showPoints={points.show} />`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/BookingCard.test.tsx`
Expected: PASS (new and existing). Fix any other existing assertion in the file that needed a points input by ticking "Use points" first.

- [ ] **Step 5: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "BookingForm"` (expect no output).

```bash
git add client/src/components/BookingForm.tsx client/src/__tests__/BookingCard.test.tsx
git commit -m "feat: Use points checkbox on the flight booking form

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 6: Rebook and mark-booked (`NewBookingFields`)

**Files:**
- Modify: `client/src/components/NewBookingFields.tsx`
- Test: `client/src/__tests__/RebookModal.test.tsx`, `MarkBookedModal.test.tsx`, `NewBookingFields.car.test.tsx`

- [ ] **Step 1: Write the failing tests**

In `RebookModal.test.tsx` add (inside the `describe`):

```tsx
it('hides points for a cash-only stay until "Use points" is ticked', async () => {
  renderModal(stayBooking, [stay]);
  await screen.findByText('Rebook H-1', { selector: 'h2' });
  expect((screen.getByLabelText('Use points') as HTMLInputElement).checked).toBe(false);
  expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  fireEvent.click(screen.getByLabelText('Use points'));
  expect(screen.getByLabelText('Due at booking (points)')).toBeTruthy();
  expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
});

it('starts ticked for a flight that has points; unticking rebooks it cash only', async () => {
  (tripApi.rebookBooking as any).mockResolvedValue({ id: 'b9' });
  renderModal(flightBooking, [flight]);
  const box = await screen.findByLabelText('Use points') as HTMLInputElement;
  expect(box.checked).toBe(true);
  fireEvent.click(box);
  expect(screen.queryByLabelText('MCI → SAN points')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Rebook' }));
  await waitFor(() => expect(tripApi.rebookBooking).toHaveBeenCalled());
  const sent = (tripApi.rebookBooking as any).mock.calls[0][2].booking;
  expect(sent.journeyPrices).toEqual([expect.objectContaining({ elementId: 'out', priceCash: 5.6 })]);
  expect(sent.journeyPrices[0].pricePoints).toBeFalsy();
});
```

In `MarkBookedModal.test.tsx` and `NewBookingFields.car.test.tsx`, run the suites after the implementation and tick "Use points" where a test types into a points input whose fixture has no points.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/RebookModal.test.tsx`
Expected: the two new tests FAIL.

- [ ] **Step 3: Implement**

In `NewBookingFields.tsx` add imports:

```tsx
import { PointsToggle } from './PointsToggle';
import { usePointsToggle } from '../utils/pointsToggle';
```

and add `newBookingHasPoints, newBookingWithoutPoints` to the `'../utils/newBookingDraft'` import. At the top of `NewBookingFields`, before `const payment`:

```tsx
  const points = usePointsToggle({
    hasPoints: newBookingHasPoints(value),
    clear: () => onChange(newBookingWithoutPoints(value)),
  });
```

Then:
- `payment` becomes `<FirstPaymentFields value={value.first} onChange={first => onChange({ ...value, first })} dues={newBookingDues(value)} showPoints={points.show} />`.
- Both `PriceSection` usages (stay and car) get `pointsToggle={points}`.
- In the flight branch, add `<PointsToggle control={points} />` immediately before `<AdvertisedPriceFields>`, and pass `showPoints={points.show}` to `AdvertisedPriceFields` and `JourneyPriceGrid`.

- [ ] **Step 4: Run the lifecycle suites**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/RebookModal.test.tsx client/src/__tests__/MarkBookedModal.test.tsx client/src/__tests__/NewBookingFields.car.test.tsx client/src/__tests__/ElementActions.test.tsx`
Expected: PASS. Fix remaining failures by ticking "Use points" in tests whose fixtures have no points.

- [ ] **Step 5: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "NewBookingFields"` (expect no output).

```bash
git add client/src/components/NewBookingFields.tsx client/src/__tests__
git commit -m "feat: Use points checkbox when rebooking or marking booked

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 7: Add lodging and add car rental dialogs

**Files:**
- Modify: `client/src/components/AddLodgingDialog.tsx`, `AddCarRentalDialog.tsx`
- Test: `client/src/__tests__/AddLodgingDialog.test.tsx`, `AddCarRentalDialog.test.tsx`

One checkbox covers the form's price and the dialog's first payment, so the dialog owns the hook. `resetKey: opened` forgets a tick when the dialog is closed and reopened.

- [ ] **Step 1: Write the failing tests**

In `AddLodgingDialog.test.tsx`:

```tsx
it('hides points for the price and the first payment until "Use points" is ticked', async () => {
  renderWithMantine(<AddLodgingDialog tripId="t1" opened destinations={[]} onClose={() => {}} onCreated={() => {}} />);
  expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  await userEvent.click(screen.getByLabelText('Use points'));
  expect(screen.getByLabelText('Due at booking (points)')).toBeTruthy();
  expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
  await userEvent.click(screen.getByLabelText('Use points'));
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
});
```

In `AddCarRentalDialog.test.tsx` add the same test, using the same `render` call (props) as the first test in that file; the labels are identical (`'Due at booking (points)'`, `'Amount (points)'`, `'Use points'`).

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/AddLodgingDialog.test.tsx client/src/__tests__/AddCarRentalDialog.test.tsx`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement (both dialogs)**

Add imports (adjust existing ones):

```tsx
import { usePointsToggle } from '../utils/pointsToggle';
import { bookingDraftHasPoints, bookingDraftWithoutPoints } from '../utils/bookingDraft';
```

and `firstPaymentHasPoints, firstPaymentWithoutPoints` to the `'../utils/priceEntry'` import. After the `firstPayment` / `initialFirstPayment` state lines add:

```tsx
  const points = usePointsToggle({
    hasPoints: bookingDraftHasPoints(draft) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      setDraft(bookingDraftWithoutPoints(draft));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
    resetKey: opened,
  });
```

Pass `pointsToggle={points}` to `<LodgingStayForm ... />` / `<CarRentalForm ... />` and `showPoints={points.show}` to `<FirstPaymentFields ... />`.

- [ ] **Step 4: Run to verify they pass**

Run the Step 2 command. Expected: PASS. Fix any existing test in those files that types points by ticking "Use points" first.

- [ ] **Step 5: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "AddLodgingDialog|AddCarRentalDialog"` (expect no output).

```bash
git add client/src/components client/src/__tests__
git commit -m "feat: Use points checkbox when adding lodging or a car rental

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 8: Activities

**Files:**
- Modify: `client/src/components/ActivityForm.tsx`, `AddActivityDialog.tsx`, `ActivityDetailsTab.tsx`
- Test: `client/src/__tests__/ActivityForm.test.tsx`, `AddActivityDialog.test.tsx`, `ActivityDetailsTab.test.tsx`

`ActivityForm` owns its toggle unless a parent passes `pointsToggle` (the add dialog and the details tab in "Mark as booked" also show a first payment).

- [ ] **Step 1: Write the failing tests**

In `ActivityForm.test.tsx` (uses the file's `Harness`, `latest` and `input`):

```tsx
it('hides points until "Use points" is ticked, and unticking clears them', async () => {
  renderWithMantine(<Harness />);
  expect(screen.queryByLabelText('Quote total (points)')).toBeNull();
  expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
  await userEvent.click(screen.getByLabelText('Use points'));
  fireEvent.change(input('Quote total (points)'), { target: { value: '5000' } });
  fireEvent.change(input('Due at booking (points)'), { target: { value: '5000' } });
  expect(latest.pricePoints).toBe('5000');
  await userEvent.click(screen.getByLabelText('Use points'));
  expect(screen.queryByLabelText('Quote total (points)')).toBeNull();
  expect(latest.pricePoints).toBe('');
  expect(latest.price.atBookingPoints).toBe('');
});
```

In `AddActivityDialog.test.tsx` (the file already mocks `tripApi` and `paymentMethodApi`; use the same `render` call as its first test):

```tsx
it('hides points for the price and the first payment until "Use points" is ticked', async () => {
  renderWithMantine(<AddActivityDialog tripId="t1" opened participants={[]} onClose={() => {}} onCreated={() => {}} />);
  expect(screen.queryByLabelText('Due at booking (points)')).toBeNull();
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  await userEvent.click(screen.getByLabelText('Use points'));
  expect(screen.getByLabelText('Due at booking (points)')).toBeTruthy();
  expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/ActivityForm.test.tsx client/src/__tests__/AddActivityDialog.test.tsx`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement `ActivityForm`**

Add imports:

```tsx
import { PointsControl, usePointsToggle } from '../utils/pointsToggle';
import { PointsToggle } from './PointsToggle';
```

and `activityHasPoints, activityWithoutPoints` to the `'../utils/activityDraft'` import. Add `/** Shared "Use points" state when a parent also shows a first payment. */ pointsToggle?: PointsControl;` to `ActivityFormProps`, destructure it, and after `const set = ...`:

```tsx
  const ownToggle = usePointsToggle({
    hasPoints: activityHasPoints(draft),
    clear: () => onChange(activityWithoutPoints(draft)),
  });
  const points = pointsToggle ?? ownToggle;
```

In the visible-price branch (the `<>` after `priceHidden ? (...) : (`), render `<PointsToggle control={points} />` as its first child. Wrap the two points inputs in `{points.show && (...)}`: "Quote total (points)" and "Due at booking (points)" (the latter inside the non-per-person `SimpleGrid`; use `cols={points.show ? 2 : 1}` on both `SimpleGrid`s). Pass `showPoints={points.show}` to `JourneyPriceGrid`.

- [ ] **Step 4: Implement `AddActivityDialog` and `ActivityDetailsTab`**

`AddActivityDialog.tsx`: add imports (`usePointsToggle`, `activityHasPoints`, `activityWithoutPoints`, `firstPaymentHasPoints`, `firstPaymentWithoutPoints`), then after the `initialFirstPayment` line:

```tsx
  const points = usePointsToggle({
    hasPoints: activityHasPoints(draft) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      setDraft(activityWithoutPoints(draft));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
    resetKey: opened,
  });
```

Pass `pointsToggle={points}` to `<ActivityForm ... />` and `showPoints={points.show}` to `<FirstPaymentFields ... />`.

`ActivityDetailsTab.tsx`: same imports; after the `firstPayment` state (line ~78):

```tsx
  const points = usePointsToggle({
    hasPoints: Boolean(draft && activityHasPoints(draft)) || firstPaymentHasPoints(firstPayment),
    clear: () => {
      if (draft) setDraft(activityWithoutPoints(draft));
      setFirstPayment(firstPaymentWithoutPoints(firstPayment));
    },
    resetKey: draft === null,
  });
```

Pass `pointsToggle={points}` to `<ActivityForm ... />` and `showPoints={points.show}` to its `<FirstPaymentFields ... />`.

- [ ] **Step 5: Run the activity suites**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/ActivityForm.test.tsx client/src/__tests__/AddActivityDialog.test.tsx client/src/__tests__/ActivityDetailsTab.test.tsx client/src/__tests__/activityDraft.test.ts`
Expected: PASS. Fix any existing test that types points by ticking "Use points" first.

- [ ] **Step 6: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "ActivityForm|AddActivityDialog|ActivityDetailsTab"` (expect no output).

```bash
git add client/src/components client/src/__tests__
git commit -m "feat: Use points checkbox for activities

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 9: Cancel/refund and transaction modals

**Files:**
- Modify: `client/src/components/CancelFields.tsx`, `TransactionFormModal.tsx`
- Test: `client/src/__tests__/CancelBookingModal.test.tsx`, `TransactionFormModal.test.tsx`

The refund checkbox is labelled "Refund includes points" so it differs from the "Use points" box for the new booking inside the rebook modal.

- [ ] **Step 1: Write the failing tests**

`CancelBookingModal.test.tsx`:

```tsx
it('hides the refund points unless the booking was paid in points', async () => {
  renderModal();
  await screen.findByText('Cancel booking ABC123', { selector: 'h2' });
  expect(screen.queryByLabelText('Refund (points)')).toBeNull();
  fireEvent.click(screen.getByLabelText('Refund includes points'));
  expect(screen.getByLabelText('Refund (points)')).toBeTruthy();
});

it('starts ticked, with the points pre-filled, when points were paid', async () => {
  renderModal({ booking: { ...booking, actualTotalPoints: 9000 } });
  await screen.findByText('Cancel booking ABC123', { selector: 'h2' });
  expect((screen.getByLabelText('Refund includes points') as HTMLInputElement).checked).toBe(true);
  expect((screen.getByLabelText('Refund (points)') as HTMLInputElement).value).toBe('9000');
});
```

`TransactionFormModal.test.tsx` (inside the `describe('TransactionFormModal', ...)`):

```tsx
it('hides points until "Use points" is ticked', async () => {
  renderModal();
  await screen.findByText('Add transaction', { selector: 'h2' });
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  fireEvent.click(screen.getByLabelText('Use points'));
  expect(screen.getByLabelText('Amount (points)')).toBeTruthy();
});

it('starts ticked for a transaction with points, and unticking saves it cash only', async () => {
  (tripApi.updateBookingTransaction as any).mockResolvedValue({});
  renderModal({ transaction: txn });
  const box = await screen.findByLabelText('Use points') as HTMLInputElement;
  expect(box.checked).toBe(true);
  fireEvent.click(box);
  expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(tripApi.updateBookingTransaction).toHaveBeenCalledWith(
    'trip-1', 'b1', 't1', expect.objectContaining({ amountCash: 5, amountPoints: 0 }),
  ));
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/CancelBookingModal.test.tsx client/src/__tests__/TransactionFormModal.test.tsx`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement `CancelFields`**

Add imports `import { hasPoints, usePointsToggle } from '../utils/pointsToggle';` and `import { PointsToggle } from './PointsToggle';`. After `const set = ...`:

```tsx
  const points = usePointsToggle({
    hasPoints: hasPoints(value.refundPoints),
    clear: () => onChange({ ...value, refundPoints: '' }),
  });
```

Inside the `!value.noRefund` block, render `<PointsToggle control={points} label="Refund includes points" />` before the `SimpleGrid`, and wrap the "Refund (points)" `TextInput` in `{points.show && (...)}`.

- [ ] **Step 4: Implement `TransactionFormModal`**

Add the same two imports. After `const set = ...`:

```tsx
  const points = usePointsToggle({
    hasPoints: hasPoints(form.amountPoints),
    clear: () => set('amountPoints', ''),
    resetKey: opened ? (transaction?.id ?? 'new') : null,
  });
```

Render `<PointsToggle control={points} />` as the first child inside the modal body, after the error alert and before the `SimpleGrid`, and wrap the `${amountLabel} (points)` `TextInput` in `{points.show && (...)}`.

- [ ] **Step 5: Run to verify they pass**

Run: `npx vitest --run --maxWorkers=2 --minWorkers=1 client/src/__tests__/CancelBookingModal.test.tsx client/src/__tests__/TransactionFormModal.test.tsx client/src/__tests__/RebookModal.test.tsx client/src/__tests__/BookingTransactionList.test.tsx client/src/__tests__/cancelDraft.test.ts`
Expected: PASS.

- [ ] **Step 6: Type-check and commit**

Run: `npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -E "CancelFields|TransactionFormModal"` (expect no output).

```bash
git add client/src/components client/src/__tests__
git commit -m "feat: Use points checkbox for refunds and transactions

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 10: Docs, wiring audit and full verification

**Files:**
- Modify: `client/src/components/ComponentUsage.md`, `docs/superpowers/specs/2026-12-03-use-points-toggle-design.md`

- [ ] **Step 1: Wiring audit**

Run: `grep -rnE "\(points\)|points\`|Savings pts|Coupon savings pts" client/src/components --include=*.tsx | grep -v __tests__`
For each hit confirm the input sits inside a `{... && (` guard driven by a `PointsControl.show` or a `showPoints` prop. Any unguarded points input is a bug: wire it up.

- [ ] **Step 2: Update `ComponentUsage.md`**

Read the existing entries (for example `FirstPaymentFields`, `PriceEntry`, `JourneyPriceGrid`) and match their format. Add:
- A `PointsToggle` entry: the "Use points" checkbox, used by `BookingForm`, `NewBookingFields`, `PriceSection` (`BookingFields`), `ActivityForm`, `CancelFields`, `TransactionFormModal`.
- A line on each of `JourneyPriceGrid`, `AdvertisedPriceFields`, `FirstPaymentFields`, `PriceEntry`, `CouponsEditor`: takes `showPoints` (default true) and hides its points inputs when false.
- A note on `PriceSection`, `LodgingStayForm`, `CarRentalForm` and `ActivityForm`: take an optional `pointsToggle` so a parent that also shows a first payment shares one checkbox.

`client/src/APIUsage.md` is unaffected (no new API helpers).

- [ ] **Step 3: Update the spec**

In `docs/superpowers/specs/2026-12-03-use-points-toggle-design.md`, under "Shared pieces", add: `usePointsToggle({ hasPoints, clear, resetKey? })` returns a `PointsControl` (`{ show, onChange }`); `show` stays true while points exist so a hidden value can't be saved; `resetKey` forgets a tick for a new edit session or a reopened dialog. Under the forms table, change the `CancelFields` row's checkbox label to "Refund includes points" (so it differs from the new booking's "Use points" in the rebook modal). Fix the Docs section sentence to read: "Update `client/src/components/ComponentUsage.md`; `APIUsage.md` is unaffected."

- [ ] **Step 4: Full client verification**

Run each (they may be split to avoid timeouts):

```bash
npx vitest --run --maxWorkers=2 --minWorkers=1 client/src
npx tsc -p client/tsconfig.json --noEmit 2>&1 | grep -c "error TS"
npx tsc -p tsconfig.build.json --noEmit
```

Expected: all client tests PASS (including `AddItemsDrawer` and `PackingListsSideBySide.fillViewport` now that `fuse.js` is installed); the `error TS` count equals the Task 1 baseline; the server build check is clean. If a test fails because it types into a points input of an owner form, tick "Use points" first in that test.

- [ ] **Step 5: Manual check on the running dev server (port 3000)**

On `http://localhost:3000`, with the flight booking form:
1. Open "+ Booking" on a flight: no Points inputs anywhere (advertised, price grid, first payment); "Use points" unchecked.
2. Add a $68.44 add-on: the "Total" and the first payment's "Amount (cash)" both include it, with no points shown.
3. Tick "Use points", type points, untick: points inputs vanish and retick shows them empty.
4. Edit an existing booking with points: the box starts ticked and values show.
5. Spot-check an add-stay dialog, the add-payment modal and the cancel modal.

- [ ] **Step 6: Commit**

```bash
git add client/src/components/ComponentUsage.md docs/superpowers/specs/2026-12-03-use-points-toggle-design.md
git commit -m "docs: document the Use points toggle

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```
