import type { Plot, Position } from "@plotlab/engine";
import type { MachineProfile } from "./profile.ts";

/**
 * Time for a straight move of `d` mm with trapezoidal (or triangular) velocity,
 * entering and leaving at `vEdge`, cruising at most at `vMax`.
 */
export function moveTime(d: number, vMax: number, accel: number, vEdge = 0): number {
  if (d <= 0) return 0;
  const v0 = Math.min(vEdge, vMax);
  const dAccel = (vMax * vMax - v0 * v0) / (2 * accel);
  if (2 * dAccel <= d) {
    return (2 * (vMax - v0)) / accel + (d - 2 * dAccel) / vMax;
  }
  // Triangular: peak speed reached mid-move.
  const vPeak = Math.sqrt(v0 * v0 + accel * d);
  return (2 * (vPeak - v0)) / accel;
}

const dist = (a: Position, b: Position) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * Time for a straight move of `d` mm entering at `v0` and leaving at `v1`, cruising at most at
 * `vMax`. The speeds must be reachable within `d` (the planner in `strokeTime` sees to that).
 */
export function segmentTime(d: number, v0: number, v1: number, vMax: number, accel: number): number {
  if (d <= 0) return 0;
  const up = (vMax * vMax - v0 * v0) / (2 * accel), down = (vMax * vMax - v1 * v1) / (2 * accel);
  if (up + down <= d) return (vMax - v0) / accel + (vMax - v1) / accel + (d - up - down) / vMax;
  // No cruise: the peak speed where speeding up meets slowing down.
  const peak = Math.sqrt(Math.max(v0 * v0, v1 * v1, (2 * accel * d + v0 * v0 + v1 * v1) / 2));
  return (peak - v0) / accel + (peak - v1) / accel;
}
export function pathLength(path: Position[]): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += dist(path[i - 1]!, path[i]!);
  return s;
}

export interface LayerEstimate {
  drawLengthMm: number;
  travelLengthMm: number;
  /** Time split: pen-down drawing, pen-up travel, and lifting/lowering the pen. They add up to `timeS`. */
  drawS: number;
  travelS: number;
  penS: number;
  timeS: number;
}

/**
 * Time to draw one pen-down stroke (#146). The pen starts and ends at rest. At each vertex
 * the speed is held to two limits:
 * - a curve: √(accel × radius), the radius being the length either side over the turn angle,
 *   so a circle drawn as many short chords runs at the same speed as the circle would
 *   (about 32 mm/s for a 1 mm circle at 2000 mm/s²), however fine the chords;
 * - a corner: from full speed when straight down to `cornerSpeedFactor` × speed at a right
 *   angle or sharper.
 * A pass each way then keeps every change of speed within the acceleration.
 */
export function strokeTime(path: Position[], vMax: number, accel: number, cornerSpeedFactor: number): number {
  return strokeSegmentTimes(path, vMax, accel, cornerSpeedFactor).times.reduce((t, x) => t + x, 0);
}

/**
 * `strokeTime` segment by segment (#188): `pts` is the path without repeated points, and
 * `times[i]` the seconds from `pts[i]` to `pts[i + 1]`. The live plot view uses it to move the
 * pen head along a stroke at the estimated speed.
 */
export function strokeSegmentTimes(path: Position[], vMax: number, accel: number, cornerSpeedFactor: number): { pts: Position[]; times: number[] } {
  // Segments, skipping repeated points.
  const pts: Position[] = [];
  for (const p of path) if (!pts.length || dist(pts[pts.length - 1]!, p) > 1e-9) pts.push(p);
  const n = pts.length - 1;
  if (n < 1) return { pts, times: [] };
  const len = new Float64Array(n);
  for (let i = 0; i < n; i++) len[i] = dist(pts[i]!, pts[i + 1]!);
  const vCorner = vMax * cornerSpeedFactor;
  // v[k]: speed at point k; 0 at both ends.
  const v = new Float64Array(n + 1);
  for (let k = 1; k < n; k++) {
    const [a, b, c] = [pts[k - 1]!, pts[k]!, pts[k + 1]!];
    const cos = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (len[k - 1]! * len[k]!);
    const turn = Math.acos(Math.min(1, Math.max(-1, cos)));
    const curve = turn > 1e-9 ? Math.sqrt((accel * (len[k - 1]! + len[k]!)) / 2 / turn) : Infinity;
    const corner = vCorner + (vMax - vCorner) * Math.max(0, cos);
    v[k] = Math.min(vMax, curve, corner);
  }
  for (let k = 1; k <= n; k++) v[k] = Math.min(v[k]!, Math.sqrt(v[k - 1]! ** 2 + 2 * accel * len[k - 1]!));
  for (let k = n - 1; k >= 0; k--) v[k] = Math.min(v[k]!, Math.sqrt(v[k + 1]! ** 2 + 2 * accel * len[k]!));
  const times: number[] = [];
  for (let i = 0; i < n; i++) times.push(segmentTime(len[i]!, v[i]!, v[i + 1]!, vMax, accel));
  return { pts, times };
}

/** Estimate one layer: pen-down strokes plus pen-up travel, starting and ending at the origin. */
export function estimateLayer(paths: Position[][], m: MachineProfile): LayerEstimate {
  const { drawMmS, travelMmS, accelMmS2, cornerSpeedFactor } = m.motion;
  let draw = 0;
  let travel = 0;
  let drawS = 0;
  let travelS = 0;
  let penS = 0;
  let at: Position = [0, 0];
  for (const p of paths) {
    if (p.length === 0) continue;
    const dt = dist(at, p[0]!);
    travel += dt;
    travelS += moveTime(dt, travelMmS, accelMmS2);
    penS += m.pen.downS + m.pen.upS;
    draw += pathLength(p);
    drawS += strokeTime(p, drawMmS, accelMmS2, cornerSpeedFactor);
    at = p[p.length - 1]!;
  }
  const home = dist(at, [0, 0]);
  travel += home;
  travelS += moveTime(home, travelMmS, accelMmS2);
  return { drawLengthMm: draw, travelLengthMm: travel, drawS, travelS, penS, timeS: drawS + travelS + penS };
}

export interface PassEstimate extends LayerEstimate {
  layerId: string;
}

export interface PlotEstimate {
  passes: PassEstimate[];
  /** Pen changes between passes that draw something. */
  penChanges: number;
  /** Time spent on those pen changes. */
  penChangeS: number;
  totalS: number;
}

/** Time readout for a plot on a machine: each pass, plus a pause per pen change (ADR 0011). */
export function estimatePlot(plot: Plot, m: MachineProfile): PlotEstimate {
  const passes = plot.layers.map((l) => ({ layerId: l.id, ...estimateLayer(l.paths, m) }));
  // Two passes in a row with the same pen (two drawings on one page, ADR 0021) need no change.
  const drawing = plot.layers.filter((l) => l.paths.some((p) => p.length > 0));
  const penChanges = drawing.filter((l, i) => i > 0 && l.ink.id !== drawing[i - 1]!.ink.id).length;
  const penChangeS = penChanges * m.pen.changeS;
  const totalS = passes.reduce((t, p) => t + p.timeS, 0) + penChangeS;
  return { passes, penChanges, penChangeS, totalS };
}
