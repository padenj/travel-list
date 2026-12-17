import { Badge, Button, Text, Title } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { Trip } from '../types/trip';
import { formatNights, formatTripDateRange, nightsBetween } from '../utils/tripDates';
import { AddMenu } from './AddMenu';
import classes from './TripHeader.module.css';

interface TripHeaderProps {
  trip: Trip;
  onAddFlight: () => void;
  onAddLodging: () => void;
  onAddCarRental: () => void;
  onAddActivity: () => void;
  /** Set on the Expenses tab: Add opens the new-expense form instead of the element menu. */
  onAddExpense?: () => void;
}

export function TripHeader({ trip, onAddFlight, onAddLodging, onAddCarRental, onAddActivity, onAddExpense }: TripHeaderProps) {
  const range = formatTripDateRange(trip.startDate, trip.endDate);
  const nights = nightsBetween(trip.startDate, trip.endDate);

  return (
    <div className={classes.header}>
      <div>
        <div className={classes.meta}>
          <Title order={2}>{trip.name}</Title>
          {trip.tripType && <Badge variant="light">{trip.tripType}</Badge>}
        </div>
        {(range || trip.description) && (
          <Text size="sm" c="dimmed">
            {range}
            {range && nights !== null ? ` · ${formatNights(nights)}` : ''}
            {range && trip.description ? ' · ' : ''}
            {trip.description}
          </Text>
        )}
      </div>
      {onAddExpense ? (
        <Button className={classes.add} leftSection={<IconPlus size={16} />} onClick={onAddExpense}>Add expense</Button>
      ) : (
        <AddMenu
          className={classes.add} onAddFlight={onAddFlight} onAddLodging={onAddLodging} onAddCarRental={onAddCarRental}
          onAddActivity={onAddActivity}
        />
      )}
    </div>
  );
}
