/**
 * Aperiodic tilings: Penrose rhombs, Penrose kites and darts, Ammann–Beenker squares and rhombs, and the hat. Each
 * builder returns tiles in unit space around the origin and the mean area of one whole tile. Points are complex
 * numbers held as [re, im] pairs.
 */
import type { Position } from "../../types.ts";
import type { UnitBuild } from "./fit.ts";

type C = readonly [number, number];

const PHI = (1 + Math.sqrt(5)) / 2;
const add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
const sub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const scale = (a: C, k: number): C => [a[0] * k, a[1] * k];
const over = (a: C, k: number): C => [a[0] / k, a[1] / k];
const conj = (a: C): C => [a[0], -a[1]];
const abs = (a: C): number => Math.hypot(a[0], a[1]);
const rect = (r: number, t: number): C => [r * Math.cos(t), r * Math.sin(t)];
/** a / b, worked as Python's complex division does it, so the points come out the same. */
function div(a: C, b: C): C {
  if (Math.abs(b[0]) >= Math.abs(b[1])) {
    const r = b[1] / b[0], d = b[0] + b[1] * r;
    return [(a[0] + a[1] * r) / d, (a[1] - a[0] * r) / d];
  }
  const r = b[0] / b[1], d = b[0] * r + b[1];
  return [(a[0] * r + a[1]) / d, (a[1] * r - a[0]) / d];
}
const xy = (zs: C[]): Position[] => zs.map((z): Position => [z[0], z[1]]);
const ringArea = (p: readonly C[]): number => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
};
/** The point rounded to 7 places, as a map key (minus zero counts as zero). */
const key7 = (z: C): string => `${Math.round(z[0] * 1e7) / 1e7 + 0},${Math.round(z[1] * 1e7) / 1e7 + 0}`;

// ---------------- Penrose rhombs ----------------

/** A Robinson half rhomb: colour 0 or 1, apex a, and the side b–c it shares with its mirror half. */
type Robinson = { col: 0 | 1; a: C; b: C; c: C };

/**
 * Halve-and-split the sun of ten half rhombs (radius r, turned by `turn`) `steps` times. Triangles that no longer come
 * within `keep` of the origin, or (given `box`) whose bounding box misses the rectangle [−box[0], box[0]] ×
 * [−box[1], box[1]], are dropped as they go: what they would split into lies wholly inside them.
 */
function robinson(steps: number, r: number, turn: number, keep: number, box?: readonly [number, number]): Robinson[] {
  let tris: Robinson[] = [];
  for (let i = 0; i < 10; i++) {
    let b = rect(r, ((2 * i - 1) * Math.PI) / 10 + turn), c = rect(r, ((2 * i + 1) * Math.PI) / 10 + turn);
    if (i % 2 === 0) [b, c] = [c, b];
    tris.push({ col: 0, a: [0, 0], b, c });
  }
  for (let step = 0; step < steps; step++) {
    const next: Robinson[] = [];
    for (const { col, a, b, c } of tris) {
      if (col === 0) {
        const p = add(a, over(sub(b, a), PHI));
        next.push({ col: 0, a: c, b: p, c: b }, { col: 1, a: p, b: c, c: a });
      } else {
        const q = add(b, over(sub(a, b), PHI)), s = add(b, over(sub(c, b), PHI));
        next.push({ col: 1, a: s, b: c, c: a }, { col: 1, a: q, b: s, c: b }, { col: 0, a: s, b: q, c: a });
      }
    }
    // No point of a triangle is nearer the origin than its nearest corner less its longest side.
    const near = ({ a, b, c }: Robinson) => Math.min(abs(a), abs(b), abs(c)) - Math.max(abs(sub(a, b)), abs(sub(b, c)), abs(sub(c, a)));
    const meets = ({ a, b, c }: Robinson) =>
      !box || (Math.min(a[0], b[0], c[0]) <= box[0] && Math.max(a[0], b[0], c[0]) >= -box[0] && Math.min(a[1], b[1], c[1]) <= box[1] && Math.max(a[1], b[1], c[1]) >= -box[1]);
    tris = keep === Infinity ? next : next.filter((t) => near(t) < keep && meets(t));
  }
  return tris;
}

