// client/src/components/StatementDetails.tsx
import { ReactNode, useId } from 'react';
import { Alert, Button, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { EntryDraft, editStatement, isForeign, isUsdPending, setRefund } from '../utils/entryDraft';
import { CashRateHint } from '../utils/entryCurrency';
import { monthDay } from '../utils/expenseFormat';
import { rateWarning } from '../utils/rateCheck';
import { RefundStatusSelect } from './RefundStatusSelect';

interface StatementDetailsProps {
  draft: EntryDraft;
  onChange: (draft: EntryDraft) => void;
  /** Cash-paid foreign rows with no typed rate: the rate the server will use. */
  cashHint: CashRateHint | null;
  /** The trip's usual rate for this currency; a typed rate far from it raises a warning. */
  referenceRate?: number | null;
}

const COMPUTED = {
  'data-computed': 'true',
  description: 'Calculated',
  styles: { input: { backgroundColor: 'var(--mantine-color-gray-1)' } },
};

// What the card statement says. The USD charged stays visible so it can be entered quickly; the rate, fees and their refunds are in the collapsible panel. May stay empty until reconciling.
export function StatementDetails({ draft, onChange, cashHint, referenceRate = null }: StatementDetailsProps) {
  const uid = useId();
  const set = (patch: Partial<EntryDraft>) => onChange({ ...draft, ...patch });
  const derived = draft.usdSource === 'usd' ? 'rate' : draft.usdSource === 'rate' ? 'usd' : null;
  const fee = (key: 'fxFee' | 'bankFee' | 'otherFees', label: string) => (
    <TextInput
      id={`${uid}-${key}`} label={label} type="number" inputMode="decimal" step="0.01" value={draft[key]}
      onChange={e => set({ [key]: e.currentTarget.value })}
    />
  );

  let hint: ReactNode = null;
  if (cashHint) {
    const source = cashHint.date ? `cash withdrawal (${monthDay(cashHint.date)})` : 'starting cash';
    hint = <Text size="xs" c="dimmed">{`Rate ${cashHint.rate} from your ${source}`}</Text>;
  } else if (isUsdPending(draft)) {
    hint = <Text size="xs" c="orange">⚠ USD amount not entered — will be marked Needs attention</Text>;
  }

  const warning = isForeign(draft) && draft.chargedUsd.trim() ? rateWarning(Number(draft.rate), referenceRate, draft.currency) : null;

  return (
    <Stack gap="xs">
      {isForeign(draft) && (
        <TextInput
          id={`${uid}-usd`} label="Charged (USD)" type="number" inputMode="decimal" step="0.01" value={draft.chargedUsd}
          onChange={e => onChange(editStatement(draft, 'usd', e.currentTarget.value))}
          {...(derived === 'usd' ? COMPUTED : draft.kind === 'withdrawal' ? { description: 'Withdrawn + ATM fee' } : {})}
        />
      )}
      <Button
        variant="subtle" size="compact-sm" style={{ alignSelf: 'flex-start' }} aria-expanded={draft.statementOpen}
        leftSection={draft.statementOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
        onClick={() => set({ statementOpen: !draft.statementOpen })}
      >
        Statement details
      </Button>
      {hint}
      {warning && <Alert color="yellow" p="xs" role="alert">{warning}</Alert>}
      {draft.statementOpen && (
        <Stack gap="xs">
          {isForeign(draft) && (
            <SimpleGrid cols={2} spacing="xs">
              <TextInput
                id={`${uid}-rate`} label={`Rate (USD per ${draft.currency})`} type="number" inputMode="decimal" step="any" value={draft.rate}
                onChange={e => onChange(editStatement(draft, 'rate', e.currentTarget.value))}
                {...(derived === 'rate' ? COMPUTED : {})}
              />
            </SimpleGrid>
          )}
          <SimpleGrid cols={2} spacing="xs">
            {fee('fxFee', 'FX fee (USD)')}
            <RefundStatusSelect label="FX fee refund" value={draft.refunds.fx} onChange={s => onChange(setRefund(draft, 'fx', s))} />
            {fee('bankFee', 'Bank fee (USD)')}
            <RefundStatusSelect label="Bank fee refund" value={draft.refunds.bank} onChange={s => onChange(setRefund(draft, 'bank', s))} />
            {fee('otherFees', 'Other fees (USD)')}
            <TextInput
              id={`${uid}-other-label`} label="Other fee label" maxLength={60} placeholder="e.g. Service charge" value={draft.otherFeesLabel}
              onChange={e => set({ otherFeesLabel: e.currentTarget.value })}
            />
          </SimpleGrid>
        </Stack>
      )}
    </Stack>
  );
}
