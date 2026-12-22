import { createRng, defineStep, luminance, OFFSET_KERNELS, seedParam, type Layers, type OffsetKernelName } from "@plotlab/engine";
import { OSTROMOUKHOV } from "./ostromoukhov.ts";
import { help } from "../help.generated.ts";

/** Bayer's ordered-dither index matrix (row-major, values 0..n²-1), built recursively. */
export function bayerMatrix(n: number): number[] {
  let m = [0];
  for (let size = 1; size < n; size *= 2) {
    const next = new Array<number>(4 * size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const v = 4 * m[y * size + x]!;
        next[y * 2 * size + x] = v;
        next[y * 2 * size + x + size] = v + 2;
        next[(y + size) * 2 * size + x] = v + 3;
        next[(y + size) * 2 * size + x + size] = v + 1;
      }
    }
    m = next;
  }
  return m;
}

const clusteredCache = new Map<number, number[]>();

/**
 * A clustered-dot index matrix (row-major, values 0..n²-1): a 45° screen with two dot centres
 * per tile, at (0,0) and (n/2, n/2), wrapping around the tile edges. Cells are ranked by
 * toroidal distance to the nearer centre, nearest first. Ties go by angle around that centre
 * (`Math.atan2(dy, dx)` of the wrapped signed offset, smallest first). The ring starts just
 * above-left of the centre, near -π, and turns clockwise as seen in the image (the
 * cell directly left, at +π, sorts last), then by cell index.
 */
export function clusteredDotMatrix(n: number): number[] {
  const cached = clusteredCache.get(n);
  if (cached) return cached;
  const half = n / 2;
  /** Offset from `c` to `v` on the torus, wrapped into [-n/2, n/2). */
  const wrap = (v: number, c: number) => ((((v - c + half) % n) + n) % n) - half;
  const cells = Array.from({ length: n * n }, (_, i) => {
    const x = i % n, y = (i - x) / n;
    let best = { d: Infinity, angle: 0 };
    for (const c of [0, half]) {
      const dx = wrap(x, c), dy = wrap(y, c), d = dx * dx + dy * dy;
      if (d < best.d) best = { d, angle: Math.atan2(dy, dx) };
    }
    return { i, ...best };
  });
  cells.sort((a, b) => a.d - b.d || a.angle - b.angle || a.i - b.i);
  const m = new Array<number>(n * n);
  cells.forEach((cell, rank) => (m[cell.i] = rank));
  clusteredCache.set(n, m);
  return m;
}

export type DitherMethod = OffsetKernelName | "ostromoukhov" | "riemersma" | "bayer" | "clustered" | "random" | "blue-noise";

/** Methods that scan the cells and push the error on, so the serpentine option applies. */
const DIFFUSION_METHODS: DitherMethod[] = [...(Object.keys(OFFSET_KERNELS) as OffsetKernelName[]), "ostromoukhov"];

const BLUE_SIZE = 64;
const blueCache = new Map<number, Uint16Array>();

/**
 * A seeded blue-noise threshold tile (Ulichney's void-and-cluster, 1993): every cell of a
 * `size`×`size` tile gets a rank 0..size²-1, so that the cells below any rank are spread as
 * evenly as possible, with no clumps and no regular grid. Wraps around at the edges.
 */
