// server/utils/refs.ts
// Create-on-save references: a body names a payment method or loyalty program by `<key>Id` or `<key>Name`.
import { PaymentMethodRepository } from '../repositories/paymentMethodRepository';
import { LoyaltyProgramRepository } from '../repositories/loyaltyProgramRepository';

export type RefKey = 'paymentMethod' | 'loyaltyProgram';
export type Ref = { id: string | null } | { name: string };

export class RefError extends Error {
  status = 400 as const;
  constructor(message: string) {
    super(message);
    this.name = 'RefError';
  }
}

const LABEL: Record<RefKey, string> = { paymentMethod: 'payment method', loyaltyProgram: 'loyalty program' };

// `ref` is undefined when the body sends neither key.
export function readRef(body: object, key: RefKey): { ref?: Ref; error?: string } {
  const b = body as Record<string, unknown>;
  const id = b[`${key}Id`];
  const name = b[`${key}Name`];
  if (id !== undefined && name !== undefined) return { error: `Send ${key}Id or ${key}Name, not both` };
  if (id !== undefined) {
    if (id !== null && typeof id !== 'string') return { error: `Unknown ${LABEL[key]}` };
    return { ref: { id: (id as string | null) || null } };
  }
  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) return { error: `Enter a ${LABEL[key]} name` };
    return { ref: { name: name.trim() } };
  }
  return {};
}

// Repositories are created per call so tests that reopen the database never hold a closed handle.
// Returns undefined when `ref` is undefined (leave unchanged). An archived id is only accepted when it is `current`.
export async function resolvePaymentMethod(familyId: string, ref: Ref | undefined, current: string | null): Promise<string | null | undefined> {
  if (ref === undefined) return undefined;
  const repo = new PaymentMethodRepository();
  if ('name' in ref) return (await repo.findOrCreate(familyId, ref.name)).id;
  if (ref.id === null) return null;
  const method = await repo.getById(familyId, ref.id);
  if (!method) throw new RefError('Unknown payment method');
  if (method.archived && ref.id !== current) throw new RefError('Payment method is archived');
  return ref.id;
}

export async function resolveLoyaltyProgram(familyId: string, ref: Ref | undefined, current: string | null): Promise<string | null | undefined> {
  if (ref === undefined) return undefined;
  const repo = new LoyaltyProgramRepository();
  if ('name' in ref) return (await repo.findOrCreate(familyId, ref.name)).id;
  if (ref.id === null) return null;
  const program = await repo.getById(familyId, ref.id);
  if (!program) throw new RefError('Unknown loyalty program');
  if (program.archived && ref.id !== current) throw new RefError('Loyalty program is archived');
  return ref.id;
}
