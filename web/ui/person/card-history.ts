type Position = Pick<NavigationHistoryEntry, "key" | "index">;

export function historyPosition(current: Position | null): Position | null {
  // A refresh replaces the live entry and its index becomes -1. The slot stays the same.
  return current === null ? null : { key: current.key, index: current.index };
}

/**
Several history events may arrive while the browser returns to a changed card.
Only ask when the card is back in place.
*/
export function holdTrip(
  ask: (steps: number) => void,
  undo: (steps: number) => void,
): (away: number | null) => void {
  let destination: number | null = null;
  return (away) => {
    if (away === 0 || (away === null && destination !== null)) {
      if (destination !== null) ask(destination);
      destination = null;
      return;
    }
    // The first press chooses where to go. Further events just bring the card back.
    const distance = away ?? -1;
    destination ??= distance;
    undo(-distance);
  };
}
