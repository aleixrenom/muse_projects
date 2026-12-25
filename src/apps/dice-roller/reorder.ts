/**
 * Pure reorder maths for drag-to-reorder within a roll group.
 * Kept separate from the pointer handling so the index logic — the
 * part with a right and wrong answer — is unit-tested.
 */

/** Returns a new list with the item at `from` moved to index `to`. */
export function moveItemToIndex<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= items.length) return items;
  const target = Math.min(Math.max(to, 0), items.length - 1);
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next;
}

/**
 * Which index a dragged line would land on, given how far the pointer
 * has travelled vertically and the pitch (height + gap) of one line.
 * Rounds to the nearest slot and clamps to the group.
 */
export function dragTargetIndex(
  fromIndex: number,
  offsetY: number,
  rowPitch: number,
  itemCount: number,
): number {
  if (rowPitch <= 0 || itemCount === 0) return fromIndex;
  const steps = Math.round(offsetY / rowPitch);
  return Math.min(Math.max(fromIndex + steps, 0), itemCount - 1);
}

/**
 * How far a sibling line shifts to open the gap while dragging:
 * lines between the origin and the target slot move one pitch
 * toward the origin; everything else stays put.
 */
export function siblingShift(
  index: number,
  fromIndex: number,
  targetIndex: number,
  rowPitch: number,
): number {
  if (targetIndex > fromIndex && index > fromIndex && index <= targetIndex) {
    return -rowPitch;
  }
  if (targetIndex < fromIndex && index >= targetIndex && index < fromIndex) {
    return rowPitch;
  }
  return 0;
}
