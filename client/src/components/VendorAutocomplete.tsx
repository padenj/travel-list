// client/src/components/VendorAutocomplete.tsx
import { Autocomplete } from '@mantine/core';
import { ExpenseVendor } from '../types/trip';

interface VendorAutocompleteProps {
  value: string;
  /** Most recently used first. */
  vendors: ExpenseVendor[];
  onChange: (value: string) => void;
  /** A suggestion was chosen; the form fills an empty category and payment method from it. */
  onPick: (vendor: ExpenseVendor) => void;
}

// Free text, with the family's previous vendors as suggestions so repeat vendors are spelled the same.
export function VendorAutocomplete({ value, vendors, onChange, onPick }: VendorAutocompleteProps) {
  return (
    <Autocomplete
      label="Vendor" required placeholder="e.g. Grab, Din Tai Fung" data={vendors.map(v => v.name)} value={value} limit={8}
      onChange={onChange}
      onOptionSubmit={name => {
        const vendor = vendors.find(v => v.name === name);
        if (vendor) onPick(vendor);
      }}
      comboboxProps={{ keepMounted: false }}
    />
  );
}
