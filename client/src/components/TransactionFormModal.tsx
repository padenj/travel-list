import { useEffect, useId, useState } from 'react';
import { Alert, Button, Group, Modal, SimpleGrid, Text, TextInput, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { BookingTransaction, TransactionKind } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { formatMoney } from '../utils/money';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { PointsToggle } from './PointsToggle';
import { useReportNestedModal } from '../contexts/NestedModalContext';

interface TransactionFormModalProps {
  opened: boolean;
  tripId: string;
  bookingId: string;
  /** null = add a new transaction */
  transaction: BookingTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. */
  kind?: TransactionKind;
  onClose: () => void;
  onSaved: () => void;
}

interface TransactionForm {
  amountCash: string;
  amountPoints: string;
  transactionDate: string;
  notes: string;
  paymentMethodId: string | null;
}

const EMPTY_FORM: TransactionForm = { amountCash: '', amountPoints: '', transactionDate: '', notes: '', paymentMethodId: null };

function formFromTransaction(t: BookingTransaction | null): TransactionForm {
  if (!t) return EMPTY_FORM;
  return {
    amountCash: t.amountCash !== 0 ? String(t.amountCash) : '',
    amountPoints: t.amountPoints !== 0 ? String(t.amountPoints) : '',
    transactionDate: t.transactionDate,
    notes: t.notes ?? '',
    paymentMethodId: t.paymentMethodId ?? null,
  };
}

function parseAmount(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatTransactionDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Refund amounts come back positive; they are shown negative.
export function transactionSummary(t: BookingTransaction): string {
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

export function TransactionFormModal({ opened, tripId, bookingId, transaction, kind = 'payment', onClose, onSaved }: TransactionFormModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const [form, setForm] = useState<TransactionForm>(() => formFromTransaction(transaction));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = useId();
  useReportNestedModal(opened);

  const isRefund = (transaction ? transaction.kind : kind) === 'refund';
  const noun = isRefund ? 'refund' : 'transaction';
  const amountLabel = isRefund ? 'Refund' : 'Amount';

  // Re-derive the form in the same render the modal opens or switches transaction, so "Use points" never sees the previous one.
  const formKey = opened ? (transaction?.id ?? 'new') : null;
  const [seenFormKey, setSeenFormKey] = useState(formKey);
  if (seenFormKey !== formKey) {
    setSeenFormKey(formKey);
    if (opened) setForm(formFromTransaction(transaction));
  }

  useEffect(() => {
    if (opened) {
      setForm(formFromTransaction(transaction));
      setError(null);
    }
  }, [opened, transaction]);

  const set = <K extends keyof TransactionForm>(key: K, value: TransactionForm[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const points = usePointsToggle({
    hasPoints: hasPoints(form.amountPoints),
    clear: () => set('amountPoints', ''),
    resetKey: formKey,
  });

  const submit = async () => {
    const cash = parseAmount(form.amountCash);
    const points = parseAmount(form.amountPoints);
    if ((cash === undefined || cash === 0) && (points === undefined || points === 0)) {
      setError('Please enter a cash or points amount');
      return;
    }
    if (isRefund && ((cash ?? 0) < 0 || (points ?? 0) < 0)) {
      setError('Refund amounts must be 0 or more');
      return;
    }
    try {
      setSaving(true);
      setError(null);
      if (transaction) {
        await tripApi.updateBookingTransaction(tripId, bookingId, transaction.id, {
          amountCash: cash ?? 0,
          amountPoints: points ?? 0,
          ...(form.transactionDate ? { transactionDate: form.transactionDate } : {}),
          notes: form.notes.trim() || null,
          paymentMethodId: form.paymentMethodId,
        });
      } else {
        await tripApi.addBookingTransaction(tripId, bookingId, {
          kind,
          amountCash: cash,
          amountPoints: points,
          transactionDate: form.transactionDate || undefined,
          notes: form.notes.trim() || undefined,
          paymentMethodId: form.paymentMethodId,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${noun}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={transaction ? `Edit ${noun}` : `Add ${noun}`}
      size="md"
      zIndex={300}
      fullScreen={isMobile}
      centered={!isMobile}
    >
      {transaction && <Text size="sm" c="dimmed" mb="sm">{transactionSummary(transaction)}</Text>}
      {error && <Alert color="red" mb="sm">{error}</Alert>}
      <PointsToggle control={points} />
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        <TextInput id={`${uid}-cash`} label={`${amountLabel} (cash)`} type="number" step="0.01" value={form.amountCash} onChange={e => set('amountCash', e.currentTarget.value)} />
        {points.show && (
          <TextInput id={`${uid}-points`} label={`${amountLabel} (points)`} type="number" step="1" value={form.amountPoints} onChange={e => set('amountPoints', e.currentTarget.value)} />
        )}
        <TextInput id={`${uid}-date`} label="Date" type="date" value={form.transactionDate} onChange={e => set('transactionDate', e.currentTarget.value)} />
        <PaymentMethodSelect value={form.paymentMethodId} onChange={id => set('paymentMethodId', id)} label={isRefund ? 'Refund to' : undefined} />
      </SimpleGrid>
      <Textarea id={`${uid}-notes`} mt="xs" label="Notes" rows={3} placeholder="Optional, e.g. paste the fee/tax breakdown" value={form.notes} onChange={e => set('notes', e.currentTarget.value)} />
      <Group mt="md" justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>Cancel</Button>
        <Button onClick={submit} loading={saving}>{transaction ? 'Save' : `Add ${noun}`}</Button>
      </Group>
    </Modal>
  );
}
