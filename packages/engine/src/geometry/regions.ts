/**
 * Region finder: turns curves into the closed regions (faces) they cut the plane into.
 *
 * Orientation: rings are oriented by their signed (shoelace) area computed on the raw coordinates,
 * A = ½ Σ (x_i·y_{i+1} − x_{i+1}·y_i). An outer ring has A > 0 and a hole has A < 0. That is counter-clockwise and
 * clockwise in the math sense (y up); in plotlab's y-down mm space the same outer ring looks clockwise on screen.
 * Either way the region lies to the left of each ring edge when walked in the math sense.
 *
 * Steps:
 * 1. Snap every point to an integer grid of `snapMm` and clip to the frame, so equal circles and shared edges coincide.
 * 2. Node: find all crossings with a uniform bucket grid, then snap-round, splitting each segment at every "hot pixel"
 *    (endpoint or rounded crossing) it passes through. Orientation tests are exact on the integer grid.
 * 3. Build a half-edge graph, prune dangling chains and bridges, and walk each face by taking the next edge clockwise.
 *    A walk that comes back to a vertex is cut there into simple rings.
 * 4. Islands (separate components) become holes of the face round them, found by a ray cast to the left.
 */
import type { Frame, Position } from "../types.ts";
import { Grid } from "./grid.ts";
import { F64Buf, I32Buf, orientSign, PointIndex, UnionFind } from "./util.ts";

/** A polyline in mm; `closed` joins the last point back to the first. */
export type Curve = { points: Position[]; closed: boolean };

/** A face: outer ring counter-clockwise (signed area > 0), holes clockwise, no repeated closing point. */
export interface Region {
  outer: Position[];
  holes: Position[][];
}

export interface FindRegionsOptions {
  /** Adds the frame's edges as curves and drops everything outside it. */
  frame?: Frame;
  /** Grid every point is snapped to, mm. Default 1e-6. */
  snapMm?: number;
  /** Regions with less area (outer minus holes), mm², are dropped. Default 0. */
  minArea?: number;
}