/** Whole rhombs (a, b, a', c) from the halves that share a side b–c; halves without their mirror are dropped. */
function rhombs(tris: Robinson[]): C[][] {
  const key = (z: C) => `${Math.round(z[0] * 1e9) / 1e9 + 0},${Math.round(z[1] * 1e9) / 1e9 + 0}`;
  const sides = new Map<string, Robinson[]>();
  for (const t of tris) {
    const k = [key(t.b), key(t.c)].sort().join(" ");
    const v = sides.get(k);
    if (v) v.push(t);
    else sides.set(k, [t]);
  }
  const out: C[][] = [];
  for (const v of sides.values()) if (v.length === 2) out.push([v[0]!.a, v[0]!.b, v[1]!.a, v[0]!.c]);
  return out;
}

const PENROSE_STEPS = 9, PENROSE_SIDE = 100;
/** A coordinate as the 100 × 100 patch stores it: moved to the patch's corner, rounded to 9 places, moved back. */
const onPatch = (x: number): number => Math.round((x + PENROSE_SIDE / 2) * 1e9) / 1e9 - PENROSE_SIDE / 2;

let penroseScale: { s: number; unit: number } | undefined;
/**
 * The scale of the 9-step sun that makes the mean rhomb (over every rhomb in it) of area 1, and the mean area at that
 * scale of the rhombs lying strictly inside the 100 × 100 square round the centre: worked out once, on first use.
 */
function penroseUnit(): { s: number; unit: number } {
  if (penroseScale) return penroseScale;
  const all = rhombs(robinson(PENROSE_STEPS, 1, 0, Infinity));
  const s = 1 / Math.sqrt(all.reduce((t, p) => t + ringArea(p), 0) / all.length);
  const h = PENROSE_SIDE / 2;
  const inside = all.map((p) => p.map((z): C => [onPatch(z[0] * s), onPatch(z[1] * s)])).filter((p) => p.every(([x, y]) => -h < x && x < h && -h < y && y < h));
  penroseScale = { s, unit: inside.reduce((t, p) => t + ringArea(p), 0) / inside.length };
  return penroseScale;
}

/**
 * Penrose rhombs from a sun of ten half rhombs split 9 times, at the scale where the mean rhomb has area 1. A frame
 * that reaches past that sun gets a sun φ² times wider split twice more (and turned by 36°, so the middle is the
 * same patch), as often as needed: the tiles keep their size. With `half`, only the halves near that rectangle are
 * split on (#183): a rhomb that meets it is kept whole, as it is in the full sun.
 */
export function penroseRhombs(reach: number, _seed?: number, half?: readonly [number, number]): UnitBuild {
  const { s, unit } = penroseUnit();
  // Rhombs are lost only along the sun's edge, less than 3 rhomb sides deep (a side is 1/φ⁹ before scaling).
  const covered = (m: number) => s * (PHI ** (2 * m) * Math.cos(Math.PI / 10) - 3 / PHI ** PENROSE_STEPS);
  let m = 0;
  while (covered(m) < reach) m++;
  // Both margins are 4 rhomb sides: a rhomb is less than 2 sides across, so one with a half dropped misses the frame.
  const margin = 4 / PHI ** PENROSE_STEPS, box = half && ([half[0] / s + margin, half[1] / s + margin] as const);
  const tris = robinson(PENROSE_STEPS + 2 * m, PHI ** (2 * m), (m * Math.PI) / 5, reach / s + margin, box);
  return { tiles: rhombs(tris).map((p) => p.map((z): Position => [onPatch(z[0] * s), onPatch(z[1] * s)])), unitArea: unit };
}

// ---------------- Penrose kites and darts ----------------

type Half = { kind: "kite" | "dart"; a: C; b: C; c: C };

/** Whole tiles (a, b, c, b') from mirror halves (a, b, c) sharing their side a–c; halves without their mirror are dropped. */
function pairUp(halves: Half[]): Position[][] {
  const sides = new Map<string, Half[]>();
  for (const h of halves) {
    const k = `${h.kind} ${key7(h.a)} ${key7(h.c)}`;
    const v = sides.get(k);
    if (v) v.push(h);
    else sides.set(k, [h]);
  }
  const out: Position[][] = [];
  for (const v of sides.values()) if (v.length === 2) out.push(xy([v[0]!.a, v[0]!.b, v[0]!.c, v[1]!.b]));
  return out;
}

