/* @vitest-environment jsdom */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithMantine } from '../test-utils/renderWithMantine';

vi.mock('../api/loyaltyProgramApi', () => ({
  loyaltyProgramApi: { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { loyaltyProgramApi } from '../api/loyaltyProgramApi';
import { LoyaltyProgramSelect } from '../components/LoyaltyProgramSelect';

const program = (id: string, name: string, archived = false) => ({ id, name, archived, usageCount: 0, createdAt: '', updatedAt: '' });

describe('LoyaltyProgramSelect', () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loyaltyProgramApi.list).mockResolvedValue([program('lp1', 'World of Hyatt'), program('lp2', 'SPG', true)]);
  });

  it('loads archived programs too and shows the current one', async () => {
    renderWithMantine(<LoyaltyProgramSelect value={{ id: 'lp2' }} onChange={() => {}} />);
    await waitFor(() => expect((screen.getByLabelText('Loyalty program') as HTMLInputElement).value).toBe('SPG (archived)'));
    expect(loyaltyProgramApi.list).toHaveBeenCalledWith(true);
  });

  it('offers to create a typed program on save', async () => {
    const onChange = vi.fn();
    renderWithMantine(<LoyaltyProgramSelect value={null} onChange={onChange} />);
    await userEvent.type(screen.getByLabelText('Loyalty program'), 'Marriott');
    expect(onChange).toHaveBeenLastCalledWith({ name: 'Marriott' });
  });
});
