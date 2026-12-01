/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { ExpenseCategory, SystemCategoryKey } from '../types/trip';

vi.mock('../api/expenseCategoryApi', () => ({
  expenseCategoryApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { expenseCategoryApi } from '../api/expenseCategoryApi';
import SettingsExpenseCategories from '../components/SettingsExpenseCategories';

const api = vi.mocked(expenseCategoryApi);
const category = (id: string, name: string, position: number, extra: Partial<ExpenseCategory> = {}): ExpenseCategory =>
  ({ id, name, position, systemKey: null as SystemCategoryKey | null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '', ...extra });

describe('SettingsExpenseCategories', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    api.list.mockResolvedValue([
      category('c-flight', 'Flight', 0, { systemKey: 'flight', transactionCount: 2 }),
      category('c-food', 'Food', 1, { transactionCount: 5 }),
      category('c-tips', 'Tips', 2),
      category('c-old', 'Souvenirs', 3, { archived: true, transactionCount: 1 }),
    ]);
    api.update.mockResolvedValue(category('x', 'x', 0));
  });

  it('lists categories in order with usage, built-ins locked', async () => {
    renderWithMantine(<SettingsExpenseCategories />);
    expect(await screen.findByText('Flight')).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith(true);
    expect(screen.getByText('5 transactions')).toBeTruthy();
    expect(screen.getByText('Built-in')).toBeTruthy();
    expect(screen.getByText('Archived')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Rename Flight' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Archive Flight' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Move Flight down' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Move Flight up' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('reorders by position', async () => {
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');
    await userEvent.click(screen.getByRole('button', { name: 'Move Food up' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-food', { position: 0 }));
    await userEvent.click(screen.getByRole('button', { name: 'Move Tips down' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-tips', { position: 3 }));
  });

  it('adds, renames, archives and deletes custom categories', async () => {
    api.create.mockResolvedValue(category('c-new', 'Laundry', 4));
    api.remove.mockResolvedValue(undefined);
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');

    await userEvent.type(screen.getByLabelText('New category'), 'Laundry');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('Laundry'));

    await userEvent.click(screen.getByRole('button', { name: 'Rename Food' }));
    const field = screen.getByLabelText('Name for Food');
    await userEvent.clear(field);
    await userEvent.type(field, 'Meals');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-food', { name: 'Meals' }));

    await userEvent.click(screen.getByRole('button', { name: 'Archive Tips' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('c-tips', { archived: true }));

    expect(screen.queryByRole('button', { name: 'Delete Food' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Delete Tips' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('c-tips'));
  });

  it('shows server errors', async () => {
    api.create.mockRejectedValue(new Error('A category with that name already exists'));
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');
    await userEvent.type(screen.getByLabelText('New category'), 'food');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('A category with that name already exists')).toBeTruthy();
  });

  it('disables actions while a request is in flight', async () => {
    let resolveUpdate!: (c: ExpenseCategory) => void;
    api.update.mockReturnValueOnce(new Promise<ExpenseCategory>(r => { resolveUpdate = r; }));
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');
    const up = screen.getByRole('button', { name: 'Move Tips up' }) as HTMLButtonElement;
    await userEvent.click(up);
    await waitFor(() => expect(up.disabled).toBe(true));
    expect((screen.getByRole('button', { name: 'Move Food down' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Archive Tips' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(up);
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith('c-tips', { position: 1 });

    resolveUpdate(category('c-tips', 'Tips', 1));
    await waitFor(() => expect(up.disabled).toBe(false));
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('treats a created category as success when the reload fails', async () => {
    api.create.mockResolvedValue(category('c-new', 'Laundry', 4));
    renderWithMantine(<SettingsExpenseCategories />);
    await screen.findByText('Food');
    api.list.mockRejectedValueOnce(new Error('network down'));
    const input = screen.getByLabelText('New category') as HTMLInputElement;
    await userEvent.type(input, 'Laundry');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText("Couldn't reload categories")).toBeTruthy();
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('');
  });
});
