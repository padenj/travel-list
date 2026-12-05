import { KeyboardEvent, useState } from 'react';
import { Badge, Button, Text } from '@mantine/core';
import { IconPlane } from '@tabler/icons-react';
import { FlightRow } from '../utils/flightRows';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, isArchived } from '../utils/elementStatus';
import { AttentionIcon } from './AttentionIcon';
import classes from './FlightsSection.module.css';

interface FlightsSectionProps {
  rows: FlightRow[];
  totalLabel: string;
  /** Paid across the section's bookings; '' hides it. */
  paidLabel?: string;
  /** Notes of elements flagged "Needs attention", by element id. */
  attention?: Map<string, string>;
  onOpen: (elementId: string) => void;
}

export function FlightsSection({ rows, totalLabel, paidLabel = '', attention, onOpen }: FlightsSectionProps) {
  const [showArchived, setShowArchived] = useState(false);
  const active = rows.filter(row => !isArchived(row.status));
  const archived = rows.filter(row => isArchived(row.status));
  const summary = [totalLabel && `Total ${totalLabel}`, paidLabel && `Paid ${paidLabel}`].filter(Boolean).join(' · ');

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onOpen(id);
    }
  };

  const renderRow = (row: FlightRow, index: number) => (
    <div
      key={row.id}
      className={`${classes.grid} ${classes.row}`}
      data-tone={index % 2 === 0 ? 'a' : 'b'}
      role="button"
      tabIndex={0}
      aria-label={`Open ${row.name}`}
      onClick={() => onOpen(row.id)}
      onKeyDown={event => handleKeyDown(event, row.id)}
    >
      <span className={`${classes.name} ${classes.strong}`}>{row.name}{attention?.has(row.id) && <AttentionIcon note={attention.get(row.id)} />}</span>
      <span className={classes.date}>{row.dateLabel}</span>
      <span className={`${classes.price} ${row.status === 'booked' ? '' : classes.muted}`}>{row.priceLabel}</span>
      <span className={classes.confirm}>{row.confirmation}</span>
      <span className={`${classes.badges} ${classes.badgeList}`}>
        {row.status !== 'booked' && (
          <Badge size="sm" variant="light" tt="none" color={ELEMENT_STATUS_COLOR[row.status]}>{ELEMENT_STATUS_LABEL[row.status]}</Badge>
        )}
        {row.bookingCount > 0 && (
          <Badge size="sm" variant="light" tt="none">
            {row.bookingCount} {row.bookingCount === 1 ? 'booking' : 'bookings'}
          </Badge>
        )}
      </span>

      {row.legs.length === 0 && <span className={`${classes.note} ${classes.muted}`}>No legs yet</span>}

      {row.legs.map(leg => (
        <LegLines key={leg.id} leg={leg} />
      ))}
    </div>
  );

  return (
    <section aria-label="Flights" className={classes.section}>
      <div className={classes.band}>
        <Text fw={700} className={classes.bandTitle}>
          <IconPlane size={16} aria-hidden /> Flights ({active.length})
        </Text>
        {summary && <Text size="sm" c="dimmed">{summary}</Text>}
      </div>

      <div className={`${classes.grid} ${classes.columns}`} aria-hidden>
        <span className={classes.name}>Flight</span>
        <span className={classes.date}>Date</span>
        <span className={classes.times}>Depart → Arrive</span>
        <span className={classes.price}>Price</span>
        <span className={classes.confirm}>Confirm #</span>
      </div>

      {active.map(renderRow)}

      {archived.length > 0 && (
        <div className={classes.archived}>
          <Button variant="subtle" size="compact-xs" aria-expanded={showArchived} onClick={() => setShowArchived(open => !open)}>
            {`Archived (${archived.length})`}
          </Button>
        </div>
      )}
      {showArchived && archived.map(renderRow)}
    </section>
  );
}

function LegLines({ leg }: { leg: FlightRow['legs'][number] }) {
  return (
    <>
      <span className={classes.legLabel}>{`${leg.label} ${leg.route}`.trim()}</span>
      <span className={classes.legTimes}>{leg.times}</span>
      {leg.layoverAfter && <span className={`${classes.note} ${classes.muted}`}>⏱ {leg.layoverAfter} layover</span>}
    </>
  );
}
