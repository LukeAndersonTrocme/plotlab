/**
 * Moiré: two or three sets of concentric rings, or one set crossed with straight lines, cut into cells by the region
 * finder. The cells are smallest where the sets cross at right angles and swell where they cross at a shallow angle,
 * so moving the centres moves the detail. The ring spacing sets the cell size: there is no cell size setting.
 *
 * Everything is built in band widths (units of `spacingMm`) round the frame's centre, then scaled to mm.
 */
import { findRegions, type Curve } from "../../geometry/regions.ts";
import { splitHoles } from "../../geometry/merge.ts";
import type { Frame, Position } from "../../types.ts";
import { polygonArea } from "../geometry.ts";
import { circle } from "./curves.ts";

export interface MoireOptions {
  /** Centre of the first ring set, x and y as % of the frame (0..100; outside is allowed). */
  a: Position;
  /** Centre of the second ring set, % of the frame. Unused when crossing with lines. */
  b: Position;
  /** Centre of a third ring set (spacing `spacingMm`), % of the frame. None by default. */
  c?: Position;
  /** What crosses the rings round A: the rings round B (and C), or straight horizontal lines. */
  cross: "rings" | "lines";
  /** Distance between neighbouring rings of A (and C), mm. */
  spacingMm: number;
  /** Distance between neighbouring rings of B, or between the lines, mm. Default `spacingMm`. */
  spacingBMm?: number;
  /** At most this many rings round each centre. Default: enough to cover the frame. */
  rings?: number;
}

export const DEFAULT_MOIRE: MoireOptions = { a: [33, 50], b: [67, 50], cross: "rings", spacingMm: 1 };

/** Ring polygons have a point about every 0.3 band widths, and never fewer than 24. */
const POINT_STEP = 0.3;
const MIN_POINTS = 24;
/** Lines sit a quarter of their spacing off centre A, so none grazes a ring when the spacings are equal. */
const LINE_OFFSET = 0.25;
/** Faces this small, band widths², are dropped. */
const DROP = 1e-6;
/** The region finder's grid, band widths. */
const SNAP = 1e-9;

