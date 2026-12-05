import { KeyboardEvent, useState } from 'react';
import { Badge, Button, Text } from '@mantine/core';
import { IconBed } from '@tabler/icons-react';
import { LodgingRow } from '../utils/lodgingRows';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, isArchived } from '../utils/elementStatus';
import { AttentionIcon } from './AttentionIcon';
import classes from './LodgingSection.module.css';

interface LodgingSectionProps {
  rows: LodgingRow[];
  totalLabel: string;
  /** Paid across the section's bookings; '' hides it. */
  paidLabel?: string;
  /** Notes of elements flagged "Needs attention", by element id. */
  attention?: Map<string, string>;
  onOpen: (elementId: string) => void;
}

export function LodgingSection({ rows, totalLabel, paidLabel = '', attention, onOpen }: LodgingSectionProps) {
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

  const renderRow = (row: LodgingRow, index: number) => (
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
        {row.roomCount > 0 && (
          <Badge size="sm" variant="light" tt="none">
            {row.roomCount} {row.roomCount === 1 ? 'room' : 'rooms'}
          </Badge>
        )}
      </span>
      {(row.destination || row.deadline || row.paid || row.remaining) && (
        <span className={classes.sub}>
          {row.destination && (
            <Badge size="sm" variant="light" tt="none" color={row.destination.color ?? 'gray'}>{row.destination.name}</Badge>
          )}
          {row.deadline && (
            <span className={classes.deadline} data-state={row.deadline.state}>{row.deadline.label}</span>
          )}
          {row.paid && <span className={classes.paid}>{row.paid}</span>}
          {row.remaining && <span className={classes.remaining}>{row.remaining}</span>}
        </span>
      )}
    </div>
  );

  return (
    <section aria-label="Lodging" className={classes.section}>
      <div className={classes.band}>
        <Text fw={700} className={classes.bandTitle}>
          <IconBed size={16} aria-hidden /> Lodging ({active.length})
        </Text>
        {summary && <Text size="sm" c="dimmed">{summary}</Text>}
      </div>

      <div className={`${classes.grid} ${classes.columns}`} aria-hidden>
        <span className={classes.name}>Hotel</span>
        <span className={classes.date}>Dates</span>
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
