import { ExpenseVendor } from '../types/trip';
import { getAuthToken } from '../api';

const API_BASE = '/api/expense-vendors';

function headers(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const expenseVendorApi = {
  // Family-wide, most recently used first; the form filters as the user types.
  list: async (): Promise<ExpenseVendor[]> => {
    const response = await fetch(API_BASE, { headers: headers() });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.error || `API Error: ${response.status}`);
    }
    return response.json();
  },
};
