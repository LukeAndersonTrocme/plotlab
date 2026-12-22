/**
 * Operations on regions from findRegions: label merge, small-piece merge, hole split, and an interior point.
 *
 * Neighbours are regions that share an edge with the same two end points, as findRegions produces them (and as the
 * merges here keep them: dissolving an edge never moves the points left on the outline).
 */
import type { Position } from "../types.ts";
import { pointInPolygon } from "../cellmap/geometry.ts";
import { findRegions, type Region } from "./regions.ts";
import { PointIndex, UnionFind } from "./util.ts";

function signedArea(ring: Position[]): number {
  if (ring.length < 3) return 0;
  const [x0, y0] = ring[0]!;
  let s = 0;
  for (let i = 1, n = ring.length; i < n - 1; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[i + 1]!;
    s += (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  }
  return s / 2;
}

/** Net area of a region, mm². */
export function regionArea(r: Region): number {
  let a = Math.abs(signedArea(r.outer));
  for (const h of r.holes) a -= Math.abs(signedArea(h));
  return a;
}

/** The region with its outer ring counter-clockwise and its holes clockwise (signed-area sense). */
function oriented(r: Region): Region {
  const flip = (ring: Position[], positive: boolean) => ((signedArea(ring) > 0) === positive ? ring : [...ring].reverse());
  const outer = flip(r.outer, true);
  const holes = r.holes.map((h) => flip(h, false));
  return outer === r.outer && holes.every((h, i) => h === r.holes[i]) ? r : { outer, holes };
}

/**
 * A point strictly inside the region: on the horizontal line midway between the vertex heights nearest the middle of
 * the outer ring's height, the midpoint of the widest stretch inside (the scan-line rule GEOS uses).
 */
export function interiorPoint(r: Region): Position {
  let lo = Infinity, hi = -Infinity;
  for (const [, y] of r.outer) {
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  const mid = (lo + hi) / 2;
  let below = lo, above = hi;
  const rings = [r.outer, ...r.holes];
  for (const ring of rings) {
    for (const [, y] of ring) {
      if (y <= mid) {
        if (y > below) below = y;
      } else if (y < above) above = y;
    }
  }
  const y = (below + above) / 2;
  const xs: number[] = [];
  for (const ring of rings) {
    for (let i = 0, n = ring.length; i < n; i++) {
      const [x0, y0] = ring[i]!;
      const [x1, y1] = ring[(i + 1) % n]!;
      if (y0 > y !== y1 > y) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
    }
  }
  xs.sort((a, b) => a - b);
  let best = -1, bx = r.outer[0]![0];
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const w = xs[i + 1]! - xs[i]!;
    if (w > best) {
      best = w;
      bx = (xs[i]! + xs[i + 1]!) / 2;
    }
  }
  return [bx, y];
}

/** Shared-edge bookkeeping for a list of regions. */
class Edges {
  readonly regions: Region[];
  readonly pts = new PointIndex(1024);
  /**
   * The vertex ids of every ring, region by region (outer ring first), in typed arrays rather than one array per ring
   * (#183): ring k is ids[ringStart[k]] to ids[ringStart[k + 1] − 1], and region i's rings are firstRing[i] to
   * firstRing[i + 1] − 1.
   */
  private readonly ids: Int32Array;
  private readonly ringStart: Int32Array;
  private readonly firstRing: Int32Array;
  /** Directed edges grouped by their first vertex: those from vertex v are start[v] to start[v + 1] − 1. */
  private readonly start: Int32Array;
  private readonly to: Int32Array;
  private readonly by: Int32Array;

  constructor(regions: Region[]) {
    this.regions = regions.map(oriented);
    let R = 0, E = 0;
    for (const r of this.regions) {
      R += 1 + r.holes.length;
      E += r.outer.length;
      for (const h of r.holes) E += h.length;
    }
    this.ids = new Int32Array(E);
    this.ringStart = new Int32Array(R + 1);
    this.firstRing = new Int32Array(this.regions.length + 1);
    let k = 0, e = 0;
    this.regions.forEach((r, i) => {
      this.firstRing[i] = k;
      for (const ring of [r.outer, ...r.holes]) {
        this.ringStart[k++] = e;
        for (const [x, y] of ring) this.ids[e++] = this.pts.id(x, y);
      }
    });
    this.firstRing[this.regions.length] = k;
    this.ringStart[k] = e;
    const V = this.pts.size;
    this.start = new Int32Array(V + 1);
    for (let j = 0; j < E; j++) this.start[this.ids[j]! + 1]!++;
    for (let v = 0; v < V; v++) this.start[v + 1]! += this.start[v]!;
    const fill = this.start.slice(0, V);
    this.to = new Int32Array(E);
    this.by = new Int32Array(E);
    for (let i = 0; i < this.regions.length; i++) {
      this.forEdges(i, (a, b) => {
        const at = fill[a]!++;
        this.to[at] = b;
        this.by[at] = i;
      });
    }
  }

  /** Calls fn(a, b) for each edge a→b of region i's rings, ring by ring, in order. */
  private forEdges(i: number, fn: (a: number, b: number) => void): void {
    const ids = this.ids;
    for (let k = this.firstRing[i]!; k < this.firstRing[i + 1]!; k++) {
      const s = this.ringStart[k]!, n = this.ringStart[k + 1]! - s;
      for (let j = 0; j < n; j++) fn(ids[s + j]!, ids[s + ((j + 1) % n)]!);
    }
  }

  /** The region owning the directed edge a→b (the last one listed, if several do), or −1. */
  owner(a: number, b: number): number {
    let j = -1;
    for (let e = this.start[a]!, end = this.start[a + 1]!; e < end; e++) if (this.to[e] === b) j = this.by[e]!;
    return j;
  }

  /** Calls fn(neighbour, length) for each edge of region i that another region has reversed. */
  forNeighbours(i: number, fn: (j: number, length: number) => void): void {
    const xs = this.pts.xs, ys = this.pts.ys;
    this.forEdges(i, (a, b) => {
      const j = this.owner(b, a);
      if (j >= 0 && j !== i) fn(j, Math.hypot(xs[b]! - xs[a]!, ys[b]! - ys[a]!));
    });
  }

  /** The union of the regions in `members` (all with group id g in `groupOf`), shared edges dissolved. */
  dissolve(members: number[], groupOf: Int32Array, g: number): Region[] {
    const xs = this.pts.xs, ys = this.pts.ys;
    // Boundary edges: those whose reverse is not owned by a member of the same group.
    const from: number[] = [], to: number[] = [];
    const outgoing = new Map<number, number[]>();
    for (const i of members) {
      this.forEdges(i, (a, b) => {
        const j = this.owner(b, a);
        if (j >= 0 && groupOf[j] === g) return;
        const e = from.length;
        from.push(a);
        to.push(b);
        const list = outgoing.get(a);
        if (list) list.push(e);
        else outgoing.set(a, [e]);
      });
    }
    // Walk the boundary, region on the left: at each vertex take the next edge clockwise from the way back.
    const used = new Uint8Array(from.length);
    const rings: Position[][] = [];
    for (let e0 = 0; e0 < from.length; e0++) {
      if (used[e0]) continue;
      const verts: number[] = [];
      let e = e0;
      do {
        used[e] = 1;
        verts.push(from[e]!);
        const b = to[e]!, list = outgoing.get(b)!;
        if (list.length === 1) e = list[0]!;
        else {
          const back = Math.atan2(ys[from[e]!]! - ys[b]!, xs[from[e]!]! - xs[b]!);
          let best = -1, bestTurn = Infinity;
          for (const c of list) {
            let turn = back - Math.atan2(ys[to[c]!]! - ys[b]!, xs[to[c]!]! - xs[b]!);
            while (turn <= 0) turn += 2 * Math.PI;
            while (turn > 2 * Math.PI) turn -= 2 * Math.PI;
            if (turn < bestTurn) {
              bestTurn = turn;
              best = c;
            }
          }
          e = best;
        }
      } while (e !== e0 && !used[e]);
      rings.push(...simpleRings(verts).map((ring) => ring.map((v): Position => [xs[v]!, ys[v]!])));
    }
    return ringsToRegions(rings);
  }
}

/** Cuts a closed vertex walk at repeated vertices into loops without repeats. */
function simpleRings(walk: number[]): number[][] {
  const out: number[][] = [];
  const stack: number[] = [];
  const at = new Map<number, number>();
  for (const v of walk) {
    const p = at.get(v);
    if (p !== undefined) {
      const loop = stack.splice(p + 1);
      for (const u of loop) at.delete(u);
      if (loop.length >= 2) out.push([v, ...loop]);
    } else {
      at.set(v, stack.length);
      stack.push(v);
    }
  }
  if (stack.length >= 3) out.push(stack);
  return out;
}

/** Positive rings become outers; each negative ring goes to the smallest outer round it. */
function ringsToRegions(rings: Position[][]): Region[] {
  const shells = rings.filter((r) => signedArea(r) > 0);
  const holes = rings.filter((r) => signedArea(r) < 0);
  if (shells.length === 1) return [{ outer: shells[0]!, holes }];
  const regions: Region[] = shells.map((outer) => ({ outer, holes: [] }));
  const areas = shells.map(signedArea);
  for (const h of holes) {
    const [a, b] = [h[0]!, h[1]!];
    const p: Position = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let best = -1;
    for (let i = 0; i < shells.length; i++) {
      if ((best < 0 || areas[i]! < areas[best]!) && pointInPolygon(p, shells[i]!)) best = i;
    }
    if (best >= 0) regions[best]!.holes.push(h);
  }
  return regions;
}

/** Groups by union-find root, in order of each group's first member; dissolves groups of more than one. */
function emitGroups(edges: Edges, keep: (i: number) => boolean, uf: UnionFind): Region[] {
  const n = edges.regions.length;
  const groupOf = new Int32Array(n).fill(-1);
  const members: number[][] = [];
  const index = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (!keep(i)) continue;
    const root = uf.find(i);
    let g = index.get(root);
    if (g === undefined) {
      g = members.length;
      index.set(root, g);
      members.push([]);
    }
    members[g]!.push(i);
    groupOf[i] = g;
  }
  const out: Region[] = [];
  members.forEach((m, g) => {
    if (m.length === 1) out.push(edges.regions[m[0]!]!);
    else out.push(...edges.dissolve(m, groupOf, g));
  });
  return out;
}

