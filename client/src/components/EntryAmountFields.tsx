// client/src/components/EntryAmountFields.tsx
import { useId } from 'react';
import { SimpleGrid, TextInput } from '@mantine/core';
import { currencyOptionsWithUsd } from '../utils/currencies';
import { EntryKind } from '../utils/entryDraft';
import { ResponsiveSelect } from './ResponsiveSelect';

interface EntryAmountFieldsProps {
  kind: EntryKind;
  currency: string;
  amount: string;
  onCurrency: (currency: string) => void;
  onAmount: (amount: string) => void;
}

// The receipt's currency beside its amount; USD is just one of the currencies here.
export function EntryAmountFields({ kind, currency, amount, onCurrency, onAmount }: EntryAmountFieldsProps) {
  const uid = useId();
  return (
    <SimpleGrid cols={2} spacing="xs">
      <ResponsiveSelect
        id={`${uid}-currency`} label="Currency" searchable allowDeselect={false} data={currencyOptionsWithUsd(currency)}
        value={currency} onChange={v => onCurrency(v ?? 'USD')} comboboxProps={{ zIndex: 400 }}
      />
      <TextInput
        id={`${uid}-amount`} label={`${kind === 'withdrawal' ? 'Withdrawn' : 'Amount'} (${currency})`}
        type="number" inputMode="decimal" step="0.01" value={amount} onChange={e => onAmount(e.currentTarget.value)}
      />
    </SimpleGrid>
  );
}
