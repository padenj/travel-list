// client/src/components/TransactionFormModal.tsx
import { CashBalance, TransactionKind, TripTransaction } from '../types/trip';
import { BookingTransactionModal } from './BookingTransactionModal';
import { ManualTransactionModal } from './ManualTransactionModal';

export { transactionSummary } from './BookingTransactionModal';

interface TransactionFormModalProps {
  opened: boolean;
  tripId: string;
  /** 'booking': payments/refunds of one booking. 'trip': the expenses ledger (manual rows, or a booking row opened from it). */
  mode: 'booking' | 'trip';
  /** Booking rows; defaults to the edited transaction's booking. */
  bookingId?: string;
  /** null = add a new transaction */
  transaction: TripTransaction | null;
  /** Kind for a new transaction; an edited one keeps its own. Defaults: payment (booking), expense (trip). */
  kind?: TransactionKind;
  /** Trip mode, adding a tip: the expense it belongs to. */
  parentTransaction?: TripTransaction | null;
  /** The trip's ledger: default currency, cash rates and linked tips. */
  tripTransactions?: TripTransaction[];
  /** Trip mode: the currency a new manual row opens in. */
  defaultCurrency?: string;
  /** Trip mode: cash on hand per currency. */
  cashBalances?: CashBalance[];
  /** Trip mode: open (or add) the tip of an expense. */
  onOpenTip?: (parent: TripTransaction, tip: TripTransaction | null) => void;
  /** Offer the category of an activity booking's payment (changes the booking's category). */
  editBookingCategory?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

// Manual trip rows get the receipt-first form; booking payments and refunds keep the booking form.
export function TransactionFormModal({
  opened, tripId, mode, bookingId, transaction, kind, parentTransaction, tripTransactions, defaultCurrency, cashBalances, onOpenTip,
  editBookingCategory, onClose, onSaved,
}: TransactionFormModalProps) {
  if (mode === 'trip' && !transaction?.bookingId) {
    return (
      <ManualTransactionModal
        opened={opened} tripId={tripId} transaction={transaction} kind={kind === 'withdrawal' ? 'withdrawal' : 'expense'}
        parentTransaction={parentTransaction} tripTransactions={tripTransactions} defaultCurrency={defaultCurrency}
        cashBalances={cashBalances} onOpenTip={onOpenTip} onClose={onClose} onSaved={onSaved}
      />
    );
  }
  return (
    <BookingTransactionModal
      opened={opened} tripId={tripId} bookingId={bookingId} transaction={transaction} kind={kind === 'refund' ? 'refund' : 'payment'}
      tripTransactions={tripTransactions} editBookingCategory={editBookingCategory} onClose={onClose} onSaved={onSaved}
    />
  );
}
