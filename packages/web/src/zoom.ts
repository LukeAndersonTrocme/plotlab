/**
 * Canvas zoom (#107): how far in, and where. Pure and immutable like `view.ts`, and part of
 * the view (never the recipe, nor the saved view block). Places are fractions of the whole
 * canvas (the page and its rim), so one zoom fits every canvas: the plain view, the compare
 * strips, the lens and boxes, and the four CMYK panels all zoom together.
 */
export type Zoom = {
  /** 1 = the whole page (fit); 2 = twice as close. */
  scale: number;
  /** The middle of what you see, as fractions of the whole canvas across and down. */
  cx: number;
  cy: number;
};

/** A rectangle: fractions of the canvas, or the canvas's own units in `visibleBox`. */
export type Rect = { x: number; y: number; w: number; h: number };

export const FIT: Zoom = { scale: 1, cx: 0.5, cy: 0.5 };
export const MAX_ZOOM = 16;
/** What −, + (and one arrow-key step on the slider) multiply the zoom by. */
export const ZOOM_STEP = Math.SQRT2;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A zoom whose view stays on the canvas: its middle is moved in as far as needed. */
function fitted(scale: number, cx: number, cy: number): Zoom {
  const s = clamp(scale, 1, MAX_ZOOM);
  const half = 0.5 / s;
  return s === 1 ? FIT : { scale: s, cx: clamp(cx, half, 1 - half), cy: clamp(cy, half, 1 - half) };
}

/** What you see, as fractions of the canvas. */
export function visible(z: Zoom): Rect {
  const w = 1 / z.scale;
  return { x: z.cx - w / 2, y: z.cy - w / 2, w, h: w };
}

/** What you see in the canvas's own units (an SVG viewBox), given the whole canvas `full`. */
export function visibleBox(full: Rect, z: Zoom): Rect {
  const v = visible(z);
  return { x: full.x + v.x * full.w, y: full.y + v.y * full.h, w: v.w * full.w, h: v.h * full.h };
}

/** `visibleBox` as a viewBox attribute. */
export const viewBoxOf = (full: Rect, z: Zoom) => {
  const b = visibleBox(full, z);
  return `${b.x} ${b.y} ${b.w} ${b.h}`;
};

/**
 * Zoom by `factor` around a point, given as fractions of what you see (`ax` across, `ay`
 * down): that point stays under the pointer.
 */
export function zoomAt(z: Zoom, factor: number, ax: number, ay: number): Zoom {
  const s = clamp(z.scale * factor, 1, MAX_ZOOM);
  const v = visible(z);
  const px = v.x + ax * v.w;
  const py = v.y + ay * v.h;
  const w = 1 / s;
  return fitted(s, px - ax * w + w / 2, py - ay * w + w / 2);
}

/** Zoom by `factor` around the middle of what you see (the − and + buttons, the slider). */
export const zoomBy = (z: Zoom, factor: number) => zoomAt(z, factor, 0.5, 0.5);

/** Zoom to `scale` around the middle of what you see. */
export const zoomTo = (z: Zoom, scale: number) => zoomBy(z, scale / z.scale);

/** Move what you see by fractions of the canvas (right and down are positive). */
export const panBy = (z: Zoom, dx: number, dy: number) => fitted(z.scale, z.cx + dx, z.cy + dy);

/** The zoom slider is logarithmic, 0..1000: each doubling is the same distance. */
export const ZOOM_SLIDER = 1000;
export const toZoomSlider = (scale: number) => Math.round((Math.log(clamp(scale, 1, MAX_ZOOM)) / Math.log(MAX_ZOOM)) * ZOOM_SLIDER);
export const fromZoomSlider = (pos: number) => Math.exp((clamp(pos, 0, ZOOM_SLIDER) / ZOOM_SLIDER) * Math.log(MAX_ZOOM));

/**
 * How much one wheel event zooms. `deltaMode` 1 (lines, Firefox's wheel) counts 16 px a line,
 * 2 (pages) 800 px. Trackpad pinches arrive as ctrl-wheel events with small deltas, so they
 * count for more.
 */
export function wheelFactor(deltaY: number, deltaMode: number, pinch: boolean): number {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 800 : 1);
  return Math.exp(-px * (pinch ? 0.01 : 0.002));
}
