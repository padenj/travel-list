// client/src/components/WithdrawalFields.tsx
import { useId } from 'react';
import { SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { EntryDraft, setEntryAtmFee, setRefund } from '../utils/entryDraft';
import { formatCurrency } from '../utils/expenseFormat';
import { round2 } from '../utils/transactionMath';
import { RefundStatusSelect } from './RefundStatusSelect';

interface WithdrawalFieldsProps {
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  /** Cash on hand in the draft's currency without this withdrawal; null while unknown. */
  cashBefore: number | null;
}

// The ATM fee is shown on the ATM in the local currency and charged to the card with the cash.
export function WithdrawalFields({ draft, onChange, cashBefore }: WithdrawalFieldsProps) {
  const uid = useId();
  const after = cashBefore === null ? null : round2(cashBefore + (Number(draft.amount) || 0));
  return (
    <Stack gap={4}>
      <SimpleGrid cols={2} spacing="xs">
        <TextInput
          id={`${uid}-atm`} label={`ATM fee (${draft.currency})`} type="number" inputMode="decimal" step="0.01" value={draft.atmFee}
          onChange={e => onChange(setEntryAtmFee(draft, e.currentTarget.value))}
        />
        <RefundStatusSelect label="ATM fee refund" value={draft.refunds.atm} onChange={s => onChange(setRefund(draft, 'atm', s))} />
      </SimpleGrid>
      {draft.withdrawalMode === 'spend' ? (
        <Text size="xs" c="dimmed">Counted as spending (older withdrawal)</Text>
      ) : cashBefore !== null && after !== null ? (
        <Text size="xs" c="dimmed">{`Cash on hand: ${formatCurrency(cashBefore, draft.currency)} → ${formatCurrency(after, draft.currency)}`}</Text>
      ) : null}
    </Stack>
  );
}
