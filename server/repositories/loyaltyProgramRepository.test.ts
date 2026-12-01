// server/repositories/loyaltyProgramRepository.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb, closeDb } from '../db';
import { LoyaltyProgramRepository } from './loyaltyProgramRepository';

describe('LoyaltyProgramRepository', () => {
  let repo: LoyaltyProgramRepository;
  let familyId: string;

  beforeEach(async () => {
    const db = await getDb();
    familyId = uuidv4();
    await db.run(`INSERT INTO families (id, name) VALUES (?, 'Fam')`, [familyId]);
    repo = new LoyaltyProgramRepository();
  });
  afterEach(async () => { await closeDb(); });

  it('creates trimmed names and lists active programs by name', async () => {
    await repo.create(familyId, '  World of Hyatt ');
    await repo.create(familyId, 'Delta SkyMiles');
    const list = await repo.list(familyId);
    expect(list.map(p => p.name)).toEqual(['Delta SkyMiles', 'World of Hyatt']);
    expect(list[0]).toMatchObject({ archived: false, usageCount: 0 });
  });

  it('rejects blank, too-long and duplicate names', async () => {
    await expect(repo.create(familyId, '  ')).rejects.toMatchObject({ status: 400, message: 'Name must be 1–60 characters' });
    await expect(repo.create(familyId, 'x'.repeat(61))).rejects.toMatchObject({ status: 400 });
    await repo.create(familyId, 'Hilton Honors');
    await expect(repo.create(familyId, 'hilton honors')).rejects.toMatchObject({ status: 409, message: 'A loyalty program with that name already exists' });
  });

  it('findOrCreate reuses an active program case-insensitively, else creates one', async () => {
    const a = await repo.findOrCreate(familyId, 'Marriott Bonvoy');
    const b = await repo.findOrCreate(familyId, ' marriott bonvoy ');
    expect(b.id).toBe(a.id);
    await repo.update(familyId, a.id, { archived: true });
    const c = await repo.findOrCreate(familyId, 'Marriott Bonvoy');
    expect(c.id).not.toBe(a.id);
  });

  it('renames, archives and unarchives', async () => {
    const p = await repo.create(familyId, 'Hyatt');
    expect((await repo.update(familyId, p.id, { name: 'World of Hyatt' })).name).toBe('World of Hyatt');
    expect((await repo.update(familyId, p.id, { archived: true })).archived).toBe(true);
    expect(await repo.list(familyId)).toEqual([]);
    expect((await repo.list(familyId, true)).length).toBe(1);
    expect((await repo.update(familyId, p.id, { archived: false })).archived).toBe(false);
  });

  it('refuses to delete a program used by a booking or transaction', async () => {
    const db = await getDb();
    const p = await repo.create(familyId, 'Hyatt');
    const tripId = uuidv4();
    await db.run(`INSERT INTO trips (id, family_id, name) VALUES (?, ?, 'T')`, [tripId, familyId]);
    await db.run(`INSERT INTO bookings (id, trip_id, loyalty_program_id) VALUES (?, ?, ?)`, [uuidv4(), tripId, p.id]);
    await expect(repo.remove(familyId, p.id)).rejects.toMatchObject({ status: 409, message: 'Loyalty program is used 1 time. Archive it instead.' });
    const unused = await repo.create(familyId, 'Other');
    await repo.remove(familyId, unused.id);
    expect(await repo.getById(familyId, unused.id)).toBeNull();
  });

  it('scopes everything to the family', async () => {
    const p = await repo.create(familyId, 'Hyatt');
    expect(await repo.getById(uuidv4(), p.id)).toBeNull();
    await expect(repo.update(uuidv4(), p.id, { name: 'X' })).rejects.toMatchObject({ status: 404 });
  });
});
