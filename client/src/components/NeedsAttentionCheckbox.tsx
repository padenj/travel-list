import { useState } from 'react';
import { Checkbox, Text } from '@mantine/core';
import { TripElement } from '../types/trip';
import { tripApi } from '../api/tripApi';

interface NeedsAttentionCheckboxProps {
  tripId: string;
  element: TripElement;
  onChanged: () => Promise<void> | void;
}

// Saves immediately; used on element details and in the Trip Notes tab.
export function NeedsAttentionCheckbox({ tripId, element, onChanged }: NeedsAttentionCheckboxProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async (checked: boolean) => {
    try {
      setSaving(true);
      setError(null);
      await tripApi.updateElement(tripId, element.id, { needsAttention: checked });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <Checkbox
        label="Needs attention"
        checked={Boolean(element.needsAttention)}
        disabled={saving}
        onChange={e => toggle(e.currentTarget.checked)}
      />
      {error && <Text size="xs" c="red">{error}</Text>}
    </div>
  );
}
