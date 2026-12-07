import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getDb, closeDb } from '../db';
import { TransactionRepository } from './transactionRepository';
import { BookingRepository } from './bookingRepository';
import { TripElementRepository } from './tripElementRepository';
import { TripParticipantRepository } from './tripParticipantRepository';
import { ExpenseCategoryRepository } from './expenseCategoryRepository';
import { LoyaltyProgramRepository } from './loyaltyProgramRepository';
import { PaymentMethodRepository } from './paymentMethodRepository';
import { v4 as uuidv4 } from 'uuid';

describe('TransactionRepository', () => {
  let repo: TransactionRepository;
  let bookingId: string;
  let tripId: string;

  beforeEach(async () => {
    await getDb();
    repo = new TransactionRepository();
    const bookingRepo = new BookingRepository();
    const participantRepo = new TripParticipantRepository();

    const db = await getDb();
    const familyId = uuidv4();
    tripId = uuidv4();
    const elementId = uuidv4();

    await db.run(
      'INSERT INTO families (id, name, created_at, updated_at) VALUES (?, ?, datetime("now"), datetime("now"))',
      [familyId, 'Test Family']
    );
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [tripId, familyId, 'Test Trip', '2026-06-01', '2026-06-10']
    );
    await db.run(
      `INSERT INTO trip_elements (id, trip_id, element_type, name, created_at, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [elementId, tripId, 'flight', 'Flight']
    );
    const participant = await participantRepo.createParticipant(tripId, { displayName: 'A' });
    const booking = await bookingRepo.createBooking(tripId, { elementIds: [elementId], travelerIds: [participant.id] });
    bookingId = booking.id;
  });

  afterEach(async () => {
    await closeDb();
  });

  describe('addTransaction', () => {
    it('creates a transaction with cash amount and notes', async () => {
      const txn = await repo.addTransaction(bookingId, {
        amountCash: 78.98,
        transactionDate: '2026-01-15',
        notes: 'Fee breakdown: base $70 + taxes $8.98',
      });
      expect(txn.id).toBeDefined();
      expect(txn.bookingId).toBe(bookingId);
      expect(txn.amountCash).toBe(78.98);
      expect(txn.amountPoints).toBe(0);
      expect(txn.notes).toBe('Fee breakdown: base $70 + taxes $8.98');
    });

    it('stores a refund negative and returns it positive with kind refund', async () => {
      const txn = await repo.addTransaction(bookingId, { kind: 'refund', amountCash: 460, amountPoints: 1000, transactionDate: '2026-02-01' });
      expect(txn.kind).toBe('refund');
      expect(txn.amountCash).toBe(460);
      expect(txn.amountPoints).toBe(1000);
      const db = await getDb();
      const raw = await db.get('SELECT amount_cash, amount_points FROM transactions WHERE id = ?', [txn.id]);
      expect(raw).toEqual({ amount_cash: -460, amount_points: -1000 });
    });

    it('defaults kind to payment', async () => {
      const txn = await repo.addTransaction(bookingId, { amountCash: 10 });
      expect(txn.kind).toBe('payment');
    });

    it('rejects negative refund amounts', async () => {
      await expect(repo.addTransaction(bookingId, { kind: 'refund', amountCash: -5 })).rejects.toThrow(/Refund amounts must be 0 or more/);
    });

    it('rejects an unknown kind', async () => {
      await expect(repo.addTransaction(bookingId, { kind: 'gift' as any, amountCash: 5 })).rejects.toThrow(/kind/);
    });

    it('defaults transactionDate to today when omitted', async () => {
      const txn = await repo.addTransaction(bookingId, { amountCash: 50 });
      expect(txn.transactionDate).toBeTruthy();
    });

    it('rejects a transaction with both cash and points as zero', async () => {
      await expect(repo.addTransaction(bookingId, { amountCash: 0, amountPoints: 0 })).rejects.toThrow(/amount/i);
    });
  });

  describe('getTransactionsForBooking', () => {
    it('returns transactions ordered by transaction_date then created_at', async () => {
      await repo.addTransaction(bookingId, { amountCash: 78.98, transactionDate: '2026-01-15' });
      await repo.addTransaction(bookingId, { amountCash: -10, transactionDate: '2026-02-01' });
      const txns = await repo.getTransactionsForBooking(bookingId);
      expect(txns).toHaveLength(2);
      expect(txns[0].transactionDate).toBe('2026-01-15');
      expect(txns[1].transactionDate).toBe('2026-02-01');
    });
  });

  describe('updateTransaction', () => {
    it('keeps a refund negative in storage when its amount is edited', async () => {
      const txn = await repo.addTransaction(bookingId, { kind: 'refund', amountCash: 50, transactionDate: '2026-02-01' });
      const updated = await repo.updateTransaction(txn.id, { amountCash: 40 });
      expect(updated.amountCash).toBe(40);
      expect(updated.kind).toBe('refund');
      const db = await getDb();
      expect((await db.get('SELECT amount_cash FROM transactions WHERE id = ?', [txn.id])).amount_cash).toBe(-40);
    });

    it('updates the amount and notes', async () => {
      const txn = await repo.addTransaction(bookingId, { amountCash: 78.98, transactionDate: '2026-01-15' });
      const updated = await repo.updateTransaction(txn.id, { amountCash: 79.5, notes: 'corrected' });
      expect(updated.amountCash).toBe(79.5);
      expect(updated.notes).toBe('corrected');
    });

    it('rejects reducing both amounts to zero', async () => {
      const txn = await repo.addTransaction(bookingId, { amountCash: 78.98, transactionDate: '2026-01-15' });
      await expect(repo.updateTransaction(txn.id, { amountCash: 0 })).rejects.toThrow(/non-zero/);
    });
  });

  describe('deleteTransaction', () => {
    it('removes a transaction', async () => {
      const txn = await repo.addTransaction(bookingId, { amountCash: 78.98, transactionDate: '2026-01-15' });
      await repo.deleteTransaction(txn.id);
      const txns = await repo.getTransactionsForBooking(bookingId);
      expect(txns).toEqual([]);
    });
  });
});

describe('TransactionRepository — trip ledger', () => {
  let repo: TransactionRepository;
  let familyId: string;
  let tripId: string;
  let hotelId: string;
  let hotelBooking: string;
  let food: string;

  const element = async (type: string, name: string) => {
    const id = uuidv4();
    await (await getDb()).run(
      `INSERT INTO trip_elements (id, trip_id, element_type, name, created_at, updated_at) VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))`,
      [id, tripId, type, name]
    );
    return id;
  };
  const booking = async (elementIds: string[], confirmationNumber?: string) =>
    (await new BookingRepository().createBooking(tripId, { elementIds, travelerIds: [], confirmationNumber })).id;
  const expense = (extra: Record<string, unknown> = {}) =>
    repo.addTripTransaction(tripId, { kind: 'expense', item: 'Tacos', categoryId: food, amountCash: 10, ...extra });

  beforeEach(async () => {
    const db = await getDb();
    repo = new TransactionRepository();
    familyId = uuidv4();
    tripId = uuidv4();
    await db.run(`INSERT INTO families (id, name, created_at, updated_at) VALUES (?, 'F', datetime('now'), datetime('now'))`, [familyId]);
    await db.run(
      `INSERT INTO trips (id, family_id, name, start_date, end_date, created_at, updated_at)
       VALUES (?, ?, 'T', '2027-01-01', '2027-01-09', datetime('now'), datetime('now'))`,
      [tripId, familyId]
    );
    hotelId = await element('hotel', 'Casa');
    hotelBooking = await booking([hotelId], 'H1');
    food = (await new ExpenseCategoryRepository().list(familyId)).find(c => c.name === 'Food')!.id;
  });

  afterEach(async () => {
    await closeDb();
  });

  it('adds a manual expense with its category and cost', async () => {
    const t = await expense({ item: ' Tacos ', amountCash: 42.5, transactionDate: '2027-01-02', fxFeeCash: 1.25 });
    expect(t).toMatchObject({
      tripId, bookingId: null, elementId: null, kind: 'expense', item: 'Tacos', label: 'Tacos',
      categoryId: food, categoryName: 'Food', categorySource: 'custom', amountCash: 42.5, fxFeeCash: 1.25, cost: 43.75,
      transactionDate: '2027-01-02', withdrawalMode: null, paymentMethodIsCash: false,
    });
  });

  it('requires an item, a kind for the trip and a usable category', async () => {
    await expect(expense({ item: '  ' })).rejects.toThrow('Item must be 1–120 characters');
    await expect(expense({ categoryId: undefined })).rejects.toThrow('Choose a category');
    const cash = (await new ExpenseCategoryRepository().getBySystemKey(familyId, 'cash_withdrawal')).id;
    await expect(expense({ categoryId: cash })).rejects.toThrow('Unknown category');
    await expect(expense({ kind: 'payment' })).rejects.toThrow("kind must be 'expense' or 'withdrawal'");
  });

  it('files withdrawals under Cash withdrawal; a tracked one costs only its fees', async () => {
    const t = await repo.addTripTransaction(tripId, {
      kind: 'withdrawal', item: 'ATM', amountCash: 100, withdrawalMode: 'track', otherFeesCash: 3.5, otherFeesLabel: 'ATM fee',
    });
    expect(t).toMatchObject({ categoryName: 'Cash withdrawal', categorySource: 'custom', withdrawalMode: 'track', cost: 3.5 });
    await expect(repo.addTripTransaction(tripId, { kind: 'withdrawal', item: 'ATM', amountCash: 100 }))
      .rejects.toThrow("withdrawalMode must be 'track' or 'spend'");
  });

  it('needs a loyalty program for manual points and creates one from a name', async () => {
    await expect(expense({ amountCash: 0, amountPoints: 500 })).rejects.toThrow('Choose a loyalty program for the points');
    const t = await expense({ amountCash: 0, amountPoints: 500, loyaltyProgramName: 'Amex MR' });
    expect(t.loyaltyProgramName).toBe('Amex MR');
    expect((await new LoyaltyProgramRepository().list(familyId)).map(p => p.name)).toEqual(['Amex MR']);
  });

  it('ignores a loyalty program when there are no points', async () => {
    const t = await expense({ loyaltyProgramName: 'Amex MR' });
    expect(t.loyaltyProgramId).toBeNull();
    expect(await new LoyaltyProgramRepository().list(familyId)).toEqual([]);
  });

  it('keeps a typed payment method only when the save succeeds', async () => {
    await expect(expense({ amountCash: 0, amountPoints: 5, paymentMethodName: 'Chase' })).rejects.toThrow('Choose a loyalty program');
    expect((await new PaymentMethodRepository().list(familyId)).map(m => m.nickname)).not.toContain('Chase');
    const t = await expense({ paymentMethodName: 'Chase' });
    expect(t.paymentMethodNickname).toBe('Chase');
  });

  it('labels booking rows from the booking and fixes their category', async () => {
    const pay = await repo.addTransaction(hotelBooking, { amountCash: 300, transactionDate: '2027-01-01' });
    expect(pay).toMatchObject({
      bookingId: hotelBooking, tripId, elementId: hotelId, item: null, label: 'Casa', categoryName: 'Lodging', categorySource: 'booking', cost: 300,
    });
    const refund = await repo.addTransaction(hotelBooking, { kind: 'refund', amountCash: 50 });
    expect(refund).toMatchObject({ kind: 'refund', amountCash: 50, cost: -50 });
    await expect(repo.addTransaction(hotelBooking, { amountCash: 1, item: 'x' }))
      .rejects.toThrow('Booking transactions take their name and category from the booking');
    await expect(repo.updateTransaction(pay.id, { item: 'x' }))
      .rejects.toThrow('Booking transactions take their name and category from the booking');
    await expect(repo.updateTransaction(pay.id, { categoryId: food }))
      .rejects.toThrow('Category is set automatically for this booking');
  });

  it('flags which rows can change category', async () => {
    const tour = await booking([await element('activity', 'Snorkel')]);
    const flight = await booking([await element('flight', 'SEA → SJD')]);
    const car = await booking([await element('car_rental', 'Hertz')]);
    const flags = async (id: string) => (await repo.addTransaction(id, { amountCash: 1 })).categoryEditable;
    expect(await flags(tour)).toBe(true);
    expect(await flags(hotelBooking)).toBe(false);
    expect(await flags(flight)).toBe(false);
    expect(await flags(car)).toBe(false);
    expect((await expense()).categoryEditable).toBe(true);
    const atm = await repo.addTripTransaction(tripId, { kind: 'withdrawal', item: 'ATM', amountCash: 20, withdrawalMode: 'spend' });
    expect(atm.categoryEditable).toBe(false);
  });

  it("changes an activity booking's category from one of its payments", async () => {
    const tour = await booking([await element('activity', 'Snorkel')]);
    const first = await repo.addTransaction(tour, { amountCash: 10 });
    const second = await repo.addTransaction(tour, { amountCash: 20 });
    const updated = await repo.updateTransaction(first.id, { categoryId: food, amountCash: 15 });
    expect(updated).toMatchObject({ categoryId: food, categoryName: 'Food', amountCash: 15, categorySource: 'booking' });
    expect((await repo.getTransactionById(second.id))).toMatchObject({ categoryId: food, categoryName: 'Food' });
    const db = await getDb();
    expect((await db.get(`SELECT category_id AS c FROM bookings WHERE id = ?`, [tour])).c).toBe(food);
    expect((await db.get(`SELECT category_id AS c FROM transactions WHERE id = ?`, [first.id])).c).toBeNull();

    const cleared = await repo.updateTransaction(second.id, { categoryId: null });
    expect(cleared).toMatchObject({ categoryId: null, categoryName: 'Uncategorized' });
  });

  it('rejects an unusable activity category without saving anything', async () => {
    const tour = await booking([await element('activity', 'Snorkel')]);
    const pay = await repo.addTransaction(tour, { amountCash: 10 });
    const cash = (await new ExpenseCategoryRepository().getBySystemKey(familyId, 'cash_withdrawal')).id;
    await expect(repo.updateTransaction(pay.id, { categoryId: cash, amountCash: 99 })).rejects.toThrow('Unknown category');
    await expect(repo.updateTransaction(pay.id, { categoryId: 'nope' })).rejects.toThrow('Unknown category');
    await expect(repo.updateTransaction(pay.id, { categoryId: 5 })).rejects.toThrow('Unknown category');
    await expect(repo.updateTransaction(pay.id, { categoryId: food, amountCash: 'x' })).rejects.toThrow('Amount must be a number');
    expect(await repo.getTransactionById(pay.id)).toMatchObject({ amountCash: 10, categoryId: null });
  });

  it("lets an activity payment keep its booking's archived category", async () => {
    const categories = new ExpenseCategoryRepository();
    const tour = await booking([await element('activity', 'Snorkel')]);
    await (await getDb()).run(`UPDATE bookings SET category_id = ? WHERE id = ?`, [food, tour]);
    const pay = await repo.addTransaction(tour, { amountCash: 10 });
    await categories.update(familyId, food, { archived: true });
    expect(await repo.updateTransaction(pay.id, { categoryId: food, notes: 'kept' })).toMatchObject({ categoryId: food, notes: 'kept' });
  });

  it('derives categories for flight, car and activity bookings', async () => {
    const flight = await booking([await element('flight', 'SEA → SJD')]);
    const car = await booking([await element('car_rental', 'Hertz')]);
    const tour = await booking([await element('activity', 'Snorkel')]);
    const empty = await booking([], 'ZZ9');
    await (await getDb()).run(`UPDATE bookings SET category_id = ? WHERE id = ?`, [food, tour]);
    const bare = await booking([await element('activity', 'Museum')]);
    const names = async (id: string) => {
      const t = await repo.addTransaction(id, { amountCash: 1 });
      return [t.label, t.categoryName, t.categorySource];
    };
    expect(await names(flight)).toEqual(['SEA → SJD', 'Flight', 'booking']);
    expect(await names(car)).toEqual(['Hertz', 'Transit', 'booking']);
    expect(await names(tour)).toEqual(['Snorkel', 'Food', 'booking']);
    expect(await names(bare)).toEqual(['Museum', 'Uncategorized', 'booking']);
    expect(await names(empty)).toEqual(['Booking ZZ9', 'Uncategorized', 'booking']);
  });

  it('keeps the category and name of payments whose elements were deleted', async () => {
    const elements = new TripElementRepository();
    const stay = await element('hotel', 'Old Inn');
    const stayBooking = await booking([stay]);
    const flightId = await element('flight', 'SEA → SJD');
    const flightBooking = await booking([flightId]);
    const tour = await element('activity', 'Snorkel');
    const tourBooking = await booking([tour]);
    await (await getDb()).run(`UPDATE bookings SET category_id = ? WHERE id = ?`, [food, tourBooking]);
    for (const id of [stayBooking, flightBooking, tourBooking]) await repo.addTransaction(id, { amountCash: 5 });
    for (const id of [stay, flightId, tour]) await elements.deleteElement(id);

    const rows = (await repo.getTransactionsForTrip(tripId)).filter(t => [stayBooking, flightBooking, tourBooking].includes(t.bookingId!));
    const byBooking = (id: string) => rows.find(t => t.bookingId === id)!;
    expect(byBooking(stayBooking)).toMatchObject({ label: 'Old Inn', categoryName: 'Lodging', categorySource: 'booking', elementId: null, cost: 5 });
    expect(byBooking(flightBooking)).toMatchObject({ label: 'SEA → SJD', categoryName: 'Flight', elementId: null });
    expect(byBooking(tourBooking)).toMatchObject({ label: 'Snorkel', categoryName: 'Food', elementId: null });
  });

  it('prefers live element names and links when a booking has deleted and live elements', async () => {
    const dead = await element('flight', 'Dead leg');
    const live = await element('flight', 'Live leg');
    const id = await booking([dead, live]);
    await new TripElementRepository().deleteElement(dead);
    const t = await repo.addTransaction(id, { amountCash: 1 });
    expect(t).toMatchObject({ label: 'Live leg', categoryName: 'Flight', elementId: live });
  });

  it("gives booking points the booking's loyalty program, else none", async () => {
    expect((await repo.addTransaction(hotelBooking, { amountPoints: 1000 })).loyaltyProgramId).toBeNull();
    const hyatt = await new LoyaltyProgramRepository().create(familyId, 'Hyatt');
    await (await getDb()).run(`UPDATE bookings SET loyalty_program_id = ? WHERE id = ?`, [hyatt.id, hotelBooking]);
    expect((await repo.addTransaction(hotelBooking, { amountPoints: 20000 })).loyaltyProgramName).toBe('Hyatt');
  });

  it('validates foreign details, upper-cases the currency and rounds the rate', async () => {
    const t = await expense({ amountCash: 21.5, foreignCurrency: 'mxn', foreignAmount: 400, exchangeRate: 0.0537501234 });
    expect(t).toMatchObject({ foreignCurrency: 'MXN', foreignAmount: 400, exchangeRate: 0.05375 });
    await expect(expense({ amountCash: 21.5, foreignCurrency: 'MXN', foreignAmount: 400, exchangeRate: 0.06 }))
      .rejects.toThrow('The USD amount does not match the foreign amount × exchange rate');
    await expect(expense({ foreignCurrency: 'EUR' })).rejects.toThrow('Enter the foreign currency, amount and exchange rate together');
  });

  it('updates in place, keeps the kind and clears foreign details with nulls', async () => {
    const t = await expense({ amountCash: 21.5, foreignCurrency: 'MXN', foreignAmount: 400, exchangeRate: 0.05375 });
    const u = await repo.updateTransaction(t.id, { foreignCurrency: null, foreignAmount: null, exchangeRate: null, amountCash: 22 });
    expect(u).toMatchObject({ id: t.id, item: 'Tacos', foreignCurrency: null, foreignAmount: null, exchangeRate: null, amountCash: 22 });
    await expect(repo.updateTransaction(t.id, { kind: 'withdrawal' })).rejects.toThrow("A transaction's kind can't change");
    await expect(repo.updateTransaction('nope', {})).rejects.toMatchObject({ status: 404 });
  });

  it('lists the trip ledger by date, then entry order', async () => {
    await expense({ item: 'B', transactionDate: '2027-01-03' });
    await repo.addTransaction(hotelBooking, { amountCash: 300, transactionDate: '2027-01-01' });
    await expense({ item: 'C', transactionDate: '2027-01-03' });
    expect((await repo.getTransactionsForTrip(tripId)).map(t => t.label)).toEqual(['Casa', 'B', 'C']);
  });
});
