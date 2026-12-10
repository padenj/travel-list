// client/src/components/TipFields.tsx
import { useId } from 'react';
import { Anchor, Button, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { TripTransaction } from '../types/trip';
import { TipMode } from '../utils/entryDraft';
import { tipLine } from '../utils/expenseFormat';

interface TipFieldsProps {
  currency: string;
  /** Editing: the field is the included tip, and a linked tip is opened instead of created here. */
  isEdit: boolean;
  amount: string;
  mode: TipMode;
  onAmount: (amount: string) => void;
  onMode: (mode: TipMode) => void;
  /** Editing: the expense's linked tip row, if any. */
  tip?: TripTransaction | null;
  /** Editing: opens the linked tip, or a new one when there is none. */
  onOpenTip?: () => void;
}

const MODES = [
  { label: 'Included', value: 'included' },
  { label: 'Separate charge', value: 'separate' },
  { label: 'Cash', value: 'cash' },
];

const HELP: Record<TipMode, string> = {
  included: 'Already in the amount; kept for reference.',
  separate: 'Charged on its own (e.g. a ride tip); saved as a linked tip.',
  cash: 'Paid from cash on hand; saved as a linked tip.',
};

export function TipFields({ currency, isEdit, amount, mode, onAmount, onMode, tip, onOpenTip }: TipFieldsProps) {
  const uid = useId();
  const input = (label: string) => (
    <TextInput
      id={`${uid}-tip`} label={label} type="number" inputMode="decimal" step="0.01" value={amount}
      onChange={e => onAmount(e.currentTarget.value)}
    />
  );
  if (!isEdit) {
    return (
      <Stack gap={4}>
        {input(`Tip (${currency})`)}
        <SegmentedControl aria-label="Tip paid" fullWidth size="xs" data={MODES} value={mode} onChange={v => onMode(v as TipMode)} />
        <Text size="xs" c="dimmed">{HELP[mode]}</Text>
      </Stack>
    );
  }
  return (
    <Stack gap={4}>
      {input(`Included tip (${currency})`)}
      {tip ? (
        <Anchor component="button" type="button" size="sm" ta="left" onClick={onOpenTip}>{tipLine(tip)}</Anchor>
      ) : onOpenTip ? (
        <Button variant="subtle" size="compact-sm" leftSection={<IconPlus size={14} />} onClick={onOpenTip} style={{ alignSelf: 'flex-start' }}>
          Add tip
        </Button>
      ) : null}
    </Stack>
  );
}
