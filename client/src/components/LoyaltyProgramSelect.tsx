// client/src/components/LoyaltyProgramSelect.tsx
import { useEffect, useMemo, useState } from 'react';
import { LoyaltyProgram } from '../types/trip';
import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { PickerValue } from '../utils/pickerValue';
import { CreatableAutocomplete } from './CreatableAutocomplete';

interface LoyaltyProgramSelectProps {
  value: PickerValue;
  onChange: (value: PickerValue) => void;
  label?: string;
  error?: string | null;
}

// Family loyalty programs; a typed name that matches none is created when the form is saved.
export function LoyaltyProgramSelect({ value, onChange, label = 'Loyalty program', error }: LoyaltyProgramSelectProps) {
  const [programs, setPrograms] = useState<LoyaltyProgram[]>([]);

  useEffect(() => {
    let alive = true;
    loyaltyProgramApi.list(true)
      // Keep the same array when nothing loaded so an empty list doesn't re-render.
      .then(list => { if (alive) setPrograms(prev => (prev.length === 0 && list.length === 0 ? prev : list)); })
      .catch(() => { if (alive) setPrograms([]); });
    return () => { alive = false; };
  }, []);

  const options = useMemo(() => programs.map(p => ({ id: p.id, name: p.name, archived: p.archived })), [programs]);
  return (
    <CreatableAutocomplete
      label={label} options={options} value={value} onChange={onChange} error={error}
      newLabel={name => `New loyalty program "${name}" will be created on save`}
    />
  );
}
