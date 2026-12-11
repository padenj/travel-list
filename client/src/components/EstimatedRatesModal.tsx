// client/src/components/EstimatedRatesModal.tsx
import { useEffect, useState } from 'react';
import { Button, Group, Modal, NumberInput, Stack, Text } from '@mantine/core';
import { tripApi } from '../api/tripApi';
import { EstimatedRate } from '../types/trip';

interface EstimatedRatesModalProps {
  opened: boolean;
  tripId: string;
  /** Currencies of rows still waiting for a USD value. */
  pendingCurrencies: string[];
  onClose: () => void;
  /** Called after a rate is saved or cleared, so the ledger can reload. */
  onChanged: () => void;
}

// Fallback rates (USD per 1 unit) for pending foreign expenses with no nearby transaction that has a rate.
export function EstimatedRatesModal({ opened, tripId, pendingCurrencies, onClose, onChanged }: EstimatedRatesModalProps) {
  const [saved, setSaved] = useState<EstimatedRate[]>([]);
  const [drafts, setDrafts] = useState<Record<string, number | string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!opened) return;
    setError(null);
    tripApi.listEstimatedRates(tripId).then(list => {
      setSaved(list);
      setDrafts(Object.fromEntries(list.map(r => [r.currency, r.rate])));
    }).catch(err => setError(err instanceof Error ? err.message : 'Failed to load estimated rates'));
  }, [opened, tripId]);

  const currencies = [...new Set([...saved.map(r => r.currency), ...pendingCurrencies])].sort();

  const save = async (currency: string) => {
    const rate = Number(drafts[currency]);
    setError(null);
    try {
      if (drafts[currency] === '' || drafts[currency] === undefined) {
        await tripApi.deleteEstimatedRate(tripId, currency);
        setSaved(list => list.filter(r => r.currency !== currency));
      } else {
        setSaved(await tripApi.setEstimatedRate(tripId, currency, rate));
      }
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save estimated rate');
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Estimated exchange rates">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          Used for expenses without a USD amount when no nearby transaction in that currency has a rate.
          They stay flagged until the real USD amount is entered.
        </Text>
        {currencies.length === 0 && <Text size="sm">No foreign-currency expenses are waiting for a USD amount.</Text>}
        {currencies.map(currency => (
          <Group key={currency} align="flex-end" wrap="nowrap">
            <NumberInput
              flex={1} label={`${currency} → USD (1 ${currency} =)`} decimalScale={6} min={0} hideControls
              value={drafts[currency] ?? ''} onChange={v => setDrafts(d => ({ ...d, [currency]: v }))}
            />
            <Button variant="light" onClick={() => save(currency)}>Save</Button>
          </Group>
        ))}
        {error && <Text size="sm" c="red" role="alert">{error}</Text>}
      </Stack>
    </Modal>
  );
}