/** Penrose's kites and darts, by repeated splitting of half tiles (tip, wing, tail) from a sun of five kites. */
export function penroseKites(reach: number, _seed?: number, half?: readonly [number, number]): UnitBuild {
  let size = 1, steps = 0;
  while (size * 0.8 < reach + 3) { // the sun covers a disc of radius at least 0.8 × its long side
    size *= PHI;
    steps++;
  }
  let halves: Half[] = [];
  for (let i = 0; i < 5; i++) {
    const axis = rect(size, (2 * Math.PI * i) / 5 + Math.PI / 10);
    for (const s of [-1, 1]) halves.push({ kind: "kite", a: [0, 0], b: mul(axis, rect(1, (s * Math.PI) / 5)), c: axis });
  }
  for (let step = 0; step < steps; step++) {
    const next: Half[] = [];
    for (const { kind, a, b, c } of halves) {
      if (kind === "kite") {
        const p = add(b, over(sub(a, b), PHI)), q = add(c, over(sub(a, c), PHI ** 2));
        next.push({ kind: "kite", a: b, b: c, c: q }, { kind: "kite", a: b, b: p, c: q }, { kind: "dart", a, b: q, c: p });
      } else {
        const p = add(a, over(sub(b, a), PHI));
        next.push({ kind: "kite", a, b: p, c }, { kind: "dart", a: b, b: c, c: p });
      }
    }
    const m = reach + 3 + 2 * size, bx = half ? half[0] + 3 + 2 * size : m, by = half ? half[1] + 3 + 2 * size : m;
    const near = (z: C) => abs(z) < m && Math.abs(z[0]) < bx && Math.abs(z[1]) < by;
    halves = next.filter((h) => near(h.a) || near(h.b) || near(h.c));
    size /= PHI;
  }
  // Whole tiles at long side 1: a kite is sin 36°, a dart sin 36° / φ; there are φ kites to each dart.
  const kite = Math.sin(Math.PI / 5), dart = kite / PHI;
  return { tiles: pairUp(halves), unitArea: (PHI * kite + dart) / (PHI + 1) };
}

// ---------------- Ammann–Beenker ----------------

/** Squares and 45° rhombs: the dual of four families of parallel lines (de Bruijn's method). */
export function ammannBeenker(reach: number, _seed?: number, half?: readonly [number, number]): UnitBuild {
  const e = [0, 1, 2, 3].map((k) => rect(1, (Math.PI * k) / 4));
  const g = [0.137, 0.291, 0.419, 0.353]; // line offsets; any generic values give an Ammann–Beenker tiling
  const n = Math.ceil(reach / 2) + 4; // the tiling spreads line positions by a factor of 2
  const tiles: Position[][] = [];
  for (let r = 0; r < 4; r++) {
    for (let s = r + 1; s < 4; s++) {
      const er = e[r]!, es = e[s]!, det = mul(conj(er), es)[1];
      for (let i = -n; i <= n; i++) {
        for (let j = -n; j <= n; j++) {
          const a = i - g[r]!, b = j - g[s]!; // the point on line i of family r and line j of family s
          const z: C = [(a * es[1] - b * er[1]) / det, (b * er[0] - a * es[0]) / det];
          if (abs(z) > n) continue;
          const k = [0, 1, 2, 3].map((t) => Math.ceil(mul(z, conj(e[t]!))[0] + g[t]!));
          k[r] = i;
          k[s] = j;
          let v: C = [0, 0];
          for (let t = 0; t < 4; t++) v = add(v, scale(e[t]!, k[t]!));
          if (abs(v) < reach + 4 && (!half || (Math.abs(v[0]) < half[0] + 4 && Math.abs(v[1]) < half[1] + 4))) tiles.push(xy([v, add(v, er), add(add(v, er), es), add(v, es)]));
        }
      }
    }
  }
  // Squares and rhombs cover equal areas: 1 square (area 1) to every √2 rhombs (area 1/√2).
  return { tiles, unitArea: 2 / (1 + Math.SQRT2) };
}

// ---------------- The hat ----------------

