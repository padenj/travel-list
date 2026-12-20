# Reconcile transactions and inline USD field

## Goals
- Mark transactions as reconciled against credit card statements, and filter to unreconciled ones.
- For foreign-currency entries, enter "Charged (USD)" without expanding the Statement details panel.

## Data
- Migration `server/migrations/migrations/20261220_01_transaction_reconciled.cjs` (idempotent) adds nullable `reconciled_at TEXT` to `transactions`.
- `transactionRepository` and routes expose `reconciled: boolean`; create/update payloads accept it. A dedicated endpoint toggles one transaction.
- `TripTransaction` (`client/src/types/trip.ts`) and `tripApi.ts` gain the field and a toggle helper.

## Ledger
- `ExpenseLedger`: leading checkbox column (table) and checkbox on each mobile card. Click does not open the edit modal. Tips get their own checkbox.
- Optimistic update; revert with an error notification on failure.
- Transaction edit form gets a "Reconciled" checkbox.
- All transaction kinds (payment, refund, expense, withdrawal) can be reconciled.

## Filter
- `ExpenseFilters.unreconciled?: boolean`, applied in `filterRows`.
- `ExpensesTab`: toggle button next to "Needs attention", labelled "Unreconciled · N". Footer totals follow the filter.

## USD field
- "Charged (USD)" moves from `StatementDetails` to the foreign-currency fields, shown directly under the foreign amount.
- Rate, fees and refunds stay in the panel. Derived-value logic (`editStatement`, "Calculated" styling) and the pending-USD hint are unchanged.

## Testing
- Update: StatementDetails.rateWarning, ForeignCurrencyFields, TransactionFormModal, ExpenseLedger, ExpensesTab tests.
- Add: repository/route round-trip for reconciled, ledger toggle, unreconciled filter.
- Update `client/src/APIUsage.md` and `client/src/components/ComponentUsage.md`.
