// client/src/components/ExpensesTab.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Grid, Group, Loader, MultiSelect, Select, Stack, Text } from '@mantine/core';
import { IconCash, IconPlus } from '@tabler/icons-react';
import { CashBalance, ExpenseCategory, PaymentMethod, TransactionPayload, TripTransaction } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { paymentMethodApi } from '../api/paymentMethodApi';
import {
  ExpenseFilters, ExpenseSort, NO_FILTERS, NO_PAYMENT_METHOD, UNCATEGORIZED, filterRows, ledgerRows,
} from '../utils/expenseSummary';
import { round2 } from '../utils/transactionMath';
import { entryCurrency } from '../utils/entryCurrency';
import { currencyOptions } from '../utils/currencies';
import { formatCurrency } from '../utils/expenseFormat';
import { ExpenseLedger } from './ExpenseLedger';
import { ExpenseSummary } from './ExpenseSummary';
import { TransactionFormModal } from './TransactionFormModal';
import { EstimatedRatesModal } from './EstimatedRatesModal';
import { CashOnHandDrawer } from './CashOnHandDrawer';
import { ResponsiveSelect } from './ResponsiveSelect';

interface ExpensesTabProps {
  tripId: string;
  /** Bump to reload (bookings changed elsewhere on the page). */
  refreshKey: number;
  onOpenBooking: (elementId: string) => void;
  /** A booking payment/refund was edited here. */
  onBookingsChanged: () => void;
  /** Unfiltered USD total, after every load. */
  onTotalChange?: (total: number) => void;
  /** Bump to open the new-expense form (the page's Add button). */
  addRequest?: number;
}

const ALL = '__all__';

const SORT_OPTIONS: { value: ExpenseSort; label: string }[] = [
  { value: 'date-asc', label: 'Date ↑' },
  { value: 'date-desc', label: 'Date ↓' },
  { value: 'amount-desc', label: 'Amount ↓' },
];

interface ModalState {
  open: boolean;
  transaction: TripTransaction | null;
  /** Adding a tip to this expense. */
  parent: TripTransaction | null;
}

// "Cash: SGD 212.40 · $40.00": every currency with cash, else $0.00.
function cashLabel(balances: CashBalance[]): string {
  const held = balances.filter(b => b.balance !== 0);
  const parts = held.length ? held.map(b => formatCurrency(b.balance, b.currency)) : [formatCurrency(0, 'USD')];
  return `Cash: ${parts.join(' · ')}`;
}

