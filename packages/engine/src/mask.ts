import { blurPlane, luminance } from "./image.ts";
import { resolveParams, type ParamDecls } from "./params.ts";
import type { Recipe } from "./recipe.ts";
import type { Frame, Image, Layers, Plot, PlotLayer, Position, StageData } from "./types.ts";

/**
 * Masks (ADR 0022): where on the page a drawing goes. A mask gives every point a weight, 0
 * (nothing here) to 1 (all of it), and is the last thing to happen to a drawing. A pen can't
 * draw at half strength, so a weight in between is the share of marks that are drawn there:
 * each stroke ends at a weight of its own, and a dot is drawn whole or not at all.
 */

/** A fade across the picture. */
export interface FadeMask {
  kind: "fade";
  direction: number;
  position: number;
  softness: number;
  /** The other side: what the opposite of this mask keeps. */
  invert?: true;
}
/** By how dark the picture is. */
export interface ToneMask {
  kind: "tone";
  keep: "dark" | "light";
  tone: number;
  softness: number;
  detail: number;
  invert?: true;
}
/** Everywhere another drawing's mask leaves out. */
export interface OppositeMask {
  kind: "opposite";
  of: string;
}
export type PlainMask = FadeMask | ToneMask;
export type Mask = PlainMask | OppositeMask;

export const fadeParams = {
  direction: { type: "number", label: "Towards", help: "The side the drawing stays on: 0° right, 90° down, 180° left, 270° up.", min: 0, max: 360, step: 1, default: 0, unit: "deg" },
  position: { type: "number", label: "Middle of the fade", help: "How far across the picture the fade is half-way, going towards that side.", min: 0, max: 100, step: 1, default: 50, unit: "%" },
  softness: { type: "number", label: "Softness", help: "How much of the picture the fade takes. 0 is a clean cut.", min: 0, max: 100, step: 1, default: 40, unit: "%" },
} satisfies ParamDecls;

export const toneParams = {
  keep: { type: "enum", label: "Draw in", help: "Which parts of the picture this drawing covers.", options: [{ value: "dark", label: "The dark parts" }, { value: "light", label: "The light parts" }], default: "dark" },
  tone: { type: "number", label: "Split at", help: "The darkness where dark parts begin: 0 is white, 100 is black.", min: 0, max: 100, step: 1, default: 50, unit: "%" },
  softness: { type: "number", label: "Softness", help: "How gradually the drawing thins out around the split. 0 is a clean cut.", min: 0, max: 100, step: 1, default: 20, unit: "%" },
  detail: { type: "number", label: "Ignore detail under", help: "Spots smaller than about this don't count, so the mask has calm edges.", min: 0, max: 20, step: 0.5, default: 2, unit: "mm" },
} satisfies ParamDecls;

export const maskParams = (kind: PlainMask["kind"]): ParamDecls => (kind === "fade" ? fadeParams : toneParams);

/** A new mask of a kind, with its default settings. */
export const newMask = (kind: PlainMask["kind"]): PlainMask => ({ kind, ...resolveParams(maskParams(kind), {}).values }) as PlainMask;

