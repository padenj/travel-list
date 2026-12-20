// client/src/components/ManualTransactionModal.tsx
import { useEffect, useId, useState } from 'react';
import { Alert, Button, Checkbox, Group, Modal, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { CashBalance, ExpenseVendor, PaymentMethod, TripTransaction } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { expenseVendorApi } from '../api/expenseVendorApi';
import { PickerValue, pickerId } from '../utils/pickerValue';
import { round2 } from '../utils/transactionMath';
import { cashRateHint } from '../utils/entryCurrency';
import { referenceRate } from '../utils/rateCheck';
import {
  EntryDraft, EntryKind, applyRefundDefaults, entryDraftError, entryDraftFromTransaction, entryPayload, isForeign,
  newEntryDraft, newTipDraft, setEntryAmount, setEntryCurrency, setEntryKind,
} from '../utils/entryDraft';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { PointsToggle } from './PointsToggle';
import { LoyaltyProgramSelect } from './LoyaltyProgramSelect';
import { ExpenseCategorySelect } from './ExpenseCategorySelect';
import { VendorAutocomplete } from './VendorAutocomplete';
import { EntryAmountFields } from './EntryAmountFields';
import { TipFields } from './TipFields';
import { StatementDetails } from './StatementDetails';
import { WithdrawalFields } from './WithdrawalFields';
import { useReportNestedModal } from '../contexts/NestedModalContext';

export interface ManualTransactionModalProps {
  opened: boolean;
  tripId: string;
  /** null = add. */
  transaction: TripTransaction | null;
  /** Kind of a new row; ignored when editing or adding a tip. */
  kind?: EntryKind;
  /** Adding a tip: the expense it belongs to. */
  parentTransaction?: TripTransaction | null;
  /** The trip's ledger: linked tips and the cash rate hint. */
  tripTransactions?: TripTransaction[];
  /** Currency a new expense or withdrawal opens in. */
  defaultCurrency?: string;
  /** Cash on hand, for the withdrawal preview and the starting-cash rate. */
  cashBalances?: CashBalance[];
  /** Opens the tip of `parent`; `tip` null = add one. */
  onOpenTip?: (parent: TripTransaction, tip: TripTransaction | null) => void;
  onClose: () => void;
  onSaved: () => void;
}

const KIND_OPTIONS = [
  { label: 'Expense', value: 'expense' },
  { label: 'Cash withdrawal', value: 'withdrawal' },
];

const NO_ROWS: TripTransaction[] = [];

const findMethod = (methods: PaymentMethod[], value: PickerValue) => methods.find(m => m.id === pickerId(value)) ?? null;

// Receipt-first form for manual expenses, tips and cash withdrawals: only the receipt is needed to save;
// the statement side can be filled in when reconciling.
export function ManualTransactionModal({
  opened, tripId, transaction, kind = 'expense', parentTransaction = null, tripTransactions = NO_ROWS,
  defaultCurrency = 'USD', cashBalances, onOpenTip, onClose, onSaved,
}: ManualTransactionModalProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)'));
  const initialDraft = (): EntryDraft => {
    if (transaction) return entryDraftFromTransaction(transaction);
    if (parentTransaction) return newTipDraft(parentTransaction);
    return newEntryDraft(kind, defaultCurrency);
  };
  const [draft, setDraft] = useState<EntryDraft>(initialDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [vendors, setVendors] = useState<ExpenseVendor[]>([]);
  const uid = useId();
  useReportNestedModal(opened);

  // Re-derive the draft in the same render the modal opens or switches row, so "Use points" never sees the previous one.
  const formKey = opened
    ? transaction?.id ?? (parentTransaction ? `tip:${parentTransaction.id}` : `new:${kind}`)
    : null;
  const [seenFormKey, setSeenFormKey] = useState(formKey);
  if (seenFormKey !== formKey) {
    setSeenFormKey(formKey);
    if (opened) {
      const fresh = initialDraft();
      setDraft(transaction ? fresh : applyRefundDefaults(fresh, findMethod(methods, fresh.paymentMethod)));
      setError(null);
      setConfirmingDelete(false);
    }
  }

  useEffect(() => {
    if (!opened) return undefined;
    let alive = true;
    expenseVendorApi.list().then(list => { if (alive) setVendors(list); }).catch(() => {});
    return () => { alive = false; };
  }, [opened]);

  const set = (patch: Partial<EntryDraft>) => setDraft(prev => ({ ...prev, ...patch }));
  const points = usePointsToggle({ hasPoints: hasPoints(draft.points), clear: () => set({ points: '' }), resetKey: formKey });

  const isTip = Boolean(draft.parentId);
  const isWithdrawal = draft.kind === 'withdrawal';
  const noun = isTip ? 'tip' : isWithdrawal ? 'cash withdrawal' : 'expense';
  const title = `${transaction ? 'Edit' : 'Add'} ${noun}`;
  const tipOf = transaction ?? parentTransaction;
  const tipHeader = isTip && tipOf ? `Tip for ${tipOf.item ?? ''} · ${tipOf.categoryName}` : null;
  const linkedTip = transaction?.tipTransactionId ? tripTransactions.find(r => r.id === transaction.tipTransactionId) ?? null : null;

  const cashMethod = methods.find(m => m.isCash) ?? null;
  const payingCash = cashMethod !== null && pickerId(draft.paymentMethod) === cashMethod.id;
  const balance = cashBalances?.find(b => b.currency === draft.currency) ?? null;
  const cashHint = !isWithdrawal && payingCash && isForeign(draft) && !draft.rate.trim()
    ? cashRateHint(tripTransactions, draft.currency, draft.transactionDate, balance?.start?.exchangeRate ?? null)
    : null;
  // An edited tracked withdrawal is already in the balance; take it out for the "before" figure.
  const alreadyCounted = transaction?.kind === 'withdrawal' && transaction.withdrawalMode === 'track'
    && (transaction.foreignCurrency ?? 'USD') === draft.currency
    ? transaction.foreignAmount ?? transaction.amountCash : 0;
  const cashBefore = cashBalances ? round2((balance?.balance ?? 0) - alreadyCounted) : null;

  const onMethodsLoaded = (list: PaymentMethod[]) => {
    setMethods(list);
    if (!transaction) setDraft(prev => applyRefundDefaults(prev, findMethod(list, prev.paymentMethod)));
  };
  const changeMethod = (paymentMethod: PickerValue) =>
    setDraft(prev => applyRefundDefaults({ ...prev, paymentMethod }, findMethod(methods, paymentMethod)));
  const pickVendor = (vendor: ExpenseVendor) => setDraft(prev => {
    let next: EntryDraft = { ...prev, item: vendor.name, categoryId: prev.categoryId ?? vendor.categoryId };
    if (!prev.paymentMethod && vendor.paymentMethodId) {
      const paymentMethod = { id: vendor.paymentMethodId };
      next = applyRefundDefaults({ ...next, paymentMethod }, findMethod(methods, paymentMethod));
    }
    return next;
  });

  const submit = async () => {
    const invalid = entryDraftError(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    const payload = entryPayload(draft, Boolean(transaction));
    try {
      setSaving(true);
      setError(null);
      if (transaction) await tripApi.updateTripTransaction(tripId, transaction.id, payload);
      else await tripApi.createTripTransaction(tripId, payload);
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
    <Modal
      opened={opened} onClose={onClose} title={title} size="md" zIndex={300} fullScreen={isMobile} centered={!isMobile}
      closeOnEscape={!saving} closeOnClickOutside={!saving} withCloseButton={!saving}
    >
      {tipHeader && <Text size="sm" fw={500} mb="xs">{tipHeader}</Text>}
      <Stack gap="xs">
        {!transaction && !isTip && (
          <SegmentedControl
            aria-label="Type" fullWidth data={KIND_OPTIONS} value={draft.kind}
            onChange={v => setDraft(prev => setEntryKind(prev, v as EntryKind))}
          />
        )}
        {!isTip && (isWithdrawal ? (
          <TextInput id={`${uid}-item`} label="Description" required value={draft.item} onChange={e => set({ item: e.currentTarget.value })} />
        ) : (
          <VendorAutocomplete value={draft.item} vendors={vendors} onChange={item => set({ item })} onPick={pickVendor} />
        ))}
        <SimpleGrid cols={2} spacing="xs">
          <TextInput
            id={`${uid}-date`} label="Date" type="date" value={draft.transactionDate}
            onChange={e => set({ transactionDate: e.currentTarget.value })}
          />
          {!isTip && !isWithdrawal && (
            <ExpenseCategorySelect required value={draft.categoryId} onChange={categoryId => set({ categoryId })} />
          )}
        </SimpleGrid>
        <EntryAmountFields
          kind={draft.kind} currency={draft.currency} amount={draft.amount}
          onCurrency={currency => setDraft(prev => setEntryCurrency(prev, currency))}
          onAmount={amount => setDraft(prev => setEntryAmount(prev, amount))}
        />
        {!isTip && !isWithdrawal && (
          <>
            <PointsToggle control={points} />
            {points.show && (
              <TextInput id={`${uid}-points`} label="Points" type="number" inputMode="numeric" step="1" value={draft.points}
                onChange={e => set({ points: e.currentTarget.value })} />
            )}
            {Number(draft.points || 0) !== 0 && (
              <LoyaltyProgramSelect value={draft.loyaltyProgram} onChange={loyaltyProgram => set({ loyaltyProgram })} />
            )}
          </>
        )}
        <PaymentMethodSelect
          value={draft.paymentMethod} onChange={changeMethod} onLoaded={onMethodsLoaded}
          label={isWithdrawal ? 'Withdrawn from' : undefined}
        />
        {!isTip && !isWithdrawal && (
          <TipFields
            currency={draft.currency} isEdit={Boolean(transaction)} amount={draft.tipAmount} mode={draft.tipMode}
            onAmount={tipAmount => set({ tipAmount })} onMode={tipMode => set({ tipMode })}
            tip={linkedTip} onOpenTip={transaction && onOpenTip ? () => onOpenTip(transaction, linkedTip) : undefined}
          />
        )}
        {isWithdrawal && <WithdrawalFields draft={draft} onChange={setDraft} cashBefore={cashBefore} />}
        <StatementDetails
          draft={draft} onChange={setDraft} cashHint={cashHint}
          referenceRate={isForeign(draft) ? referenceRate(tripTransactions, draft.currency, transaction?.id) : null}
        />
        <Textarea id={`${uid}-notes`} label="Notes" rows={2} placeholder="Optional"
          value={draft.notes} onChange={e => set({ notes: e.currentTarget.value })} />
        {transaction && (
          <Checkbox
            label="Reconciled" description="Matched against your card statement."
            checked={draft.reconciled} onChange={e => set({ reconciled: e.currentTarget.checked })}
          />
        )}
        {transaction && (
          <Checkbox
            label="Needs attention" description="Keep flagged until you review it. Rows without a USD amount are flagged automatically."
            checked={draft.needsAttention} onChange={e => set({ needsAttention: e.currentTarget.checked })}
          />
        )}
      </Stack>
      {error && <Alert color="red" mt="md">{error}</Alert>}
      <Group mt="md" justify="space-between" gap="xs">
        <div>
          {transaction && (confirmingDelete ? (
            <Group gap={4}>
              <Text size="sm">{transaction.tipTransactionId ? `Delete this ${noun} and its tip?` : `Delete this ${noun}?`}</Text>
              <Button size="compact-sm" color="red" onClick={remove} loading={saving}>Confirm</Button>
              <Button size="compact-sm" variant="default" onClick={() => setConfirmingDelete(false)} disabled={saving}>Keep</Button>
            </Group>
          ) : (
            <Button variant="subtle" color="red" onClick={() => setConfirmingDelete(true)}>Delete</Button>
          ))}
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={submit} loading={saving}>{transaction ? 'Save' : title}</Button>
        </Group>
      </Group>
    </Modal>
  );
}
