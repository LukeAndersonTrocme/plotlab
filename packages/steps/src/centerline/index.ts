import { defineStep, pxToMm, type Frame, type GeometryLayer, type LineFeature, type Position } from "@plotlab/engine";
import { help } from "../help.generated.ts";

/** Zhang–Suen thinning. Returns a new mask, 1 = skeleton. */
export function thin(mask: Uint8Array, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = mask[i]! > 0 ? 1 : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]!);
  const del: number[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!m[y * w + x]) continue;
          const p2 = at(x, y - 1), p3 = at(x + 1, y - 1), p4 = at(x + 1, y), p5 = at(x + 1, y + 1);
          const p6 = at(x, y + 1), p7 = at(x - 1, y + 1), p8 = at(x - 1, y), p9 = at(x - 1, y - 1);
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let a = 0;
          for (let i = 0; i < 8; i++) if (seq[i] === 0 && seq[i + 1] === 1) a++;
          if (a !== 1) continue;
          if (pass === 0 ? p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0 : p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          del.push(y * w + x);
        }
      }
      for (const i of del) m[i] = 0;
      if (del.length) changed = true;
    }
  }
  return m;
}

/**
 * Skeleton neighbours. A diagonal neighbour is skipped when an orthogonal pixel already
 * connects the two, which removes the little triangles that would look like junctions.
 */
function neighbours(m: Uint8Array, w: number, h: number, i: number): number[] {
  const x = i % w, y = (i - x) / w;
  const on = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx] === 1;
  const out: number[] = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (on(x + dx, y + dy)) out.push(i + dy * w + dx);
  for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    if (on(x + dx, y + dy) && !on(x + dx, y) && !on(x, y + dy)) out.push(i + dy * w + dx);
  }
  return out;
}

/**
 * Remove spurs: branches that run from a junction to a loose tip and are shorter than
 * `maxPx` (pixel path length). Lines that end at both ends, and closed loops, are never
 * touched. Thinning often leaves a crossing as a clump of junction pixels, sometimes split
 * by a pixel or two of line; junctions joined by less than `maxPx` count as one. A
 * junction's spurs go only when it also has a branch at least twice `maxPx` long, so a
 * twig is trimmed off a line clearly longer than itself, and a small mark made of short
 * arms (a little x or +, however thinning split its middle) stays whole. Repeats until nothing changes, so a
 * short twig left behind by a removed spur goes too.
 */
export function pruneSpurs(skel: Uint8Array, w: number, h: number, maxPx: number): Uint8Array {
  const m = skel.slice();
  if (!(maxPx > 0)) return m;
  const step = (a: number, b: number) => Math.hypot((a % w) - (b % w), Math.floor(a / w) - Math.floor(b / w));
  for (let round = 0; round < 1000; round++) {
    const nb = new Map<number, number[]>();
    for (let i = 0; i < m.length; i++) if (m[i]) nb.set(i, neighbours(m, w, h, i));
    const isJ = (i: number) => nb.get(i)!.length >= 3;
    // Union-find over junction pixels: touching ones, and ones joined by a short line.
    const parent = new Map<number, number>();
    const find = (i: number): number => { let r = i; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(i, r); return r; };
    for (const i of nb.keys()) if (isJ(i)) parent.set(i, i);
    type Walk = { from: number; px: number[]; end: number; len: number };
    const walks: Walk[] = [];
    for (const i of parent.keys()) {
      for (const first of nb.get(i)!) {
        if (isJ(first)) { parent.set(find(first), find(i)); continue; }
        const px: number[] = [];
        let prev = i, cur = first, len = step(i, first);
        while (nb.get(cur)!.length === 2 && len < 2 * maxPx) {
          px.push(cur);
          const cn = nb.get(cur)!;
          const next = cn[0] === prev ? cn[1]! : cn[0]!;
          len += step(cur, next);
          prev = cur;
          cur = next;
        }
        if (nb.get(cur)!.length === 1) px.push(cur);
        // Only short walks are removed or merged, so the pixel list matters only for those.
        walks.push({ from: i, px, end: cur, len });
      }
    }
    for (const wk of walks) if (wk.len < maxPx && isJ(wk.end)) parent.set(find(wk.end), find(wk.from));
    // Per junction: its spurs, and whether it has a long branch.
    const spurs = new Map<number, number[][]>();
    const long = new Set<number>();
    for (const wk of walks) {
      const j = find(wk.from);
      if (wk.len < maxPx && nb.get(wk.end)!.length === 1) {
        if (!spurs.has(j)) spurs.set(j, []);
        spurs.get(j)!.push(wk.px);
      } else if (wk.len >= 2 * maxPx) long.add(j);
    }
    let removed = false;
    for (const [j, list] of spurs) {
      if (!long.has(j)) continue; // a small mark of short arms: keep it
      for (const px of list) for (const i of px) { m[i] = 0; removed = true; }
    }
    if (!removed) break;
  }
  return m;
}

