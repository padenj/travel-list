import { useId } from 'react';
import { Alert, Anchor, Group, SimpleGrid, Stack, TextInput, UnstyledButton, Text } from '@mantine/core';
import { ResponsiveSelect } from './ResponsiveSelect';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { MoneyDraft, clearForeign, hasForeignData } from '../utils/moneyDraft';
import { TriadField, computedField, editTriad } from '../utils/transactionMath';
import { currencyOptions } from '../utils/currencies';
import { rateWarning } from '../utils/rateCheck';

interface ForeignCurrencyFieldsProps {
  value: MoneyDraft;
  onChange: (next: MoneyDraft) => void;
  /** Currency picked when the panel opens empty (most recent foreign currency on the trip). */
  defaultCurrency?: string | null;
  /** Rate offered (not applied) while the rate is empty, e.g. from a cash withdrawal. */
  suggestedRate?: number | null;
  suggestedRateLabel?: string;
  /** The trip's usual rate for the chosen currency; a rate far from it raises a warning. */
  referenceRate?: number | null;
}

const COMPUTED_STYLE = { input: { backgroundColor: 'var(--mantine-color-gray-1)' } };

function inverseRateHint(rate: string, currency: string): string | null {
  const n = Number(rate);
  if (!currency || !rate.trim() || !(n > 0)) return null;
  return `1 USD = ${Number((1 / n).toFixed(4))} ${currency}`;
}

// Collapsible "Foreign currency & fees" panel under Notes. Collapsing keeps what was entered, except a currency with no foreign amount or rate.
export function ForeignCurrencyFields({ value, onChange, defaultCurrency, suggestedRate, suggestedRateLabel, referenceRate = null }: ForeignCurrencyFieldsProps) {
  const uid = useId();
  const computed = computedField(value.triad);
  const warning = value.triad.usd.trim() ? rateWarning(Number(value.triad.rate), referenceRate, value.currency) : null;
  const set = (patch: Partial<MoneyDraft>) => onChange({ ...value, ...patch });
  const setTriad = (field: TriadField, text: string) => set({ triad: editTriad(value.triad, field, text) });

  const toggle = () => {
    const open = !value.open;
    if (open) return set(!value.currency && defaultCurrency ? { open, currency: defaultCurrency } : { open });
    // A currency with no foreign amount or rate is incomplete and would block saving a plain USD transaction.
    const incomplete = !value.triad.foreign.trim() && !value.triad.rate.trim();
    set(incomplete ? { open, currency: '' } : { open });
  };

  const computedProps = (field: TriadField) => (computed === field
    ? { styles: COMPUTED_STYLE, 'data-computed': 'true', description: 'Calculated' }
    : {});

  return (
    <Stack gap="xs">
      <UnstyledButton onClick={toggle} aria-expanded={value.open} aria-controls={`${uid}-panel`}>
        <Group gap={4}>
          {value.open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
          <Text size="sm" c="blue">Foreign currency &amp; fees</Text>
          {!value.open && hasForeignData(value) && <Text size="xs" c="dimmed">{value.currency || 'fees'}</Text>}
        </Group>
      </UnstyledButton>
      {value.open && (
        <Stack gap="xs" id={`${uid}-panel`}>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
            <ResponsiveSelect
              label="Currency" searchable clearable data={currencyOptions(value.currency)} value={value.currency || null}
              onChange={v => set({ currency: v ?? '' })} comboboxProps={{ zIndex: 400 }}
            />
            <TextInput
              id={`${uid}-foreign`} label="Foreign amount" type="number" step="0.01" value={value.triad.foreign}
              onChange={e => setTriad('foreign', e.currentTarget.value)} {...computedProps('foreign')}
            />
            <TextInput
              id={`${uid}-rate`} label={`Rate (USD per ${value.currency || 'unit'})`} type="number" step="0.000001"
              value={value.triad.rate} onChange={e => setTriad('rate', e.currentTarget.value)}
              {...computedProps('rate')}
              {...(computed !== 'rate' && inverseRateHint(value.triad.rate, value.currency)
                ? { description: inverseRateHint(value.triad.rate, value.currency) } : {})}
              {...(suggestedRate != null && !value.triad.rate.trim()
                ? { placeholder: String(suggestedRate), description: `Rate ${suggestedRate} ${suggestedRateLabel ?? ''}`.trim() } : {})}
            />
          </SimpleGrid>
          {warning && <Alert color="yellow" p="xs" role="alert">{warning}</Alert>}
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
            <TextInput
              id={`${uid}-fx`} label="FX fee (USD)" type="number" step="0.01" value={value.fxFee}
              onChange={e => set({ fxFee: e.currentTarget.value })}
            />
            <TextInput
              id={`${uid}-other`} label="Other fees (USD)" type="number" step="0.01" value={value.otherFees}
              onChange={e => set({ otherFees: e.currentTarget.value })}
            />
            <TextInput
              id={`${uid}-label`} label="Other fee label" placeholder="e.g. ATM fee" maxLength={60} value={value.otherFeesLabel}
              onChange={e => set({ otherFeesLabel: e.currentTarget.value })}
            />
          </SimpleGrid>
          {hasForeignData(value) && (
            <Anchor component="button" type="button" size="xs" c="red" onClick={() => onChange(clearForeign(value))} style={{ alignSelf: 'flex-start' }}>
              Clear foreign details
            </Anchor>
          )}
        </Stack>
      )}
    </Stack>
  );
}
