import { Tooltip } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';

interface AttentionIconProps {
  note?: string | null;
  size?: number;
}

// Alert marker for an element flagged "Needs attention"; hovering shows its note.
export function AttentionIcon({ note, size = 16 }: AttentionIconProps) {
  const text = note?.trim() || 'Needs attention';
  return (
    <Tooltip label={text} multiline maw={280} withArrow events={{ hover: true, focus: true, touch: true }}>
      <span role="img" aria-label={`Needs attention: ${text}`} tabIndex={0} style={{ display: 'inline-flex', verticalAlign: 'middle', marginLeft: 6, color: 'var(--mantine-color-orange-6)' }}>
        <IconAlertTriangle size={size} aria-hidden />
      </span>
    </Tooltip>
  );
}