/** Walk the skeleton graph into polylines of pixel indices. */
export function traceSkeleton(m: Uint8Array, w: number, h: number): number[][] {
  const n = w * h;
  const nb = new Map<number, number[]>();
  for (let i = 0; i < n; i++) if (m[i]) nb.set(i, neighbours(m, w, h, i));
  const seen = new Set<number>();
  const ek = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
  const paths: number[][] = [];
  const walk = (start: number, next: number) => {
    const path = [start, next];
    seen.add(ek(start, next));
    let prev = start, cur = next;
    while ((nb.get(cur)?.length ?? 0) === 2 && cur !== start) {
      const cand = nb.get(cur)!.find((c) => c !== prev && !seen.has(ek(cur, c)));
      if (cand === undefined) break;
      seen.add(ek(cur, cand));
      path.push(cand);
      prev = cur;
      cur = cand;
    }
    paths.push(path);
  };
  // Open paths start at endpoints and junctions.
  for (const [i, ns] of nb) {
    if (ns.length === 2) continue;
    for (const j of ns) if (!seen.has(ek(i, j))) walk(i, j);
  }
  // What's left are closed loops.
  for (const [i, ns] of nb) for (const j of ns) if (!seen.has(ek(i, j))) walk(i, j);
  // Isolated single pixels become dots.
  for (const [i, ns] of nb) if (ns.length === 0) paths.push([i, i]);
  return paths;
}

/** Ramer–Douglas–Peucker. */
export function simplify(pts: Position[], tol: number): Position[] {
  if (tol <= 0 || pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a]!, [bx, by] = pts[b]!;
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let maxD = -1, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]!;
      const d = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const length = (p: Position[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0);

/**
 * How far along a traced line, in skeleton pixels, the staircase is averaged out (#189): the
 * width of the Gaussian. Wide enough to iron a 1-in-5 staircase flat, narrow enough that a
 * tight bend keeps its shape.
 */
export const STAIR_SIGMA_PX = 2;
/** The most a point may move off its skeleton pixel while the staircase is smoothed. */
export const STAIR_MAX_SHIFT_PX = 0.5;

/**
 * Smooth a traced pixel line (#189). A skeleton followed pixel by pixel only steps at 0°, 45°
 * and 90°, so a gentle slope or curve comes out as a staircase. Each point becomes a Gaussian
 * average of its neighbours along the line, then is pulled back to at most `maxShift` from its
 * own pixel, so the line never leaves the skeleton by more than that. Open lines keep both
 * ends exactly (the window narrows towards them), so strokes that meet at a junction or end
 * at a tip still meet and end there. A closed loop (`closed`, first point repeated last) is
 * smoothed all the way round and stays closed.
 */
export function smoothTrace(pts: Position[], closed: boolean, sigma = STAIR_SIGMA_PX, maxShift = STAIR_MAX_SHIFT_PX): Position[] {
  const n = closed ? pts.length - 1 : pts.length;
  if (!(sigma > 0) || n < 3) return pts;
  const K = Math.ceil(3 * sigma);
  const wt = Array.from({ length: K + 1 }, (_, k) => Math.exp(-(k * k) / (2 * sigma * sigma)));
  const out: Position[] = [];
  for (let i = 0; i < n; i++) {
    const r = closed ? Math.min(K, Math.floor((n - 1) / 2)) : Math.min(K, i, n - 1 - i);
    let sx = 0, sy = 0, sw = 0;
    for (let k = -r; k <= r; k++) {
      const q = pts[closed ? (((i + k) % n) + n) % n : i + k]!;
      const c = wt[Math.abs(k)]!;
      sx += c * q[0];
      sy += c * q[1];
      sw += c;
    }
    const [px, py] = pts[i]!;
    let dx = sx / sw - px, dy = sy / sw - py;
    const d = Math.hypot(dx, dy);
    if (d > maxShift) (dx *= maxShift / d), (dy *= maxShift / d);
    out.push([px + dx, py + dy]);
  }
  if (closed) out.push(out[0]!);
  return out;
}

/**
 * Trace one 0/1 mask laid over `frame` into strokes in paper mm. With Simplify (`tolMm`) above
 * 0 the pixel staircase is smoothed first (within half a pixel, see `smoothTrace`); at 0 the
 * strokes run through the skeleton's pixel centres exactly.
 */
export function centerlineMask(
  mask: Uint8Array, w: number, h: number, frame: Frame, minLengthMm: number, tolMm: number, spurMm = 0,
): LineFeature[] {
  const skel = pruneSpurs(thin(mask, w, h), w, h, spurMm / (frame.widthMm / w));
  const out: LineFeature[] = [];
  for (const ids of traceSkeleton(skel, w, h)) {
    let px: Position[] = ids.map((i) => {
      const x = i % w;
      return [x, (i - x) / w];
    });
    if (tolMm > 0) {
      // A loop of its own (not one that starts and ends at a junction) is smoothed all round.
      const closed = ids.length > 3 && ids[0] === ids[ids.length - 1] && neighbours(skel, w, h, ids[0]!).length === 2;
      px = smoothTrace(px, closed);
    }
    let pts: Position[] = px.map(([x, y]) => pxToMm(frame, w, h, x, y));
    pts = simplify(pts, tolMm);
    if (length(pts) < minLengthMm) continue; // also drops 1–2 pixel specks
    out.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts }, properties: {} });
  }
  return out;
}

