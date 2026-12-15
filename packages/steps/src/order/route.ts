/**
 * One-line route through dots (a TSP tour, spike #125): neighbour lists → Hilbert-curve start
 * → 2-opt + Or-opt with a work queue and a time budget → cut the loop open near the pen's
 * start. Nearest-next with a sequence-windowed 2-opt (the old route) strands dots and leaves
 * long jumps it can never see to fix; neighbour lists look for improvements in space instead.
 * The Hilbert start has no long jumps to begin with, so stopping the polish early is safe.
 */

/** Candidate neighbours per dot. */
const K = 10;

export interface RouteOptions {
  /** Stop polishing after this long, ms. The route is deterministic when it finishes sooner. */
  budgetMs?: number;
  progress?: (fraction: number) => void;
  /** Where the pen starts, mm: the open path begins near it. Default [0, 0]. */
  from?: [number, number];
  /** Told what is left when the budget stops the polish. */
  stopped?: (left: RouteStats) => void;
}

/** What a route looks like: for the note when the polish stops early. */
export interface RouteStats {
  /** Pairs of pen moves that cross. */
  crossings: number;
  lengthMm: number;
  longestMm: number;
}

export interface Route {
  /** Dot indices in drawing order. */
  order: Int32Array;
  /** False when the time budget stopped the polish. */
  done: boolean;
}

/** Counting-sort grid with about `perCell` points per cell. */
function buildGrid(xs: Float64Array, ys: Float64Array, perCell: number) {
  const n = xs.length;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, xs[i]!); maxX = Math.max(maxX, xs[i]!);
    minY = Math.min(minY, ys[i]!); maxY = Math.max(maxY, ys[i]!);
  }
  const w = maxX - minX || 1, h = maxY - minY || 1;
  // About perCell points per cell, but never more than ~4√n cells a side (thin, flat drawings).
  const cell = Math.max(Math.sqrt((w * h * perCell) / n), Math.max(w, h) / (4 * Math.ceil(Math.sqrt(n))), 1e-9);
  const gw = Math.ceil(w / cell) + 1, gh = Math.ceil(h / cell) + 1;
  const cx = (x: number) => Math.min(gw - 1, Math.floor((x - minX) / cell));
  const cy = (y: number) => Math.min(gh - 1, Math.floor((y - minY) / cell));
  const start = new Int32Array(gw * gh + 1), items = new Int32Array(n);
  for (let i = 0; i < n; i++) start[cy(ys[i]!) * gw + cx(xs[i]!) + 1]!++;
  for (let c = 0; c < gw * gh; c++) start[c + 1]! += start[c]!;
  const fill = start.slice(0, gw * gh);
  for (let i = 0; i < n; i++) items[fill[cy(ys[i]!) * gw + cx(xs[i]!)]!++] = i;
  return { minX, minY, w, h, cell, gw, gh, cx, cy, start, items };
}

/** The K nearest neighbours of every dot, nearest first (n·K entries, -1 where fewer). */
function neighbours(xs: Float64Array, ys: Float64Array): Int32Array {
  const n = xs.length, g = buildGrid(xs, ys, 2);
  const out = new Int32Array(n * K).fill(-1);
  const bd = new Float64Array(K), bi = new Int32Array(K);
  for (let p = 0; p < n; p++) {
    const px = xs[p]!, py = ys[p]!, qx = g.cx(px), qy = g.cy(py);
    let cnt = 0;
    const maxR = Math.max(qx, g.gw - 1 - qx, qy, g.gh - 1 - qy);
    for (let r = 0; r <= maxR; r++) {
      if (cnt === K && r > 1 && bd[K - 1]! <= ((r - 1) * g.cell) ** 2) break;
      for (let yy = qy - r; yy <= qy + r; yy++) {
        if (yy < 0 || yy >= g.gh) continue;
        const edge = yy === qy - r || yy === qy + r;
        for (let xx = qx - r; xx <= qx + r; xx += edge ? 1 : 2 * r || 1) {
          if (xx < 0 || xx >= g.gw) continue;
          const c = yy * g.gw + xx;
          for (let m = g.start[c]!; m < g.start[c + 1]!; m++) {
            const q = g.items[m]!;
            if (q === p) continue;
            const d = (xs[q]! - px) ** 2 + (ys[q]! - py) ** 2;
            if (cnt === K && d >= bd[K - 1]!) continue;
            // Insertion into the sorted top K.
            let j = cnt < K ? cnt++ : K - 1;
            while (j > 0 && bd[j - 1]! > d) { bd[j] = bd[j - 1]!; bi[j] = bi[j - 1]!; j--; }
            bd[j] = d; bi[j] = q;
          }
        }
      }
    }
    for (let j = 0; j < cnt; j++) out[p * K + j] = bi[j]!;
  }
  return out;
}

