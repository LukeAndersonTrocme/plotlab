import type { NumberParam } from "@plotlab/engine";

/** Slider positions for a number param: a range input runs 0..SLIDER_STEPS. */
export const SLIDER_STEPS = 1000;

const isLog = (d: NumberParam) => d.scale === "log" && d.min > 0;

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
  const f = isLog(d) ? Math.log(x / d.min) / Math.log(d.max / d.min) : (x - d.min) / (d.max - d.min || 1);
  return f * SLIDER_STEPS;
}

/** The value at a slider position, on the param's step. */
export function fromSlider(d: NumberParam, pos: number): number {
  const f = Math.min(1, Math.max(0, pos / SLIDER_STEPS));
  const v = isLog(d) ? d.min * Math.pow(d.max / d.min, f) : d.min + f * (d.max - d.min);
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
