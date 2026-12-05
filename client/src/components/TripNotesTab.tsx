import { useEffect, useState } from 'react';
import { Alert, Card, Group, Stack, Text, Textarea } from '@mantine/core';
import { Trip, TripElement } from '../types/trip';
import { tripApi } from '../api/tripApi';
import { NeedsAttentionCheckbox } from './NeedsAttentionCheckbox';

interface TripNotesTabProps {
  tripId: string;
  trip: Trip;
  elements: TripElement[];
  onChanged: () => Promise<void> | void;
  onOpenElement: (elementId: string) => void;
}

const TYPE_LABEL: Record<TripElement['elementType'], string> = {
  flight: 'Flight', hotel: 'Lodging', car_rental: 'Car rental', activity: 'Activity',
};

function ElementNote({ tripId, element, onChanged, onOpenElement }: { tripId: string; element: TripElement } & Pick<TripNotesTabProps, 'onChanged' | 'onOpenElement'>) {
  const [draft, setDraft] = useState(element.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(element.notes ?? ''), [element.notes]);

  const save = async () => {
    if (draft.trim() === (element.notes ?? '').trim()) return;
    try {
      setError(null);
      await tripApi.updateElement(tripId, element.id, { notes: draft.trim() || null });
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save note');
    }
  };

  return (
    <Card withBorder padding="sm" data-testid={`element-note-${element.id}`}>
      <Group justify="space-between" mb={4}>
        <Text fw={600} component="button" type="button" onClick={() => onOpenElement(element.id)}
          style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>
          {element.name}
        </Text>
        <Text size="xs" c="dimmed">{TYPE_LABEL[element.elementType]}</Text>
      </Group>
      {error && <Alert color="red" mb="xs">{error}</Alert>}
      <Textarea aria-label={`Note for ${element.name}`} minRows={2} resize="vertical" value={draft}
        onChange={e => setDraft(e.currentTarget.value)} onBlur={save} />
      <div style={{ marginTop: 8 }}>
        <NeedsAttentionCheckbox tripId={tripId} element={element} onChanged={onChanged} />
      </div>
    </Card>
  );
}

export function TripNotesTab({ tripId, trip, elements, onChanged, onOpenElement }: TripNotesTabProps) {
  const [draft, setDraft] = useState(trip.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(trip.notes ?? ''), [trip.notes]);

  const saveTripNotes = async () => {
    if (draft.trim() === (trip.notes ?? '').trim()) return;
    try {
      setError(null);
      await tripApi.updateTrip(tripId, { notes: draft.trim() || null } as Partial<Trip>);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trip notes');
    }
  };

  const noted = elements
    .filter(el => el.notes?.trim() || el.needsAttention)
    .sort((a, b) => Number(Boolean(b.needsAttention)) - Number(Boolean(a.needsAttention)));

  return (
    <Stack gap="md">
      {error && <Alert color="red" withCloseButton onClose={() => setError(null)}>{error}</Alert>}
      <Textarea label="General notes" aria-label="General trip notes" minRows={6} resize="vertical"
        placeholder="Anything about the trip as a whole…" value={draft}
        onChange={e => setDraft(e.currentTarget.value)} onBlur={saveTripNotes} />
      <Text fw={600}>Element notes</Text>
      {noted.length === 0 ? (
        <Text size="sm" c="dimmed">No element has notes yet. Add notes to a flight, stay, car rental or activity and they will show up here.</Text>
      ) : noted.map(el => (
        <ElementNote key={el.id} tripId={tripId} element={el} onChanged={onChanged} onOpenElement={onOpenElement} />
      ))}
    </Stack>
  );
}
