import type { Position } from "@plotlab/engine";
import { routeDots, routeStrokes, type RouteOptions } from "./route.ts";

/**
 * Stroke ordering (ADR 0011): greedy nearest neighbour over a uniform grid of stroke
 * endpoints, then (when strokes may be reversed) 2-opt + Or-opt over neighbour lists
 * (`routeStrokes`, #152). Pen starts at the origin [0, 0].
 */

/** Pen-up distance from the origin through every stroke in order, and back home if `home` (as the plot time counts it). */
export function travelLength(paths: Position[][], home = false): number {
  let at: Position = [0, 0], s = 0;
  for (const p of paths) {
    if (!p.length) continue;
    s += Math.hypot(p[0]![0] - at[0], p[0]![1] - at[1]);
    at = p[p.length - 1]!;
  }
  return home ? s + Math.hypot(at[0], at[1]) : s;
}

export function orderPaths(paths: Position[][], opts: { allowReverse: boolean; improve: boolean }): Position[][] {
  const strokes = paths.filter((p) => p.length > 0);
  const n = strokes.length;
  if (n === 0) return [];
  const sx = new Float64Array(n), sy = new Float64Array(n), ex = new Float64Array(n), ey = new Float64Array(n);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  strokes.forEach((p, i) => {
    const a = p[0]!, b = p[p.length - 1]!;
    sx[i] = a[0]; sy[i] = a[1]; ex[i] = b[0]; ey[i] = b[1];
    minX = Math.min(minX, a[0], b[0]); maxX = Math.max(maxX, a[0], b[0]);
    minY = Math.min(minY, a[1], b[1]); maxY = Math.max(maxY, a[1], b[1]);
  });

  // Grid of endpoint entries: entry = stroke * 2 + (1 if it's the end point).
  const w = maxX - minX || 1, h = maxY - minY || 1;
  // ~1 stroke per cell, but never more than ~4√n cells per side (thin, flat drawings).
  const cell = Math.max(Math.sqrt((w * h) / n), Math.max(w, h) / (4 * Math.ceil(Math.sqrt(n))), 1e-6);
  const gw = Math.max(1, Math.ceil(w / cell) + 1), gh = Math.max(1, Math.ceil(h / cell) + 1);
  const cells: number[][] = Array.from({ length: gw * gh }, () => []);
  const cx = (x: number) => Math.floor((x - minX) / cell), cy = (y: number) => Math.floor((y - minY) / cell);
  for (let i = 0; i < n; i++) {
    cells[cy(sy[i]!) * gw + cx(sx[i]!)]!.push(i * 2);
    if (opts.allowReverse) cells[cy(ey[i]!) * gw + cx(ex[i]!)]!.push(i * 2 + 1);
  }

  const used = new Uint8Array(n);
  let order = new Int32Array(n);
  let flip = new Uint8Array(n);
  let atX = 0, atY = 0;
  for (let k = 0; k < n; k++) {
    const ax = cx(atX), ay = cy(atY);
    const maxR = Math.max(ax, gw - 1 - ax, ay, gh - 1 - ay, 0);
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= maxR; r++) {
      for (let y = ay - r; y <= ay + r; y++) {
        if (y < 0 || y >= gh) continue;
        const edge = y === ay - r || y === ay + r;
        for (let x = ax - r; x <= ax + r; x += edge ? 1 : 2 * r || 1) {
          if (x < 0 || x >= gw) continue;
          const list = cells[y * gw + x]!;
          for (let j = 0; j < list.length; j++) {
            const e = list[j]!, s = e >> 1;
            if (used[s]) {
              // Drop spent entries as we meet them so cells stay short.
              list[j] = list[list.length - 1]!;
              list.pop();
              j--;
              continue;
            }
            const px = e & 1 ? ex[s]! : sx[s]!, py = e & 1 ? ey[s]! : sy[s]!;
            const d = (px - atX) ** 2 + (py - atY) ** 2;
            if (d < bestD) { bestD = d; best = e; }
          }
        }
      }
      // Anything in ring r+1 is at least r cells away.
      if (best >= 0 && Math.sqrt(bestD) <= r * cell) break;
    }
    const s = best >> 1;
    used[s] = 1;
    order[k] = s;
    flip[k] = best & 1;
    atX = flip[k] ? sx[s]! : ex[s]!;
    atY = flip[k] ? sy[s]! : ey[s]!;
  }

  if (opts.improve && opts.allowReverse && n > 2) ({ order, flip } = routeStrokes(sx, sy, ex, ey, order, flip));

  const out: Position[][] = new Array(n);
  for (let k = 0; k < n; k++) {
    const p = strokes[order[k]!]!;
    out[k] = flip[k] ? [...p].reverse() : p;
  }
  return out;
}

/** A pen tap: every point the same (stipple dots are [p, p]). */
const isTap = (p: Position[]) => p.length > 0 && p.every((q) => q[0] === p[0]![0] && q[1] === p[0]![1]);

/**
 * Single stroke (a TSP tour, open-ended), joined into one continuous line. When every stroke
 * is a pen tap (stipple dots), the dots are routed with `routeDots` (Hilbert start, then
 * 2-opt + Or-opt over neighbour lists). Otherwise the strokes are ordered with nearest-first
 * and its 2-opt (reversing allowed), so each stroke stays an unbroken run. Pen taps
 * become plain vertices. Returns [] for no strokes, otherwise exactly one path.
 */
export function singleStroke(paths: Position[][], opts: RouteOptions = {}): Position[][] {
  let ordered: Position[][];
  const strokes = paths.filter((p) => p.length > 0);
  if (strokes.length && strokes.every(isTap)) {
    const xs = Float64Array.from(strokes, (p) => p[0]![0]), ys = Float64Array.from(strokes, (p) => p[0]![1]);
    const { order } = routeDots(xs, ys, opts);
    ordered = Array.from(order, (i) => strokes[i]!);
  } else {
    ordered = orderPaths(paths, { allowReverse: true, improve: true });
    opts.progress?.(1);
  }
  if (!ordered.length) return [];
  const line: Position[] = [];
  for (const p of ordered) {
    for (const q of p) {
      const last = line[line.length - 1];
      if (!last || last[0] !== q[0] || last[1] !== q[1]) line.push(q);
    }
  }
  // A single tap is still a pen touch.
  return [line.length === 1 ? [line[0]!, line[0]!] : line];
}