export function blueNoiseTile(seed: number, size = BLUE_SIZE): Uint16Array {
  const cached = size === BLUE_SIZE ? blueCache.get(seed) : undefined;
  if (cached) return cached;
  const n = size * size, sigma = 1.5;
  // Energy kernel on the torus: how much a dot at offset (dx, dy) crowds a cell.
  const kernel = new Float64Array(n);
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const ex = Math.min(dx, size - dx), ey = Math.min(dy, size - dy);
      kernel[dy * size + dx] = Math.exp(-(ex * ex + ey * ey) / (2 * sigma * sigma));
    }
  }
  let on = new Uint8Array(n), energy = new Float64Array(n);
  const flip = (i: number, sign: 1 | -1) => {
    on[i] = sign > 0 ? 1 : 0;
    const ix = i % size, iy = (i - ix) / size;
    for (let y = 0; y < size; y++) {
      const ky = ((y - iy + size) % size) * size;
      for (let x = 0; x < size; x++) energy[y * size + x]! += sign * kernel[ky + ((x - ix + size) % size)]!;
    }
  };
  /** The dot in the tightest cluster (want = 1) or the cell in the largest void (want = 0). */
  const extreme = (want: 0 | 1) => {
    let best = -1, e = want ? -Infinity : Infinity;
    for (let i = 0; i < n; i++) if (on[i] === want && (want ? energy[i]! > e : energy[i]! < e)) (best = i), (e = energy[i]!);
    return best;
  };
  // A random start with about a tenth of the cells on, then moved dot by dot from the
  // tightest cluster to the largest void until the pattern settles.
  const rng = createRng(seed);
  const start = Math.max(1, Math.floor(n / 10));
  for (let placed = 0; placed < start; ) {
    const i = Math.floor(rng() * n);
    if (!on[i]) (flip(i, 1), placed++);
  }
  for (let guard = 0; guard < n; guard++) {
    const c = extreme(1);
    flip(c, -1);
    const v = extreme(0);
    flip(v, 1);
    if (v === c) break;
  }
  const rank = new Uint16Array(n);
  const proto = { on: on.slice(), energy: energy.slice() };
  // Ranks below the start: take dots away from the tightest cluster first.
  for (let r = start - 1; r >= 0; r--) {
    const c = extreme(1);
    flip(c, -1);
    rank[c] = r;
  }
  // Ranks from the start up: fill the largest void first.
  on = proto.on;
  energy = proto.energy;
  for (let r = start; r < n; r++) {
    const v = extreme(0);
    flip(v, 1);
    rank[v] = r;
  }
  if (size === BLUE_SIZE) blueCache.set(seed, rank);
  return rank;
}

let walkCache: { key: string; walk: Uint32Array } | undefined;

/**
 * Cell indices of a `w`×`h` grid in Hilbert-curve order (the curve laid over the smallest 2^k square that covers
 * the grid, same orientation as `hilbertD2xy`). Quadrants lying wholly outside the grid are skipped, so the cost
 * follows w×h rather than the covering square. The last result is cached; treat it as read-only.
 */
export function hilbertWalk(w: number, h: number): Uint32Array {
  const key = `${w}x${h}`;
  if (walkCache?.key === key) return walkCache.walk;
  let k = 0;
  while (2 ** k < Math.max(w, h)) k++;
  const walk = new Uint32Array(w * h);
  let n = 0;
  // A square of side `size` maps local (lx, ly) to the grid as X = xx*lx + xy*ly + x0, Y = yx*lx + yy*ly + y0.
  const visit = (size: number, xx: number, xy: number, x0: number, yx: number, yy: number, y0: number): void => {
    const xEnd = x0 + (xx + xy) * (size - 1), yEnd = y0 + (yx + yy) * (size - 1);
    if (Math.min(x0, xEnd) >= w || Math.min(y0, yEnd) >= h) return;
    if (size === 1) {
      walk[n++] = y0 * w + x0;
      return;
    }
    const s = size / 2;
    // Quadrant 0: (ly, lx). Quadrant 1: (lx, ly + s). Quadrant 2: (lx + s, ly + s). Quadrant 3: (2s-1-ly, s-1-lx).
    visit(s, xy, xx, x0, yy, yx, y0);
    visit(s, xx, xy, x0 + xy * s, yx, yy, y0 + yy * s);
    visit(s, xx, xy, x0 + (xx + xy) * s, yx, yy, y0 + (yx + yy) * s);
    visit(s, -xy, -xx, x0 + (xx + xy) * (s - 1) + xx * s, -yy, -yx, y0 + (yx + yy) * (s - 1) + yx * s);
  };
  visit(2 ** k, 1, 0, 0, 0, 1, 0);
  walkCache = { key, walk };
  return walk;
}

const RIEMERSMA_WEIGHTS = Array.from({ length: 16 }, (_, i) => Math.round(16 ** (i / 15)));

