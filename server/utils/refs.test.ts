// server/utils/refs.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { RefError, readRef, resolveLoyaltyProgram, resolvePaymentMethod } from './refs';
import { PaymentMethodRepository } from '../repositories/paymentMethodRepository';
import { LoyaltyProgramRepository } from '../repositories/loyaltyProgramRepository';

describe('readRef', () => {
  it('reads an id, a name, or nothing', () => {
    expect(readRef({ paymentMethodId: 'a' }, 'paymentMethod')).toEqual({ ref: { id: 'a' } });
    expect(readRef({ paymentMethodId: null }, 'paymentMethod')).toEqual({ ref: { id: null } });
    expect(readRef({ loyaltyProgramName: '  Hyatt ' }, 'loyaltyProgram')).toEqual({ ref: { name: 'Hyatt' } });
    expect(readRef({}, 'paymentMethod')).toEqual({});
    expect(readRef({ paymentMethodId: undefined }, 'paymentMethod')).toEqual({});
  });

  it('rejects both, bad ids and blank names', () => {
    expect(readRef({ paymentMethodId: 'a', paymentMethodName: 'b' }, 'paymentMethod').error).toBe('Send paymentMethodId or paymentMethodName, not both');
    expect(readRef({ paymentMethodId: 5 }, 'paymentMethod').error).toBe('Unknown payment method');
    expect(readRef({ loyaltyProgramName: '  ' }, 'loyaltyProgram').error).toBe('Enter a loyalty program name');
  });
});

describe('resolve*', () => {
  let familyId: string;
  beforeEach(async () => {
    const db = await getDb();
    familyId = uuidv4();
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
  });
  afterEach(async () => { await closeDb(); });

  it('returns undefined when nothing was sent and null for a cleared id', async () => {
    expect(await resolvePaymentMethod(familyId, undefined, null)).toBeUndefined();
    expect(await resolvePaymentMethod(familyId, { id: null }, 'x')).toBeNull();
  });

  it('creates a payment method from a new name and reuses a matching one', async () => {
    const id = await resolvePaymentMethod(familyId, { name: 'Visa 2003' }, null);
    expect(await resolvePaymentMethod(familyId, { name: 'visa 2003' }, null)).toBe(id);
    expect((await new PaymentMethodRepository().getById(familyId, id!))!.nickname).toBe('Visa 2003');
  });

  it('rejects unknown ids, other families and newly chosen archived ids', async () => {
    const repo = new PaymentMethodRepository();
    const m = await repo.create(familyId, 'Old');
    await repo.update(familyId, m.id, { archived: true });
    await expect(resolvePaymentMethod(familyId, { id: 'nope' }, null)).rejects.toEqual(new RefError('Unknown payment method'));
    await expect(resolvePaymentMethod(uuidv4(), { id: m.id }, null)).rejects.toEqual(new RefError('Unknown payment method'));
    await expect(resolvePaymentMethod(familyId, { id: m.id }, null)).rejects.toEqual(new RefError('Payment method is archived'));
    expect(await resolvePaymentMethod(familyId, { id: m.id }, m.id)).toBe(m.id);
  });

  it('resolves loyalty programs the same way', async () => {
    const id = await resolveLoyaltyProgram(familyId, { name: 'World of Hyatt' }, null);
    expect((await new LoyaltyProgramRepository().getById(familyId, id!))!.name).toBe('World of Hyatt');
    await expect(resolveLoyaltyProgram(familyId, { id: 'nope' }, null)).rejects.toEqual(new RefError('Unknown loyalty program'));
  });
});
