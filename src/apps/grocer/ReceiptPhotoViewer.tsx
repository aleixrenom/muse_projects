import { useEffect, useRef, useState } from "react";

/**
 * Fullscreen receipt photo viewer: pinch or scroll to zoom, drag to
 * pan, double-tap to toggle zoom. It shows the original photo file
 * (not the downscaled extraction copy) so small print stays readable
 * while checking extracted lines against the receipt.
 */

interface ReceiptPhotoViewerProps {
  /** Object URL of the original photo file. */
  photoUrl: string;
  onClose: () => void;
}

/** Zoom/pan state: scale plus translation in CSS pixels. */
interface ViewTransform {
  scale: number;
  x: number;
  y: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** Keeps the pan within the zoomed overflow of the viewport. */
function clampTransform(
  transform: ViewTransform,
  viewport: { width: number; height: number },
): ViewTransform {
  const scale = clampScale(transform.scale);
  if (scale <= MIN_SCALE) return { scale, x: 0, y: 0 };
  const maxX = ((scale - 1) * viewport.width) / 2;
  const maxY = ((scale - 1) * viewport.height) / 2;
  return {
    scale,
    x: Math.min(maxX, Math.max(-maxX, transform.x)),
    y: Math.min(maxY, Math.max(-maxY, transform.y)),
  };
}

export function ReceiptPhotoViewer({ photoUrl, onClose }: ReceiptPhotoViewerProps) {
  const [transform, setTransform] = useState<ViewTransform>({
    scale: 1,
    x: 0,
    y: 0,
  });
  const viewportRef = useRef<HTMLDivElement>(null);
  /** Active pointers by id, for pan (one) and pinch (two). */
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  /** Gesture snapshot taken when the pointer set changes. */
  const gestureRef = useRef<{
    transform: ViewTransform;
    distance: number;
    midpoint: { x: number; y: number };
  } | null>(null);

  // Lock page scroll behind the viewer; Esc closes.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const viewportSize = () => ({
    width: viewportRef.current?.clientWidth ?? window.innerWidth,
    height: viewportRef.current?.clientHeight ?? window.innerHeight,
  });

  /** Snapshots the current gesture so moves are relative, not cumulative. */
  const beginGesture = () => {
    const points = [...pointersRef.current.values()];
    if (points.length === 0) {
      gestureRef.current = null;
      return;
    }
    const midpoint = {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    };
    const distance =
      points.length === 2
        ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
        : 0;
    gestureRef.current = { transform, distance, midpoint };
  };

  const handlePointerDown = (event: React.PointerEvent) => {
    (event.target as Element).setPointerCapture?.(event.pointerId);
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    beginGesture();
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const gesture = gestureRef.current;
    if (gesture === null) return;
    const points = [...pointersRef.current.values()];
    const midpoint = {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
    };
    let scale = gesture.transform.scale;
    if (points.length === 2 && gesture.distance > 0) {
      const distance = Math.hypot(
        points[0].x - points[1].x,
        points[0].y - points[1].y,
      );
      scale = clampScale(gesture.transform.scale * (distance / gesture.distance));
    }
    // Zoom around the gesture midpoint, then follow its movement.
    const { width, height } = viewportSize();
    const anchorX = gesture.midpoint.x - width / 2;
    const anchorY = gesture.midpoint.y - height / 2;
    const ratio = scale / gesture.transform.scale;
    setTransform(
      clampTransform(
        {
          scale,
          x:
            anchorX -
            (anchorX - gesture.transform.x) * ratio +
            (midpoint.x - gesture.midpoint.x),
          y:
            anchorY -
            (anchorY - gesture.transform.y) * ratio +
            (midpoint.y - gesture.midpoint.y),
        },
        viewportSize(),
      ),
    );
  };

  const endPointer = (event: React.PointerEvent) => {
    pointersRef.current.delete(event.pointerId);
    beginGesture();
  };

  const handleWheel = (event: React.WheelEvent) => {
    const scale = clampScale(transform.scale * Math.exp(-event.deltaY * 0.0015));
    const { width, height } = viewportSize();
    const anchorX = event.clientX - width / 2;
    const anchorY = event.clientY - height / 2;
    const ratio = scale / transform.scale;
    setTransform(
      clampTransform(
        {
          scale,
          x: anchorX - (anchorX - transform.x) * ratio,
          y: anchorY - (anchorY - transform.y) * ratio,
        },
        viewportSize(),
      ),
    );
  };

  const handleDoubleClick = () => {
    setTransform((current) =>
      current.scale > MIN_SCALE
        ? { scale: 1, x: 0, y: 0 }
        : { scale: DOUBLE_TAP_SCALE, x: 0, y: 0 },
    );
  };

  return (
    <div
      className="grocer-photo-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Receipt photo, fullscreen"
    >
      <div
        ref={viewportRef}
        className="grocer-photo-viewer-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
      >
        <img
          className="grocer-photo-viewer-image"
          src={photoUrl}
          alt="The receipt photo at full size"
          draggable={false}
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          }}
        />
      </div>
      <button
        className="grocer-photo-viewer-close"
        type="button"
        aria-label="Close photo"
        onClick={onClose}
      >
        ×
      </button>
      <p className="grocer-photo-viewer-hint">
        Pinch or scroll to zoom · drag to pan
      </p>
    </div>
  );
}
