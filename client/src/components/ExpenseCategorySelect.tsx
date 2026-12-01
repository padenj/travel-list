// client/src/components/ExpenseCategorySelect.tsx
import { useEffect, useState } from 'react';
import { ExpenseCategory } from '../types/trip';
import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { ResponsiveSelect } from './ResponsiveSelect';

interface ExpenseCategorySelectProps {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Called once with every family category (archived included). */
  onLoaded?: (categories: ExpenseCategory[]) => void;
  label?: string;
  /** Allows clearing to "Uncategorized" (activity bookings). */
  clearable?: boolean;
  required?: boolean;
  error?: string | null;
}

// Active family categories except Cash withdrawal; an archived current value stays visible.
export function ExpenseCategorySelect({
  value, onChange, onLoaded, label = 'Category', clearable = false, required = false, error,
}: ExpenseCategorySelectProps) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);

  useEffect(() => {
    let alive = true;
    expenseCategoryApi.list(true)
      .then(list => { if (alive) { setCategories(list); onLoaded?.(list); } })
      .catch(() => { if (alive) setCategories([]); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = categories
    .filter(c => c.systemKey !== 'cash_withdrawal' && (!c.archived || c.id === value))
    .map(c => ({ value: c.id, label: c.archived ? `${c.name} (archived)` : c.name }));

  return (
    <ResponsiveSelect
      label={label} data={data} value={value} onChange={onChange} error={error}
      clearable={clearable} required={required} allowDeselect={false}
      placeholder={clearable ? 'Uncategorized' : 'Choose a category'}
    />
  );
}
