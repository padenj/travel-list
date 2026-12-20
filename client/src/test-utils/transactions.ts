// client/src/test-utils/transactions.ts
import { TripTransaction } from '../types/trip';

// A USD $10 "Lunch" expense; override what a test cares about.
export function makeTransaction(overrides: Partial<TripTransaction> = {}): TripTransaction {
  return {
    id: 't1', tripId: 'trip-1', bookingId: null, elementId: null, kind: 'expense', item: 'Lunch', label: 'Lunch',
    categoryId: 'food', categoryName: 'Food', categorySource: 'custom', categoryEditable: true,
    amountCash: 10, amountPoints: 0, loyaltyProgramId: null, loyaltyProgramName: null,
    transactionDate: '2026-09-29', notes: null,
    paymentMethodId: null, paymentMethodNickname: null, paymentMethodIsCash: false,
    foreignCurrency: null, foreignAmount: null, exchangeRate: null,
    fxFeeCash: 0, otherFeesCash: 0, otherFeesLabel: null, withdrawalMode: null,
    cost: 10, createdAt: '', updatedAt: '',
    usdPending: false, pendingForeign: null, rateSource: null, estimatedUsd: null, estimatedRate: null, estimatedRateSource: null, needsAttention: false, needsAttentionManual: false, reconciled: false,
    parentTransactionId: null, tipTransactionId: null, includedTip: null,
    atmFeeForeign: null, atmFeeCash: null, bankFeeCash: 0,
    fxFeeRefund: 'none', atmFeeRefund: 'none', bankFeeRefund: 'none',
    feesAwaitingRefund: { usd: 0, foreign: null },
    ...overrides,
  };
}

// A booking payment row ("Coast Hotel", Lodging).
export function makeBookingTransaction(overrides: Partial<TripTransaction> = {}): TripTransaction {
  return makeTransaction({
    bookingId: 'b1', elementId: 'el-1', kind: 'payment', item: null, label: 'Coast Hotel',
    categoryId: 'lodging', categoryName: 'Lodging', categorySource: 'booking', categoryEditable: false, ...overrides,
  });
}