/** Default spur trim in mm (see help.md). */
const SPUR_DEFAULT = 2;

export const centerline = defineStep({
  id: "centerline",
  version: 4,
  title: "Centerline",
  summary: "Draw one stroke down the middle of each shape, like tracing it with a single pen line.",
  input: "layers",
  output: "geometry",
  cost: "live",
  params: {
    minLength: {
      type: "number",
      label: "Minimum length",
      help: "Drop strokes shorter than this. Cleans up specks and fuzz.",
      min: 0,
      max: 50,
      step: 0.1,
      default: 2,
      unit: "mm",
    },
    smoothing: {
      type: "number",
      label: "Simplify",
      help: "Straighten small wiggles. Higher = fewer, straighter segments.",
      min: 0,
      max: 5,
      step: 0.05,
      default: 0.2,
      unit: "mm",
    },
    spurLength: {
      type: "number",
      label: "Spur length",
      help: "Trim side twigs shorter than this that end in a loose tip. Lines and loops are kept.",
      min: 0,
      max: 10,
      step: 0.1,
      default: SPUR_DEFAULT,
      unit: "mm",
    },
  },
  help: help.centerline ?? "",
  accepts: ["tone"],
  runLayer(layer, p, _ctx, grid): GeometryLayer {
    const n = grid.width * grid.height;
    const mask = new Uint8Array(n);
    const tone = layer.values.data;
    for (let i = 0; i < n; i++) mask[i] = tone[i]! >= 0.5 ? 1 : 0;
    return {
      id: layer.id,
      name: layer.name,
      features: { type: "FeatureCollection", features: centerlineMask(mask, grid.width, grid.height, grid.frame, p.minLength, p.smoothing, p.spurLength) },
    };
  },
  migrate: (params, from, scope) => ({
    // Spur trimming arrived in v3; older recipes keep their exact output with it off.
    // Per-layer overrides inherit it from the step, so they stay as the user wrote them.
    params: from >= 3 || scope === "layer" ? params : { ...params, spurLength: 0 },
    note:
      (from < 2 ? "Minimum length and Simplify are now in mm on the paper (they were source pixels). Check the result. " : "") +
      (from < 3 ? "New Spur length slider (trims short side twigs) is set to 0 so the output is unchanged; raise it to clean up stroke ends. " : "") +
      // v4 (#189): the pixel staircase is smoothed when Simplify is above 0.
      "Lines are now smoothed instead of stepping pixel by pixel (they move at most half a working pixel); set Simplify to 0 for the exact pixel trace.",
  }),
});