export function ExpensesTab({ tripId, refreshKey, onOpenBooking, onBookingsChanged, onTotalChange, addRequest = 0 }: ExpensesTabProps) {
  const [rows, setRows] = useState<TripTransaction[] | null>(null);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [cash, setCash] = useState<CashBalance[]>([]);
  const [tripCurrency, setTripCurrency] = useState<string | null>(null);
  // Set by the Trip currency select: the next new entry opens in it even though no row uses it yet.
  const [currencyOverride, setCurrencyOverride] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const [filters, setFilters] = useState<ExpenseFilters>(NO_FILTERS);
  const [sort, setSort] = useState<ExpenseSort>('date-asc');
  // The transaction stays set after closing so the modal doesn't change title while it fades out.
  const [modal, setModal] = useState<ModalState>({ open: false, transaction: null, parent: null });
  const [cashOpen, setCashOpen] = useState(false);
  const [ratesOpen, setRatesOpen] = useState(false);

  const onTotalChangeRef = useRef(onTotalChange);
  onTotalChangeRef.current = onTotalChange;
  // Counts Trip currency changes: only the latest one may apply state or roll back, and the first load must not overwrite a change.
  const currencyRequest = useRef(0);

  const loadRows = useCallback(async () => {
    try {
      const list = await tripApi.listTripTransactions(tripId);
      setRows(list);
      setError(null);
      onTotalChangeRef.current?.(round2(list.reduce((sum, r) => sum + r.cost, 0)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expenses');
    }
  }, [tripId]);

  const loadCash = useCallback(async () => {
    try {
      setCash(await tripApi.getCash(tripId));
    } catch {
      // Keep the last known balances rather than showing $0.00.
    }
  }, [tripId]);

  useEffect(() => {
    loadRows();
    loadCash();
  }, [loadRows, loadCash, refreshKey]);

  useEffect(() => {
    let alive = true;
    tripApi.getTrip(tripId).then(trip => {
      if (alive && currencyRequest.current === 0) setTripCurrency(trip.defaultCurrency ?? null);
    }).catch(() => {});
    return () => { alive = false; };
  }, [tripId]);

  useEffect(() => {
    let alive = true;
    expenseCategoryApi.list(true).then(list => { if (alive) setCategories(list); }).catch(() => {});
    paymentMethodApi.list(true).then(list => { if (alive) setMethods(list); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const shown = useMemo(() => ledgerRows(rows ?? [], filters, sort), [rows, filters, sort]);
  const filtered = useMemo(() => filterRows(rows ?? [], filters), [rows, filters]);
  const attentionCount = useMemo(() => (rows ?? []).filter(r => r.needsAttention).length, [rows]);
  const unreconciledCount = useMemo(() => (rows ?? []).filter(r => !r.reconciled).length, [rows]);
  const newCurrency = currencyOverride ?? entryCurrency(rows ?? [], tripCurrency);

  // Active entries plus any archived one still used on this trip.
  const categoryOptions = useMemo(() => {
    const used = new Set((rows ?? []).map(r => r.categoryId));
    const options = categories
      .filter(c => !c.archived || used.has(c.id))
      .map(c => ({ value: c.id, label: c.name }));
    return [...options, { value: UNCATEGORIZED, label: 'Uncategorized' }];
  }, [categories, rows]);

  const methodOptions = useMemo(() => {
    const used = new Set((rows ?? []).map(r => r.paymentMethodId));
    const options = methods
      .filter(m => !m.archived || used.has(m.id))
      .map(m => ({ value: m.id, label: m.nickname }));
    return [{ value: ALL, label: 'All' }, ...options, { value: NO_PAYMENT_METHOD, label: 'None' }];
  }, [methods, rows]);

  const changeTripCurrency = async (value: string | null) => {
    const request = ++currencyRequest.current;
    const previous = tripCurrency;
    const previousOverride = currencyOverride;
    setTripCurrency(value);
    setCurrencyOverride(value ?? 'USD');
    setCurrencyError(null);
    try {
      await tripApi.updateTrip(tripId, { defaultCurrency: value });
    } catch (err) {
      if (request !== currencyRequest.current) return;
      setTripCurrency(previous);
      setCurrencyOverride(previousOverride);
      setCurrencyError(err instanceof Error ? err.message : 'Failed to save the trip currency');
    }
  };

  // Only a bump after mount counts, so returning to the tab doesn't reopen the form.
  const seenAddRequest = useRef(addRequest);
  useEffect(() => {
    if (addRequest === seenAddRequest.current) return;
    seenAddRequest.current = addRequest;
    setModal({ open: true, transaction: null, parent: null });
  }, [addRequest]);

  // Applies at once and rolls back if the server refuses. Reconciling a row whose USD is only estimated
  // accepts the estimate as the actual amount.
  const toggleReconciled = async (row: TripTransaction, reconciled: boolean) => {
    const acceptEstimate = reconciled && row.usdPending && row.estimatedUsd !== null && row.estimatedRate !== null;
    const payload: TransactionPayload = acceptEstimate
      ? { reconciled, amountCash: row.estimatedUsd!, exchangeRate: row.estimatedRate! }
      : { reconciled };
    const replace = (next: TripTransaction) => setRows(list => list && list.map(r => (r.id === row.id ? next : r)));
    replace(acceptEstimate
      ? { ...row, reconciled, usdPending: false, amountCash: row.estimatedUsd!, exchangeRate: row.estimatedRate!, estimatedUsd: null, estimatedRate: null, estimatedRateSource: null, pendingForeign: null }
      : { ...row, reconciled });
    try {
      const saved = await tripApi.updateTripTransaction(tripId, row.id, payload);
      if (saved?.id === row.id) replace(saved);
    } catch (err) {
      replace(row);
      setError(err instanceof Error ? err.message : 'Failed to update the transaction');
    }
  };

  const openAdd = () => setModal({ open: true, transaction: null, parent: null });
  const openRow = (row: TripTransaction) => setModal({ open: true, transaction: row, parent: null });
  const openTip = (parent: TripTransaction, tip: TripTransaction | null) =>
    setModal({ open: true, transaction: tip, parent: tip ? null : parent });
  const close = () => setModal(m => ({ ...m, open: false }));
  const saved = async () => {
    const wasBooking = Boolean(modal.transaction?.bookingId);
    // The override only lasts until a new top-level entry is created.
    if (!modal.transaction && !modal.parent) setCurrencyOverride(null);
    close();
    await Promise.all([loadRows(), loadCash()]);
    if (wasBooking) onBookingsChanged();
  };
  const pendingCurrencies = useMemo(
    () => [...new Set((rows ?? []).filter(r => r.usdPending && r.foreignCurrency).map(r => r.foreignCurrency as string))],
    [rows],
  );
  const cashChanged = () => Promise.all([loadRows(), loadCash()]);

  let body;
  if (rows === null) {
    body = error ? null : <Group justify="center" p="xl"><Loader size="sm" /></Group>;
  } else if (rows.length === 0) {
    body = <Text c="dimmed" ta="center" p="xl">No expenses yet</Text>;
  } else {
    body = (
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, md: 8 }} order={{ base: 2, md: 1 }}>
          {shown.length === 0
            ? <Text c="dimmed" p="md">No expenses match these filters</Text>
            : <ExpenseLedger
              rows={shown} totalRows={filtered} onOpen={openRow} onOpenBooking={onOpenBooking} onToggleReconciled={toggleReconciled}
              tripId={tripId} groupDays={sort !== 'amount-desc'}
            />}
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }} order={{ base: 1, md: 2 }}>
          <ExpenseSummary rows={filtered} categories={categories} />
        </Grid.Col>
      </Grid>
    );
  }

  return (
    <Stack gap="md">
      {error && <Alert color="red">{error}</Alert>}
      {currencyError && <Alert color="red" withCloseButton onClose={() => setCurrencyError(null)}>{currencyError}</Alert>}
      <Group align="flex-end" gap="sm" wrap="wrap">
        <ResponsiveSelect
          label="Trip currency" placeholder="USD" clearable searchable data={currencyOptions(tripCurrency)}
          value={tripCurrency} onChange={changeTripCurrency}
        />
        {(attentionCount > 0 || filters.needsAttention) && (
          <Button
            variant={filters.needsAttention ? 'filled' : 'light'} color="orange" aria-pressed={Boolean(filters.needsAttention)}
            onClick={() => setFilters(f => ({ ...f, needsAttention: !f.needsAttention }))}
          >
            {`⚠ Needs attention · ${attentionCount}`}
          </Button>
        )}
        {(unreconciledCount > 0 || filters.unreconciled) && (
          <Button
            variant={filters.unreconciled ? 'filled' : 'light'} aria-pressed={Boolean(filters.unreconciled)}
            onClick={() => setFilters(f => ({ ...f, unreconciled: !f.unreconciled }))}
          >
            {`Unreconciled · ${unreconciledCount}`}
          </Button>
        )}
        <Button
          variant="light" leftSection={<IconCash size={16} />} onClick={() => setCashOpen(true)}
          maw="100%" h="auto" mih={36} py={6} styles={{ label: { whiteSpace: 'normal', textAlign: 'left' } }}
        >
          {cashLabel(cash)}
        </Button>
        <Button variant="light" onClick={() => setRatesOpen(true)}>Estimated rates</Button>
        <div style={{ marginLeft: 'auto' }}>
          <Button leftSection={<IconPlus size={16} />} onClick={openAdd}>Add expense</Button>
        </div>
      </Group>
      {rows && rows.length > 0 && (
        <Group align="flex-end" gap="sm" wrap="wrap">
          <MultiSelect
            label="Category" placeholder={filters.categoryIds.length ? undefined : 'All'} data={categoryOptions}
            value={filters.categoryIds} onChange={categoryIds => setFilters(f => ({ ...f, categoryIds }))}
            clearable searchable w={{ base: '100%', sm: 260 }} comboboxProps={{ withinPortal: true }}
          />
          <Select
            label="Payment method" data={methodOptions} allowDeselect={false} w={{ base: '100%', sm: 200 }}
            value={filters.paymentMethodId ?? ALL}
            onChange={v => setFilters(f => ({ ...f, paymentMethodId: !v || v === ALL ? null : v }))}
          />
          <Select
            label="Sort" data={SORT_OPTIONS} allowDeselect={false} w={{ base: '100%', sm: 140 }}
            value={sort} onChange={v => setSort((v as ExpenseSort) ?? 'date-asc')}
          />
        </Group>
      )}
      {body}
      <TransactionFormModal
        opened={modal.open}
        tripId={tripId}
        mode={modal.transaction?.bookingId ? 'booking' : 'trip'}
        transaction={modal.transaction}
        parentTransaction={modal.parent}
        tripTransactions={rows ?? undefined}
        defaultCurrency={newCurrency}
        cashBalances={cash}
        onOpenTip={openTip}
        editBookingCategory
        onClose={close}
        onSaved={saved}
      />
      <EstimatedRatesModal
        opened={ratesOpen} tripId={tripId} pendingCurrencies={pendingCurrencies}
        onClose={() => setRatesOpen(false)} onChanged={() => { loadRows(); }}
      />
      <CashOnHandDrawer
        opened={cashOpen} tripId={tripId} balances={cash} initialCurrency={newCurrency}
        onClose={() => setCashOpen(false)} onChanged={cashChanged}
      />
    </Stack>
  );
}
