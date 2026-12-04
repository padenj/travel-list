/* @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { hasPoints, usePointsToggle } from '../utils/pointsToggle';
import { PointsToggle } from '../components/PointsToggle';

describe('hasPoints', () => {
  it('is true only when a value is a non-zero number', () => {
    expect(hasPoints('12000')).toBe(true);
    expect(hasPoints(5)).toBe(true);
    expect(hasPoints('', '9000')).toBe(true);
    expect(hasPoints('', ' ', '0', 0, null, undefined, 'abc')).toBe(false);
    expect(hasPoints()).toBe(false);
  });
});

interface Props { hasPoints: boolean; resetKey?: unknown }

function setup(initialProps: Props) {
  const clear = vi.fn();
  const hook = renderHook((props: Props) => usePointsToggle({ ...props, clear }), { initialProps });
  return { clear, ...hook };
}

describe('usePointsToggle', () => {
  afterEach(() => cleanup());

  it('starts hidden without points; ticking shows, unticking hides and clears', () => {
    const { result, clear } = setup({ hasPoints: false });
    expect(result.current.show).toBe(false);
    act(() => result.current.onChange(true));
    expect(result.current.show).toBe(true);
    expect(clear).not.toHaveBeenCalled();
    act(() => result.current.onChange(false));
    expect(result.current.show).toBe(false);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('starts shown when points are already there and stays shown if the field is emptied', () => {
    const { result, rerender } = setup({ hasPoints: true });
    expect(result.current.show).toBe(true);
    rerender({ hasPoints: false });
    expect(result.current.show).toBe(true);
  });

  it('hides again after unticking when nothing is left to detect', () => {
    const { result } = setup({ hasPoints: false });
    act(() => result.current.onChange(true));
    act(() => result.current.onChange(false));
    expect(result.current.show).toBe(false);
  });

  it('forgets a tick when the reset key changes', () => {
    const { result, rerender } = setup({ hasPoints: false, resetKey: 'a' });
    act(() => result.current.onChange(true));
    expect(result.current.show).toBe(true);
    rerender({ hasPoints: false, resetKey: 'b' });
    expect(result.current.show).toBe(false);
  });
});

describe('PointsToggle', () => {
  afterEach(() => cleanup());

  it('renders "Use points" reflecting the control and reports clicks', () => {
    const onChange = vi.fn();
    renderWithMantine(<PointsToggle control={{ show: false, onChange }} />);
    const box = screen.getByLabelText('Use points') as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('accepts a custom label and is ticked when shown', () => {
    renderWithMantine(<PointsToggle control={{ show: true, onChange: vi.fn() }} label="Refund includes points" />);
    expect((screen.getByLabelText('Refund includes points') as HTMLInputElement).checked).toBe(true);
  });
});