/*!
The hat (Smith, Myers, Kaplan and Goodman-Strauss 2023), grown by their metatile substitution. Ported from Craig
Kaplan's hatviz, https://github.com/isohedral/hatviz (BSD 3-Clause, (c) 2023 Craig S. Kaplan), whose licence follows.

BSD 3-Clause License

Copyright (c) 2023, Craig S. Kaplan

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the
following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following
   disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the
   following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote
   products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES,
INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY,
WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/

/** A placement z ↦ u·z + v, or u·z̄ + v when `m` (mirrored) is set. */
type Place = readonly [u: C, v: C, m: boolean];
/** A metatile: its outline, and its children, each placed, either a smaller metatile or (null) a hat. */
type MetaName = "H" | "T" | "P" | "F";
type Meta = { shape: C[]; kids: [Place, Meta | null][] };

const H = Math.sqrt(3) / 2;
const HAT: C[] = ([[0, 0], [-1, -1], [0, -2], [2, -2], [2, -1], [4, -2], [5, -1], [4, 0], [3, 0], [2, 2], [0, 3], [0, 2], [-1, 2]] as const)
  .map(([x, y]): C => [x + 0.5 * y, H * y]);
/** How the 29 children of the next level are fitted to those already placed: (n, i, kind, j) or (n, i, n2, i2, kind, j). */
const HAT_RULES: (readonly [number, number, MetaName, number] | readonly [number, number, number, number, MetaName, number])[] = [
  [0, 0, "P", 2], [1, 0, "H", 2], [2, 0, "P", 2], [3, 0, "H", 2], [4, 4, "P", 2], [0, 4, "F", 3], [2, 4, "F", 3],
  [4, 1, 3, 2, "F", 0], [8, 3, "H", 0], [9, 2, "P", 0], [10, 2, "H", 0], [11, 4, "P", 2], [12, 0, "H", 2],
  [13, 0, "F", 3], [14, 2, "F", 1], [15, 3, "H", 4], [8, 2, "F", 1], [17, 3, "H", 0], [18, 2, "P", 0],
  [19, 2, "H", 2], [20, 4, "F", 3], [20, 0, "P", 2], [22, 0, "H", 2], [23, 4, "F", 3], [23, 0, "F", 3],
  [16, 0, "P", 2], [9, 4, 0, 2, "T", 2], [4, 0, "F", 3],
];

const put = ([u, v, m]: Place, z: C): C => add(mul(u, m ? conj(z) : z), v);
/** The placement z ↦ s(t(z)). */
const then = (s: Place, [u, v, m]: Place): Place => [mul(s[0], s[2] ? conj(u) : u), put(s, v), s[2] !== m];
/** The placement taking p1 to p2 and q1 to q2. */
const match = (p1: C, q1: C, p2: C, q2: C): Place => {
  const u = div(sub(q2, p2), sub(q1, p1));
  return [u, sub(p2, mul(u, p1)), false];
};

function hatLevel0(): Record<MetaName, Meta> {
  const h: C[] = [[0, 0], [4, 0], [4.5, H], [2.5, 5 * H], [1.5, 5 * H], [-0.5, H]];
  const pair: Place[] = [[[0.5, 0], [1.5, H], false], [scale(rect(1, -Math.PI / 3), 0.5), [0, 2 * H], false]];
  return {
    H: {
      shape: h,
      kids: [
        [match(HAT[5]!, HAT[7]!, h[5]!, h[0]!), null], [match(HAT[9]!, HAT[11]!, h[1]!, h[2]!), null],
        [match(HAT[5]!, HAT[7]!, h[3]!, h[4]!), null],
        [then([rect(1, (2 * Math.PI) / 3), [2.5, H], false], [[0.5, 0], [0, 0], true]), null],
      ],
    },
    T: { shape: [[0, 0], [3, 0], [1.5, 3 * H]], kids: [[[[0.5, 0], [0.5, H], false], null]] },
    P: { shape: [[0, 0], [4, 0], [3, 2 * H], [-1, 2 * H]], kids: pair.map((p): [Place, null] => [p, null]) },
    F: { shape: [[0, 0], [3, 0], [3.5, H], [3, 2 * H], [-1, 2 * H]], kids: pair.map((p): [Place, null] => [p, null]) },
  };
}