/**
 * Neighbouring regions with the same label become one region. `inside` is a point strictly inside the region.
 * Label −1 drops the region.
 */
export function mergeByLabel(regions: Region[], label: (r: Region, inside: Position) => number): Region[] {
  const edges = new Edges(regions);
  const labels = edges.regions.map((r) => label(r, interiorPoint(r)));
  const uf = new UnionFind(regions.length);
  for (let i = 0; i < regions.length; i++) {
    if (labels[i] === -1) continue;
    edges.forNeighbours(i, (j) => {
      if (labels[j] === labels[i]) uf.union(i, j);
    });
  }
  return emitGroups(edges, (i) => labels[i] !== -1, uf);
}

/**
 * Each region under `minArea` joins the neighbour it shares the longest edge with, smallest first; a merged piece
 * still under `minArea` goes again. A small region with no neighbour stays as it is.
 */
export function mergeSmall(regions: Region[], minArea: number): Region[] {
  const n = regions.length;
  const edges = new Edges(regions);
  const area = edges.regions.map(regionArea);
  const shared: Map<number, number>[] = Array.from({ length: n }, () => new Map());
  for (let i = 0; i < n; i++) edges.forNeighbours(i, (j, len) => shared[i]!.set(j, (shared[i]!.get(j) ?? 0) + len));
  const uf = new UnionFind(n);
  const alive = new Uint8Array(n).fill(1);
  // Min-heap of [area, region]; stale entries are skipped.
  const heap: [number, number][] = [];
  const push = (a: number, i: number) => {
    heap.push([a, i]);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p]![0] <= heap[k]![0]) break;
      [heap[p], heap[k]] = [heap[k]!, heap[p]!];
      k = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k]!, heap[m]!];
        k = m;
      }
    }
    return top;
  };
  for (let i = 0; i < n; i++) if (area[i]! < minArea) push(area[i]!, i);
  while (heap.length) {
    const [a, i] = pop();
    if (!alive[i] || a !== area[i]) continue;
    let j = -1, best = 0;
    for (const [k, len] of shared[i]!) {
      if (len > best || (len === best && j >= 0 && k < j)) {
        best = len;
        j = k;
      }
    }
    if (j < 0) continue; // nothing to join
    alive[i] = 0;
    uf.union(j, i);
    area[j]! += area[i]!;
    const sj = shared[j]!;
    sj.delete(i);
    for (const [k, len] of shared[i]!) {
      if (k === j) continue;
      sj.set(k, (sj.get(k) ?? 0) + len);
      const sk = shared[k]!;
      sk.delete(i);
      sk.set(j, (sk.get(j) ?? 0) + len);
    }
    shared[i]!.clear();
    if (area[j]! < minArea) push(area[j]!, j);
  }
  return emitGroups(edges, () => true, uf);
}

