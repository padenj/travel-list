// server/__tests__/expenseSettings.routes.test.ts
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { makeTripApp, TripApp } from './helpers/tripApp';

describe('settings APIs for expenses', () => {
  let t: TripApp;

  beforeEach(async () => {
    vi.resetModules();
    t = await makeTripApp();
  });

  afterEach(async () => { await t.closeDb(); });

  describe('/api/expense-categories', () => {
    it('lists the seeded categories in order with built-in keys', async () => {
      const res = await t.api.get('/expense-categories');
      expect(res.status).toBe(200);
      expect(res.body.slice(0, 3).map((c: { name: string; systemKey: string }) => [c.name, c.systemKey]))
        .toEqual([['Flight', 'flight'], ['Lodging', 'lodging'], ['Transit', 'transit']]);
    });

    it('adds, renames, reorders, archives and deletes', async () => {
      const created = await t.api.post('/expense-categories', { name: 'Tips' });
      expect(created.status).toBe(201);
      const id = created.body.id;
      expect((await t.api.patch(`/expense-categories/${id}`, { name: 'Tipping', position: 0 })).body).toMatchObject({ name: 'Tipping', position: 0 });
      expect((await t.api.patch(`/expense-categories/${id}`, { archived: true })).body.archived).toBe(true);
      expect((await t.api.get('/expense-categories')).body.map((c: { id: string }) => c.id)).not.toContain(id);
      expect((await t.api.get('/expense-categories?includeArchived=1')).body.map((c: { id: string }) => c.id)).toContain(id);
      expect((await t.api.del(`/expense-categories/${id}`)).status).toBe(204);
    });

    it('protects built-ins and duplicate names', async () => {
      const flight = (await t.api.get('/expense-categories')).body[0];
      const res = await t.api.patch(`/expense-categories/${flight.id}`, { name: 'Air' });
      expect(res).toMatchObject({ status: 400, body: { error: "Built-in categories can't be changed" } });
      expect((await t.api.post('/expense-categories', { name: 'food' })).status).toBe(409);
    });

    it("hides another family's categories", async () => {
      const other = await t.otherFamilyAuth();
      const mine = (await t.api.get('/expense-categories')).body[3];
      expect((await t.api.patch(`/expense-categories/${mine.id}`, { name: 'Mine' }, other)).status).toBe(404);
    });
  });

  describe('/api/loyalty-programs', () => {
    it('adds, renames, archives and deletes', async () => {
      const created = await t.api.post('/loyalty-programs', { name: 'World of Hyatt' });
      expect(created.status).toBe(201);
      const id = created.body.id;
      expect((await t.api.get('/loyalty-programs')).body).toEqual([expect.objectContaining({ id, name: 'World of Hyatt', usageCount: 0 })]);
      expect((await t.api.patch(`/loyalty-programs/${id}`, { name: 'Hyatt' })).body.name).toBe('Hyatt');
      expect((await t.api.patch(`/loyalty-programs/${id}`, { archived: true })).body.archived).toBe(true);
      expect((await t.api.get('/loyalty-programs')).body).toEqual([]);
      expect((await t.api.del(`/loyalty-programs/${id}`)).status).toBe(204);
    });

    it('rejects duplicates and hides other families', async () => {
      await t.api.post('/loyalty-programs', { name: 'Amex MR' });
      expect((await t.api.post('/loyalty-programs', { name: 'amex mr' })).status).toBe(409);
      const other = await t.otherFamilyAuth();
      expect((await t.api.get('/loyalty-programs', other)).body).toEqual([]);
    });
  });
});
