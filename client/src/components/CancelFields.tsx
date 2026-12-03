import { useId } from 'react';
import { Checkbox, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { Booking } from '../types/trip';
import { CancelDraft, feeLine } from '../utils/cancelDraft';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PaymentMethodSelect } from './PaymentMethodSelect';
import { PointsToggle } from './PointsToggle';

interface CancelFieldsProps {
  booking: Booking;
  value: CancelDraft;
  onChange: (value: CancelDraft) => void;
}

// Cancellation date + refund; shared by the cancel and rebook dialogs.
export function CancelFields({ booking, value, onChange }: CancelFieldsProps) {
  const uid = useId();
  const set = <K extends keyof CancelDraft>(key: K, v: CancelDraft[K]) => onChange({ ...value, [key]: v });
  const points = usePointsToggle({
    hasPoints: hasPoints(value.refundPoints),
    clear: () => onChange({ ...value, refundPoints: '' }),
  });
  return (
    <Stack gap="xs">
      <TextInput id={`${uid}-date`} label="Cancellation date" type="date" value={value.cancelledAt} onChange={e => set('cancelledAt', e.currentTarget.value)} />
      <Checkbox id={`${uid}-none`} label="No refund yet" checked={value.noRefund} onChange={e => set('noRefund', e.currentTarget.checked)} />
      {!value.noRefund && <PointsToggle control={points} label="Refund includes points" />}
      {!value.noRefund && (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput id={`${uid}-cash`} label="Refund (cash)" type="number" step="0.01" value={value.refundCash} onChange={e => set('refundCash', e.currentTarget.value)} />
          {points.show && (
            <TextInput id={`${uid}-points`} label="Refund (points)" type="number" step="1" value={value.refundPoints} onChange={e => set('refundPoints', e.currentTarget.value)} />
          )}
          <TextInput
            id={`${uid}-rdate`} label="Refund date" type="date" placeholder="Same as cancellation"
            value={value.refundDate || value.cancelledAt} onChange={e => set('refundDate', e.currentTarget.value)}
          />
          <PaymentMethodSelect value={value.paymentMethodId} onChange={id => set('paymentMethodId', id)} label="Refund to" />
        </SimpleGrid>
      )}
      {!value.noRefund && (
        <Textarea id={`${uid}-notes`} label="Notes" autosize minRows={1} placeholder="Optional, e.g. cancellation fee" value={value.notes} onChange={e => set('notes', e.currentTarget.value)} />
      )}
      <Text size="sm" c="dimmed">{feeLine(value, booking)}</Text>
    </Stack>
  );
}
