import { useId } from 'react';
import { Checkbox, Group, Paper, Stack, Text, TextInput } from '@mantine/core';
import { DueAtBooking, FirstPaymentDraft, firstPaymentAmounts, validateFirstPayment } from '../utils/priceEntry';
import { PaymentMethodSelect } from './PaymentMethodSelect';

interface FirstPaymentFieldsProps {
  value: FirstPaymentDraft;
  onChange: (value: FirstPaymentDraft) => void;
  /** The new booking's due at booking; the amounts follow it until the user types one. */
  dues: DueAtBooking;
  /** Hide the points amount ("Use points" off). */
  showPoints?: boolean;
}

// "Also record payment", shown while creating any booked booking.
export function FirstPaymentFields({ value, onChange, dues, showPoints = true }: FirstPaymentFieldsProps) {
  const uid = useId();
  const shown = firstPaymentAmounts(value, dues);
  const problem = validateFirstPayment(value);
  // Typing in either amount stops both from following the due at booking.
  const setAmount = (key: 'amountCash' | 'amountPoints', typed: string) => {
    const next: FirstPaymentDraft = { ...value, amountCash: shown.cash, amountPoints: shown.points, amountEdited: true };
    next[key] = typed;
    onChange(next);
  };
  return (
    <Paper withBorder p="xs">
      <Stack gap="xs">
        <Checkbox id={`${uid}-enabled`} label="Also record payment" checked={value.enabled}
          onChange={e => onChange({ ...value, enabled: e.currentTarget.checked })} />
        {value.enabled && (
          <>
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-cash`} label="Amount (cash)" type="number" step="0.01" value={shown.cash}
                onChange={e => setAmount('amountCash', e.currentTarget.value)} />
              {showPoints && (
                <TextInput id={`${uid}-points`} label="Amount (points)" type="number" step="1" value={shown.points}
                  onChange={e => setAmount('amountPoints', e.currentTarget.value)} />
              )}
            </Group>
            <Group grow gap="xs" align="flex-start">
              <TextInput id={`${uid}-date`} label="Payment date" type="date" value={value.transactionDate}
                onChange={e => onChange({ ...value, transactionDate: e.currentTarget.value })} />
              <PaymentMethodSelect value={value.paymentMethod} onChange={paymentMethod => onChange({ ...value, paymentMethod })} />
            </Group>
            {problem && <Text size="xs" c="red">{problem}</Text>}
          </>
        )}
      </Stack>
    </Paper>
  );
}
