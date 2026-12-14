import type { NumberParam } from "@plotlab/engine";

/** Slider positions for a number param: a range input runs 0..SLIDER_STEPS. */
export const SLIDER_STEPS = 1000;

const isLog = (d: NumberParam) => d.scale === "log" && d.min > 0;

/**
 * The slider as knots: values and where they sit (0..1), joined piecewise (in log for a log
 * slider). Plain: just the ends. With a focus range: its ends too, the focus getting its
 * share and the parts below and above splitting the rest by their log spans.
 */
function knots(d: NumberParam): { v: number[]; f: number[] } {
  const f = d.focus;
  if (!isLog(d) || !f || !(d.min < f.from && f.from < f.to && f.to < d.max && f.share > 0 && f.share < 1)) return { v: [d.min, d.max], f: [0, 1] };
  const below = Math.log(f.from / d.min), above = Math.log(d.max / f.to);
  const start = ((1 - f.share) * below) / (below + above);
  return { v: [d.min, f.from, f.to, d.max], f: [0, start, start + f.share, 1] };
}

/** Where (0..1) in the knot span [a, b] a value x sits: in log for a log slider. */
const along = (log: boolean, a: number, b: number, x: number) => (log ? Math.log(x / a) / Math.log(b / a) : (x - a) / (b - a || 1));

/** Decimals in the step, so values print without float noise (0.30000000000000004). */
function decimals(step: number): number {
  const s = String(step);
  return s.includes(".") ? s.length - s.indexOf(".") - 1 : 0;
}

function onStep(d: NumberParam, v: number): number {
  const clamped = Math.min(d.max, Math.max(d.min, v));
  if (!d.step) return clamped;
  const snapped = Math.round((clamped - d.min) / d.step) * d.step + d.min;
  return Number(Math.min(d.max, Math.max(d.min, snapped)).toFixed(decimals(d.step) + decimals(d.min)));
}

/** Where a value sits on the slider, 0..SLIDER_STEPS. */
export function toSlider(d: NumberParam, v: number): number {
  const x = Math.min(d.max, Math.max(d.min, v));
  const k = knots(d);
  let i = 0;
  while (i < k.v.length - 2 && x > k.v[i + 1]!) i++;
  const f = k.f[i]! + along(isLog(d), k.v[i]!, k.v[i + 1]!, x) * (k.f[i + 1]! - k.f[i]!);
  return f * SLIDER_STEPS;
}

/** The value at a slider position, on the param's step. */
export function fromSlider(d: NumberParam, pos: number): number {
  const f = Math.min(1, Math.max(0, pos / SLIDER_STEPS));
  const k = knots(d);
  let i = 0;
  while (i < k.f.length - 2 && f > k.f[i + 1]!) i++;
  const t = (f - k.f[i]!) / (k.f[i + 1]! - k.f[i]!);
  const a = k.v[i]!, b = k.v[i + 1]!;
  const v = isLog(d) ? a * Math.pow(b / a, t) : a + t * (b - a);
  return onStep(d, v);
}

/**
 * A number being typed. While typing (`done` false) only a finished number inside the
 * limits counts, so "0." on the way to "0.3" isn't clamped away. On leaving the field or
 * Enter (`done` true) it's clamped to the limits. Null = nothing to commit.
 */
export function typedValue(d: NumberParam, text: string, done: boolean): number | null {
  if (text.trim() === "") return null;
  const v = Number(text);
  if (!Number.isFinite(v)) return null;
  if (done) return Math.min(d.max, Math.max(d.min, v));
  return v >= d.min && v <= d.max && !/[.eE+-]$/.test(text.trim()) ? v : null;
}