/** Hilbert-curve index of (x, y) on a 2^16 grid. */
function hilbertIndex(x: number, y: number): number {
  let d = 0;
  for (let s = 1 << 15; s > 0; s >>= 1) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) { x = s - 1 - x; y = s - 1 - y; }
      const t = x; x = y; y = t;
    }
  }
  return d;
}

/** The dots in the order a Hilbert curve over their bounding square visits them. */
function hilbertOrder(xs: Float64Array, ys: Float64Array): Int32Array {
  const n = xs.length, N = 1 << 16;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, xs[i]!); maxX = Math.max(maxX, xs[i]!);
    minY = Math.min(minY, ys[i]!); maxY = Math.max(maxY, ys[i]!);
  }
  const size = Math.max(maxX - minX, maxY - minY) || 1;
  const key = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = Math.min(N - 1, Math.floor(((xs[i]! - minX) / size) * N));
    const y = Math.min(N - 1, Math.floor(((ys[i]! - minY) / size) * N));
    key[i] = hilbertIndex(x, y);
  }
  const idx = new Int32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  return idx.sort((a, b) => key[a]! - key[b]! || a - b);
}

/**
 * 2-opt + Or-opt on a closed tour, in place. Candidates come from the neighbour lists, and a
 * work queue holds the dots whose edges changed ("don't-look bits"). Each reversal or
 * segment move walks the shorter side of the loop. Returns false if the budget ran out.
 */
