/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderWithMantine, setMobileViewport } from '../test-utils/renderWithMantine';
import { ResponsiveSelect } from '../components/ResponsiveSelect';

const data = [{ value: 'free', label: 'Free' }, { value: 'partial', label: 'Partial' }];

describe('ResponsiveSelect', () => {
  afterEach(() => {
    cleanup();
    setMobileViewport(false);
  });

  it('uses the native picker on mobile, with a blank option that clears', () => {
    setMobileViewport(true);
    const onChange = vi.fn();
    renderWithMantine(<ResponsiveSelect label="Refundability" placeholder="Choose" clearable data={data} value="free" onChange={onChange} />);
    const select = screen.getByLabelText('Refundability') as HTMLSelectElement;
    expect(select.tagName).toBe('SELECT');
    expect(Array.from(select.options).map(o => o.text)).toEqual(['Choose', 'Free', 'Partial']);
    fireEvent.change(select, { target: { value: 'partial' } });
    expect(onChange).toHaveBeenLastCalledWith('partial');
    fireEvent.change(select, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('uses the Mantine select on desktop', () => {
    renderWithMantine(<ResponsiveSelect label="Refundability" placeholder="Choose" clearable data={data} value={null} onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText('Choose').tagName).toBe('INPUT');
  });
});
