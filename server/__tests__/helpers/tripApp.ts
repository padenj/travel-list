import request from 'supertest';
import express from 'express';

// Builds the API with fresh modules. Call `vi.resetModules()` first, and import repositories
// dynamically inside tests so they share this app's database.
export async function makeTripApp() {
  const { default: routes } = await import('../../routes');
  const { generateToken } = await import('../../auth');
  const { seedFamilyTrip } = await import('../../test-utils/destinationFixtures');
  const { closeDb } = await import('../../db');
  const app = express();
  app.use(express.json());
  app.use('/api', routes);
  const seed = await seedFamilyTrip();
  const dadRow = await seed.db.get(`SELECT * FROM users WHERE id = ?`, [seed.dad]);
  const auth = `Bearer ${generateToken(dadRow)}`;
  const at = (path: string) => `/api/trips/${seed.tripId}${path}`;

  const t = {
    app, seed, auth, closeDb, tripId: seed.tripId,
    get: (path: string) => request(app).get(at(path)).set('Authorization', auth),
    post: (path: string, body: unknown = {}) => request(app).post(at(path)).set('Authorization', auth).send(body as object),
    patch: (path: string, body: unknown = {}) => request(app).patch(at(path)).set('Authorization', auth).send(body as object),
    put: (path: string, body: unknown = {}) => request(app).put(at(path)).set('Authorization', auth).send(body as object),
    del: (path: string) => request(app).delete(at(path)).set('Authorization', auth),
    async flight(name = 'F', day = '2027-01-01'): Promise<string> {
      const res = await t.post('/elements', {
        elementType: 'flight', name,
        typeSpecificData: { legs: [{ departureAirport: 'SEA', arrivalAirport: 'SJD', departureDatetime: `${day}T08:00:00Z`, arrivalDatetime: `${day}T12:00:00Z` }] },
      });
      return res.body.id;
    },
    async traveler(displayName = 'Dad'): Promise<string> {
      return (await t.post('/participants', { displayName })).body.id;
    },
    async stay(booking: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
      const res = await t.post('/elements', {
        elementType: 'hotel', name: 'Casa', typeSpecificData: { checkInDate: '2027-01-01', checkOutDate: '2027-01-04' }, booking, ...extra,
      });
      return res;
    },
    async car(booking: Record<string, unknown> = {}, details: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
      return t.post('/elements', {
        elementType: 'car_rental', name: 'Hertz',
        typeSpecificData: {
          pickupDate: '2027-01-01', pickupTime: '10:30', returnDate: '2027-01-04', returnTime: '09:00',
          pickupLocationType: 'on_airport', pickupAirportCode: 'MCO', ...details,
        },
        booking, ...extra,
      });
    },
    async activity(typeSpecificData: Record<string, unknown> = {}, booking: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
      return t.post('/elements', {
        elementType: 'activity', name: 'Hamilton',
        typeSpecificData: { kind: 'ticket', startDate: '2027-05-08', ...typeSpecificData }, booking, ...extra,
      });
    },
    async stayBooking(elementId: string) {
      const all = await t.get('/bookings');
      return all.body.find((b: { elementIds: string[]; status: string }) => b.elementIds.includes(elementId) && b.status !== 'cancelled');
    },
    async paymentMethod(nickname = 'Visa - 1234'): Promise<string> {
      return (await request(app).post('/api/payment-methods').set('Authorization', auth).send({ nickname })).body.id;
    },
    // Requests to `/api<path>` (not trip-relative). `as` overrides the Authorization header.
    api: {
      get: (path: string, as = auth) => request(app).get(`/api${path}`).set('Authorization', as),
      post: (path: string, body: unknown = {}, as = auth) => request(app).post(`/api${path}`).set('Authorization', as).send(body as object),
      patch: (path: string, body: unknown = {}, as = auth) => request(app).patch(`/api${path}`).set('Authorization', as).send(body as object),
      del: (path: string, as = auth) => request(app).delete(`/api${path}`).set('Authorization', as),
    },
    // An Authorization header for an admin of a different family.
    async otherFamilyAuth(): Promise<string> {
      const familyId = `other-family-${Math.random().toString(36).slice(2)}`;
      const userId = `other-user-${Math.random().toString(36).slice(2)}`;
      await seed.db.run(`INSERT INTO families (id, name) VALUES (?, 'Other')`, [familyId]);
      await seed.db.run(
        `INSERT INTO users (id, name, username, role, familyId) VALUES (?, 'Zed', ?, 'FamilyAdmin', ?)`,
        [userId, userId, familyId]
      );
      return `Bearer ${generateToken(await seed.db.get(`SELECT * FROM users WHERE id = ?`, [userId]))}`;
    },
  };
  return t;
}

export type TripApp = Awaited<ReturnType<typeof makeTripApp>>;
