// client/src/components/CreatableAutocomplete.tsx
import { useEffect, useId, useMemo, useState } from 'react';
import { Autocomplete, Stack, Text } from '@mantine/core';
import { PickerValue } from '../utils/pickerValue';

export interface PickerOption {
  id: string;
  name: string;
  archived?: boolean;
}

interface CreatableAutocompleteProps {
  label: string;
  options: PickerOption[];
  value: PickerValue;
  onChange: (value: PickerValue) => void;
  /** Hint for a new name, e.g. `New payment method "X" will be created on save`. */
  newLabel: (name: string) => string;
  placeholder?: string;
  error?: string | null;
}

const display = (o: PickerOption) => (o.archived ? `${o.name} (archived)` : o.name);

function textFor(value: PickerValue, options: PickerOption[]): string {
  if (!value) return '';
  if ('name' in value) return value.name;
  const option = options.find(o => o.id === value.id);
  return option ? display(option) : '';
}

// Blank → null; an active option's name (any case) or an archived option's shown text → its id; else a new name.
export function resolvePickerText(text: string, options: PickerOption[]): PickerValue {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const match = options.find(o => !o.archived && o.name.toLowerCase() === lower)
    ?? options.find(o => o.archived && display(o).toLowerCase() === lower);
  return match ? { id: match.id } : { name: trimmed };
}

const same = (a: PickerValue, b: PickerValue) => JSON.stringify(a) === JSON.stringify(b);

// Type to filter; text that matches nothing becomes a new entry created when the form is saved.
export function CreatableAutocomplete({
  label, options, value, onChange, newLabel, placeholder = 'Optional', error,
}: CreatableAutocompleteProps) {
  const uid = useId();
  const [text, setText] = useState(() => textFor(value, options));

  // Follow outside changes (options loading, a form reset) without overwriting what the user is typing.
  useEffect(() => {
    if (!same(resolvePickerText(text, options), value)) setText(textFor(value, options));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, options]);

  const currentId = value && 'id' in value ? value.id : null;
  const data = useMemo(
    () => Array.from(new Set(options.filter(o => !o.archived || o.id === currentId).map(display))),
    [options, currentId],
  );

  const type = (next: string) => {
    setText(next);
    const resolved = resolvePickerText(next, options);
    if (!same(resolved, value)) onChange(resolved);
  };

  return (
    <Stack gap={2}>
      <Autocomplete id={`${uid}-input`} label={label} placeholder={placeholder} data={data} value={text} comboboxProps={{ keepMounted: false }} onChange={type} error={error ?? undefined} />
      {value && 'name' in value && <Text size="xs" c="blue">{`✚ ${newLabel(value.name)}`}</Text>}
    </Stack>
  );
}
