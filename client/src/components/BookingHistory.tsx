import { useState } from 'react';
import { Box, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { Booking, TripElement } from '../types/trip';
import { bookingTotal, chainFor, chainSavings, previousBookingLine } from '../utils/bookingChain';
import { journeyPriceLines } from '../utils/journeyPrices';
import { formatPrice } from '../utils/flightRows';
import { BookingTransactionList } from './BookingTransactionList';

interface BookingHistoryProps {
  tripId: string;
  booking: Booking;
  /** The whole trip's bookings (the chain is found through them). */
  bookings: Booking[];
  elements: TripElement[];
  refreshKey?: number;
  onChanged: () => Promise<void> | void;
}

// Savings line plus a collapsed list of the bookings this one replaced. Renders nothing for a booking that was never rebooked.
export function BookingHistory({ tripId, booking, bookings, elements, refreshKey = 0, onChanged }: BookingHistoryProps) {
  const [open, setOpen] = useState(false);
  const [transactionsFor, setTransactionsFor] = useState<string | null>(null);
  const chain = chainFor(booking, bookings);
  const savings = chainSavings(chain);
  if (!savings) return null;
  const previous = chain.slice(0, -1).reverse();

  return (
    <Box mt={4}>
      <Text size="sm" fw={600} c="teal">{savings.label}</Text>
      <Button variant="subtle" size="compact-xs" px={0} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {`Previous bookings (${previous.length})`}
      </Button>
      {open && (
        <Stack gap={4} mt={4}>
          {previous.map(b => {
            const prices = journeyPriceLines(b, elements);
            const total = bookingTotal(b);
            const totalLabel = formatPrice(total.cash, total.points);
            return (
              <Paper key={b.id} withBorder p={6}>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="sm" fw={600}>{b.confirmationNumber || 'No confirmation number'}</Text>
                  <Button size="compact-xs" variant="subtle" onClick={() => setTransactionsFor(id => (id === b.id ? null : b.id))}>
                    Transactions
                  </Button>
                </Group>
                {prices.length > 0
                  ? prices.map(line => <Text key={line.elementId} size="xs" c="dimmed">{line.text}</Text>)
                  : totalLabel && <Text size="xs" c="dimmed">{`Total ${totalLabel}`}</Text>}
                <Text size="xs">{previousBookingLine(b)}</Text>
                {transactionsFor === b.id && (
                  <BookingTransactionList tripId={tripId} bookingId={b.id} addKind="refund" refreshKey={refreshKey} onChanged={onChanged} />
                )}
              </Paper>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
