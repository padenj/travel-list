import { ComboboxProps, NativeSelect, Select } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';

interface ResponsiveSelectProps {
  id?: string;
  label: string;
  placeholder?: string;
  clearable?: boolean;
  /** Desktop only; the native picker has no search. */
  searchable?: boolean;
  data: { value: string; label: string }[];
  value: string | null;
  onChange: (value: string | null) => void;
  required?: boolean;
  error?: string | null;
  /** Desktop only: clicking the selected option clears it (Mantine default true). */
  allowDeselect?: boolean;
  /** Desktop only, e.g. `{ zIndex: 400 }` inside a high modal. */
  comboboxProps?: ComboboxProps;
}

/**
 * Mantine's Select scrolls the page to its selected option when it opens, which jumps
 * the form on phones, and a searchable one raises the keyboard over its own list. On small
 * screens use the native picker (an OS sheet over the page).
 */
export function ResponsiveSelect({
  id, label, placeholder, clearable, searchable, data, value, onChange, required, error, allowDeselect, comboboxProps,
}: ResponsiveSelectProps) {
  const isMobile = Boolean(useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false }));
  if (isMobile) {
    const options = clearable || value === null ? [{ value: '', label: placeholder ?? '' }, ...data] : data;
    return (
      <NativeSelect
        id={id}
        label={label}
        data={options}
        value={value ?? ''}
        onChange={event => onChange(event.currentTarget.value || null)}
        required={required}
        error={error ?? undefined}
      />
    );
  }
  return (
    <Select
      id={id} label={label} placeholder={placeholder} clearable={clearable} searchable={searchable} data={data} value={value}
      onChange={next => onChange(next)} required={required} error={error ?? undefined} allowDeselect={allowDeselect} comboboxProps={comboboxProps}
    />
  );
}
