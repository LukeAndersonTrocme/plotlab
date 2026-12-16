/** Small exact-arithmetic and hashing helpers shared by the region finder. */

const EXACT = 2 ** 53;

/**
 * Sign of the cross product (b − a) × (c − a): +1 when a, b, c turn counter-clockwise in the math sense (y up),
 * −1 clockwise, 0 collinear. Exact for integer inputs below 2^52: a fast float path, a float error filter, and a
 * BigInt fallback for the rare near-collinear case with large coordinates.
 */
export function orientSign(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const p = (bx - ax) * (cy - ay);
  const q = (by - ay) * (cx - ax);
  // Products under 2^53 are exact, and the sign of a rounded difference is the sign of the exact one.
  if (Math.abs(p) < EXACT && Math.abs(q) < EXACT) return Math.sign(p - q);
  const d = p - q;
  const err = 4.5e-16 * (Math.abs(p) + Math.abs(q));
  if (d > err) return 1;
  if (d < -err) return -1;
  const e = BigInt(bx - ax) * BigInt(cy - ay) - BigInt(by - ay) * BigInt(cx - ax);
  return e > 0n ? 1 : e < 0n ? -1 : 0;
}

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

/** Open-addressing map from an (x, y) pair of doubles to a dense id, by exact equality (−0 counts as 0). */
export class PointIndex {
  xs: Float64Array;
  ys: Float64Array;
  size = 0;
  private table: Int32Array;
  private mask: number;

  constructor(capacity = 1024) {
    let cap = 16;
    while (cap < capacity * 2) cap *= 2;
    this.table = new Int32Array(cap).fill(-1);
    this.mask = cap - 1;
    this.xs = new Float64Array(Math.max(16, capacity));
    this.ys = new Float64Array(Math.max(16, capacity));
  }

  private static hash(x: number, y: number): number {
    f64[0] = x;
    let h = Math.imul(u32[0]! ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(u32[1]!, 0xc2b2ae35);
    f64[0] = y;
    h = Math.imul(h ^ u32[0]!, 0x27d4eb2f) ^ Math.imul(u32[1]! ^ (h >>> 15), 0x165667b1);
    h ^= h >>> 13;
    h = Math.imul(h, 0x9e3779b1);
    return (h ^ (h >>> 16)) >>> 0;
  }

  /** The id of (x, y), or −1. */
  find(x: number, y: number): number {
    x += 0;
    y += 0;
    let i = PointIndex.hash(x, y) & this.mask;
    for (;;) {
      const id = this.table[i]!;
      if (id < 0) return -1;
      if (this.xs[id] === x && this.ys[id] === y) return id;
      i = (i + 1) & this.mask;
    }
  }

  /** The id of (x, y), adding it when new. */
  id(x: number, y: number): number {
    x += 0;
    y += 0;
    let i = PointIndex.hash(x, y) & this.mask;
    for (;;) {
      const id = this.table[i]!;
      if (id < 0) break;
      if (this.xs[id] === x && this.ys[id] === y) return id;
      i = (i + 1) & this.mask;
    }
    const id = this.size++;
    if (id >= this.xs.length) {
      const xs = new Float64Array(this.xs.length * 2);
      xs.set(this.xs);
      this.xs = xs;
      const ys = new Float64Array(this.ys.length * 2);
      ys.set(this.ys);
      this.ys = ys;
    }
    this.xs[id] = x;
    this.ys[id] = y;
    this.table[i] = id;
    if (this.size * 2 > this.table.length) this.grow();
    return id;
  }

  private grow(): void {
    const cap = this.table.length * 2;
    this.table = new Int32Array(cap).fill(-1);
    this.mask = cap - 1;
    for (let id = 0; id < this.size; id++) {
      let i = PointIndex.hash(this.xs[id]!, this.ys[id]!) & this.mask;
      while (this.table[i]! >= 0) i = (i + 1) & this.mask;
      this.table[i] = id;
    }
  }
}

/** A growable typed-array buffer. */
export class F64Buf {
  a: Float64Array;
  n = 0;
  constructor(capacity = 1024) {
    this.a = new Float64Array(Math.max(16, capacity));
  }
  push(v: number): void {
    if (this.n === this.a.length) {
      const b = new Float64Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
}

export class I32Buf {
  a: Int32Array;
  n = 0;
  constructor(capacity = 1024) {
    this.a = new Int32Array(Math.max(16, capacity));
  }
  push(v: number): void {
    if (this.n === this.a.length) {
      const b = new Int32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
}

/** Disjoint-set forest over 0..n−1. */
export class UnionFind {
  parent: Int32Array;
  constructor(n: number) {
    this.parent = new Int32Array(n);
    for (let i = 0; i < n; i++) this.parent[i] = i;
  }
  find(i: number): number {
    const p = this.parent;
    while (p[i] !== i) {
      p[i] = p[p[i]!]!;
      i = p[i]!;
    }
    return i;
  }
  union(a: number, b: number): void {
    const ra = this.find(a), rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}
