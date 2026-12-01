// server/repositories/expenseCategoryRepository.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { ExpenseCategoryRepository } from './expenseCategoryRepository';

const DEFAULT_NAMES = [
  'Flight', 'Lodging', 'Transit', 'Food', 'Parking', 'Gas', 'Activities / Entertainment', 'Tickets', 'Gifts / Shopping', 'Fees', 'Cash withdrawal', 'Other',
];

describe('ExpenseCategoryRepository', () => {
  let repo: ExpenseCategoryRepository;
  let familyId: string;

  beforeEach(async () => {
    const db = await getDb();
    familyId = uuidv4();
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
    repo = new ExpenseCategoryRepository();
  });
  afterEach(async () => { await closeDb(); });

  it('seeds the defaults lazily, once', async () => {
    const list = await repo.list(familyId);
    expect(list.map(c => c.name)).toEqual(DEFAULT_NAMES);
    expect(list.filter(c => c.systemKey).map(c => c.systemKey)).toEqual(['flight', 'lodging', 'transit', 'cash_withdrawal']);
    await repo.list(familyId);
    expect((await repo.list(familyId, true)).length).toBe(12);
  });

  it('adds a missing built-in without touching the rest', async () => {
    await repo.list(familyId);
    const db = await getDb();
    await db.run(`DELETE FROM expense_categories WHERE family_id = ? AND system_key = 'transit'`, [familyId]);
    const list = await repo.list(familyId);
    expect(list.length).toBe(12);
    expect(list[list.length - 1]).toMatchObject({ name: 'Transit', systemKey: 'transit' });
  });

  it('creates at the end, trims and rejects duplicates (including built-in names)', async () => {
    const c = await repo.create(familyId, '  Laundry ');
    expect(c).toMatchObject({ name: 'Laundry', position: 12, systemKey: null, archived: false, transactionCount: 0 });
    await expect(repo.create(familyId, 'laundry')).rejects.toMatchObject({ status: 409, message: 'A category with that name already exists' });
    await expect(repo.create(familyId, 'flight')).rejects.toMatchObject({ status: 409 });
    await expect(repo.create(familyId, 'x'.repeat(41))).rejects.toMatchObject({ status: 400, message: 'Name must be 1–40 characters' });
  });

  it('locks built-ins except for reordering', async () => {
    const flight = (await repo.list(familyId)).find(c => c.systemKey === 'flight')!;
    await expect(repo.update(familyId, flight.id, { name: 'Air' })).rejects.toMatchObject({ status: 400, message: "Built-in categories can't be changed" });
    await expect(repo.update(familyId, flight.id, { archived: true })).rejects.toMatchObject({ status: 400 });
    await expect(repo.remove(familyId, flight.id)).rejects.toMatchObject({ status: 400 });
    const moved = await repo.update(familyId, flight.id, { position: 3 });
    expect(moved.position).toBe(3);
    expect((await repo.list(familyId)).map(c => c.name).slice(0, 4)).toEqual(['Lodging', 'Transit', 'Food', 'Flight']);
  });

  it('renames, archives and deletes unused custom categories', async () => {
    const food = (await repo.list(familyId)).find(c => c.name === 'Food')!;
    expect((await repo.update(familyId, food.id, { name: 'Meals' })).name).toBe('Meals');
    expect((await repo.update(familyId, food.id, { archived: true })).archived).toBe(true);
    expect((await repo.list(familyId)).some(c => c.id === food.id)).toBe(false);
    await repo.remove(familyId, food.id);
    expect(await repo.getById(familyId, food.id)).toBeNull();
  });

  it('refuses to delete a category used by a booking', async () => {
    const db = await getDb();
    const tickets = (await repo.list(familyId)).find(c => c.name === 'Tickets')!;
    const tripId = uuidv4();
    await db.run(`INSERT INTO trips (id, family_id, name) VALUES (?, ?, 'T')`, [tripId, familyId]);
    await db.run(`INSERT INTO bookings (id, trip_id, category_id) VALUES (?, ?, ?)`, [uuidv4(), tripId, tickets.id]);
    await expect(repo.remove(familyId, tickets.id)).rejects.toMatchObject({ status: 409, message: 'Category is used by 1 transaction. Archive it instead.' });
  });

  it('finds built-ins and activity defaults', async () => {
    expect((await repo.getBySystemKey(familyId, 'cash_withdrawal')).name).toBe('Cash withdrawal');
    const list = await repo.list(familyId);
    expect(await repo.defaultForActivity(familyId, 'ticket')).toBe(list.find(c => c.name === 'Tickets')!.id);
    expect(await repo.defaultForActivity(familyId, 'tour')).toBe(list.find(c => c.name === 'Activities / Entertainment')!.id);
    expect(await repo.defaultForActivity(familyId, 'reservation')).toBe(list.find(c => c.name === 'Food')!.id);
    await repo.update(familyId, list.find(c => c.name === 'Food')!.id, { name: 'Meals' });
    expect(await repo.defaultForActivity(familyId, 'reservation')).toBeNull();
  });

  it('usableId accepts active non-withdrawal categories only', async () => {
    const list = await repo.list(familyId);
    const transit = list.find(c => c.systemKey === 'transit')!;
    const cash = list.find(c => c.systemKey === 'cash_withdrawal')!;
    const gas = list.find(c => c.name === 'Gas')!;
    expect(await repo.usableId(familyId, transit.id, null)).toBe(transit.id);
    await expect(repo.usableId(familyId, cash.id, null)).rejects.toMatchObject({ status: 400, message: 'Unknown category' });
    await expect(repo.usableId(familyId, 'nope', null)).rejects.toMatchObject({ status: 400 });
    await repo.update(familyId, gas.id, { archived: true });
    await expect(repo.usableId(familyId, gas.id, null)).rejects.toMatchObject({ status: 400 });
    expect(await repo.usableId(familyId, gas.id, gas.id)).toBe(gas.id);
  });
});
