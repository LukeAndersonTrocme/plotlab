import { describe, expect, it } from "vitest";
import { FIT, fromZoomSlider, MAX_ZOOM, panBy, toZoomSlider, visible, visibleBox, wheelFactor, zoomAt, zoomBy, type Zoom } from "../src/zoom.ts";

const round = (b: Record<string, number>) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, +v.toFixed(6)]));

describe("canvas zoom (#107)", () => {
  it("starts fitted: the whole page shows", () => {
    expect(FIT.scale).toBe(1);
    expect(visible(FIT)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it("zooming in around a point keeps that point under the pointer", () => {
    // The pointer at a quarter across, three quarters down the visible area.
    const z = zoomAt(FIT, 4, 0.25, 0.75);
    const v = visible(z);
    expect(z.scale).toBe(4);
    expect(round(v)).toEqual({ x: 0.1875, y: 0.5625, w: 0.25, h: 0.25 });
    // The same page point is still a quarter across, three quarters down.
    expect(+((0.25 - v.x) / v.w).toFixed(6)).toBe(0.25);
    expect(+((0.75 - v.y) / v.h).toFixed(6)).toBe(0.75);
  });

  it("zooming twice around the same pointer is the same as zooming once by both", () => {
    expect(round(visible(zoomAt(zoomAt(FIT, 2, 0.3, 0.6), 2, 0.3, 0.6)))).toEqual(round(visible(zoomAt(FIT, 4, 0.3, 0.6))));
  });

  it("can't zoom out past the whole page or in past the most", () => {
    expect(zoomAt(FIT, 0.5, 0.5, 0.5)).toEqual(FIT);
    expect(zoomAt(FIT, 1000, 0.5, 0.5).scale).toBe(MAX_ZOOM);
  });

  it("the view never leaves the page: near an edge it stops at the edge", () => {
    expect(round(visible(zoomAt(FIT, 2, 0, 0)))).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
    const z = panBy(zoomAt(FIT, 2, 0.5, 0.5), 5, -5);
    expect(round(visible(z))).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });

  it("panning moves the view by a fraction of the page", () => {
    const z = zoomAt(FIT, 4, 0.5, 0.5);
    expect(round(visible(panBy(z, 0.1, -0.05)))).toEqual({ x: 0.475, y: 0.325, w: 0.25, h: 0.25 });
  });

  it("panning when fitted does nothing", () => {
    expect(panBy(FIT, 0.2, 0.2)).toEqual(FIT);
  });

  it("the buttons and slider zoom around the middle of what you see", () => {
    const z: Zoom = zoomAt(FIT, 4, 0.1, 0.1);
    const before = visible(z);
    const after = visible(zoomBy(z, 2));
    expect(+(after.x + after.w / 2).toFixed(6)).toBe(+(before.x + before.w / 2).toFixed(6));
    expect(after.w).toBe(before.w / 2);
  });

  it("the view box in the canvas's own units", () => {
    const full = { x: -5, y: -5, w: 307, h: 220 };
    expect(visibleBox(full, FIT)).toEqual(full);
    expect(round(visibleBox(full, zoomAt(FIT, 2, 0, 0)))).toEqual({ x: -5, y: -5, w: 153.5, h: 110 });
  });

  it("the slider is logarithmic: halfway along is the square root of the most", () => {
    expect(toZoomSlider(1)).toBe(0);
    expect(toZoomSlider(MAX_ZOOM)).toBe(1000);
    expect(fromZoomSlider(500)).toBeCloseTo(Math.sqrt(MAX_ZOOM));
    expect(fromZoomSlider(toZoomSlider(3))).toBeCloseTo(3);
  });

  it("a wheel notch zooms by about the same as a pinch of the same size; down zooms out", () => {
    expect(wheelFactor(-100, 0, false)).toBeGreaterThan(1);
    expect(wheelFactor(100, 0, false)).toBeLessThan(1);
    // A line-mode wheel (Firefox) moves about 3 lines a notch, like ~50 px.
    expect(wheelFactor(3, 1, false)).toBeCloseTo(wheelFactor(48, 0, false));
    // Pinches arrive as small ctrl-wheel deltas, so they count for more.
    expect(wheelFactor(-10, 0, true)).toBeGreaterThan(wheelFactor(-10, 0, false));
  });
});
