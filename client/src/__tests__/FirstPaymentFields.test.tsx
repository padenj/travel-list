/* @vitest-environment jsdom */
import { useState } from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { renderWithMantine } from '../test-utils/renderWithMantine';
import { DueAtBooking, FirstPaymentDraft } from '../utils/priceEntry';

vi.mock('../api/paymentMethodApi', () => ({
  paymentMethodApi: { list: vi.fn().mockResolvedValue([]), create: vi.fn(), update: vi.fn(), remove: vi.fn() },
}));

import { FirstPaymentFields } from '../components/FirstPaymentFields';

const draft: FirstPaymentDraft = {
  enabled: true, transactionDate: '2027-01-05', paymentMethodId: null, amountCash: '', amountPoints: '', amountEdited: false,
};

function Harness({ dues, onValue, showPoints }: { dues: DueAtBooking; onValue?: (v: FirstPaymentDraft) => void; showPoints?: boolean }) {
  const [value, setValue] = useState(draft);
  return <FirstPaymentFields value={value} dues={dues} showPoints={showPoints} onChange={next => { setValue(next); onValue?.(next); }} />;
}

const valueOf = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

describe('FirstPaymentFields', () => {
  afterEach(() => cleanup());

  it('shows the due at booking as the amount, plus date and method', () => {
    renderWithMantine(<Harness dues={{ dueAtBookingCash: 1250, dueAtBookingPoints: 9000 }} />);
    expect((screen.getByLabelText('Also record payment') as HTMLInputElement).checked).toBe(true);
    expect(valueOf('Amount (cash)')).toBe('1250');
    expect(valueOf('Amount (points)')).toBe('9000');
    expect(valueOf('Payment date')).toBe('2027-01-05');
    expect(screen.getByRole('textbox', { name: 'Payment method' })).toBeTruthy();
    expect(screen.queryByText(/Records a payment of/)).toBeNull();
  });

  it('shows only the cash amount when showPoints is false', () => {
    renderWithMantine(<Harness dues={{ dueAtBookingCash: 272, dueAtBookingPoints: null }} showPoints={false} />);
    expect(valueOf('Amount (cash)')).toBe('272');
    expect(screen.queryByLabelText('Amount (points)')).toBeNull();
  });

  it('keeps following the due at booking until an amount is typed', () => {
    const onValue = vi.fn();
    const { rerender } = renderWithMantine(<Harness dues={{ dueAtBookingCash: 100, dueAtBookingPoints: null }} onValue={onValue} />);
    expect(valueOf('Amount (cash)')).toBe('100');
    rerender(<MantineProvider env="test"><Harness dues={{ dueAtBookingCash: 746.58, dueAtBookingPoints: null }} onValue={onValue} /></MantineProvider>);
    expect(valueOf('Amount (cash)')).toBe('746.58');
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '500' } });
    expect(onValue).toHaveBeenLastCalledWith({ ...draft, amountCash: '500', amountPoints: '', amountEdited: true });
    rerender(<MantineProvider env="test"><Harness dues={{ dueAtBookingCash: 900, dueAtBookingPoints: null }} onValue={onValue} /></MantineProvider>);
    expect(valueOf('Amount (cash)')).toBe('500');
  });

  it('is shown when nothing is due at booking, with empty amounts and no error', () => {
    renderWithMantine(<Harness dues={{ dueAtBookingCash: null, dueAtBookingPoints: null }} />);
    expect(valueOf('Amount (cash)')).toBe('');
    expect(screen.queryByText('Enter a payment amount')).toBeNull();
  });

  it('shows problems with typed amounts inline', () => {
    renderWithMantine(<Harness dues={{ dueAtBookingCash: 100, dueAtBookingPoints: null }} />);
    fireEvent.change(screen.getByLabelText('Amount (cash)'), { target: { value: '0' } });
    expect(screen.getByText('Enter a payment amount')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount (points)'), { target: { value: '1.5' } });
    expect(screen.getByText('Payment points must be a whole number, 0 or more')).toBeTruthy();
  });

  it('hides the fields when unchecked and reports changes', () => {
    const onChange = vi.fn();
    const dues = { dueAtBookingCash: 10, dueAtBookingPoints: null };
    const { rerender } = renderWithMantine(<FirstPaymentFields value={draft} onChange={onChange} dues={dues} />);
    fireEvent.change(screen.getByLabelText('Payment date'), { target: { value: '2027-01-06' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, transactionDate: '2027-01-06' });
    fireEvent.click(screen.getByLabelText('Also record payment'));
    expect(onChange).toHaveBeenLastCalledWith({ ...draft, enabled: false });
    rerender(
      <MantineProvider env="test">
        <FirstPaymentFields value={{ ...draft, enabled: false }} onChange={onChange} dues={dues} />
      </MantineProvider>,
    );
    expect(screen.queryByLabelText('Payment date')).toBeNull();
    expect(screen.queryByLabelText('Amount (cash)')).toBeNull();
  });
});