/** The regions the curves cut the plane (or the frame) into. The unbounded face is never returned. */
export function findRegions(curves: Curve[], opts: FindRegionsOptions = {}): Region[] {
  const snap = opts.snapMm ?? 1e-6;
  const inv = 1 / snap;
  // When 1/snap is a whole number, divide on the way out so grid points come back as the nicest doubles.
  const whole = Math.abs(inv - Math.round(inv)) < 1e-9 * inv;
  const scale = whole ? Math.round(inv) : inv;
  const q = (v: number) => Math.round(v * scale);
  const out = whole ? (i: number) => i / scale : (i: number) => i * snap;

  const segs = collectSegments(curves, q, opts.frame);
  if (segs.n === 0) return [];
  const nodes = node(segs);
  const graph = faces(nodes);
  return assemble(graph, out, (opts.minArea ?? 0) * scale * scale);
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Segments on the integer grid

function collectSegments(curves: Curve[], q: (v: number) => number, frame: Frame | undefined): F64Buf {
  const segs = new F64Buf(1024);
  let fx0 = 0, fy0 = 0, fx1 = 0, fy1 = 0;
  if (frame) {
    fx0 = q(frame.xMm);
    fy0 = q(frame.yMm);
    fx1 = q(frame.xMm + frame.widthMm);
    fy1 = q(frame.yMm + frame.heightMm);
  }
  const push = (x0: number, y0: number, x1: number, y1: number) => {
    if (x0 === x1 && y0 === y1) return;
    segs.push(x0);
    segs.push(y0);
    segs.push(x1);
    segs.push(y1);
  };
  const add = (x0: number, y0: number, x1: number, y1: number) => {
    if (!(Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(x1) && Number.isFinite(y1))) return;
    if (!frame) return push(x0, y0, x1, y1);
    // Liang–Barsky clip to the frame; clipped ends are rounded and clamped so they sit exactly on its edges.
    const dx = x1 - x0, dy = y1 - y0;
    let t0 = 0, t1 = 1;
    const sides: [number, number][] = [[-dx, x0 - fx0], [dx, fx1 - x0], [-dy, y0 - fy0], [dy, fy1 - y0]];
    for (const [p, r] of sides) {
      if (p === 0) {
        if (r < 0) return;
        continue;
      }
      const t = r / p;
      if (p < 0) {
        if (t > t1) return;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return;
        if (t < t1) t1 = t;
      }
    }
    const clampX = (v: number) => Math.min(fx1, Math.max(fx0, Math.round(v)));
    const clampY = (v: number) => Math.min(fy1, Math.max(fy0, Math.round(v)));
    const ax = t0 > 0 ? clampX(x0 + t0 * dx) : x0, ay = t0 > 0 ? clampY(y0 + t0 * dy) : y0;
    const bx = t1 < 1 ? clampX(x0 + t1 * dx) : x1, by = t1 < 1 ? clampY(y0 + t1 * dy) : y1;
    push(ax, ay, bx, by);
  };
  for (const c of curves) {
    const pts = c.points;
    const n = pts.length;
    if (n < 2) continue;
    let px = q(pts[0]![0]), py = q(pts[0]![1]);
    const sx = px, sy = py;
    for (let i = 1; i < n; i++) {
      const x = q(pts[i]![0]), y = q(pts[i]![1]);
      add(px, py, x, y);
      px = x;
      py = y;
    }
    if (c.closed) add(px, py, sx, sy);
  }
  if (frame) {
    push(fx0, fy0, fx1, fy0);
    push(fx1, fy0, fx1, fy1);
    push(fx1, fy1, fx0, fy1);
    push(fx0, fy1, fx0, fy0);
  }
  return segs;
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Noding

interface Noded {
  /** Vertex coordinates on the integer grid. */
  vx: Float64Array;
  vy: Float64Array;
  /** Unique undirected edges (u < v). */
  eu: Int32Array;
  ev: Int32Array;
  grid: Grid;
}

function node(segs: F64Buf): Noded {
  const S = segs.a;
  const n = segs.n / 4;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < segs.n; i += 2) {
    const x = S[i]!, y = S[i + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  // Bucket size: about the median segment length, from a sample.
  const sample: number[] = [];
  const stride = Math.max(1, Math.floor(n / 2048));
  for (let i = 0; i < n; i += stride) sample.push(Math.hypot(S[4 * i + 2]! - S[4 * i]!, S[4 * i + 3]! - S[4 * i + 1]!));
  sample.sort((a, b) => a - b);
  const grid = Grid.fit(minX - 1, minY - 1, maxX + 1, maxY + 1, n, sample[sample.length >> 1]!);

  const segCells = grid.bucket(n, (i, o) => grid.cellsOfSegment(S[4 * i]!, S[4 * i + 1]!, S[4 * i + 2]!, S[4 * i + 3]!, o));

  // Split points: (segment, x, y). Hot pixels: every endpoint and every rounded crossing.
  const spSeg = new I32Buf(n * 2), spX = new F64Buf(n * 2), spY = new F64Buf(n * 2);
  const split = (s: number, x: number, y: number) => {
    spSeg.push(s);
    spX.push(x);
    spY.push(y);
  };
  const hot = new PointIndex(n * 2);
  for (let i = 0; i < segs.n; i += 2) hot.id(S[i]!, S[i + 1]!);

  const { start, items } = segCells;
  const between = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
    Math.min(ax, bx) <= px && px <= Math.max(ax, bx) && Math.min(ay, by) <= py && py <= Math.max(ay, by);
  for (let c = 0, nc = grid.cols * grid.rows; c < nc; c++) {
    const lo = start[c]!, hi = start[c + 1]!;
    for (let i = lo; i < hi; i++) {
      const s = items[i]!;
      const ax = S[4 * s]!, ay = S[4 * s + 1]!, bx = S[4 * s + 2]!, by = S[4 * s + 3]!;
      const sx0 = Math.min(ax, bx), sx1 = Math.max(ax, bx), sy0 = Math.min(ay, by), sy1 = Math.max(ay, by);
      for (let j = i + 1; j < hi; j++) {
        const t = items[j]!;
        const cx = S[4 * t]!, cy = S[4 * t + 1]!, dx = S[4 * t + 2]!, dy = S[4 * t + 3]!;
        if (Math.max(cx, dx) < sx0 || Math.min(cx, dx) > sx1 || Math.max(cy, dy) < sy0 || Math.min(cy, dy) > sy1) continue;
        const o1 = orientSign(ax, ay, bx, by, cx, cy), o2 = orientSign(ax, ay, bx, by, dx, dy);
        if (o1 === o2 && o1 !== 0) continue;
        const o3 = orientSign(cx, cy, dx, dy, ax, ay), o4 = orientSign(cx, cy, dx, dy, bx, by);
        if (o3 === o4 && o3 !== 0) continue;
        if (o1 * o2 < 0 && o3 * o4 < 0) {
          // Proper crossing: round the exact point to the grid; both segments are split there.
          const den = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
          const tt = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / den;
          const px = Math.round(ax + tt * (bx - ax)), py = Math.round(ay + tt * (by - ay));
          split(s, px, py);
          split(t, px, py);
          hot.id(px, py);
        } else {
          // Touching or collinear overlap: an endpoint on the other segment splits it, exactly.
          if (o1 === 0 && between(ax, ay, bx, by, cx, cy)) split(s, cx, cy);
          if (o2 === 0 && between(ax, ay, bx, by, dx, dy)) split(s, dx, dy);
          if (o3 === 0 && between(cx, cy, dx, dy, ax, ay)) split(t, ax, ay);
          if (o4 === 0 && between(cx, cy, dx, dy, bx, by)) split(t, bx, by);
        }
      }
    }
  }

  // Snap rounding: every segment also passes through each hot pixel whose open unit square it crosses.
  const H = hot.size, hx = hot.xs, hy = hot.ys;
  const hotCells = grid.bucket(H, (i, o) => grid.cellsOfBox(hx[i]! - 0.5, hy[i]! - 0.5, hx[i]! + 0.5, hy[i]! + 0.5, o));
  const cells = new I32Buf(64);
  for (let s = 0; s < n; s++) {
    const ax = S[4 * s]!, ay = S[4 * s + 1]!, bx = S[4 * s + 2]!, by = S[4 * s + 3]!;
    const x0 = Math.min(ax, bx) - 0.5, x1 = Math.max(ax, bx) + 0.5, y0 = Math.min(ay, by) - 0.5, y1 = Math.max(ay, by) + 0.5;
    cells.n = 0;
    grid.cellsOfSegment(ax, ay, bx, by, cells);
    for (let k = 0; k < cells.n; k++) {
      const c = cells.a[k]!;
      for (let i = hotCells.start[c]!, e = hotCells.start[c + 1]!; i < e; i++) {
        const h = hotCells.items[i]!;
        const px = hx[h]!, py = hy[h]!;
        if (px < x0 || px > x1 || py < y0 || py > y1) continue;
        if ((px === ax && py === ay) || (px === bx && py === by)) continue;
        if (hitsPixel(ax, ay, bx, by, px, py)) split(s, px, py);
      }
    }
  }

  // Cut each segment at its split points, in order along it.
  const counts = new Int32Array(n + 1);
  for (let k = 0; k < spSeg.n; k++) counts[spSeg.a[k]! + 1]!++;
  for (let s = 0; s < n; s++) counts[s + 1]! += counts[s]!;
  const fill = counts.slice(0, n);
  const order = new Int32Array(spSeg.n);
  for (let k = 0; k < spSeg.n; k++) order[fill[spSeg.a[k]!]!++] = k;

  const edgeKeys = new F64Buf(n * 2);
  const eA = new I32Buf(n * 2), eB = new I32Buf(n * 2);
  const ts: number[] = [], idx: number[] = [];
  for (let s = 0; s < n; s++) {
    const ax = S[4 * s]!, ay = S[4 * s + 1]!, bx = S[4 * s + 2]!, by = S[4 * s + 3]!;
    const dx = bx - ax, dy = by - ay;
    let prev = hot.find(ax, ay);
    const end = hot.find(bx, by);
    ts.length = 0;
    idx.length = 0;
    for (let k = counts[s]!; k < counts[s + 1]!; k++) {
      const p = order[k]!;
      const px = spX.a[p]!, py = spY.a[p]!;
      if ((px === ax && py === ay) || (px === bx && py === by)) continue;
      ts.push((px - ax) * dx + (py - ay) * dy);
      idx.push(p);
    }
    if (idx.length > 1) {
      const perm = idx.map((_, i) => i).sort((i, j) => ts[i]! - ts[j]!);
      const sorted = perm.map((i) => idx[i]!);
      for (let i = 0; i < sorted.length; i++) idx[i] = sorted[i]!;
    }
    for (const p of idx) {
      const v = hot.find(spX.a[p]!, spY.a[p]!);
      if (v !== prev) {
        eA.push(prev);
        eB.push(v);
        prev = v;
      }
    }
    if (end !== prev) {
      eA.push(prev);
      eB.push(end);
    }
  }
  // Unique undirected edges.
  const V = hot.size;
  for (let k = 0; k < eA.n; k++) {
    const u = eA.a[k]!, v = eB.a[k]!;
    edgeKeys.push(u < v ? u * V + v : v * V + u);
  }
  const keys = edgeKeys.a.subarray(0, edgeKeys.n).sort();
  const eu = new I32Buf(keys.length), ev = new I32Buf(keys.length);
  for (let k = 0; k < keys.length; k++) {
    if (k > 0 && keys[k] === keys[k - 1]) continue;
    const key = keys[k]!;
    const u = Math.floor(key / V);
    eu.push(u);
    ev.push(key - u * V);
  }
  return { vx: hx.slice(0, V), vy: hy.slice(0, V), eu: eu.a.slice(0, eu.n), ev: ev.a.slice(0, ev.n), grid };
}

/** Whether segment a→b meets the open unit square centred on pixel p. */
function hitsPixel(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  const x0 = ax - px, y0 = ay - py, dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  if (dx === 0) {
    if (!(Math.abs(x0) < 0.5)) return false;
  } else {
    let ta = (-0.5 - x0) / dx, tb = (0.5 - x0) / dx;
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
  }
  if (dy === 0) {
    if (!(Math.abs(y0) < 0.5)) return false;
  } else {
    let ta = (-0.5 - y0) / dy, tb = (0.5 - y0) / dy;
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
  }
  return t0 < t1;
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Half-edge graph and face walk

interface Faces {
  noded: Noded;
  /** Live edges (indices into noded.eu/ev); half-edge 2k runs eu→ev of edge live[k], 2k+1 back. */
  live: Int32Array;
  /** Outgoing half-edges per vertex, sorted counter-clockwise from +x (CSR). */
  outStart: Int32Array;
  out: Int32Array;
  walkOf: Int32Array;
  walkArea: Float64Array;
  /** Simple rings cut from the walks: vertex ids in ringVerts[ringStart[r]..ringStart[r+1]). */
  ringStart: Int32Array;
  ringVerts: Int32Array;
  ringWalk: Int32Array;
  ringArea: Float64Array;
  comp: Int32Array;
}

function faces(noded: Noded): Faces {
  const { eu, ev, vx } = noded;
  const E = eu.length, V = vx.length;
  const alive = new Uint8Array(E).fill(1);
  // Incident edges per vertex, for pruning.
  const incStart = new Int32Array(V + 1);
  for (let e = 0; e < E; e++) {
    incStart[eu[e]! + 1]!++;
    incStart[ev[e]! + 1]!++;
  }
  for (let v = 0; v < V; v++) incStart[v + 1]! += incStart[v]!;
  const incFill = incStart.slice(0, V);
  const inc = new Int32Array(2 * E);
  for (let e = 0; e < E; e++) {
    inc[incFill[eu[e]!]!++] = e;
    inc[incFill[ev[e]!]!++] = e;
  }
  const deg = new Int32Array(V);
  for (let e = 0; e < E; e++) {
    deg[eu[e]!]!++;
    deg[ev[e]!]!++;
  }
  const prune = () => {
    const stack: number[] = [];
    for (let v = 0; v < V; v++) if (deg[v] === 1) stack.push(v);
    while (stack.length) {
      const v = stack.pop()!;
      if (deg[v] !== 1) continue;
      for (let i = incStart[v]!; i < incStart[v + 1]!; i++) {
        const e = inc[i]!;
        if (!alive[e]) continue;
        alive[e] = 0;
        const w = eu[e] === v ? ev[e]! : eu[e]!;
        deg[v]!--;
        deg[w]!--;
        if (deg[w] === 1) stack.push(w);
        break;
      }
    }
  };

  for (;;) {
    prune();
    const f = walk(noded, alive);
    // An edge with the same walk on both sides is a bridge: drop it (and any chain it leaves dangling), walk again.
    let bridges = 0;
    for (let k = 0; k < f.live.length; k++) {
      if (f.walkOf[2 * k] === f.walkOf[2 * k + 1]) {
        const e = f.live[k]!;
        alive[e] = 0;
        deg[eu[e]!]!--;
        deg[ev[e]!]!--;
        bridges++;
      }
    }
    if (!bridges) return f;
  }
}

function walk(noded: Noded, alive: Uint8Array): Faces {
  const { eu, ev, vx, vy } = noded;
  const V = vx.length;
  const liveBuf = new I32Buf(eu.length);
  for (let e = 0; e < eu.length; e++) if (alive[e]) liveBuf.push(e);
  const live = liveBuf.a.slice(0, liveBuf.n);
  const K = live.length, HE = 2 * K;
  const orig = new Int32Array(HE);
  for (let k = 0; k < K; k++) {
    orig[2 * k] = eu[live[k]!]!;
    orig[2 * k + 1] = ev[live[k]!]!;
  }
  const outStart = new Int32Array(V + 1);
  for (let h = 0; h < HE; h++) outStart[orig[h]! + 1]!++;
  for (let v = 0; v < V; v++) outStart[v + 1]! += outStart[v]!;
  const fill = outStart.slice(0, V);
  const out = new Int32Array(HE);
  for (let h = 0; h < HE; h++) out[fill[orig[h]!]!++] = h;
  const dest = (h: number) => orig[h ^ 1]!;

  // Sort each vertex's outgoing half-edges counter-clockwise, starting at +x (exact comparison).
  const pos = new Int32Array(HE);
  for (let v = 0; v < V; v++) {
    const lo = outStart[v]!, hi = outStart[v + 1]!;
    const ox = vx[v]!, oy = vy[v]!;
    for (let i = lo + 1; i < hi; i++) {
      const h = out[i]!;
      const hx = vx[dest(h)]! - ox, hy = vy[dest(h)]! - oy;
      const hh = hy > 0 || (hy === 0 && hx > 0) ? 0 : 1;
      let j = i - 1;
      for (; j >= lo; j--) {
        const g = out[j]!;
        const gx = vx[dest(g)]! - ox, gy = vy[dest(g)]! - oy;
        const gh = gy > 0 || (gy === 0 && gx > 0) ? 0 : 1;
        // Keep g before h when g's angle is smaller.
        if (gh < hh || (gh === hh && orientSign(0, 0, gx, gy, hx, hy) > 0)) break;
        out[j + 1] = g;
      }
      out[j + 1] = h;
    }
    for (let i = lo; i < hi; i++) pos[out[i]!] = i - lo;
  }

  // Next half-edge round the face on the left: from the twin, one step clockwise.
  const next = new Int32Array(HE);
  for (let h = 0; h < HE; h++) {
    const t = h ^ 1, v = orig[t]!;
    const lo = outStart[v]!, d = outStart[v + 1]! - lo;
    next[h] = out[lo + ((pos[t]! - 1 + d) % d)]!;
  }

  const walkOf = new Int32Array(HE).fill(-1);
  const walkArea = new F64Buf(1024);
  const ringStart = new I32Buf(1024), ringVerts = new I32Buf(HE + 1), ringWalk = new I32Buf(1024), ringArea = new F64Buf(1024);
  const inStack = new Int32Array(V).fill(-1);
  const stack = new I32Buf(64);
  const emit = (from: number, w: number) => {
    const len = stack.n - from;
    if (len < 3) return 0;
    const x0 = vx[stack.a[from]!]!, y0 = vy[stack.a[from]!]!;
    let a = 0;
    for (let i = from; i < stack.n; i++) {
      const p = stack.a[i]!, qv = stack.a[i + 1 < stack.n ? i + 1 : from]!;
      a += (vx[p]! - x0) * (vy[qv]! - y0) - (vx[qv]! - x0) * (vy[p]! - y0);
    }
    ringStart.push(ringVerts.n);
    for (let i = from; i < stack.n; i++) ringVerts.push(stack.a[i]!);
    ringWalk.push(w);
    ringArea.push(a / 2);
    return a / 2;
  };
  let nw = 0;
  for (let h0 = 0; h0 < HE; h0++) {
    if (walkOf[h0]! >= 0) continue;
    const w = nw++;
    let area = 0;
    stack.n = 0;
    let h = h0;
    do {
      walkOf[h] = w;
      const v = orig[h]!;
      const p = inStack[v]!;
      if (p >= 0) {
        // Back at a vertex: the loop since its last visit is a simple ring.
        area += emit(p, w);
        for (let i = p + 1; i < stack.n; i++) inStack[stack.a[i]!] = -1;
        stack.n = p + 1;
      } else {
        inStack[v] = stack.n;
        stack.push(v);
      }
      h = next[h]!;
    } while (h !== h0);
    area += emit(0, w);
    for (let i = 0; i < stack.n; i++) inStack[stack.a[i]!] = -1;
    walkArea.push(area);
  }
  ringStart.push(ringVerts.n);

  const uf = new UnionFind(V);
  for (let k = 0; k < K; k++) uf.union(orig[2 * k]!, orig[2 * k + 1]!);
  const comp = new Int32Array(V);
  for (let v = 0; v < V; v++) comp[v] = uf.find(v);

  return {
    noded,
    live,
    outStart,
    out,
    walkOf,
    walkArea: walkArea.a.slice(0, walkArea.n),
    ringStart: ringStart.a.slice(0, ringStart.n),
    ringVerts: ringVerts.a.slice(0, ringVerts.n),
    ringWalk: ringWalk.a.slice(0, ringWalk.n),
    ringArea: ringArea.a.slice(0, ringArea.n),
    comp,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Islands and output

function assemble(f: Faces, out: (i: number) => number, minAreaGrid: number): Region[] {
  const { noded, live, walkArea, ringStart, ringVerts, ringWalk, ringArea, comp } = f;
  const { vx, vy, eu, ev, grid } = noded;
  const W = walkArea.length, R = ringArea.length;

  // Rings per walk.
  const walkRings: number[][] = Array.from({ length: W }, () => []);
  for (let r = 0; r < R; r++) walkRings[ringWalk[r]!]!.push(r);

  // The outer walk of each component (negative area); the ray cast finds the face it sits in.
  const compWalks = new Map<number, number[]>();
  for (let w = 0; w < W; w++) {
    if (walkArea[w]! >= 0 || !walkRings[w]!.length) continue;
    const c = comp[ringVerts[ringStart[walkRings[w]![0]!]!]!]!;
    const list = compWalks.get(c);
    if (list) list.push(w);
    else compWalks.set(c, [w]);
  }
  const holesOf: number[][] = Array.from({ length: W }, () => []);
  if (compWalks.size > 1) {
    const K = live.length;
    const edgeCells = grid.bucket(K, (k, o) => {
      const e = live[k]!;
      grid.cellsOfSegment(vx[eu[e]!]!, vy[eu[e]!]!, vx[ev[e]!]!, vy[ev[e]!]!, o);
    });
    const container = new Map<number, number>();
    const compOfWalk = (w: number) => comp[ringVerts[ringStart[walkRings[w]![0]!]!]!]!;
    // The ray from a component may land on another island's outside; follow such hops (always leftwards, so they
    // end) until a bounded face or nothing, then record the answer for every component on the way.
    const containerOf = (c0: number, w0: number): number => {
      const chain: number[] = [];
      let c = c0, w = w0, res = -1;
      for (;;) {
        const known = container.get(c);
        if (known !== undefined) {
          res = known;
          break;
        }
        chain.push(c);
        // Leftmost vertex of the component's outer walk.
        let best = -1;
        for (const r of walkRings[w]!) {
          for (let i = ringStart[r]!; i < ringStart[r + 1]!; i++) {
            const v = ringVerts[i]!;
            if (best < 0 || vx[v]! < vx[best]!) best = v;
          }
        }
        const hw = rayLeft(f, edgeCells, best);
        if (hw < 0 || walkArea[hw]! > 0) {
          res = hw;
          break;
        }
        c = compOfWalk(hw);
        w = hw;
      }
      for (const k of chain) container.set(k, res);
      return res;
    };
    for (const [c, ws] of compWalks) {
      for (const w of ws) {
        const into = containerOf(c, w);
        if (into >= 0) holesOf[into]!.push(...walkRings[w]!);
      }
    }
  }

  const ring = (r: number): Position[] => {
    const pts: Position[] = [];
    for (let i = ringStart[r]!; i < ringStart[r + 1]!; i++) pts.push([out(vx[ringVerts[i]!]!), out(vy[ringVerts[i]!]!)]);
    return pts;
  };
  const regions: Region[] = [];
  for (let w = 0; w < W; w++) {
    if (!(walkArea[w]! > 0)) continue;
    const rings = walkRings[w]!;
    const shells = rings.filter((r) => ringArea[r]! > 0);
    if (!shells.length) continue;
    shells.sort((a, b) => ringArea[b]! - ringArea[a]!);
    const holes = [...rings.filter((r) => ringArea[r]! < 0), ...holesOf[w]!];
    let area = ringArea[shells[0]!]!;
    for (const h of holes) area += ringArea[h]!;
    // A walk gives one shell; should it ever give more, the extras stand alone.
    for (let i = 1; i < shells.length; i++) {
      if (ringArea[shells[i]!]! >= minAreaGrid) regions.push({ outer: ring(shells[i]!), holes: [] });
    }
    if (area < minAreaGrid) continue;
    regions.push({ outer: ring(shells[0]!), holes: holes.map(ring) });
  }
  return regions;
}

/**
 * Casts a ray from vertex v towards −x and returns the walk of the face it first enters: the face just to the right
 * of the nearest edge (of another component) it meets. −1 when it meets nothing.
 */
function rayLeft(f: Faces, cells: { start: Int32Array; items: Int32Array }, v: number): number {
  const { noded, live, outStart, out, walkOf, comp } = f;
  const { vx, vy, eu, ev, grid } = noded;
  const px = vx[v]!, py = vy[v]!, pc = comp[v]!;
  const row = grid.row(py);
  let bestX = -Infinity, bestEdge = -1, bestVertex = -1;
  for (let c = grid.col(px); c >= 0; c--) {
    const cell = row * grid.cols + c;
    for (let i = cells.start[cell]!; i < cells.start[cell + 1]!; i++) {
      const k = cells.items[i]!;
      const e = live[k]!;
      const a = eu[e]!, b = ev[e]!;
      if (comp[a] === pc) continue;
      const ax = vx[a]!, ay = vy[a]!, bx = vx[b]!, by = vy[b]!;
      if (ay === py || by === py) {
        // The ray meets a vertex (or runs along a horizontal edge: its nearer end counts).
        if (ay === py && ax < px && ax > bestX) {
          bestX = ax;
          bestVertex = a;
          bestEdge = -1;
        }
        if (by === py && bx < px && bx > bestX) {
          bestX = bx;
          bestVertex = b;
          bestEdge = -1;
        }
      } else if (ay > py !== by > py) {
        const x = ax + ((py - ay) * (bx - ax)) / (by - ay);
        if (x < px && x > bestX) {
          bestX = x;
          bestEdge = k;
          bestVertex = -1;
        }
      }
    }
    if ((bestEdge >= 0 || bestVertex >= 0) && bestX >= grid.minX + c * grid.size) break;
  }
  if (bestVertex >= 0) {
    // The face in the sector round the vertex that holds direction +x: left of the last edge counter-clockwise.
    const last = out[outStart[bestVertex + 1]! - 1]!;
    return walkOf[last]!;
  }
  if (bestEdge >= 0) {
    // The face on the +x side is left of the half-edge that points down (−y).
    const e = live[bestEdge]!;
    const h = vy[ev[e]!]! < vy[eu[e]!]! ? 2 * bestEdge : 2 * bestEdge + 1;
    return walkOf[h]!;
  }
  return -1;
}