/** x of a ring's centroid taken as a line (length-weighted), as shapely gives for a polygon's interior ring. */
function lineCentroidX(ring: Position[]): number {
  let sx = 0, sl = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % n]!;
    const l = Math.hypot(x1 - x0, y1 - y0);
    sx += ((x0 + x1) / 2) * l;
    sl += l;
  }
  return sl > 0 ? sx / sl : ring[0]![0];
}

/** Even-odd point-in-region test over many rings, with edges bucketed by row so each query scans few of them. */
class EvenOdd {
  private readonly ax: number[] = [];
  private readonly ay: number[] = [];
  private readonly bx: number[] = [];
  private readonly by: number[] = [];
  private readonly rows: number[][];
  private readonly y0: number;
  private readonly h: number;

  constructor(rings: Position[][]) {
    let lo = Infinity, hi = -Infinity;
    for (const ring of rings) {
      for (let i = 0, n = ring.length; i < n; i++) {
        const a = ring[i]!, b = ring[(i + 1) % n]!;
        this.ax.push(a[0]);
        this.ay.push(a[1]);
        this.bx.push(b[0]);
        this.by.push(b[1]);
        lo = Math.min(lo, a[1]);
        hi = Math.max(hi, a[1]);
      }
    }
    const m = this.ax.length;
    const count = Math.max(1, Math.min(4096, Math.ceil(Math.sqrt(m))));
    this.y0 = lo;
    this.h = Math.max((hi - lo) / count, 1e-12);
    this.rows = Array.from({ length: count }, () => []);
    for (let e = 0; e < m; e++) {
      const r0 = this.row(Math.min(this.ay[e]!, this.by[e]!)), r1 = this.row(Math.max(this.ay[e]!, this.by[e]!));
      for (let r = r0; r <= r1; r++) this.rows[r]!.push(e);
    }
  }

