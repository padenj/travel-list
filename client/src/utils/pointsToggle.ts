import { useEffect, useState } from 'react';

/** What a form passes to its points inputs and its "Use points" checkbox. */
export interface PointsControl {
  show: boolean;
  onChange: (on: boolean) => void;
}

// True when any value is a non-zero number; blank, zero and non-numeric text don't count.
export function hasPoints(...values: (string | number | null | undefined)[]): boolean {
  return values.some(v => v != null && Number.isFinite(Number(v)) && Number(v) !== 0);
}

interface Options {
  /** Whether the form's values already contain points. */
  hasPoints: boolean;
  /** Empties every points value the form owns; called when the checkbox is unticked. */
  clear: () => void;
  /** A new key forgets an earlier tick (a new edit session, or a dialog that was closed and reopened). */
  resetKey?: unknown;
}

export function usePointsToggle({ hasPoints: detected, clear, resetKey }: Options): PointsControl {
  const [ticked, setTicked] = useState(false);
  const [seenKey, setSeenKey] = useState(resetKey);
  if (!Object.is(seenKey, resetKey)) {
    setSeenKey(resetKey);
    setTicked(false);
  }
  // Once points are found, stay ticked even if the user empties the field.
  useEffect(() => {
    if (detected && !ticked) setTicked(true);
  }, [detected, ticked]);
  return {
    show: detected || ticked,
    onChange: on => {
      setTicked(on);
      if (!on) clear();
    },
  };
}
