import { describe, expect, it } from "vitest";
import type { Position } from "@plotlab/engine";
import { insetRings, insidePoint, singleDot, solid } from "../src/fill/textures.ts";
import { pointInRing } from "../src/bands/trace.ts";

const rect = (x: number, y: number, w: number, h: number): Position[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const far = (paths: Position[][], c: Position) => Math.max(...paths.flat().map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
const edgeDist = (p: Position, r: Position[]) =>
  Math.min(
    ...r.map((a, i) => {
      const b = r[(i + 1) % r.length]!;
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    }),
  );
const C: Position[] = [[0, 0], [10, 0], [10, 3], [4, 3], [4, 7], [10, 7], [10, 10], [0, 10]];

describe("single dot", () => {
  it("fills the room in its shape at full darkness", () => {
    const d = singleDot([rect(0, 0, 4, 4)], 1, 0.3, 1);
    expect(d).toHaveLength(1);
    expect(far(d, [2, 2])).toBeLessThanOrEqual(2);
    expect(far(d, [2, 2])).toBeGreaterThan(1.5);
  });
  it("area follows darkness: a quarter as dark, half the radius", () => {
    const full = far(singleDot([rect(0, 0, 4, 4)], 1, 0.3, 1), [2, 2]) + 0.15;
    const quarter = far(singleDot([rect(0, 0, 4, 4)], 0.25, 0.3, 1), [2, 2]) + 0.15;
    expect(quarter).toBeCloseTo(full / 2, 0);
    expect(Math.abs(quarter - full / 2)).toBeLessThan(0.2);
  });
  it("no ink for no darkness, a tap for a shape smaller than the pen, never NaN", () => {
    expect(singleDot([rect(0, 0, 4, 4)], 0, 0.3, 1)).toEqual([]);
    const tiny = singleDot([rect(0, 0, 0.1, 0.1)], 1, 0.5, 1);
    expect(tiny).toHaveLength(1);
    expect(tiny[0]![0]).toEqual(tiny[0]![1]);
    expect(tiny.flat(2).every(Number.isFinite)).toBe(true);
  });
  it("in a C shape whose centre is outside, the dot sits inside the C", () => {
    const { at, room } = insidePoint([C]);
    expect(pointInRing(at, C)).toBe(true);
    expect(room).toBeGreaterThan(1.5);
    const d = singleDot([C], 1, 0.3, 1);
    expect(d.flat().every((p) => pointInRing(p, C))).toBe(true);
  });
  it("largest-dot share scales the darkest dot", () => {
    const half = far(singleDot([rect(0, 0, 4, 4)], 1, 0.3, 0.5), [2, 2]) + 0.15;
    expect(half).toBeCloseTo(1, 1);
  });
});

describe("solid", () => {
  it("draws the outline half a pen inside the shape, then a hatch at 0.8 × the pen width", () => {
    const paths = solid([rect(0, 0, 5, 5)], 0.5, 0, [0, 0]);
    expect(paths[0]).toHaveLength(5);
    expect(paths[0]![0]).toEqual(paths[0]![4]);
    expect(paths[0]![0]![0]).toBeCloseTo(0.25);
    expect(paths[0]![0]![1]).toBeCloseTo(0.25);
    const ys = [...new Set(paths.slice(1).flat().map((p) => +p[1].toFixed(6)))].sort((a, b) => a - b);
    expect(ys[1]! - ys[0]!).toBeCloseTo(0.4);
  });
  it("a square's hatch is one zigzag, so the pen lifts once per shape", () => {
    expect(solid([rect(0, 0, 5, 5)], 0.5, 30, [0, 0])).toHaveLength(2);
  });
  it("in a C shape the zigzag never jumps across the gap", () => {
    const paths = solid([C], 0.5, 0, [0, 0]).slice(1);
    for (const path of paths) {
      for (let i = 0; i + 1 < path.length; i++) {
        const m: Position = [(path[i]![0] + path[i + 1]![0]) / 2, (path[i]![1] + path[i + 1]![1]) / 2];
        const onEdge = C.some((a, j) => {
          const b = C[(j + 1) % C.length]!;
          return Math.abs((b[0] - a[0]) * (m[1] - a[1]) - (b[1] - a[1]) * (m[0] - a[0])) < 1e-6 && Math.min(a[0], b[0]) - 1e-6 <= m[0] && m[0] <= Math.max(a[0], b[0]) + 1e-6 && Math.min(a[1], b[1]) - 1e-6 <= m[1] && m[1] <= Math.max(a[1], b[1]) + 1e-6;
        });
        expect(pointInRing(m, C) || onEdge).toBe(true);
      }
    }
    expect(paths.length).toBeLessThan(10);
  });
  it("ink stays inside the shape: every point is at least half a pen from the edge", () => {
    for (const ring of [rect(0, 0, 5, 5), C]) {
      const pts = solid([ring], 0.5, 30, [0, 0]).flat();
      for (const p of pts) {
        expect(pointInRing(p, ring)).toBe(true);
        expect(edgeDist(p, ring)).toBeGreaterThan(0.25 - 1e-6);
      }
    }
  });
  it("a shape narrower than the pen gets one pen tap", () => {
    const paths = solid([rect(0, 0, 0.2, 0.2)], 0.5, 0, [0, 0]);
    expect(paths).toHaveLength(1);
    expect(paths[0]![0]).toEqual(paths[0]![1]);
  });
  it("a frame thinner than the pen is too thin: no rings, not just its hole", () => {
    expect(insetRings([rect(0, 0, 0.3, 0.3), rect(0.1, 0.1, 0.1, 0.1)], 0.25)).toEqual([]);
  });
  it("a hole grows by half a pen", () => {
    const inset = insetRings([rect(0, 0, 10, 10), rect(4, 4, 2, 2)], 0.5);
    expect(inset).toHaveLength(2);
    const xs = inset[1]!.map((p) => p[0]);
    expect(Math.min(...xs)).toBeCloseTo(3.5);
    expect(Math.max(...xs)).toBeCloseTo(6.5);
  });
});
