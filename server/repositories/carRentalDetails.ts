import type { Database } from 'sqlite';

export interface CarDriver {
  participantId: string;
  isPrimary: boolean;
}

export interface CarRentalDetails {
  carClass: string | null;
  exampleModel: string | null;
  pickupDate: string | null;
  pickupTime: string | null;
  pickupLocationType: string | null;
  pickupAirportCode: string | null;
  pickupAddress: string | null;
  pickupPhone: string | null;
  returnSameAsPickup: boolean;
  returnDate: string | null;
  returnTime: string | null;
  returnLocationType: string | null;
  returnAirportCode: string | null;
  returnAddress: string | null;
  returnPhone: string | null;
  actualMakeModel: string | null;
  actualColor: string | null;
  actualPlate: string | null;
  destinationId: string | null;
  destinationName: string | null;
  drivers: CarDriver[];
}

const COLUMNS: Record<string, string> = {
  carClass: 'car_class', exampleModel: 'example_model',
  pickupDate: 'pickup_date', pickupTime: 'pickup_time', pickupLocationType: 'pickup_location_type',
  pickupAirportCode: 'pickup_airport_code', pickupAddress: 'pickup_address', pickupPhone: 'pickup_phone',
  returnSameAsPickup: 'return_same_as_pickup', returnDate: 'return_date', returnTime: 'return_time',
  returnLocationType: 'return_location_type', returnAirportCode: 'return_airport_code',
  returnAddress: 'return_address', returnPhone: 'return_phone',
  actualMakeModel: 'actual_make_model', actualColor: 'actual_color', actualPlate: 'actual_plate',
  destinationId: 'destination_id',
};

function columnValue(key: string, value: unknown): unknown {
  if (key === 'returnSameAsPickup') return value === false ? 0 : 1;
  if (typeof value !== 'string') return value ?? null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return key.endsWith('AirportCode') ? trimmed.toUpperCase() : trimmed;
}

// Writes the car fields present in `data` (a partial update leaves the others alone). `drivers`, when sent,
// replaces the whole driver list in the given order. The return location is cleared while it matches the pickup.
export async function writeCarDetails(db: Database, elementId: string, data: Record<string, unknown>): Promise<void> {
  await db.run('INSERT OR IGNORE INTO car_rental_element_details (element_id) VALUES (?)', [elementId]);
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(COLUMNS)) {
    if (!(key in data)) continue;
    sets.push(`${column} = ?`);
    values.push(columnValue(key, data[key]));
  }
  if (sets.length > 0) {
    await db.run(
      `UPDATE car_rental_element_details SET ${sets.join(', ')}, updated_at = datetime('now') WHERE element_id = ?`,
      [...values, elementId],
    );
  }
  await db.run(
    `UPDATE car_rental_element_details
        SET return_location_type = NULL, return_airport_code = NULL, return_address = NULL, return_phone = NULL
      WHERE element_id = ? AND return_same_as_pickup = 1`,
    [elementId],
  );
  if (Array.isArray(data.drivers)) {
    await db.run('DELETE FROM car_rental_drivers WHERE element_id = ?', [elementId]);
    for (const [position, driver] of (data.drivers as { participantId: string; isPrimary?: boolean }[]).entries()) {
      await db.run(
        'INSERT INTO car_rental_drivers (element_id, participant_id, is_primary, position) VALUES (?, ?, ?, ?)',
        [elementId, driver.participantId, driver.isPrimary ? 1 : 0, position],
      );
    }
  }
}

export async function readCarDetails(db: Database, elementId: string): Promise<CarRentalDetails | null> {
  const row = await db.get(
    `SELECT c.*,
            CASE WHEN d.deleted_at IS NULL THEN d.id END AS live_destination_id,
            CASE WHEN d.deleted_at IS NULL THEN d.name END AS destination_name
       FROM car_rental_element_details c
       LEFT JOIN trip_destinations d ON d.id = c.destination_id
      WHERE c.element_id = ?`,
    [elementId],
  );
  if (!row) return null;
  const drivers = await db.all<{ participantId: string; isPrimary: number }[]>(
    `SELECT participant_id AS participantId, is_primary AS isPrimary
       FROM car_rental_drivers WHERE element_id = ? ORDER BY position`,
    [elementId],
  );
  const fields: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(COLUMNS)) fields[key] = row[column] ?? null;
  return {
    ...(fields as Omit<CarRentalDetails, 'returnSameAsPickup' | 'destinationName' | 'drivers'>),
    returnSameAsPickup: row.return_same_as_pickup !== 0,
    destinationId: row.live_destination_id ?? null,
    destinationName: row.destination_name ?? null,
    drivers: drivers.map(d => ({ participantId: d.participantId, isPrimary: d.isPrimary === 1 })),
  };
}