function polish(xs: Float64Array, ys: Float64Array, tour: Int32Array, nbr: Int32Array, budgetMs: number, progress?: (f: number) => void, fixed?: (a: number, b: number) => boolean): boolean {
  const n = tour.length;
  if (n < 5) return true;
  const pos = new Int32Array(n);
  for (let i = 0; i < n; i++) pos[tour[i]!] = i;
  const d = (a: number, b: number) => Math.hypot(xs[a]! - xs[b]!, ys[a]! - ys[b]!);
  const next = (a: number) => tour[pos[a]! + 1 === n ? 0 : pos[a]! + 1]!;
  const prev = (a: number) => tour[pos[a]! === 0 ? n - 1 : pos[a]! - 1]!;

  /** Reverse tour positions i..j (cyclic), or the complement if that is shorter. */
  const reverse = (i: number, j: number) => {
    let len = j - i;
    if (len < 0) len += n;
    len += 1;
    if (len * 2 > n) { const ni = j + 1 === n ? 0 : j + 1, nj = i === 0 ? n - 1 : i - 1; i = ni; j = nj; len = n - len; }
    for (let s = 0, h = len >> 1; s < h; s++) {
      const a = tour[i]!, b = tour[j]!;
      tour[i] = b; pos[b] = i; tour[j] = a; pos[a] = j;
      i = i + 1 === n ? 0 : i + 1;
      j = j === 0 ? n - 1 : j - 1;
    }
  };

  const queue = new Int32Array(n + 1), inQ = new Uint8Array(n);
  let qh = 0, qt = 0, qlen = 0;
  const push = (a: number) => { if (!inQ[a]) { inQ[a] = 1; queue[qt] = a; qt = qt === n ? 0 : qt + 1; qlen++; } };
  const pop = () => { const a = queue[qh]!; qh = qh === n ? 0 : qh + 1; qlen--; inQ[a] = 0; return a; };
  for (let i = 0; i < n; i++) push(tour[i]!);

  const try2 = (a: number): boolean => {
    for (let dir = 0; dir < 2; dir++) {
      const b = dir === 0 ? next(a) : prev(a), dab = d(a, b);
      if (fixed?.(a, b)) continue;
      for (let k = 0; k < K; k++) {
        const c = nbr[a * K + k]!;
        if (c < 0) break;
        const dac = d(a, c);
        if (dac >= dab) break;
        const e = dir === 0 ? next(c) : prev(c);
        if (c === b || e === a || fixed?.(c, e)) continue;
        if (dac + d(b, e) - dab - d(c, e) < -1e-9) {
          if (dir === 0) reverse(pos[b]!, pos[c]!); else reverse(pos[a]!, pos[e]!);
          push(a); push(b); push(c); push(e);
          return true;
        }
      }
    }
    return false;
  };

  const seg = [0, 0, 0];
  /** Move the L dots starting at s1 to sit between u and next(u), reversed if `rev`. */
  const orMove = (s1: number, L: number, u: number, rev: boolean) => {
    let x = s1;
    for (let l = 0; l < L; l++) { seg[l] = x; x = next(x); }
    if (rev) { const t = seg[0]!; seg[0] = seg[L - 1]!; seg[L - 1] = t; }
    const i = pos[s1]!, iEnd = (i + L - 1) % n, w = next(u);
    const f = (pos[u]! - iEnd + n) % n, b = (i - pos[w]! + n) % n;
    if (f <= b) {
      let dst = i, src = (iEnd + 1) % n;
      for (let k = 0; k < f; k++) { const v = tour[src]!; tour[dst] = v; pos[v] = dst; dst = (dst + 1) % n; src = (src + 1) % n; }
      for (let k = 0; k < L; k++) { tour[dst] = seg[k]!; pos[seg[k]!] = dst; dst = (dst + 1) % n; }
    } else {
      let src = (i - 1 + n) % n, dst = iEnd;
      for (let k = 0; k < b; k++) { const v = tour[src]!; tour[dst] = v; pos[v] = dst; dst = (dst - 1 + n) % n; src = (src - 1 + n) % n; }
      for (let k = L - 1; k >= 0; k--) { tour[dst] = seg[k]!; pos[seg[k]!] = dst; dst = (dst - 1 + n) % n; }
    }
  };
  const inSeg = (v: number, s1: number, L: number) => (pos[v]! - pos[s1]! + n) % n < L;

  const tryOr = (a: number): boolean => {
    for (let L = 1; L <= 3; L++) {
      for (let back = 0; back < 2; back++) {
        // A run of L dots that starts (back = 0) or ends (back = 1) at a.
        let s1 = a;
        if (back) for (let l = 1; l < L; l++) s1 = prev(s1);
        let sL = s1;
        for (let l = 1; l < L; l++) sL = next(sL);
        const p = prev(s1), nx = next(sL);
        if (p === sL || nx === s1 || p === nx) continue;
        // Only a run of whole strokes moves: it is cut out at pen-up moves.
        if (fixed && (fixed(p, s1) || fixed(sL, nx))) continue;
        const gain = d(p, s1) + d(sL, nx) - d(p, nx);
        if (gain <= 1e-9) continue;
        for (let end = 0; end < 2; end++) {
          const e1 = end === 0 ? s1 : sL;
          for (let k = 0; k < K; k++) {
            const c = nbr[e1 * K + k]!;
            if (c < 0 || d(e1, c) >= gain) break;
            if (inSeg(c, s1, L)) continue;
            for (let side = 0; side < 2; side++) {
              const u = side === 0 ? c : prev(c), w = next(u);
              if (inSeg(u, s1, L) || inSeg(w, s1, L) || fixed?.(u, w)) continue;
              const duw = d(u, w);
              const addF = d(u, s1) + d(sL, w) - duw, addR = d(u, sL) + d(s1, w) - duw;
              const rev = addR < addF, add = rev ? addR : addF;
              if (add - gain < -1e-9) {
                orMove(s1, L, u, rev);
                push(p); push(nx); push(s1); push(sL); push(u); push(w);
                return true;
              }
            }
          }
        }
      }
    }
    return false;
  };

  const t0 = performance.now();
  let it = 0, shown = 0;
  while (qlen > 0) {
    if ((it++ & 1023) === 0) {
      if (performance.now() - t0 >= budgetMs) return false;
      // The queue only roughly shrinks, so report the best so far.
      const f = 1 - qlen / n;
      if (f > shown) { shown = f; progress?.(f); }
    }
    const a = pop();
    if (!try2(a)) tryOr(a);
  }
  return true;
}

