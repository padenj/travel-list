// client/src/utils/pickerValue.ts
// A picker's value: an existing entry, a new name the server creates on save, or nothing.
export type PickerValue = { id: string } | { name: string } | null;

export const pickerFromId = (id: string | null | undefined): PickerValue => (id ? { id } : null);

export const pickerId = (value: PickerValue): string | null => (value && 'id' in value ? value.id : null);

// `{id}` → `paymentMethodId`, `{name}` → `paymentMethodName`, null → `paymentMethodId: null`.
export function paymentMethodPayload(value: PickerValue): { paymentMethodId: string | null } | { paymentMethodName: string } {
  return value && 'name' in value ? { paymentMethodName: value.name } : { paymentMethodId: pickerId(value) };
}

export function loyaltyProgramPayload(value: PickerValue): { loyaltyProgramId: string | null } | { loyaltyProgramName: string } {
  return value && 'name' in value ? { loyaltyProgramName: value.name } : { loyaltyProgramId: pickerId(value) };
}
