// client/src/components/PaymentMethodSelect.tsx
import { useEffect, useMemo, useState } from 'react';
import { PaymentMethod } from '../types/trip';
import { paymentMethodApi } from '../api/paymentMethodApi';
import { PickerValue } from '../utils/pickerValue';
import { CreatableAutocomplete } from './CreatableAutocomplete';

interface PaymentMethodSelectProps {
  value: PickerValue;
  onChange: (value: PickerValue) => void;
  label?: string;
  /** Called once with the family's methods (archived included). */
  onLoaded?: (methods: PaymentMethod[]) => void;
}

// Family payment methods by nickname; a typed nickname that matches none is created when the form is saved.
export function PaymentMethodSelect({ value, onChange, label = 'Payment method', onLoaded }: PaymentMethodSelectProps) {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);

  useEffect(() => {
    let alive = true;
    paymentMethodApi.list(true)
      .then(list => {
        if (!alive) return;
        setMethods(list);
        onLoaded?.(list);
      })
      .catch(() => { if (alive) setMethods([]); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const options = useMemo(() => methods.map(m => ({ id: m.id, name: m.nickname, archived: m.archived })), [methods]);
  return (
    <CreatableAutocomplete
      label={label} options={options} value={value} onChange={onChange}
      newLabel={name => `New payment method "${name}" will be created on save — a nickname only, never a full card number`}
    />
  );
}
