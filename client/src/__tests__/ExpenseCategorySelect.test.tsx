/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/expenseCategoryApi', () => ({ expenseCategoryApi: { list: vi.fn() } }));

import { expenseCategoryApi } from '../api/expenseCategoryApi';
import { ExpenseCategorySelect } from '../components/ExpenseCategorySelect';

const c = (id: string, name: string, extra = {}) =>
  ({ id, name, position: 0, systemKey: null, archived: false, transactionCount: 0, createdAt: '', updatedAt: '', ...extra });

describe('ExpenseCategorySelect', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.mocked(expenseCategoryApi.list).mockResolvedValue([
      c('food', 'Food'), c('cash', 'Cash withdrawal', { systemKey: 'cash_withdrawal' }), c('old', 'Old', { archived: true }),
    ] as any);
  });

  it('offers active categories except Cash withdrawal and reports the list', async () => {
    const onLoaded = vi.fn();
    const onChange = vi.fn();
    renderWithMantine(<ExpenseCategorySelect value={null} onChange={onChange} onLoaded={onLoaded} />);
    await waitFor(() => expect(onLoaded).toHaveBeenCalled());
    await userEvent.click(screen.getByRole('textbox', { name: 'Category' }));
    expect(await screen.findByRole('option', { name: 'Food' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Cash withdrawal' })).toBeNull();
    expect(screen.queryByRole('option', { name: /Old/ })).toBeNull();
    await userEvent.click(screen.getByRole('option', { name: 'Food' }));
    expect(onChange).toHaveBeenCalledWith('food');
  });

  it('still shows an archived current value', async () => {
    renderWithMantine(<ExpenseCategorySelect value="old" onChange={() => {}} />);
    await waitFor(() => expect((screen.getByRole('textbox', { name: 'Category' }) as HTMLInputElement).value).toBe('Old (archived)'));
  });
});
