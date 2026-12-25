import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { RollDefinition } from "./model";
import type { RollOutcome } from "./rollEngine";
import { dragTargetIndex, moveItemToIndex, siblingShift } from "./reorder";
import { RollLine } from "./RollLine";

/** Pointer travel before a press becomes a drag, so taps still work. */
const DRAG_THRESHOLD_PX = 6;
/** Distance from a viewport edge where drag auto-scroll kicks in. */
const AUTO_SCROLL_EDGE_PX = 72;
/** Fastest auto-scroll speed, in pixels per animation frame. */
const AUTO_SCROLL_MAX_PX = 14;

/** Props for the roll lines of one group. */
export interface RollGroupListProps {
  rolls: RollDefinition[];
  results: Record<string, RollOutcome>;
  editMode: boolean;
  resultSide: "right" | "left";
  onRoll: (roll: RollDefinition) => void;
  onEdit: (roll: RollDefinition) => void;
  /** Called on drop (or keyboard move) with the group's new order. */
  onReorder: (rolls: RollDefinition[]) => void;
}

/** One in-progress pointer drag, tracked outside React state. */
interface DragSession {
  pointerId: number;
  rollId: string;
  fromIndex: number;
  /** Pointer Y where the press started. */
  startY: number;
  /** Latest pointer Y, for the auto-scroll loop. */
  lastY: number;
  /** Page scroll accumulated by auto-scroll during this drag. */
  scrollAccum: number;
  /** Height + gap of one line, measured at pickup. */
  rowPitch: number;
  /** True once the threshold is crossed and the line has lifted. */
  active: boolean;
}

/**
 * The roll lines of one group. In edit mode each line's action cap is
 * a drag handle: press and drag (touch or mouse) to reorder within
 * the group, siblings shifting to show the gap; the order persists
 * on drop. The handle is also focusable — arrow keys move the roll —
 * so reordering needs no visible move buttons. Play mode renders the
 * lines exactly as before.
 */
