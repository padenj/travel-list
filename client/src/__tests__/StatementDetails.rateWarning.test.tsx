/* @vitest-environment jsdom */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { StatementDetails } from '../components/StatementDetails';
import { newEntryDraft } from '../utils/entryDraft';

afterEach(() => cleanup());

const draft = (amount: string, usd: string) => ({
  ...newEntryDraft('expense', 'PHP', '2026-12-12'), amount, chargedUsd: usd, rate: String(Number(usd) / Number(amount)), usdSource: 'usd' as const,
});

describe('StatementDetails rate warning', () => {
  it('warns when the calculated rate is far from the usual one', () => {
    renderWithMantine(<StatementDetails draft={draft('180', '5.64')} onChange={vi.fn()} cashHint={null} referenceRate={0.0157} />);
    expect(screen.getByRole('alert').textContent).toMatch(/away from your usual 0\.0157 USD per PHP/);
  });

  it('stays quiet for a normal rate, an empty USD or no reference', () => {
    renderWithMantine(<StatementDetails draft={draft('180', '2.82')} onChange={vi.fn()} cashHint={null} referenceRate={0.0157} />);
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    renderWithMantine(<StatementDetails draft={draft('180', '5.64')} onChange={vi.fn()} cashHint={null} referenceRate={null} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
