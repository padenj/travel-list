// server/migrations/migrations/20261201_01_activity_details.cjs
// Activities: kind, address, end, duration, source and website; start times stored as HH:MM.
const COLUMNS = [
  ['kind', "TEXT NOT NULL DEFAULT 'ticket'"],
  ['address', 'TEXT'],
  ['end_date', 'TEXT'],
  ['end_time', 'TEXT'],
  ['duration_value', 'REAL'],
  ['duration_unit', 'TEXT'],
  ['source_type', 'TEXT'],
  ['website', 'TEXT'],
];

async function columnNames(db) {
  return (await db.all('PRAGMA table_info(activity_element_details)')).map(c => c.name);
}

async function up({ db }) {
  await db.exec('BEGIN');
  try {
    const existing = await columnNames(db);
    for (const [name, type] of COLUMNS) {
      if (!existing.includes(name)) await db.exec(`ALTER TABLE activity_element_details ADD COLUMN ${name} ${type}`);
    }
    await db.exec(`UPDATE activity_element_details SET activity_time = substr(activity_time, 1, 5) WHERE length(activity_time) > 5`);
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

async function down({ db }) {
  await db.exec('BEGIN');
  try {
    const existing = await columnNames(db);
    for (const [name] of [...COLUMNS].reverse()) {
      if (existing.includes(name)) await db.exec(`ALTER TABLE activity_element_details DROP COLUMN ${name}`);
    }
    await db.exec('COMMIT');
  } catch (err) {
    await db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { up, down };
