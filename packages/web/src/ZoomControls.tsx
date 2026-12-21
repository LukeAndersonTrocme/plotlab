import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { FIT, fromZoomSlider, MAX_ZOOM, panBy, toZoomSlider, wheelFactor, zoomAt, zoomBy, zoomTo, ZOOM_SLIDER, ZOOM_STEP, type Zoom } from "./zoom.ts";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Where a pointer is on the canvas under it: fractions of what that canvas shows, and its screen scale. */
function pointerOn(target: EventTarget | null, clientX: number, clientY: number) {
  const svg = target instanceof Element ? target.closest<SVGSVGElement>("svg.preview") : null;
  const m = svg?.getScreenCTM();
  const vb = svg?.viewBox.baseVal;
  if (!svg || !m || !vb || !vb.width || !vb.height) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { ax: clamp01((p.x - vb.x) / vb.width), ay: clamp01((p.y - vb.y) / vb.height), pxPerUnit: m.a, vb };
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName));

/**
 * The canvas's zoom gestures (#107), on the frame around every canvas: the wheel (or a
 * trackpad pinch) zooms around the pointer, and a drag pans while zoomed in. A drag that
 * already means something (a divider, the lens, drawing a box) keeps its meaning: those call
 * preventDefault, and the pan waits for a plain drag. Space-drag or the middle button pans
 * anywhere. The lens keeps the plain wheel for its size; ⌘, Ctrl or a pinch zooms (`LensBoxes.tsx`).
 */
export function useZoomGestures(zoom: Zoom, onZoom: (z: Zoom) => void) {
  const frame = useRef<HTMLDivElement>(null);
  const latest = useRef({ zoom, onZoom });
  latest.current = { zoom, onZoom };
  const pan = useRef<{ id: number; x: number; y: number; z0: Zoom; kx: number; ky: number } | null>(null);
  const over = useRef(false);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const at = pointerOn(e.target, e.clientX, e.clientY);
      if (!at) return;
      e.preventDefault();
      const { zoom: z, onZoom: set } = latest.current;
      const next = zoomAt(z, wheelFactor(e.deltaY, e.deltaMode, e.ctrlKey), at.ax, at.ay);
      if (next.scale !== z.scale || next.cx !== z.cx || next.cy !== z.cy) set(next);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !over.current || typing(e.target)) return;
      e.preventDefault();
      setSpace(true);
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  const start = (e: ReactPointerEvent<HTMLDivElement>) => {
    const z = latest.current.zoom;
    const at = pointerOn(e.target, e.clientX, e.clientY);
    if (z.scale <= 1 || !at) return false;
    // One screen pixel, as a fraction of the whole canvas.
    const k = 1 / (at.pxPerUnit * at.vb.width * z.scale);
    pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, z0: z, kx: k, ky: (k * at.vb.width) / at.vb.height };
    e.currentTarget.setPointerCapture(e.pointerId);
    setPanning(true);
    return true;
  };
  const end = () => {
    pan.current = null;
    setPanning(false);
  };

  const handlers = {
    // Space-drag and the middle button pan before anything under the pointer sees the press.
    onPointerDownCapture: (e: ReactPointerEvent<HTMLDivElement>) => {
      if ((e.button === 1 || (space && e.button === 0)) && start(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    // A plain drag pans only if nothing under the pointer took it.
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      // preventDefault: a pan drag mustn't select the page's text.
      if (e.button === 0 && !e.defaultPrevented && !pan.current && start(e)) e.preventDefault();
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      const p = pan.current;
      if (!p || p.id !== e.pointerId) return;
      latest.current.onZoom(panBy(p.z0, -(e.clientX - p.x) * p.kx, -(e.clientY - p.y) * p.ky));
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerEnter: () => (over.current = true),
    onPointerLeave: () => (over.current = false),
  };
  return { frame, handlers, space, panning };
}

/** The zoom bar, last in the canvas's tool row (`CanvasTools`): −, a slider, +, and the zoom, which fits the page again. */
export function ZoomBar(props: { zoom: Zoom; onZoom: (z: Zoom) => void }) {
  const { zoom: z } = props;
  const pct = Math.round(z.scale * 100);
  return (
    <div className="zoom-bar" role="group" aria-label="Zoom">
      <button onClick={() => props.onZoom(zoomBy(z, 1 / ZOOM_STEP))} disabled={z.scale <= 1} aria-label="Zoom out" title="Zoom out">
        −
      </button>
      <input
        type="range"
        min={0}
        max={ZOOM_SLIDER}
        value={toZoomSlider(z.scale)}
        onChange={(e) => props.onZoom(zoomTo(z, fromZoomSlider(+e.target.value)))}
        aria-label="Zoom"
        aria-valuetext={`${pct}%`}
        title="Zoom (or scroll on the picture)"
      />
      <button onClick={() => props.onZoom(zoomBy(z, ZOOM_STEP))} disabled={z.scale >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in">
        +
      </button>
      <button className="zoom-fit" onClick={() => props.onZoom(FIT)} disabled={z.scale <= 1} title="Show the whole page (100%)">
        {pct}%
      </button>
    </div>
  );
}
