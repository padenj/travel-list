/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import SettingsLoyaltyPrograms from '../components/SettingsLoyaltyPrograms';

const api = vi.mocked(loyaltyProgramApi);
const program = (id: string, name: string, extra: Partial<{ archived: boolean; usageCount: number }> = {}) =>
  ({ id, name, archived: false, usageCount: 0, createdAt: '', updatedAt: '', ...extra });

describe('SettingsLoyaltyPrograms', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    api.list.mockResolvedValue([program('lp1', 'World of Hyatt', { usageCount: 3 }), program('lp2', 'Unused'), program('lp3', 'SPG', { archived: true, usageCount: 1 })]);
  });

  it('lists programs with usage and archived state', async () => {
    renderWithMantine(<SettingsLoyaltyPrograms />);
    expect(await screen.findByText('World of Hyatt')).toBeTruthy();
    expect(api.list).toHaveBeenCalledWith(true);
    expect(screen.getByText('Used 3 times')).toBeTruthy();
    expect(screen.getByText('Archived')).toBeTruthy();
  });

  it('adds, renames, archives and deletes', async () => {
    api.create.mockResolvedValue(program('lp4', 'Marriott'));
    api.update.mockResolvedValue(program('lp1', 'Hyatt'));
    api.remove.mockResolvedValue(undefined);
    renderWithMantine(<SettingsLoyaltyPrograms />);
    await screen.findByText('World of Hyatt');

    await userEvent.type(screen.getByLabelText('New loyalty program'), 'Marriott');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledWith('Marriott'));

    await userEvent.click(screen.getByRole('button', { name: 'Rename World of Hyatt' }));
    const field = screen.getByLabelText('Name for World of Hyatt');
    await userEvent.clear(field);
    await userEvent.type(field, 'Hyatt');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('lp1', { name: 'Hyatt' }));

    await userEvent.click(screen.getByRole('button', { name: 'Archive Unused' }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith('lp2', { archived: true }));

    expect(screen.queryByRole('button', { name: 'Delete World of Hyatt' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Delete Unused' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('lp2'));
  });

  it('shows server errors', async () => {
    api.create.mockRejectedValue(new Error('A loyalty program with that name already exists'));
    renderWithMantine(<SettingsLoyaltyPrograms />);
    await screen.findByText('World of Hyatt');
    await userEvent.type(screen.getByLabelText('New loyalty program'), 'world of hyatt');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('A loyalty program with that name already exists')).toBeTruthy();
  });
});