/** Dither ink densities (0..1, w×h) to 0/1. Ink wherever the running value reaches one half. */
export function ditherTone(t: Float64Array, w: number, h: number, method: DitherMethod, matrix: number, serpentine: boolean, seed = 1): Uint8Array {
  const out = new Uint8Array(w * h);
  if (method === "random") {
    // Each dot draws its own threshold.
    const rng = createRng(seed);
    for (let i = 0; i < w * h; i++) out[i] = rng() < t[i]! ? 1 : 0;
    return out;
  }
  if (method === "blue-noise") {
    const tile = blueNoiseTile(seed), n = BLUE_SIZE * BLUE_SIZE;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) out[y * w + x] = t[y * w + x]! > (tile[(y % BLUE_SIZE) * BLUE_SIZE + (x % BLUE_SIZE)]! + 0.5) / n ? 1 : 0;
    }
    return out;
  }
  if (method === "bayer" || method === "clustered") {
    const m = method === "bayer" ? bayerMatrix(matrix) : clusteredDotMatrix(matrix), n2 = matrix * matrix;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) out[y * w + x] = t[y * w + x]! > (m[(y % matrix) * matrix + (x % matrix)]! + 0.5) / n2 ? 1 : 0;
    }
    return out;
  }
  if (method === "riemersma") {
    // Riemersma (1998): walk a Hilbert curve, carrying the last 16 errors with weights that
    // fade from 1 (oldest) to 16 (newest). The error pushed is the original tone minus the output.
    const err = new Float64Array(16);
    for (const i of hilbertWalk(w, h)) {
      let sum = 0;
      for (let k = 0; k < 16; k++) sum += err[k]! * RIEMERSMA_WEIGHTS[k]!;
      const on = t[i]! + sum / 16 >= 0.5 ? 1 : 0;
      out[i] = on;
      err.copyWithin(0, 1);
      err[15] = t[i]! - on;
    }
    return out;
  }
  const v = Float64Array.from(t);
  if (method === "ostromoukhov") {
    // Variable coefficients (Ostromoukhov 2001): the split between right, down-left and down
    // depends on the cell's original tone.
    for (let y = 0; y < h; y++) {
      const back = serpentine && y % 2 === 1;
      for (let k = 0; k < w; k++) {
        const x = back ? w - 1 - k : k;
        const i = y * w + x;
        const on = v[i]! >= 0.5 ? 1 : 0;
        out[i] = on;
        const err = v[i]! - on;
        const [r, dl, , sum] = OSTROMOUKHOV[Math.min(255, Math.max(0, Math.round(t[i]! * 255)))]!;
        const dir = back ? -1 : 1;
        const right = err * r / sum, downLeft = err * dl / sum, down = err - right - downLeft;
        if (x + dir >= 0 && x + dir < w) v[i + dir]! += right;
        if (y + 1 < h) {
          if (x - dir >= 0 && x - dir < w) v[i + w - dir]! += downLeft;
          v[i + w]! += down;
        }
      }
    }
    return out;
  }
  const kernel = OFFSET_KERNELS[method];
  for (let y = 0; y < h; y++) {
    const back = serpentine && y % 2 === 1;
    for (let k = 0; k < w; k++) {
      const x = back ? w - 1 - k : k;
      const i = y * w + x;
      const on = v[i]! >= 0.5 ? 1 : 0;
      out[i] = on;
      const err = v[i]! - on;
      for (const [dx, dy, wt] of kernel) {
        const nx = back ? x - dx : x + dx, ny = y + dy;
        if (nx >= 0 && nx < w && ny < h) v[ny * w + nx]! += err * wt;
      }
    }
  }
  return out;
}