  private row(y: number): number {
    return Math.min(this.rows.length - 1, Math.max(0, Math.floor((y - this.y0) / this.h)));
  }

  inside([px, py]: Position): boolean {
    let inside = false;
    for (const e of this.rows[this.row(py)]!) {
      const xa = this.ax[e]!, ya = this.ay[e]!, xb = this.bx[e]!, yb = this.by[e]!;
      if (ya > py !== yb > py && px < ((xb - xa) * (py - ya)) / (yb - ya) + xa) inside = !inside;
    }
    return inside;
  }
}

/** Index of the hole whose centroid x is the median, so each cut splits the holes about evenly. */
function medianHole(holes: Position[][]): number {
  const xs = holes.map((h, i) => [lineCentroidX(h), i] as const).sort((a, b) => a[0] - b[0]);
  return xs[xs.length >> 1]![1];
}

/**
 * Hole-free rings (counter-clockwise) covering the region: cut it along a vertical line through the first hole's
 * centroid, and repeat on each piece until no piece has a hole. Pieces the cut makes list their holes median-first
 * (by centroid x), which keeps the work near n log n when a region has many holes.
 */
export function splitHoles(r: Region): Position[][] {
  if (!r.holes.length) return [r.outer];
  return cutAt(r, 0);
}

/**
 * `regions.flatMap(splitHoles)`, letting go of each region once its pieces are made (the list is left empty), so a
 * long list is not held twice over (#183).
 */
export function splitAllHoles(regions: Region[]): Position[][] {
  const out: Position[][] = [], list = regions as (Region | undefined)[];
  for (let i = 0; i < list.length; i++) {
    const r = list[i]!;
    list[i] = undefined;
    for (const p of splitHoles(r)) out.push(p);
  }
  list.length = 0;
  return out;
}

function cutAt(r: Region, first: number): Position[][] {
  const x = lineCentroidX(r.holes[first]!);
  let y0 = Infinity, y1 = -Infinity;
  for (const [, y] of r.outer) {
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const region = new EvenOdd([r.outer, ...r.holes]);
  // A finer grid than findRegions' default, so the cut moves the outline by less (the old points stay put).
  const pieces = findRegions(
    [
      { points: r.outer, closed: true },
      ...r.holes.map((h) => ({ points: h, closed: true })),
      { points: [[x, y0 - 1], [x, y1 + 1]], closed: false },
    ],
    { snapMm: 1e-9 },
  ).filter((q) => region.inside(interiorPoint(q)));
  // A cut that changed nothing (a degenerate hole) would loop for ever: keep the outline as it is.
  if (pieces.length === 1 && pieces[0]!.holes.length >= r.holes.length) return [oriented(r).outer];
  return pieces.flatMap((q) => (q.holes.length ? cutAt(q, medianHole(q.holes)) : [q.outer]));
}
