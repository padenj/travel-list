// client/src/components/TransactionFormModal.tsx
import { useEffect, useId, useRef, useState } from 'react';
import {
  Alert, Button, Group, Modal, Radio, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { PaymentMethod, TransactionKind, TripTransaction, WithdrawalMode } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { formatMoney } from '../utils/money';
import { computedField, editTriad, round2 } from '../utils/transactionMath';
import { formatCurrency } from '../utils/expenseFormat';
import { cashWithdrawalRate, defaultForeignCurrency } from '../utils/foreignDefaults';
import {
  TransactionDraft, draftFromTransaction, isBookingKind, newTransactionDraft, setDraftKind, transactionDraftError, transactionPayload,
} from '../utils/transactionDraft';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { PointsToggle } from './PointsToggle';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { ForeignCurrencyFields } from './ForeignCurrencyFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface TransactionFormModalProps {
  opened: boolean;
  tripId: string;
  /** 'booking': payments/refunds of one booking. 'trip': manual expenses and cash withdrawals. */
  mode: 'booking' | 'trip';
  /** Booking mode; defaults to the edited transaction's booking. */
  bookingId?: string;
  /** null = add a new transaction */
  transaction: TripTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. Defaults: payment (booking), expense (trip). */
  kind?: TransactionKind;
  /** The trip's ledger, for the default currency and the cash rate. */
  tripTransactions?: TripTransaction[];
  /** Offer the category of an activity booking's payment (changes the booking's category). */
  editBookingCategory?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

function formatTransactionDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Refund amounts come back positive; they are shown negative.
export function transactionSummary(t: TripTransaction): string {
  const sign = t.kind === 'refund' ? -1 : 1;
  const amounts: string[] = [];
  if (t.amountCash !== 0) amounts.push(formatMoney(sign * t.amountCash));
  if (t.amountPoints !== 0) amounts.push(`${(sign * t.amountPoints).toLocaleString('en-US')} pts`);
  const parts = [formatTransactionDate(t.transactionDate)];
  if (t.kind === 'refund') parts.unshift('Refund');
  if (amounts.length) parts.push(amounts.join(' + '));
  if (t.paymentMethodNickname) parts.push(t.paymentMethodNickname);
  return parts.join(' · ');
}

const TITLES: Record<TransactionKind, string> = {
  payment: 'transaction', refund: 'refund', expense: 'expense', withdrawal: 'cash withdrawal',
};

const KIND_OPTIONS = [
  { label: 'Expense', value: 'expense' },
  { label: 'Cash withdrawal', value: 'withdrawal' },
];

const NO_ROWS: TripTransaction[] = [];

// "Total cost $13.94 = $13.53 + $0.41 FX fee"; null when there are no fees.
function totalCostLine(d: TransactionDraft): string | null {
  const fx = Number(d.money.fxFee) || 0;
  const other = Number(d.money.otherFees) || 0;
  if (fx <= 0 && other <= 0) return null;
  const tracked = d.kind === 'withdrawal' && d.withdrawalMode === 'track';
  const base = tracked ? 0 : Number(d.money.triad.usd) || 0;
  const parts: string[] = [];
  if (!tracked) parts.push(formatMoney(base));
  if (fx > 0) parts.push(`${formatMoney(fx)} FX fee`);
  if (other > 0) parts.push(`${formatMoney(other)} ${d.money.otherFeesLabel.trim() || 'other fees'}`);
  return `Total cost ${formatMoney(round2(base + fx + other))} = ${parts.join(' + ')}`;
}

// Identifies the Cash payment method when it is the one selected; null otherwise.
function payingCashKey(d: TransactionDraft, cashMethodId: string | null): string | null {
  const pm = d.paymentMethod;
  return cashMethodId && pm && 'id' in pm && pm.id === cashMethodId ? pm.id : null;
}

export function TransactionFormModal({
  opened, tripId, mode, bookingId, transaction, kind, tripTransactions = NO_ROWS, editBookingCategory = false, onClose, onSaved,
}: TransactionFormModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const newKind = kind ?? (mode === 'trip' ? 'expense' : 'payment');
  const [draft, setDraft] = useState<TransactionDraft>(() => (transaction ? draftFromTransaction(transaction) : newTransactionDraft(newKind)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [cashMethodId, setCashMethodId] = useState<string | null>(null);
  const uid = useId();
  useReportNestedModal(opened);

  // Re-derive the draft in the same render the modal opens or switches transaction, so "Use points" never sees the previous one.
  const formKey = opened ? (transaction?.id ?? `new:${newKind}`) : null;
  const [seenFormKey, setSeenFormKey] = useState(formKey);
  if (seenFormKey !== formKey) {
    setSeenFormKey(formKey);
    if (opened) setDraft(transaction ? draftFromTransaction(transaction) : newTransactionDraft(newKind));
  }

  useEffect(() => {
    if (opened) {
      setDraft(transaction ? draftFromTransaction(transaction) : newTransactionDraft(newKind));
      setError(null);
      setConfirmingDelete(false);
    }
  }, [opened, transaction, newKind]);

  // Cash spent in a currency withdrawn on this trip suggests that withdrawal's rate. It never creates foreign data itself:
  // it fills the rate only once a foreign amount is typed (and USD is not), and once per currency and payment method.
  const cashMethodKey = payingCashKey(draft, cashMethodId);
  const suggestedCashRate = cashMethodKey && draft.kind !== 'withdrawal' ? cashWithdrawalRate(tripTransactions, draft.money.currency) : null;
  const appliedCashRates = useRef(new Set<string>());
  useEffect(() => {
    if (opened) appliedCashRates.current.clear();
  }, [opened, transaction]);
  useEffect(() => {
    const { triad, currency } = draft.money;
    if (!triad.foreign.trim()) {
      appliedCashRates.current.clear();
      return;
    }
    if (!cashMethodKey || suggestedCashRate === null) return;
    const key = `${currency}|${cashMethodKey}`;
    if (appliedCashRates.current.has(key)) return;
    if (!triad.sources.includes('foreign')) return;
    appliedCashRates.current.add(key);
    if (triad.rate.trim() || triad.sources.includes('usd')) return;
    setDraft(prev => ({ ...prev, money: { ...prev.money, triad: editTriad(prev.money.triad, 'rate', String(suggestedCashRate)) } }));
  }, [cashMethodKey, suggestedCashRate, draft.money]);

  const set = (patch: Partial<TransactionDraft>) => setDraft(prev => ({ ...prev, ...patch }));
  const points = usePointsToggle({
    hasPoints: hasPoints(draft.points),
    clear: () => set({ points: '' }),
    resetKey: formKey,
  });
  const setUsd = (value: string) => setDraft(prev => ({ ...prev, money: { ...prev.money, triad: editTriad(prev.money.triad, 'usd', value) } }));

  const booking = isBookingKind(draft.kind);
  const isRefund = draft.kind === 'refund';
  const showBookingCategory = editBookingCategory && booking && Boolean(transaction?.categoryEditable);
  const noun = TITLES[draft.kind];
  const title = `${transaction ? 'Edit' : 'Add'} ${noun}`;
  const showLoyalty = draft.kind !== 'withdrawal' && Number(draft.points || 0) !== 0;
  const targetBookingId = bookingId ?? transaction?.bookingId ?? undefined;
  const usdComputed = computedField(draft.money.triad) === 'usd' && draft.money.currency !== '';
  const usdHint = usdComputed
    ? `= ${formatCurrency(Number(draft.money.triad.foreign), draft.money.currency)} × ${draft.money.triad.rate}`
    : undefined;
  const costLine = totalCostLine(draft);
  const onMethodsLoaded = (methods: PaymentMethod[]) => setCashMethodId(methods.find(m => m.isCash)?.id ?? null);

  const submit = async () => {
    const invalid = transactionDraftError(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    const payload = transactionPayload(draft, Boolean(transaction));
    if (showBookingCategory && draft.categoryId !== transaction?.categoryId) payload.categoryId = draft.categoryId;
    try {
      setSaving(true);
      setError(null);
      if (mode === 'booking') {
        if (!targetBookingId) throw new Error('Missing booking');
        if (transaction) await tripApi.updateBookingTransaction(tripId, targetBookingId, transaction.id, payload);
        else await tripApi.addBookingTransaction(tripId, targetBookingId, payload);
      } else if (transaction) {
        await tripApi.updateTripTransaction(tripId, transaction.id, payload);
      } else {
        await tripApi.createTripTransaction(tripId, payload);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!transaction) return;
    try {
      setSaving(true);
      setError(null);
      await tripApi.deleteTripTransaction(tripId, transaction.id);
      onSaved();
    } catch (err) {
      setConfirmingDelete(false);
      setError(err instanceof Error ? err.message : `Failed to delete ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="md" zIndex={300} fullScreen={isMobile} centered={!isMobile}>
      {transaction?.bookingId && (
        <Text size="sm" fw={500}>{showBookingCategory ? transaction.label : `${transaction.label} · ${transaction.categoryName}`}</Text>
      )}
      {transaction && booking && <Text size="sm" c="dimmed" mb="sm">{transactionSummary(transaction)}</Text>}
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <Stack gap="xs">
        {mode === 'trip' && !transaction && (
          <SegmentedControl
            aria-label="Type" fullWidth data={KIND_OPTIONS} value={draft.kind}
            onChange={v => setDraft(prev => setDraftKind(prev, v as 'expense' | 'withdrawal'))}
          />
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-date`} label="Date" type="date" value={draft.transactionDate}
            onChange={e => set({ transactionDate: e.currentTarget.value })} />
          {draft.kind === 'expense' && (
            <ExpenseCategorySelect required value={draft.categoryId} onChange={categoryId => set({ categoryId })} />
          )}
          {showBookingCategory && (
            <Stack gap={2}>
              <ExpenseCategorySelect clearable value={draft.categoryId} onChange={categoryId => set({ categoryId })} />
              <Text size="xs" c="dimmed">Applies to every payment on this booking.</Text>
            </Stack>
          )}
        </SimpleGrid>
        {!booking && (
          <TextInput id={`${uid}-item`} label="Item / merchant" required value={draft.item}
            placeholder={draft.kind === 'withdrawal' ? undefined : 'e.g. Café de Flore'}
            onChange={e => set({ item: e.currentTarget.value })} />
        )}
        {draft.kind !== 'withdrawal' && <PointsToggle control={points} />}
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-cash`} label={booking ? `${isRefund ? 'Refund' : 'Amount'} (cash)` : 'Amount (USD)'}
            type="number" step="0.01" value={draft.money.triad.usd} onChange={e => setUsd(e.currentTarget.value)}
            description={usdHint}
            {...(usdComputed ? { 'data-computed': 'true', styles: { input: { backgroundColor: 'var(--mantine-color-gray-1)' } } } : {})} />
          {draft.kind !== 'withdrawal' && points.show && (
            <TextInput id={`${uid}-points`} label={booking ? `${isRefund ? 'Refund' : 'Amount'} (points)` : 'Points'}
              type="number" step="1" value={draft.points} onChange={e => set({ points: e.currentTarget.value })} />
          )}
        </SimpleGrid>
        {showLoyalty && (
          <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={loyaltyProgram => set({ loyaltyProgram })} />
        )}
        {showLoyalty && booking && !draft.loyaltyProgram && (
          <Text size="xs" c="dimmed">Leave empty to use the booking's program.</Text>
        )}
        <PaymentMethodSelect
          value={draft.paymentMethod} onChange={paymentMethod => set({ paymentMethod })} onLoaded={onMethodsLoaded}
          label={isRefund ? 'Refund to' : draft.kind === 'withdrawal' ? 'Withdrawn from' : undefined}
        />
        {draft.kind === 'withdrawal' && (
          <Radio.Group label="This cash" value={draft.withdrawalMode} onChange={v => set({ withdrawalMode: v as WithdrawalMode })}>
            <Stack gap={4} mt={4}>
              <Radio value="track" label="Track cash purchases" />
              <Radio value="spend" label="Count as spending" />
            </Stack>
            <Text size="xs" c="dimmed" mt={4}>
              {draft.withdrawalMode === 'track'
                ? 'Only the fees count now. Record what you buy with payment method Cash.'
                : "Don't also record purchases made with this cash."}
            </Text>
          </Radio.Group>
        )}
        <Textarea id={`${uid}-notes`} label="Notes" rows={3} placeholder="Optional, e.g. paste the fee/tax breakdown"
          value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
        <ForeignCurrencyFields
          value={draft.money} onChange={money => set({ money })} defaultCurrency={defaultForeignCurrency(tripTransactions)}
          suggestedRate={suggestedCashRate} suggestedRateLabel="from your cash withdrawal"
        />
        {costLine && <Text size="sm" fw={500}>{costLine}</Text>}
      </Stack>
      <Group mt="md" justify="space-between" gap="xs">
        <div>
          {transaction && mode === 'trip' && (confirmingDelete ? (
            <Group gap={4}>
              <Text size="sm">{`Delete this ${noun}?`}</Text>
              <Button size="compact-sm" color="red" onClick={remove} loading={saving}>Confirm</Button>
              <Button size="compact-sm" variant="default" onClick={() => setConfirmingDelete(false)}>Keep</Button>
            </Group>
          ) : (
            <Button variant="subtle" color="red" onClick={() => setConfirmingDelete(true)}>Delete</Button>
          ))}
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{transaction ? 'Save' : title}</Button>
        </Group>
      </Group>
    </Modal>
  );
}
