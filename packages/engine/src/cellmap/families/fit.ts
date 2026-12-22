import { findRegions } from "../../geometry/regions.ts";
import { interiorPoint, splitHoles } from "../../geometry/merge.ts";
import type { Frame, Position } from "../../types.ts";
import { clipToRect, pointInPolygon, polygonArea } from "../geometry.ts";

/**
 * A pattern built at its own unit scale around the origin, and the mean area of one whole tile in unit². `fresh`
 * promises that the tiles belong to this build alone: no point is shared by two tiles, or twice in one, or kept
 * anywhere else. `fitToFrame` then scales them where they are instead of copying them (#183).
 */
export interface UnitBuild { tiles: Position[][]; unitArea: number; fresh?: boolean }

/**
 * Builds a pattern covering at least the disc of radius `reach` (unit lengths) around the origin. `half`, when given,
 * is the frame's half width and half height in unit lengths: the builder may then leave out any tile that lies wholly
 * outside that rectangle round the origin, so a long thin frame is not built over the whole disc round it (#177).
 * Every tile that meets the rectangle is still built, and built exactly as it is in the whole disc.
 */
export type UnitBuilder = (reach: number, seed: number, half?: readonly [number, number]) => UnitBuild;

/** Pieces of a clipped tile with this area or less, mm², are dropped. */
const DROP_MM2 = 1e-6;

/** True when every corner turns the same way (straight corners allowed). */
function isConvex(ring: Position[]): boolean {
  let sign = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!, c = ring[(i + 2) % n]!;
    const s = Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]));
    if (!s) continue;
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/** The ring without repeated consecutive points. */
function dedupe(ring: Position[]): Position[] {
  const out = ring.filter((p, i) => {
    const q = ring[(i + ring.length - 1) % ring.length]!;
    return p[0] !== q[0] || p[1] !== q[1];
  });
  return out.length ? out : ring.slice(0, 1);
}

/** The pieces of `ring` inside the rectangle: one for a convex ring, as many as the cut makes otherwise. */
function clipPieces(ring: Position[], frame: Frame): Position[][] {
  const x0 = frame.xMm, y0 = frame.yMm, x1 = x0 + frame.widthMm, y1 = y0 + frame.heightMm;
  if (isConvex(ring)) {
    const cut = dedupe(clipToRect(ring, x0, y0, x1, y1));
    return cut.length >= 3 ? [cut] : [];
  }
  return findRegions([{ points: ring, closed: true }], { frame, snapMm: 1e-9 })
    .filter((r) => pointInPolygon(interiorPoint(r), ring))
    .flatMap(splitHoles);
}

/**
 * Cut a pattern to the frame, scaled so a whole tile averages `cellMm²` and centred on the frame's centre: build at
 * reach 4 for the unit area, then again at the reach the frame needs, scale, centre and clip. Tiles wholly inside are
 * kept as they are; tiles across the edge are cut, and pieces of 1e-6 mm² or less dropped.
 */
export function fitToFrame(b: UnitBuilder, frame: Frame, cellMm: number, seed: number): Position[][] {
  const { unitArea } = b(4, seed);
  const k = Math.sqrt((cellMm * cellMm) / unitArea);
  const w = frame.widthMm, h = frame.heightMm, x0 = frame.xMm, y0 = frame.yMm, x1 = x0 + w, y1 = y0 + h;
  const cx = x0 + w / 2, cy = y0 + h / 2;
  const { tiles, fresh } = b(Math.hypot(w, h) / 2 / k, seed, [w / 2 / k, h / 2 / k]);
  const out: Position[][] = [];
  for (const t of tiles) {
    // A fresh build's points are scaled where they are; any other build's are copied first.
    const ring = fresh ? t : t.map(([x, y]): Position => [x, y]);
    let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
    for (const p of ring) {
      p[0] = p[0] * k + cx;
      p[1] = p[1] * k + cy;
      if (p[0] < lx) lx = p[0];
      if (p[0] > hx) hx = p[0];
      if (p[1] < ly) ly = p[1];
      if (p[1] > hy) hy = p[1];
    }
    if (hx <= x0 || lx >= x1 || hy <= y0 || ly >= y1) continue;
    if (lx >= x0 && hx <= x1 && ly >= y0 && hy <= y1) {
      out.push(ring);
      continue;
    }
    for (const piece of clipPieces(ring, frame)) if (polygonArea(piece) > DROP_MM2) out.push(piece);
  }
  return out;
}