export const dither = defineStep({
  id: "dither",
  version: 1,
  title: "Dither",
  summary: "Turn the image into one layer of on/off dots whose density follows the tones, like early computer graphics.",
  input: "image",
  output: "layers",
  cost: "live",
  params: {
    method: {
      type: "enum",
      label: "Method",
      help: "Error diffusion passes each dot's rounding error on to its neighbours: Floyd–Steinberg gives fine grain, Atkinson cleaner highlights, the wider ones (Jarvis–Judice–Ninke, Stucki, Burkes, the Sierras) a softer grain, Ostromoukhov an even one, Riemersma follows a winding curve so there are no long rows (its very light tones, below about 8%, come out as bare paper and very dark ones, above about 92%, as solid ink). Ordered (Bayer) gives a regular cross-hatch; clustered dot grows round dots like a newspaper halftone. Random and blue noise scatter the dots, with a seed.",
      options: [
        { value: "floyd-steinberg", label: "Floyd–Steinberg" },
        { value: "atkinson", label: "Atkinson" },
        { value: "jarvis-judice-ninke", label: "Jarvis–Judice–Ninke" },
        { value: "stucki", label: "Stucki" },
        { value: "burkes", label: "Burkes" },
        { value: "sierra", label: "Sierra" },
        { value: "sierra-2", label: "Two-row Sierra" },
        { value: "sierra-lite", label: "Sierra Lite" },
        { value: "ostromoukhov", label: "Ostromoukhov" },
        { value: "riemersma", label: "Riemersma (Hilbert curve)" },
        { value: "bayer", label: "Ordered (Bayer)" },
        { value: "clustered", label: "Ordered (clustered dot)" },
        { value: "random", label: "Random" },
        { value: "blue-noise", label: "Blue noise" },
      ],
      default: "floyd-steinberg",
    },
    matrix: {
      type: "enum",
      label: "Pattern size",
      help: "Size of the repeating Bayer or clustered-dot tile. Bigger tiles show more grey levels (up to 257 at 16 × 16) but a coarser pattern.",
      options: [
        { value: "2", label: "2 × 2" },
        { value: "4", label: "4 × 4" },
        { value: "8", label: "8 × 8" },
        { value: "16", label: "16 × 16" },
      ],
      default: "4",
      visibleWhen: { param: "method", equals: ["bayer", "clustered"] },
    },
    serpentine: {
      type: "boolean",
      label: "Serpentine scan",
      help: "Scan alternate rows right to left, which breaks up diagonal worm patterns.",
      default: true,
      visibleWhen: { param: "method", equals: DIFFUSION_METHODS },
    },
    dotMm: { type: "number", label: "Dot size", help: "Width of one dither dot on the paper.", min: 0.1, max: 10, step: 0.1, default: 0.5, unit: "mm", scale: "log" },
    invert: { type: "boolean", label: "Invert", help: "Put ink on the light areas instead of the dark ones.", default: false },
    seed: { ...seedParam(), visibleWhen: { param: "method", equals: ["random", "blue-noise"] } },
  },
  help: help.dither ?? "",
  run(img, p): Layers {
    const { width: w, height: h } = img;
    const lum = luminance(img);
    // Average ink density over square cells of the dot size (ADR 0005), dither the cells,
    // then paint each cell back onto the full grid.
    const cell = Math.max(1, Math.round(p.dotMm / (img.frame.widthMm / w)));
    const cw = Math.ceil(w / cell), ch = Math.ceil(h / cell);
    const sum = new Float64Array(cw * ch), count = new Float64Array(cw * ch);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const c = Math.floor(y / cell) * cw + Math.floor(x / cell);
        sum[c]! += p.invert ? lum[y * w + x]! : 1 - lum[y * w + x]!;
        count[c]! += 1;
      }
    }
    for (let c = 0; c < sum.length; c++) sum[c] = sum[c]! / count[c]!;
    const cells = ditherTone(sum, cw, ch, p.method as DitherMethod, Number(p.matrix), p.serpentine, p.seed);
    // A 1-bit tone layer: 1 = ink, 0 = paper (ADR 0009), shaped like Threshold's.
    const data = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = cells[Math.floor(y / cell) * cw + Math.floor(x / cell)]!;
    return { kind: "layers", width: w, height: h, frame: img.frame, layers: [{ id: "dither", name: "Dither", values: { kind: "tone", data } }] };
  },
});
