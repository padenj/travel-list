// server/utils/httpErrors.ts
import { RefError } from './refs';
import { TransactionError } from '../repositories/transactionRepository';
import { PaymentMethodError } from '../repositories/paymentMethodRepository';
import { LoyaltyProgramError } from '../repositories/loyaltyProgramRepository';
import { ExpenseCategoryError } from '../repositories/expenseCategoryRepository';
import { CashError } from '../repositories/cashOnHandRepository';

// The HTTP status of an error whose message is meant for the user, else null.
export function knownErrorStatus(error: unknown): number | null {
  if (
    error instanceof RefError || error instanceof TransactionError || error instanceof PaymentMethodError
    || error instanceof LoyaltyProgramError || error instanceof ExpenseCategoryError
    || error instanceof CashError
  ) {
    return error.status;
  }
  return null;
}