/** Python's round: halves go to the even neighbour. */
function roundHalfEven(x: number): number {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** Points on a ring of radius r band widths. */
export const ringPoints = (r: number) => Math.max(MIN_POINTS, roundHalfEven((2 * Math.PI * r) / POINT_STEP));

interface RingSet { x: number; y: number; step: number; radii: number[] }
interface LineSet { y0: number; step: number; ys: number[] }
interface Layout { hx: number; hy: number; rings: RingSet[]; lines: LineSet | null }

/** A centre given in % of the frame, in band widths from the frame's centre. */
function centre(p: Position, frame: Frame, u: number, what: string): [number, number] {
  if (!Number.isFinite(p?.[0]) || !Number.isFinite(p?.[1])) throw new Error(`Moiré centre ${what} is not a position. Give x and y as % of the picture.`);
  return [((p[0] / 100 - 0.5) * frame.widthMm) / u, ((p[1] / 100 - 0.5) * frame.heightMm) / u];
}

/** The rings and lines that reach the frame, in band widths round its centre. */
function layout(frame: Frame, o: MoireOptions): Layout {
  const u = o.spacingMm, hx = frame.widthMm / 2 / u, hy = frame.heightMm / 2 / u;
  const stepB = (o.spacingBMm ?? u) / u;
  const cap = o.rings === undefined || Number.isNaN(o.rings) ? Infinity : Math.max(1, Math.floor(o.rings));
  const sets: [number, number, number][] = [[...centre(o.a, frame, u, "A"), 1]];
  if (o.cross === "rings") sets.push([...centre(o.b, frame, u, "B"), stepB]);
  if (o.c) sets.push([...centre(o.c, frame, u, "C"), 1]);
  const rings: RingSet[] = [];
  const seen = new Set<string>();
  for (const [x, y, step] of sets) {
    // Nearest and farthest points of the frame from the centre: rings outside that span do not reach it.
    const near = Math.hypot(Math.max(0, Math.abs(x) - hx), Math.max(0, Math.abs(y) - hy));
    const far = Math.hypot(Math.abs(x) + hx, Math.abs(y) + hy);
    const radii: number[] = [];
    for (let k = Math.max(0, Math.ceil(near / step - 0.5)); k < cap; k++) {
      const r = step * (0.5 + k);
      // The polygon lies between r cos(π/n) and r: once that inner radius is past the far corner, no ring reaches.
      if (r * Math.cos(Math.PI / ringPoints(r)) > far) break;
      // A ring another set already drew (same centre and radius) is drawn once.
      const key = `${Math.round(x / SNAP)},${Math.round(y / SNAP)},${Math.round(r / SNAP)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      radii.push(r);
    }
    rings.push({ x, y, step, radii });
  }
  let lines: LineSet | null = null;
  if (o.cross === "lines") {
    const y0 = rings[0]!.y, ys: number[] = [];
    for (let k = Math.ceil((-hy - y0) / stepB - LINE_OFFSET); k <= Math.floor((hy - y0) / stepB - LINE_OFFSET); k++) ys.push(y0 + (k + LINE_OFFSET) * stepB);
    lines = { y0, step: stepB, ys };
  }
  return { hx, hy, rings, lines };
}

function checkSpacing(o: MoireOptions): void {
  for (const s of [o.spacingMm, o.spacingBMm]) {
    if (s !== undefined && (!Number.isFinite(s) || !(s > 0))) throw new Error(`Ring spacing ${s} mm is not a size. Use a number above zero.`);
  }
}

/**
 * About how many cells the pattern makes on the frame, without building it. Where two sets of curves cross at angle θ
 * with spacings s and t, they make sin θ / (s t) crossings per unit area, and about as many cells. That is summed over
 * every pair of sets on a 64 × 64 grid of sample points (a ring set counts only inside its last ring), plus one cell
 * per ring and per line, for rings that cross nothing (concentric annuli). A spacing so fine that this bound passes
 * ten million gets the bound itself, without sampling.
 */
export function moireEstimate(frame: Frame, o: MoireOptions): number {
  checkSpacing(o);
  // Far too fine to sample (or even to list the rings): the bound sin θ = 1 everywhere, and every ring across the frame.
  const u = o.spacingMm, w = frame.widthMm / u, h = frame.heightMm / u, steps = [1];
  steps.push((o.spacingBMm ?? u) / u);
  if (o.c) steps.push(1);
  let bound = 0;
  for (let m = 0; m < steps.length; m++) {
    bound += Math.hypot(w, h) / steps[m]!;
    for (let n = m + 1; n < steps.length; n++) bound += (w * h) / (steps[m]! * steps[n]!);
  }
  if (bound > 1e7) return Math.ceil(bound);
  const { hx, hy, rings, lines } = layout(frame, o);
  const G = 64, sets = rings.filter((s) => s.radii.length);
  let crossings = 0;
  for (let i = 0; i < G; i++) {
    for (let j = 0; j < G; j++) {
      const px = -hx + ((i + 0.5) * 2 * hx) / G, py = -hy + ((j + 0.5) * 2 * hy) / G;
      // Each set's normal at the point (unit vector), and its spacing, where it covers the point.
      const normals: [number, number, number][] = [];
      for (const s of sets) {
        const dx = px - s.x, dy = py - s.y, d = Math.hypot(dx, dy);
        if (d > 0 && d <= s.radii[s.radii.length - 1]! + s.step / 2) normals.push([dx / d, dy / d, s.step]);
      }
      if (lines) normals.push([0, 1, lines.step]);
      for (let m = 0; m < normals.length; m++) {
        for (let n = m + 1; n < normals.length; n++) {
          const [ax, ay, as] = normals[m]!, [bx, by, bs] = normals[n]!;
          crossings += Math.abs(ax * by - ay * bx) / (as * bs);
        }
      }
    }
  }
  crossings *= (4 * hx * hy) / (G * G);
  const curves = sets.reduce((n, s) => n + s.radii.length, 0) + (lines?.ys.length ?? 0);
  return Math.ceil(crossings + curves);
}

/**
 * The parts of a ring (`ringPoints(r)` points, the first at angle 0, as `circle` makes them) that reach the box
 * |x| <= hx, |y| <= hy, pushed onto `out`: the whole ring, closed, when every edge does; otherwise each run of edges that
 * might, as an open polyline whose ends lie outside the box. The points are the ring's own, so the faces inside the box
 * are the same as with the whole ring; skipping the rest saves building points the frame cuts away.
 */
function ringInBox(cx: number, cy: number, r: number, hx: number, hy: number, out: Curve[]): void {
  const n = ringPoints(r);
  if (Math.abs(cx) + r < hx && Math.abs(cy) + r < hy) {
    out.push(circle(cx, cy, r, n));
    return;
  }
  // Each vertex, and whether the edge from it to the next has a bounding box touching the (slightly grown) box.
  const m = 1e-6 * Math.max(1, hx, hy), xs = new Float64Array(n), ys = new Float64Array(n), keep = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = cx + r * Math.cos((2 * Math.PI * i) / n);
    ys[i] = cy + r * Math.sin((2 * Math.PI * i) / n);
  }
  let kept = 0, first = -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const lx = Math.min(xs[i]!, xs[j]!), hxe = Math.max(xs[i]!, xs[j]!), ly = Math.min(ys[i]!, ys[j]!), hye = Math.max(ys[i]!, ys[j]!);
    if (hxe >= -hx - m && lx <= hx + m && hye >= -hy - m && ly <= hy + m) {
      keep[i] = 1;
      kept++;
    } else if (first < 0) first = i;
  }
  if (kept === 0) return;
  if (kept === n) {
    out.push(circle(cx, cy, r, n));
    return;
  }
  // Walk once round from a dropped edge, so no run is split across the ring's start.
  let run: Position[] | null = null;
  for (let s = 1; s <= n; s++) {
    const i = (first + s) % n;
    if (keep[i]) {
      const j = (i + 1) % n;
      if (!run) run = [[xs[i]!, ys[i]!]];
      run.push([xs[j]!, ys[j]!]);
    } else if (run) {
      out.push({ points: run, closed: false });
      run = null;
    }
  }
  if (run) out.push({ points: run, closed: false });
}

/**
 * The cells of the pattern, in mm, cut to the frame. Rings of a set start at half its spacing and step by its
 * spacing; each has `ringPoints(r)` points (r in units of `spacingMm`), the first at angle 0. Lines run
 * horizontally a quarter spacing off centre A. Faces under 1e-6 band widths² are dropped; faces with holes
 * (annuli) are cut into hole-free pieces.
 */
export function moireCells(frame: Frame, o: MoireOptions): Position[][] {
  return moirePieces(frame, o).cells;
}

/** `moireCells`, and the area of the pieces too small to keep, mm² (with the cells, it makes up the frame). */
export function moirePieces(frame: Frame, o: MoireOptions): { cells: Position[][]; droppedMm2: number } {
  checkSpacing(o);
  const { hx, hy, rings, lines } = layout(frame, o);
  const curves: Curve[] = [];
  for (const s of rings) for (const r of s.radii) ringInBox(s.x, s.y, r, hx, hy, curves);
  for (const y of lines?.ys ?? []) curves.push({ points: [[-hx - 1, y], [hx + 1, y]], closed: false });
  const box: Frame = { xMm: -hx, yMm: -hy, widthMm: 2 * hx, heightMm: 2 * hy };
  const u = o.spacingMm, x0 = frame.xMm, y0 = frame.yMm, x1 = x0 + frame.widthMm, y1 = y0 + frame.heightMm;
  const cx = x0 + frame.widthMm / 2, cy = y0 + frame.heightMm / 2, edge = 1e-6 * u;
  // Points the region finder put on the frame's edges land on them exactly in mm too.
  const toMm = (v: number, c: number, lo: number, hi: number) => {
    const m = v * u + c;
    return Math.abs(m - lo) <= edge ? lo : Math.abs(m - hi) <= edge ? hi : m;
  };
  const cells: Position[][] = [];
  let dropped = 0;
  for (const region of findRegions(curves, { frame: box, snapMm: SNAP })) {
    for (const piece of splitHoles(region)) {
      const area = polygonArea(piece);
      if (area > DROP) cells.push(piece.map(([x, y]): Position => [toMm(x, cx, x0, x1), toMm(y, cy, y0, y1)]));
      else dropped += area;
    }
  }
  return { cells, droppedMm2: dropped * u * u };
}