/** A mask from a file; undefined for none. What can't be read is reported and left out. */
export function readMask(raw: unknown, warn: (message: string) => void): Mask | undefined {
  if (raw === undefined || raw === null) return undefined;
  const { kind, invert, ...rest } = (typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (kind === "opposite" && typeof rest.of === "string") return { kind, of: rest.of };
  if (kind !== "fade" && kind !== "tone") {
    warn("the mask can't be read, so it is left out");
    return undefined;
  }
  const { values, issues } = resolveParams(maskParams(kind), rest);
  for (const i of issues) warn(`mask, ${i.param}: ${i.message}`);
  return { kind, ...values, ...(invert === true && { invert }) } as PlainMask;
}

/** The mask a drawing has: the page's own for the one being worked on (or the only one). */
const maskOf = (r: Recipe, id: string): Mask | undefined => {
  const d = r.drawings?.find((x) => x.id === id);
  return d?.chain ? d.chain.mask : r.mask;
};

/**
 * A drawing's mask with "the opposite of" worked out. Null for no mask: also when the other
 * drawing has none, or is the opposite of this one in turn (`missing` names it, to say so).
 */
export function resolveMask(r: Recipe, id: string): { mask: PlainMask | null; missing?: string } {
  let flip = false;
  const seen = new Set<string>();
  for (let at = id; ; ) {
    const m = maskOf(r, at);
    if (!m) return { mask: null, ...(at !== id && { missing: r.drawings?.find((d) => d.id === at)?.name ?? at }) };
    if (m.kind !== "opposite") {
      if (!flip) return { mask: m };
      const { invert, ...rest } = m;
      return { mask: (invert ? rest : { ...rest, invert: true }) as PlainMask };
    }
    seen.add(at);
    const next = r.drawings?.find((d) => d.id === m.of);
    if (!next || seen.has(next.id)) return { mask: null, missing: next?.name ?? "the other drawing" };
    flip = !flip;
    at = next.id;
  }
}

/** The drawings that `id` can be the opposite of: those with a mask that doesn't come from `id` itself. */
export function opposable(r: Recipe, id: string): Array<{ id: string; name: string }> {
  return (r.drawings ?? []).filter((d) => {
    if (d.id === id) return false;
    for (let at = d.id, n = 0; n <= r.drawings!.length; n++) {
      const m = maskOf(r, at);
      if (!m || at === id) return false;
      if (m.kind !== "opposite") return true;
      at = m.of;
    }
    return false;
  });
}

/** Weight 0..1 at a point on the paper, in mm. */
export type Weight = (x: number, y: number) => number;

const ramp = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
/** 0 below `at`, 1 above, over a ramp `soft` wide (a clean cut at 0). */
const across = (v: number, at: number, soft: number) => (soft > 0 ? ramp((v - at) / soft + 0.5) : v >= at ? 1 : 0);

/** The mask as a weight over the picture as placed on the paper. Null when it needs a picture and the source isn't one. */
export function maskWeight(mask: PlainMask, frame: Frame, image: Image | null): Weight | null {
  const flip = (w: Weight): Weight => (mask.invert ? (x, y) => 1 - w(x, y) : w);
  if (mask.kind === "fade") {
    const a = (mask.direction * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a);
    // The picture's extent along the direction, so 0 and 100 % are its edges at any angle.
    const reach = (Math.abs(ux) * frame.widthMm + Math.abs(uy) * frame.heightMm) || 1;
    const cx = frame.xMm + frame.widthMm / 2, cy = frame.yMm + frame.heightMm / 2;
    return flip((x, y) => across(((x - cx) * ux + (y - cy) * uy) / reach + 0.5, mask.position / 100, mask.softness / 100));
  }
  if (!image) return null;
  const { width: w, height: h } = image;
  const lum = new Float32Array(luminance(image));
  // See-through parts are paper.
  if (image.channels === 4) for (let i = 0; i < lum.length; i++) lum[i] = 1 - (1 - lum[i]!) * image.data[i * 4 + 3]!;
  const g = blurPlane(lum, w, h, mask.detail / 2 / (image.frame.widthMm / w));
  // Only the smoothed picture is kept, not the picture itself.
  const { xMm, yMm, widthMm, heightMm } = image.frame;
  const at = (x: number, y: number) => {
    const px = Math.min(w - 1, Math.max(0, ((x - xMm) / widthMm) * w - 0.5));
    const py = Math.min(h - 1, Math.max(0, ((y - yMm) / heightMm) * h - 0.5));
    const x0 = Math.floor(px), y0 = Math.floor(py), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const fx = px - x0, fy = py - y0;
    return (g[y0 * w + x0]! * (1 - fx) + g[y0 * w + x1]! * fx) * (1 - fy) + (g[y1 * w + x0]! * (1 - fx) + g[y1 * w + x1]! * fx) * fy;
  };
  const dark: Weight = (x, y) => across(1 - at(x, y), mask.tone / 100, mask.softness / 100);
  return flip(mask.keep === "dark" ? dark : (x, y) => 1 - dark(x, y));
}

/** A mark no wider than this that turns back on itself (a dot, a small square) is one mark: drawn whole or not at all. */
const MARK_MM = 8;
/** So is a bigger dot, up to this wide: about as tall as wide, and filled by its own line (at least 1 mm of it per mm²). */
const DOT_MM = 40;
/** Strokes up to this are never cut, and no cut leaves a piece shorter than half of it. */
const SPECK_MM = 1;
/** A longer stroke that has turned back on itself this far gets a new cut-off from there, so a page drawn in one line fades too. */
const WANDER_MM = 10;
const SILVER = 0.4142135623730951;
/** How far apart a stroke is checked against the mask. */
const SAMPLE_MM = 0.3;
const GOLDEN = 0.6180339887498949;
const inside01 = (t: number) => 0.002 + 0.996 * t;

/** A mark's own cut-off weight, from where it is: the strokes of one mark share it. */
function spotLevel(x: number, y: number): number {
  // The odd shift keeps marks on a round-number grid off the edge between two roundings, where strokes of one mark could part.
  let h = Math.imul(Math.round(x * 10 + 0.3819), 0x9e3779b1) ^ Math.imul(Math.round(y * 10 + 0.3819), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** The parts of stroke `p` (the `i`th) that the mask leaves. */
export function cutStroke(p: Position[], i: number, weight: Weight): Position[][] {
  if (!p.length) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0;
  p.forEach(([x, y], k) => {
    x0 = Math.min(x0, x), x1 = Math.max(x1, x), y0 = Math.min(y0, y), y1 = Math.max(y1, y);
    if (k) len += Math.hypot(x - p[k - 1]![0], y - p[k - 1]![1]);
  });
  const size = Math.hypot(x1 - x0, y1 - y0);
  const wide = x1 - x0, tall = y1 - y0;
  const dot = Math.max(wide, tall) <= DOT_MM && Math.abs(wide - tall) <= 0.1 * Math.max(wide, tall) && len >= wide * tall;
  if (len <= SPECK_MM || dot || (size <= MARK_MM && len >= 2 * size)) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return weight(cx, cy) >= inside01(spotLevel(cx, cy)) ? [p] : [];
  }
  // Golden-ratio steps: strokes drawn one after the other (a hatch's neighbours) end far apart.
  const first01 = ((i + 0.5) * GOLDEN) % 1;
  let level = inside01(first01);
  // The run since the last change of cut-off: its length and its box.
  let turns = 0, run = 0, bx0 = p[0]![0], bx1 = bx0, by0 = p[0]![1], by1 = by0;
  const on = (q: Position) => weight(q[0], q[1]) >= level;
  const out: Position[][] = [];
  let whole = true;
  let was = on(p[0]!);
  let cur: Position[] | null = was ? [p[0]!] : null;
  for (let k = 1; k < p.length; k++) {
    const a = p[k - 1]!, b = p[k]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / SAMPLE_MM));
    const at = (t: number): Position => (t >= 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    for (let s = 1; s <= n; s++) {
      const q = at(s / n);
      const now = on(q);
      if (now !== was) {
        whole = false;
        let lo = (s - 1) / n, hi = s / n;
        for (let r = 0; r < 8; r++) {
          const mid = (lo + hi) / 2;
          if (on(at(mid)) === was) lo = mid;
          else hi = mid;
        }
        const edge = at((lo + hi) / 2);
        if (cur) cur.push(edge), out.push(cur), (cur = null);
        else cur = [edge];
        was = now;
      }
      run += Math.hypot(b[0] - a[0], b[1] - a[1]) / n;
      bx0 = Math.min(bx0, q[0]), bx1 = Math.max(bx1, q[0]), by0 = Math.min(by0, q[1]), by1 = Math.max(by1, q[1]);
      if (run < WANDER_MM || run < 2 * Math.hypot(bx1 - bx0, by1 - by0)) continue;
      level = inside01((first01 + ++turns * SILVER) % 1);
      run = 0;
      bx0 = bx1 = q[0], by0 = by1 = q[1];
      if (on(q) === was) continue;
      whole = false;
      if (cur) cur.push(q), out.push(cur), (cur = null);
      else cur = [q];
      was = !was;
    }
    if (cur && cur.at(-1) !== b) cur.push(b);
  }
  if (whole) return was ? [p] : [];
  if (cur) out.push(cur);
  // A loop that starts inside is one stroke through its start, not two.
  const first = out[0], last = out.at(-1);
  const a = p[0]!, z = p.at(-1)!;
  if (out.length > 1 && first![0] === a && last!.at(-1) === z && a[0] === z[0] && a[1] === z[1]) {
    out[0] = [...last!, ...first!.slice(1)];
    out.pop();
  }
  return out.filter((q) => q.reduce((s, b, k) => (k ? s + Math.hypot(b[0] - q[k - 1]![0], b[1] - q[k - 1]![1]) : 0), 0) >= SPECK_MM / 2);
}

function maskLayer(l: PlotLayer, weight: Weight): PlotLayer {
  const paths: Position[][] = [], levels: number[] = [];
  l.paths.forEach((p, i) => {
    for (const q of cutStroke(p, i, weight)) {
      paths.push(q);
      if (l.levels) levels.push(l.levels[i]!);
    }
  });
  return { ...l, paths, ...(l.levels && { levels }) };
}

const pixelWeights = (g: { width: number; height: number; frame: Frame }, weight: Weight): Float32Array => {
  const out = new Float32Array(g.width * g.height);
  for (let y = 0; y < g.height; y++)
    for (let x = 0; x < g.width; x++) out[y * g.width + x] = weight(g.frame.xMm + ((x + 0.5) / g.width) * g.frame.widthMm, g.frame.yMm + ((y + 0.5) / g.height) * g.frame.heightMm);
  return out;
};

/** Layers that stay pixels: tone fades; whole cells, which can't, are cut half-way. */
function maskRasters(ls: Layers, weight: Weight): Layers {
  const w = pixelWeights(ls, weight);
  return {
    ...ls,
    layers: ls.layers.map((l) => ({
      ...l,
      values: l.values.kind === "tone" ? { kind: "tone" as const, data: l.values.data.map((v, i) => v * w[i]!) } : { ...l.values, data: l.values.data.map((v, i) => (w[i]! >= 0.5 ? v : 0)) },
    })),
  };
}

/** What a drawing puts on the page, kept to where its mask says. Lines come out as a plot. */
export function applyMask(o: { output: StageData; plot: Plot | null }, weight: Weight): { output: StageData; plot: Plot | null } {
  const d = o.output;
  if (d.kind === "image") {
    const w = pixelWeights(d, weight), c = d.channels;
    return { output: { ...d, data: d.data.map((v, i) => (c === 4 && i % 4 === 3 ? v : 1 - (1 - v) * w[Math.floor(i / c)]!)) }, plot: null };
  }
  if (d.kind === "layers") return { output: maskRasters(d, weight), plot: null };
  const { rasterLayers, ...lines } = o.plot!;
  const plot: Plot = { ...lines, layers: lines.layers.map((l) => maskLayer(l, weight)), ...(rasterLayers && { rasterLayers: maskRasters(rasterLayers, weight) }) };
  return { output: plot, plot };
}
