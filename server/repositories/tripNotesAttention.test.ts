import { describe, it, expect, beforeEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db';
import { TripRepository } from './tripRepository';
import { TripElementRepository } from './tripElementRepository';

describe('trip notes and needs-attention flag', () => {
  let tripId: string;
  let elementId: string;

  beforeEach(async () => {
    const db = await getDb();
    const familyId = uuidv4();
    tripId = uuidv4();
    elementId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(`INSERT INTO trips (id, family_id, name) VALUES (?, ?, 'T')`, [tripId, familyId]);
    await db.run(`INSERT INTO trip_elements (id, trip_id, element_type, name) VALUES (?, ?, 'activity', 'Tour')`, [elementId, tripId]);
  });

  it('saves and clears general trip notes', async () => {
    const repo = new TripRepository();
    expect((await repo.updateTrip(tripId, { notes: 'Bring cash' })).notes).toBe('Bring cash');
    expect((await repo.updateTrip(tripId, { notes: '' })).notes).toBeNull();
  });

  it('defaults to false and toggles needsAttention on an element', async () => {
    const repo = new TripElementRepository();
    expect((await repo.getElementById(elementId))?.needsAttention).toBe(false);
    await repo.updateElement(elementId, { needsAttention: true, notes: 'Still need tickets' });
    const el = (await repo.getElementsByTrip(tripId))[0];
    expect(el.needsAttention).toBe(true);
    expect(el.notes).toBe('Still need tickets');
    await repo.updateElement(elementId, { needsAttention: false });
    expect((await repo.getElementById(elementId))?.needsAttention).toBe(false);
  });
});