/** The next level of metatiles H, T, P and F, each centred on its outline's mean corner. */
function hatGrow(meta: Record<MetaName, Meta>): Record<MetaName, Meta> {
  const kids: [Place, Meta][] = [[[[1, 0], [0, 0], false], meta.H]];
  const corner = (n: number, i: number): C => {
    const [t, { shape }] = kids[n]!;
    return put(t, shape[i % shape.length]!);
  };
  for (const rule of HAT_RULES) {
    let p: C, q: C, name: MetaName, j: number;
    if (rule.length === 4) {
      const [n, i] = rule;
      [name, j] = [rule[2], rule[3]];
      [p, q] = [corner(n, i + 1), corner(n, i)];
    } else {
      const [n, i, n2, i2] = rule;
      [name, j] = [rule[4], rule[5]];
      [p, q] = [corner(n2, i2), corner(n, i)];
    }
    const shape = meta[name].shape;
    kids.push([match(shape[j]!, shape[(j + 1) % shape.length]!, p, q), meta[name]]);
  }
  const turn = (z: C, about: C, ang: number): C => add(about, mul(sub(z, about), rect(1, ang)));
  const cross = (p1: C, q1: C, p2: C, q2: C): C => {
    const d1 = sub(q1, p1), d2 = sub(q2, p2);
    return add(p1, over(scale(d1, mul(conj(sub(p2, p1)), d2)[1]), mul(conj(d1), d2)[1]));
  };
  const b1 = corner(8, 2), b2 = corner(21, 2), p72 = corner(7, 2), p252 = corner(25, 2);
  const llc = cross(b1, turn(b2, b1, (-2 * Math.PI) / 3), corner(6, 2), p72);
  const w = mul(sub(corner(6, 2), llc), rect(1, -Math.PI / 3));
  const w2 = mul(w, rect(1, -Math.PI / 3));
  const h = [llc, b1, add(b1, w), corner(14, 2), sub(corner(14, 2), w2), corner(6, 2)];
  const t0 = sub(add(h[1]!, h[4]!), h[5]!);
  const next: Record<MetaName, [C[], number[]]> = {
    H: [h, [0, 9, 16, 27, 26, 6, 1, 8, 10, 15]],
    T: [[t0, turn(h[2]!, t0, -Math.PI / 3), h[2]!], [11]],
    P: [[p72, sub(add(p72, b1), llc), b1, llc], [7, 2, 3, 4, 28]],
    F: [[b2, corner(24, 2), corner(25, 0), p252, sub(add(p252, llc), b1)], [21, 20, 22, 23, 24, 25]],
  };
  const out = {} as Record<MetaName, Meta>;
  for (const [name, [shape, ids]] of (Object.entries(next) as [MetaName, [C[], number[]]][])) {
    let c: C = [0, 0];
    for (const z of shape) c = add(c, z);
    c = over(c, shape.length);
    out[name] = {
      shape: shape.map((z) => sub(z, c)),
      kids: ids.map((i): [Place, Meta] => {
        const [[u, v, m], kid] = kids[i]!;
        return [[u, sub(v, c), m], kid];
      }),
    };
  }
  return out;
}

/**
 * The hat, grown from metatiles until an H metatile covers the reach, then unpacked down to the hats near the middle
 * (and, given `half`, near that rectangle: #183).
 */
export function hat(reach: number, _seed?: number, half?: readonly [number, number]): UnitBuild {
  let meta = hatLevel0(), level = 0;
  while (Math.min(...meta.H.shape.map(abs)) * 0.6 < reach + 8) {
    meta = hatGrow(meta);
    level++;
  }
  const tiles: Position[][] = [];
  const walk = ({ shape, kids }: Meta, t: Place): void => {
    if (level) {
      // Far from the frame (metatiles are centred, and lie within 2 × their largest corner of their centre).
      const r = 2 * Math.max(...shape.map(abs));
      if (abs(t[1]) - r > reach + 8) return;
      if (half && (Math.abs(t[1][0]) - r > half[0] + 8 || Math.abs(t[1][1]) - r > half[1] + 8)) return;
    }
    for (const [kt, kid] of kids) {
      const s = then(t, kt);
      if (kid === null) tiles.push(xy(HAT.map((z) => put(s, z))));
      else walk(kid, s);
    }
  };
  walk(meta.H, [[1, 0], [0, 0], false]);
  return { tiles, unitArea: ringArea(HAT) / 4 }; // hats are drawn at half size
}
