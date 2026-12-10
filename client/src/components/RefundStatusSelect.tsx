// client/src/components/RefundStatusSelect.tsx
import { NativeSelect } from '@mantine/core';
import { RefundStatus } from '../types/trip';

const OPTIONS: { value: RefundStatus; label: string }[] = [
  { value: 'none', label: 'No refund' },
  { value: 'expected', label: 'Refund expected' },
  { value: 'refunded', label: 'Refunded' },
];

interface RefundStatusSelectProps {
  label: string;
  value: RefundStatus;
  onChange: (value: RefundStatus) => void;
}

// A fee's refund status. Expected and refunded fees are left out of totals.
export function RefundStatusSelect({ label, value, onChange }: RefundStatusSelectProps) {
  return <NativeSelect label={label} data={OPTIONS} value={value} onChange={e => onChange(e.currentTarget.value as RefundStatus)} />;
}