export function RollGroupList({
  rolls,
  results,
  editMode,
  resultSide,
  onRoll,
  onEdit,
  onReorder,
}: RollGroupListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<DragSession | null>(null);
  /** Clicks on the handle are ignored until this time after a drag. */
  const suppressHandleClickUntil = useRef(0);
  const autoScrollFrame = useRef<number | null>(null);
  const [drag, setDrag] = useState<{
    rollId: string;
    fromIndex: number;
    targetIndex: number;
    offsetY: number;
    rowPitch: number;
    active: boolean;
  } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  // Leaving edit mode mid-drag cancels the drag.
  useEffect(() => {
    if (!editMode) endDrag(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode]);

  useEffect(
    () => () => {
      if (autoScrollFrame.current !== null) {
        cancelAnimationFrame(autoScrollFrame.current);
      }
    },
    [],
  );

  /** Current drag offset, including auto-scroll travel. */
  function currentOffset(session: DragSession): number {
    return session.lastY - session.startY + session.scrollAccum;
  }

  /** Publishes the session's position to React state for rendering. */
  function publishDrag(session: DragSession) {
    const offsetY = currentOffset(session);
    setDrag({
      rollId: session.rollId,
      fromIndex: session.fromIndex,
      targetIndex: dragTargetIndex(
        session.fromIndex,
        offsetY,
        session.rowPitch,
        rolls.length,
      ),
      offsetY,
      rowPitch: session.rowPitch,
      active: session.active,
    });
  }

  /** Scrolls the page while the pointer rests near a viewport edge. */
  function autoScrollStep() {
    autoScrollFrame.current = null;
    const session = sessionRef.current;
    if (!session || !session.active) return;
    const edge = AUTO_SCROLL_EDGE_PX;
    let delta = 0;
    if (session.lastY < edge) {
      delta = -Math.ceil(((edge - session.lastY) / edge) * AUTO_SCROLL_MAX_PX);
    } else if (session.lastY > window.innerHeight - edge) {
      delta = Math.ceil(
        ((session.lastY - (window.innerHeight - edge)) / edge) * AUTO_SCROLL_MAX_PX,
      );
    }
    if (delta !== 0) {
      const before = window.scrollY;
      window.scrollBy(0, delta);
      session.scrollAccum += window.scrollY - before;
      publishDrag(session);
    }
    autoScrollFrame.current = requestAnimationFrame(autoScrollStep);
  }

  /** Ends the drag, committing the new order when `commit` is set. */
  function endDrag(commit: boolean) {
    const session = sessionRef.current;
    if (autoScrollFrame.current !== null) {
      cancelAnimationFrame(autoScrollFrame.current);
      autoScrollFrame.current = null;
    }
    sessionRef.current = null;
    if (session?.active) {
      // The release click must not open the editor after a drag.
      suppressHandleClickUntil.current = Date.now() + 350;
    }
    if (session && commit && session.active) {
      const targetIndex = dragTargetIndex(
        session.fromIndex,
        currentOffset(session),
        session.rowPitch,
        rolls.length,
      );
      if (targetIndex !== session.fromIndex) {
        onReorder(moveItemToIndex(rolls, session.fromIndex, targetIndex));
        const roll = rolls[session.fromIndex];
        setAnnouncement(
          `${roll.name} moved to position ${targetIndex + 1} of ${rolls.length}.`,
        );
      }
    }
    setDrag(null);
  }

  /** Starts tracking a press on a line's drag handle. */
  function handlePointerDown(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const line = event.currentTarget.closest<HTMLElement>(".dr-line");
    const list = listRef.current;
    if (!line || !list) return;
    // Pitch = line height + the flex gap between lines.
    const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
    const session: DragSession = {
      pointerId: event.pointerId,
      rollId: rolls[index].id,
      fromIndex: index,
      startY: event.clientY,
      lastY: event.clientY,
      scrollAccum: 0,
      rowPitch: line.offsetHeight + gap,
      active: false,
    };
    sessionRef.current = session;
    event.currentTarget.setPointerCapture(event.pointerId);
    publishDrag(session);
  }

  /** Follows the pointer, lifting the line past the threshold. */
  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    const session = sessionRef.current;
    if (!session || event.pointerId !== session.pointerId) return;
    session.lastY = event.clientY;
    if (!session.active) {
      if (Math.abs(currentOffset(session)) < DRAG_THRESHOLD_PX) return;
      session.active = true;
      autoScrollFrame.current = requestAnimationFrame(autoScrollStep);
    }
    event.preventDefault();
    publishDrag(session);
  }

  /** Arrow keys on the focused handle move the roll one slot. */
  function handleKeyDown(event: React.KeyboardEvent, index: number) {
    if (event.key === "Escape" && sessionRef.current?.active) {
      event.preventDefault();
      endDrag(false);
      return;
    }
    const direction =
      event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    const target = Math.min(Math.max(index + direction, 0), rolls.length - 1);
    if (target === index) return;
    onReorder(moveItemToIndex(rolls, index, target));
    setAnnouncement(
      `${rolls[index].name} moved to position ${target + 1} of ${rolls.length}.`,
    );
  }

  return (
    <div ref={listRef} className="dr-group-rolls">
      {rolls.map((roll, index) => {
        const isDragged = drag?.rollId === roll.id;
        const lifted = isDragged && drag.active;
        const shift =
          drag && drag.active && !isDragged
            ? siblingShift(index, drag.fromIndex, drag.targetIndex, drag.rowPitch)
            : 0;
        const transform = lifted
          ? `translateY(${drag.offsetY}px) scale(1.02)`
          : shift !== 0
            ? `translateY(${shift}px)`
            : undefined;
        return (
          <RollLine
            key={roll.id}
            roll={roll}
            outcome={results[roll.id]}
            editMode={editMode}
            resultSide={resultSide}
            onRoll={() => onRoll(roll)}
            onEdit={() => onEdit(roll)}
            dragHandle={
              editMode
                ? {
                    label: `Drag to reorder ${roll.name}, position ${index + 1} of ${rolls.length}. Arrow keys move it.`,
                    pressed: isDragged,
                    onPointerDown: (event) => handlePointerDown(event, index),
                    onPointerMove: handlePointerMove,
                    onPointerUp: () => endDrag(true),
                    onPointerCancel: () => endDrag(false),
                    onKeyDown: (event) => handleKeyDown(event, index),
                    onClick: () => {
                      // A plain tap on the handle opens the editor;
                      // the click ending a drag does not.
                      if (Date.now() > suppressHandleClickUntil.current) onEdit(roll);
                    },
                  }
                : undefined
            }
            lineStyle={transform ? { transform } : undefined}
            lineClassName={
              lifted ? "dr-line-dragging" : drag?.active ? "dr-line-shifting" : undefined
            }
          />
        );
      })}
      <span className="dr-visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
