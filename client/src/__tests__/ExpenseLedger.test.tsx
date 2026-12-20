// client/src/__tests__/ExpenseLedger.test.tsx
/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, screen, fireEvent, within } from '@testing-library/react';
import { renderWithMantine, setMobileViewport } from '../test-utils/renderWithMantine';
import { makeBookingTransaction, makeTransaction } from '../test-utils/transactions';
import { ExpenseLedger } from '../components/ExpenseLedger';

const rows = [
  makeBookingTransaction({ id: 'b1', transactionDate: '2026-09-28', amountCash: 149.66, cost: 149.66, paymentMethodNickname: 'Amex 1001' }),
  makeBookingTransaction({
    id: 'b2', bookingId: 'b2', elementId: 'el-2', label: 'Hyatt House', transactionDate: '2026-09-28',
    amountCash: 0, amountPoints: 25000, loyaltyProgramId: 'hy', loyaltyProgramName: 'World of Hyatt', cost: 0,
  }),
  makeTransaction({
    id: 'e1', label: 'Café de Flore', item: 'Café de Flore', transactionDate: '2026-09-30', amountCash: 13.53,
    foreignCurrency: 'EUR', foreignAmount: 12.5, exchangeRate: 1.0824, fxFeeCash: 0.41, cost: 13.94,
    paymentMethodNickname: 'Visa 2002', notes: 'Lunch',
  }),
  makeTransaction({
    id: 'w1', kind: 'withdrawal', label: 'ATM withdrawal', item: 'ATM withdrawal', categoryId: 'cw', categoryName: 'Cash withdrawal',
    transactionDate: '2026-10-01', amountCash: 216.2, withdrawalMode: 'track', otherFeesCash: 5, otherFeesLabel: 'ATM fee', cost: 5,
  }),
  makeBookingTransaction({
    id: 'r1', kind: 'refund', bookingId: 'b3', elementId: null, label: 'Southwest', categoryId: 'flight', categoryName: 'Flight',
    transactionDate: '2026-10-02', amountCash: 50, cost: -50,
  }),
];

function renderLedger(mobile = false) {
  setMobileViewport(mobile);
  const onOpen = vi.fn();
  const onOpenBooking = vi.fn();
  renderWithMantine(<ExpenseLedger rows={rows} onOpen={onOpen} onOpenBooking={onOpenBooking} onToggleReconciled={vi.fn()} />);
  return { onOpen, onOpenBooking };
}

describe('ExpenseLedger — desktop', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it('shows one row per transaction with the ledger columns', () => {
    renderLedger();
    const table = screen.getByRole('table', { name: 'Expenses' });
    for (const h of ['Date', 'Item', 'Category', 'Amount', 'Payment method', 'Notes']) {
      expect(within(table).getByRole('columnheader', { name: h })).toBeTruthy();
    }
    const cafe = screen.getByText('Café de Flore').closest('tr')!;
    expect(within(cafe).getByText('9/30')).toBeTruthy();
    expect(within(cafe).getByText('Food')).toBeTruthy();
    expect(within(cafe).getByText('$13.94')).toBeTruthy();
    expect(within(cafe).getByText('€12.50 @ 1.0824 = $13.53 + $0.41 FX fee')).toBeTruthy();
    expect(within(cafe).getByText('Visa 2002')).toBeTruthy();
    expect(within(cafe).getByText('Lunch')).toBeTruthy();
  });

  it('shows points as a chip without $0 and refunds as negative', () => {
    renderLedger();
    const hyatt = screen.getByText('Hyatt House').closest('tr')!;
    expect(within(hyatt).getByText('25,000 World of Hyatt')).toBeTruthy();
    expect(within(hyatt).queryByText('$0.00')).toBeNull();
    const refund = screen.getByText('Southwest').closest('tr')!;
    expect(within(refund).getByText('-$50.00')).toBeTruthy();
    expect(within(refund).getByText('Refund')).toBeTruthy();
  });

  it('shows a tracked withdrawal as its fees with the cash struck through', () => {
    renderLedger();
    const atm = screen.getByText('ATM withdrawal').closest('tr')!;
    expect(within(atm).getByText('$5.00')).toBeTruthy();
    expect(within(atm).getByText('$216.20').style.textDecoration).toBe('line-through');
    expect(within(atm).getByText(/tracking cash/)).toBeTruthy();
    expect(within(atm).getByText('+$216.20 cash · $5.00 ATM fee')).toBeTruthy();
  });

  it('marks booking rows and opens the booking without editing the row', () => {
    const { onOpen, onOpenBooking } = renderLedger();
    const hotel = screen.getByText('Coast Hotel').closest('tr')!;
    expect(within(hotel).getByRole('img', { name: 'Booking' })).toBeTruthy();
    fireEvent.click(within(hotel).getByRole('button', { name: 'Open booking' }));
    expect(onOpenBooking).toHaveBeenCalledWith('el-1');
    expect(onOpen).not.toHaveBeenCalled();
    const refund = screen.getByText('Southwest').closest('tr')!;
    expect(within(refund).queryByRole('button', { name: 'Open booking' })).toBeNull();
  });

  it('opens a row for editing when clicked', () => {
    const { onOpen } = renderLedger();
    fireEvent.click(screen.getByRole('button', { name: 'Café de Flore' }));
    expect(onOpen).toHaveBeenCalledWith(rows[2]);
  });

  it('totals the rows with points per program in the footer', () => {
    renderLedger();
    const footer = screen.getByText('Total (5)').closest('tfoot')!;
    expect(within(footer).getByText('$118.60')).toBeTruthy();
    expect(within(footer).getByText('25,000 World of Hyatt')).toBeTruthy();
  });
});

