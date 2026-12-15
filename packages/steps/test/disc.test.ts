import { describe, expect, it } from "vitest";
import type { Position } from "@plotlab/engine";
import { discPath, PITCH_SHARE, type DiscFill } from "../src/fill/disc.ts";

/** Distance from p to the polyline. */
function distTo(p: Position, path: Position[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}

/** Share of the disc of radius r (sampled every 0.01 mm) within pen/2 of the path. */
function covered(path: Position[], c: Position, r: number, pen: number): number {
  let inside = 0, inked = 0;
  for (let x = -r; x <= r; x += 0.01) for (let y = -r; y <= r; y += 0.01) {
    if (x * x + y * y > r * r) continue;
    inside++;
    if (distTo([c[0] + x, c[1] + y], path) <= pen / 2 + 1e-9) inked++;
  }
  return inked / inside;
}

const fills: DiscFill[] = ["spiral", "rings"];

describe("discPath (#144)", () => {
  for (const fill of fills) {
    describe(fill, () => {
      it("covers the whole disc with ink, and no ink falls outside it", () => {
        const c: Position = [10, 20];
        for (const [r, pen] of [[0.4, 0.5], [0.6, 0.5], [1.2, 0.5], [2, 0.3], [1, 0.8]] as const) {
          const path = discPath(c, r, pen, fill);
          expect(covered(path, c, r, pen), `r ${r}, pen ${pen}`).toBeGreaterThan(0.995);
          // The pen's centre stays within r - pen/2, so its edge stays within r.
          for (const p of path) expect(Math.hypot(p[0] - c[0], p[1] - c[1])).toBeLessThanOrEqual(r - pen / 2 + 1e-9);
        }
      });

      it("is one path whose neighbouring turns are at most 0.8 × the pen width apart", () => {
        const pen = 0.5, r = 2, c: Position = [0, 0];
        const path = discPath(c, r, pen, fill);
        // Along any ray from the centre, the path crosses at radii no more than one pitch apart.
        for (const ang of [0.3, 1.7, 4]) {
          const radii: number[] = [];
          for (let i = 1; i < path.length; i++) {
            const [a, b] = [path[i - 1]!, path[i]!];
            // Where the segment crosses the ray at angle `ang` (sign change of the cross product).
            const s = (p: Position) => Math.cos(ang) * p[1] - Math.sin(ang) * p[0];
            const [sa, sb] = [s(a), s(b)];
            if (sa === sb || sa * sb > 0) continue;
            const t = sa / (sa - sb), q: Position = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
            if (q[0] * Math.cos(ang) + q[1] * Math.sin(ang) > 0) radii.push(Math.hypot(q[0], q[1]));
          }
          radii.sort((x, y) => x - y);
          for (let i = 1; i < radii.length; i++) expect(radii[i]! - radii[i - 1]!).toBeLessThanOrEqual(PITCH_SHARE * pen + 0.02);
          // The rim, less the sag of its chords.
          expect(radii[radii.length - 1]!).toBeGreaterThan(r - pen / 2 - 0.003);
        }
      });

      it("is a tap when the dot is barely wider than the pen", () => {
        expect(discPath([3, 4], 0.27, 0.5, fill)).toEqual([[3, 4], [3, 4]]);
      });
    });
  }

  it("the spiral starts at the centre; the rings start on the rim", () => {
    expect(discPath([5, 5], 1, 0.5, "spiral")[0]).toEqual([5, 5]);
    const first = discPath([5, 5], 1, 0.5, "rings")[0]!;
    expect(Math.hypot(first[0] - 5, first[1] - 5)).toBeCloseTo(0.75, 9);
  });
});
