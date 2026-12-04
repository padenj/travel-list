import { Checkbox } from '@mantine/core';
import { PointsControl } from '../utils/pointsToggle';

// Points inputs stay hidden until this is ticked; unticking clears them (see usePointsToggle).
export function PointsToggle({ control, label = 'Use points' }: { control: PointsControl; label?: string }) {
  return <Checkbox label={label} checked={control.show} onChange={e => control.onChange(e.currentTarget.checked)} />;
}