describe('ExpenseLedger — footer rows', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it('totals only totalRows while still listing every row', () => {
    const [, , cafe, withdrawal] = rows;
    renderWithMantine(<ExpenseLedger rows={[cafe, withdrawal]} totalRows={[withdrawal]} onOpen={vi.fn()} onOpenBooking={vi.fn()} onToggleReconciled={vi.fn()} />);
    expect(screen.getByText('Café de Flore')).toBeTruthy();
    const footer = screen.getByText('Total (1)').closest('tfoot')!;
    expect(within(footer).getByText('$5.00')).toBeTruthy();
    expect(screen.queryByText('Total (2)')).toBeNull();
  });
});

describe('ExpenseLedger — mobile', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it('groups cards by day', () => {
    const { onOpen } = renderLedger(true);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('Mon, Sep 28')).toBeTruthy();
    expect(screen.getByText('Wed, Sep 30')).toBeTruthy();
    expect(screen.getAllByTestId('expense-card')).toHaveLength(5);
    expect(screen.getByText('Food · Visa 2002 · Lunch')).toBeTruthy();
    fireEvent.click(screen.getByText('Food · Visa 2002 · Lunch'));
    expect(onOpen).toHaveBeenCalledWith(rows[2]);
    expect(screen.getByText('Total (5)')).toBeTruthy();
  });
});

describe('ExpenseLedger — receipt-first rows', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  const grab = makeTransaction({
    id: 'p1', item: 'Grab', label: 'Grab', transactionDate: '2026-12-14', amountCash: 0, cost: 0,
    foreignCurrency: 'SGD', foreignAmount: 20, usdPending: true, pendingForeign: { currency: 'SGD', amount: 20 },
    needsAttention: true, tipTransactionId: 'tip1',
  });
  const tip = makeTransaction({
    id: 'tip1', item: 'Grab', label: 'Grab', parentTransactionId: 'p1', transactionDate: '2026-12-15', amountCash: 2.24, cost: 2.24,
    foreignCurrency: 'SGD', foreignAmount: 3, exchangeRate: 0.7467, rateSource: 'entered', fxFeeCash: 0.05, fxFeeRefund: 'expected',
    feesAwaitingRefund: { usd: 0.05, foreign: null },
  });
  const show = (mobile = false) => {
    setMobileViewport(mobile);
    renderWithMantine(<ExpenseLedger rows={[grab, tip]} onOpen={vi.fn()} onOpenBooking={vi.fn()} onToggleReconciled={vi.fn()} />);
  };

  it('flags rows needing attention and shows the receipt amount while USD is pending', () => {
    show();
    const row = screen.getByRole('button', { name: 'Grab' }).closest('tr')!;
    expect(within(row).getByRole('img', { name: /Needs attention/ })).toBeTruthy();
    expect(within(row).getByText('SGD 20.00').style.fontStyle).toBe('italic');
    expect(within(row).getByText('USD not entered')).toBeTruthy();
    expect(within(row).queryByText('$0.00')).toBeNull();
  });

  it('nests a tip right under its expense', () => {
    show();
    const trs = screen.getAllByRole('row');
    const parent = screen.getByRole('button', { name: 'Grab' }).closest('tr')!;
    const next = trs[trs.indexOf(parent) + 1];
    expect(within(next).getByRole('button', { name: '↳ Tip' })).toBeTruthy();
    expect(within(next).getByText('SGD 3.00 @ 0.7467 = $2.24 + $0.05 FX fee (refund expected)')).toBeTruthy();
    expect(within(next).queryByRole('img', { name: /Needs attention/ })).toBeNull();
  });

  it('adds pending and awaiting-refund lines to the footer', () => {
    show();
    const footer = screen.getByText('Total (2)').closest('tfoot')!;
    expect(within(footer).getByText('$2.24')).toBeTruthy();
    expect(within(footer).getByText('+ 1 not yet in USD (SGD 20.00)')).toBeTruthy();
    expect(within(footer).getByText('Fees awaiting refund: $0.05')).toBeTruthy();
  });

  it("keeps a tip in its expense's day on mobile, with the tip's own date", () => {
    show(true);
    expect(screen.getByText('Mon, Dec 14')).toBeTruthy();
    expect(screen.queryByText('Tue, Dec 15')).toBeNull();
    expect(screen.getAllByTestId('expense-card')).toHaveLength(2);
    expect(screen.getByText('Dec 15 · Food')).toBeTruthy();
  });
});