/** Open the closed tour where the pen's trip from `from` plus the line is shortest. */
function openNear(xs: Float64Array, ys: Float64Array, tour: Int32Array, [fx, fy]: [number, number]): Int32Array {
  const n = tour.length;
  // Dropping edge k (tour[k] → tour[k+1]) starts at tour[k+1] going forward, or at tour[k]
  // going backward; either way the cost is the trip to the start minus the dropped edge.
  let best = Infinity, bk = 0, backward = false;
  for (let k = 0; k < n; k++) {
    const a = tour[k]!, b = tour[(k + 1) % n]!;
    const edge = n > 1 ? Math.hypot(xs[a]! - xs[b]!, ys[a]! - ys[b]!) : 0;
    const fwd = Math.hypot(xs[b]! - fx, ys[b]! - fy) - edge, bwd = Math.hypot(xs[a]! - fx, ys[a]! - fy) - edge;
    if (fwd < best - 1e-9) { best = fwd; bk = k; backward = false; }
    if (bwd < best - 1e-9) { best = bwd; bk = k; backward = true; }
  }
  const out = new Int32Array(n);
  for (let j = 0; j < n; j++) out[j] = backward ? tour[(bk - j + n) % n]! : tour[(bk + 1 + j) % n]!;
  return out;
}

/** A short, crossing-free open path through every dot. */
export function routeDots(xs: Float64Array, ys: Float64Array, opts: RouteOptions = {}): Route {
  const n = xs.length;
  if (n === 0) return { order: new Int32Array(0), done: true };
  const tour = hilbertOrder(xs, ys);
  const done = polish(xs, ys, tour, neighbours(xs, ys), opts.budgetMs ?? Infinity, opts.progress);
  opts.progress?.(1);
  const order = openNear(xs, ys, tour, opts.from ?? [0, 0]);
  if (!done) opts.stopped?.(routeStats(xs, ys, order));
  return { order, done };
}

