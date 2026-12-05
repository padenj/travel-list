import { KeyboardEvent, useState } from 'react';
import { Badge, Button, Text } from '@mantine/core';
import { IconTicket } from '@tabler/icons-react';
import { ActivityRow } from '../utils/activityRows';
import { ACTIVITY_KIND_LABEL } from '../utils/activityLabels';
import { ELEMENT_STATUS_COLOR, ELEMENT_STATUS_LABEL, isArchived } from '../utils/elementStatus';
import { AttentionIcon } from './AttentionIcon';
import classes from './LodgingSection.module.css';

interface ActivitiesSectionProps {
  rows: ActivityRow[];
  totalLabel: string;
  /** Paid across the section's bookings; '' hides it. */
  paidLabel?: string;
  /** Notes of elements flagged "Needs attention", by element id. */
  attention?: Map<string, string>;
  onOpen: (elementId: string) => void;
}

export function ActivitiesSection({ rows, totalLabel, paidLabel = '', attention, onOpen }: ActivitiesSectionProps) {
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

  const renderRow = (row: ActivityRow, index: number) => (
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
      <span className={classes.date}>{row.whenLabel}</span>
      <span className={`${classes.price} ${row.status === 'booked' ? '' : classes.muted}`}>{row.priceLabel}</span>
      <span className={classes.confirm}>{row.confirmation}</span>
      <span className={`${classes.badges} ${classes.badgeList}`}>
        <Badge size="sm" variant="light" tt="none" color="grape">{ACTIVITY_KIND_LABEL[row.kind]}</Badge>
        {row.status !== 'booked' && (
          <Badge size="sm" variant="light" tt="none" color={ELEMENT_STATUS_COLOR[row.status]}>{ELEMENT_STATUS_LABEL[row.status]}</Badge>
        )}
      </span>
      {(row.location || row.whoLabel || row.deadline || row.paid || row.remaining) && (
        <span className={classes.sub}>
          {row.location && <span>{row.location}</span>}
          {row.whoLabel && <span>{row.whoLabel}</span>}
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
    <section aria-label="Activities" className={classes.section}>
      <div className={classes.band}>
        <Text fw={700} className={classes.bandTitle}>
          <IconTicket size={16} aria-hidden /> Activities ({active.length})
        </Text>
        {summary && <Text size="sm" c="dimmed">{summary}</Text>}
      </div>

      <div className={`${classes.grid} ${classes.columns}`} aria-hidden>
        <span className={classes.name}>Activity</span>
        <span className={classes.date}>When</span>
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