describe('ExpenseLedger — collapsible days', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); localStorage.clear(); vi.useRealTimers(); });

  const days = [
    makeTransaction({ id: 'd1', label: 'Breakfast', transactionDate: '2026-12-10', cost: 5 }),
    makeTransaction({ id: 'd2', label: 'Museum', transactionDate: '2026-12-11', cost: 20 }),
    makeTransaction({ id: 'd3', label: 'Dinner', transactionDate: '2026-12-12', cost: 30 }),
  ];
  const show = (props = {}) => renderWithMantine(
    <ExpenseLedger rows={days} tripId="t1" onOpen={vi.fn()} onOpenBooking={vi.fn()} onToggleReconciled={vi.fn()} {...props} />,
  );
  const today = (d: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${d}T12:00:00`) });

  it('collapses a day from its heading and shows the day total', () => {
    show();
    expect(screen.getByText('1 item · $20.00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Fri, Dec 11/ }));
    expect(screen.queryByText('Museum')).toBeNull();
    expect(screen.getByText('Breakfast')).toBeTruthy();
  });

  it('hides all, shows all and shows only today', () => {
    today('2026-12-11');
    show();
    expect(screen.getByText('Museum')).toBeTruthy();
    expect(screen.queryByText('Breakfast')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByText('Breakfast')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide all' }));
    expect(screen.queryByText('Museum')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Today only' }));
    expect(screen.getByText('Museum')).toBeTruthy();
    expect(screen.queryByText('Dinner')).toBeNull();
  });

  it('pins today to the top unless unpinned, and remembers the choice', () => {
    today('2026-12-12');
    const { unmount } = show();
    const order = () => screen.getAllByRole('row').map(r => r.textContent).filter(t => /Breakfast|Museum|Dinner/.test(t ?? ''));
    expect(order()[0]).toContain('Dinner');
    fireEvent.click(screen.getByRole('switch', { name: 'Pin today' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(order()[0]).toContain('Breakfast');
    unmount();
    show();
    expect((screen.getByRole('switch', { name: 'Pin today' }) as HTMLInputElement).checked).toBe(false);
  });

  it('stays a flat list without day headings when not grouping', () => {
    show({ groupDays: false });
    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
    expect(screen.getByText('Dinner')).toBeTruthy();
  });
});

describe('ExpenseLedger — reconciling', () => {
  afterEach(() => { cleanup(); setMobileViewport(false); });

  it.each([false, true])('toggles a row without opening it (mobile: %s)', mobile => {
    setMobileViewport(mobile);
    const onOpen = vi.fn();
    const onToggleReconciled = vi.fn();
    const lunch = makeTransaction({ id: 'e9', label: 'Lunch spot', reconciled: false });
    renderWithMantine(
      <ExpenseLedger rows={[lunch]} onOpen={onOpen} onOpenBooking={vi.fn()} onToggleReconciled={onToggleReconciled} />,
    );
    fireEvent.click(screen.getByLabelText('Reconciled: Lunch spot'));
    expect(onToggleReconciled).toHaveBeenCalledWith(lunch, true);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows reconciled rows as checked', () => {
    renderWithMantine(
      <ExpenseLedger
        rows={[makeTransaction({ id: 'e8', label: 'Dinner', reconciled: true })]}
        onOpen={vi.fn()} onOpenBooking={vi.fn()} onToggleReconciled={vi.fn()}
      />,
    );
    expect((screen.getByLabelText('Reconciled: Dinner') as HTMLInputElement).checked).toBe(true);
  });
});
