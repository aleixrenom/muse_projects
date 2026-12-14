import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Fullscreen receipt photo viewer: pinch or scroll to zoom, drag to
 * pan, double-tap to toggle zoom. It shows a higher-resolution
 * prepared copy (not the downscaled extraction copy, and not the
 * picked File itself — an object URL from that can fail to load on
 * Android) so small print stays readable while checking lines.
 */

interface ReceiptPhotoViewerProps {
  /** Object URL of the higher-resolution prepared copy. */
  photoUrl: string;
  /**
   * Downscaled copy, shown if the viewer copy somehow fails to load,
   * so the viewer never shows a broken-image icon.
   */
  fallbackPhotoUrl?: string | null;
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

export function ReceiptPhotoViewer({
  photoUrl,
  fallbackPhotoUrl,
  onClose,
}: ReceiptPhotoViewerProps) {
  const [transform, setTransform] = useState<ViewTransform>({
    scale: 1,
    x: 0,
    y: 0,
  });
  const [src, setSrc] = useState(photoUrl);
  /** Last single tap, for double-tap-to-zoom on touch (no dblclick). */
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(
    null,
  );
  const viewportRef = useRef<HTMLDivElement>(null);
  /** Active pointers by id, for pan (one) and pinch (two). */
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  /** Gesture snapshot taken when the pointer set changes. */
  const gestureRef = useRef<{
    transform: ViewTransform;
    distance: number;
    midpoint: { x: number; y: number };
  } | null>(null);

  // Lock page scroll behind the viewer; Esc closes. iOS Safari also
  // fires proprietary gesture events for pinch — swallowing them
  // stops the page itself zooming behind the viewer.
  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const preventGesture = (event: Event) => event.preventDefault();
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("gesturestart", preventGesture);
    document.addEventListener("gesturechange", preventGesture);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("gesturestart", preventGesture);
      document.removeEventListener("gesturechange", preventGesture);
    };
  }, [onClose]);

  const viewportSize = () => ({
    width: viewportRef.current?.clientWidth ?? window.innerWidth,
    height: viewportRef.current?.clientHeight ?? window.innerHeight,
  });

  /** Client point relative to the viewport centre (zoom anchor). */
  const anchorFromCentre = (x: number, y: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    return {
      x: x - (rect ? rect.left + rect.width / 2 : window.innerWidth / 2),
      y: y - (rect ? rect.top + rect.height / 2 : window.innerHeight / 2),
    };
  };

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
    const { x: anchorX, y: anchorY } = anchorFromCentre(
      gesture.midpoint.x,
      gesture.midpoint.y,
    );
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
    const wasSinglePointer = pointersRef.current.size === 1;
    pointersRef.current.delete(event.pointerId);
    beginGesture();
    // Double-tap toggles zoom. Touch browsers don't reliably fire
    // dblclick (and touch-action: none suppresses it), so detect the
    // second quick, nearby tap here. Mouse keeps onDoubleClick.
    if (event.type !== "pointerup" || event.pointerType === "mouse") return;
    if (!wasSinglePointer) {
      lastTapRef.current = null;
      return;
    }
    const now = performance.now();
    const last = lastTapRef.current;
    if (
      last !== null &&
      now - last.time < 350 &&
      Math.hypot(event.clientX - last.x, event.clientY - last.y) < 40
    ) {
      lastTapRef.current = null;
      toggleZoom();
    } else {
      lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
    }
  };

  const handleWheel = (event: React.WheelEvent) => {
    const scale = clampScale(transform.scale * Math.exp(-event.deltaY * 0.0015));
    const { x: anchorX, y: anchorY } = anchorFromCentre(
      event.clientX,
      event.clientY,
    );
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

  const toggleZoom = () => {
    setTransform((current) =>
      current.scale > MIN_SCALE
        ? { scale: 1, x: 0, y: 0 }
        : { scale: DOUBLE_TAP_SCALE, x: 0, y: 0 },
    );
  };

  // Portal to <body>: a transformed/filtered ancestor (theme effects,
  // sticky strip) would otherwise become the containing block for
  // position: fixed and shrink/offset the viewer on mobile.
  return createPortal(
    <div
      className="grocer-photo-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Receipt photo, fullscreen"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        ref={viewportRef}
        className="grocer-photo-viewer-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onWheel={handleWheel}
        onDoubleClick={toggleZoom}
      >
        <img
          className="grocer-photo-viewer-image"
          src={src}
          alt="The receipt photo at full size"
          draggable={false}
          decoding="async"
          onError={() => {
            if (fallbackPhotoUrl && src !== fallbackPhotoUrl) {
              setSrc(fallbackPhotoUrl);
            }
          }}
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
    </div>,
    document.body,
  );
}