/** Length, longest move and crossings of an open path (crossings found with a uniform grid). */
export function routeStats(xs: Float64Array, ys: Float64Array, order: Int32Array): RouteStats {
  const n = order.length - 1;
  let lengthMm = 0, longestMm = 0;
  for (let s = 0; s < n; s++) {
    const d = Math.hypot(xs[order[s + 1]!]! - xs[order[s]!]!, ys[order[s + 1]!]! - ys[order[s]!]!);
    lengthMm += d;
    longestMm = Math.max(longestMm, d);
  }
  if (n < 3) return { crossings: 0, lengthMm, longestMm };
  // Cells about two mean moves wide; each move is listed in every cell its box touches.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    minX = Math.min(minX, xs[i]!); maxX = Math.max(maxX, xs[i]!);
    minY = Math.min(minY, ys[i]!); maxY = Math.max(maxY, ys[i]!);
  }
  const cell = Math.max(2 * (lengthMm / n), 1e-6);
  const gw = Math.min(4096, Math.ceil((maxX - minX) / cell) + 1), gh = Math.min(4096, Math.ceil((maxY - minY) / cell) + 1);
  const cw = (maxX - minX) / gw || 1, ch = (maxY - minY) / gh || 1;
  const cells = new Map<number, number[]>();
  const X = (s: number) => xs[order[s]!]!, Y = (s: number) => ys[order[s]!]!;
  for (let s = 0; s < n; s++) {
    const x0 = Math.min(gw - 1, Math.floor((Math.min(X(s), X(s + 1)) - minX) / cw)), x1 = Math.min(gw - 1, Math.floor((Math.max(X(s), X(s + 1)) - minX) / cw));
    const y0 = Math.min(gh - 1, Math.floor((Math.min(Y(s), Y(s + 1)) - minY) / ch)), y1 = Math.min(gh - 1, Math.floor((Math.max(Y(s), Y(s + 1)) - minY) / ch));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * gw + x, list = cells.get(k);
      if (list) list.push(s); else cells.set(k, [s]);
    }
  }
  const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
  const seen = new Set<number>();
  for (const list of cells.values()) {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const s = Math.min(list[i]!, list[j]!), t = Math.max(list[i]!, list[j]!);
      if (t - s < 2) continue;
      const [ax, ay, bx, by, cx, cy, dx, dy] = [X(s), Y(s), X(s + 1), Y(s + 1), X(t), Y(t), X(t + 1), Y(t + 1)];
      if (orient(ax, ay, bx, by, cx, cy) * orient(ax, ay, bx, by, dx, dy) < 0 && orient(cx, cy, dx, dy, ax, ay) * orient(cx, cy, dx, dy, bx, by) < 0) seen.add(s * (n + 1) + t);
    }
  }
  return { crossings: seen.size, lengthMm, longestMm };
}

/**
 * Stroke order for strokes that may be drawn either way (#152). Each stroke is two nodes, its
 * start (2i) and its end (2i + 1), joined by a fixed pen-down edge; a last node is the pen's
 * home. The same 2-opt + Or-opt as `routeDots` then shortens the pen-up moves only: a move
 * removes two pen-up edges, never a stroke, and reversing a run of the loop flips each stroke
 * in it. Starts from `order`/`flip` (nearest first) and returns them improved, starting from
 * home. The loop includes the trip home, which the plot time counts too.
 */
export function routeStrokes(
  sx: Float64Array, sy: Float64Array, ex: Float64Array, ey: Float64Array,
  order: Int32Array, flip: Uint8Array, from: [number, number] = [0, 0],
): { order: Int32Array; flip: Uint8Array } {
  const n = order.length, home = 2 * n;
  const xs = new Float64Array(2 * n + 1), ys = new Float64Array(2 * n + 1);
  for (let i = 0; i < n; i++) { xs[2 * i] = sx[i]!; ys[2 * i] = sy[i]!; xs[2 * i + 1] = ex[i]!; ys[2 * i + 1] = ey[i]!; }
  xs[home] = from[0]; ys[home] = from[1];
  const tour = new Int32Array(2 * n + 1);
  tour[0] = home;
  for (let k = 0; k < n; k++) {
    const s = order[k]!;
    tour[1 + 2 * k] = flip[k] ? 2 * s + 1 : 2 * s;
    tour[2 + 2 * k] = flip[k] ? 2 * s : 2 * s + 1;
  }
  const fixed = (a: number, b: number) => a !== home && b !== home && a >> 1 === b >> 1;
  polish(xs, ys, tour, neighbours(xs, ys), Infinity, undefined, fixed);
  // Read the strokes off from home, in the direction the first one runs.
  const at = tour.indexOf(home), m = tour.length;
  const fwd = fixed(tour[(at + 1) % m]!, tour[(at + 2) % m]!);
  const outOrder = new Int32Array(n), outFlip = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const node = tour[fwd ? (at + 1 + 2 * k) % m : (at - 1 - 2 * k + 2 * m) % m]!;
    outOrder[k] = node >> 1;
    outFlip[k] = node & 1;
  }
  return { order: outOrder, flip: outFlip };
}
