// client/src/__tests__/transactionMath.test.ts
import { describe, it, expect } from 'vitest';
import { computedField, editTriad, startTriad, transactionCost } from '../utils/transactionMath';

describe('editTriad', () => {
  it('computes USD from foreign amount and rate', () => {
    let t = startTriad('');
    t = editTriad(t, 'foreign', '12.50');
    expect(t.usd).toBe('');
    t = editTriad(t, 'rate', '1.0824');
    expect(t).toMatchObject({ usd: '13.53', sources: ['foreign', 'rate'] });
    expect(computedField(t)).toBe('usd');
  });

  it('computes the rate from foreign and USD', () => {
    let t = editTriad(startTriad(''), 'foreign', '100');
    t = editTriad(t, 'usd', '108.24');
    expect(t.rate).toBe('1.0824');
    expect(computedField(t)).toBe('rate');
  });

  it('starts from a typed USD amount: foreign gives the rate, rate gives foreign', () => {
    const start = startTriad('13.53');
    expect(start.sources).toEqual(['usd']);
    expect(editTriad(start, 'foreign', '12.50').rate).toBe('1.0824');
    expect(editTriad(start, 'rate', '1.0824').foreign).toBe('12.50');
  });

  it('treats a saved triple as foreign + rate, so a new USD recomputes the rate', () => {
    const saved = startTriad('13.53', '12.5', '1.0824');
    expect(saved.sources).toEqual(['rate', 'foreign']);
    expect(editTriad(saved, 'usd', '13.75').rate).toBe('1.1');
    expect(editTriad(saved, 'rate', '1.1').usd).toBe('13.75');
  });

  it('makes an edited computed field a source', () => {
    let t = editTriad(editTriad(startTriad(''), 'foreign', '12.50'), 'rate', '1.0824');
    t = editTriad(t, 'usd', '14.00');
    expect(t.sources).toEqual(['rate', 'usd']);
    expect(t.foreign).toBe('12.93');
  });

  it('leaves the third field alone while a source is blank or invalid', () => {
    const t = editTriad(editTriad(startTriad('5.00'), 'foreign', 'abc'), 'rate', '');
    expect(t).toMatchObject({ usd: '5.00', foreign: 'abc', rate: '' });
  });

  it('computes a foreign amount whose product stays within the server tolerance', () => {
    for (const usdAmount of ['1.02', '7.77', '999.93']) {
      const t = editTriad(startTriad(usdAmount), 'rate', '3.25');
      const foreign = Number(t.foreign);
      const rate = Number(t.rate);
      const tolerance = 0.01 + foreign * 0.000001 + 0.005 * rate;
      expect(Math.abs(Number(t.usd) - foreign * rate)).toBeLessThanOrEqual(tolerance);
    }
  });

  it('leaves the rate blank when it would round to zero', () => {
    const t = editTriad(editTriad(startTriad(''), 'foreign', '1000000'), 'usd', '0.01');
    expect(t.rate).toBe('');
  });

  it('rounds USD and foreign to cents and the rate to 6 places', () => {
    expect(editTriad(editTriad(startTriad(''), 'foreign', '33.333'), 'rate', '1.5').usd).toBe('50.00');
    expect(editTriad(editTriad(startTriad(''), 'foreign', '3'), 'usd', '10').rate).toBe('3.333333');
  });
});

describe('transactionCost', () => {
  const base = { kind: 'expense' as const, amountCash: 13.53, fxFeeCash: 0.41, otherFeesCash: 0, withdrawalMode: null };
  it('adds fees', () => expect(transactionCost(base)).toBe(13.94));
  it('counts only fees for a tracked withdrawal', () => {
    expect(transactionCost({ ...base, kind: 'withdrawal', amountCash: 216.2, fxFeeCash: 0, otherFeesCash: 5, withdrawalMode: 'track' })).toBe(5);
    expect(transactionCost({ ...base, kind: 'withdrawal', amountCash: 216.2, fxFeeCash: 0, otherFeesCash: 5, withdrawalMode: 'spend' })).toBe(221.2);
  });
  it('subtracts a refund but still adds its fees', () => {
    expect(transactionCost({ ...base, kind: 'refund', amountCash: 50, fxFeeCash: 1, otherFeesCash: 0 })).toBe(-49);
  });
});
