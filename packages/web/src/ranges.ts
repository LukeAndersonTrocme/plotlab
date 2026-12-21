import { MAX_RANGES, MIN_RANGE, rangeIndexAt, type LayerInfo, type RangesValue } from "@plotlab/engine";

const SNAP_DISTANCE = 0.03;

/**
 * Move edge k (between range k and k + 1). Snap, then round to 0.001, then clamp, so a
 * neighbour off the 0.001 grid can't leave a range narrower than MIN_RANGE.
 */
export function moveEdge(r: RangesValue, k: number, to: number, snaps: number[] | null): RangesValue {
  if (k < 0 || k >= r.length - 1) return r.map((x) => ({ ...x }));
  let t = to;
  if (snaps) {
    let best = SNAP_DISTANCE + 1e-9;
    for (const s of snaps) {
      const d = Math.abs(s - to);
      if (d <= best) {
        best = d;
        t = s;
      }
    }
  }
  const lo = (k === 0 ? 0 : r[k - 1]!.to) + MIN_RANGE;
  const hi = r[k + 1]!.to - MIN_RANGE;
  t = Math.min(hi, Math.max(lo, Math.round(t * 1000) / 1000));
  return r.map((x, i) => (i === k ? { ...x, to: t } : { ...x }));
}

/** Split range k at its middle (rounded to 0.01); both halves keep its value. */
export function splitRange(r: RangesValue, k: number): RangesValue {
  const copy = r.map((x) => ({ ...x }));
  if (k < 0 || k >= r.length || r.length >= MAX_RANGES) return copy;
  const from = k === 0 ? 0 : r[k - 1]!.to;
  const end = r[k]!.to;
  if (end - from < 2 * MIN_RANGE - 1e-9) return copy;
  const rounded = Math.round(((from + end) / 2) * 100) / 100;
  const mid = Math.min(end - MIN_RANGE, Math.max(from + MIN_RANGE, rounded));
  copy.splice(k, 0, { to: mid, value: r[k]!.value });
  return copy;
}

/** Range k takes over range k + 1's span and keeps its own value. */
export function mergeWithNext(r: RangesValue, k: number): RangesValue {
  if (k < 0 || k >= r.length - 1) return r.map((x) => ({ ...x }));
  const out: RangesValue = [];
  r.forEach((x, i) => {
    if (i === k) out.push({ to: r[k + 1]!.to, value: x.value });
    else if (i !== k + 1) out.push({ ...x });
  });
  return out;
}

export function setValue(r: RangesValue, k: number, value: string): RangesValue {
  return r.map((x, i) => (i === k ? { ...x, value } : { ...x }));
}

/** Distinct finite inner band edges, sorted, without 0 and 1. */
export function bandEdges(bands: Array<{ lo: number; hi: number }> | undefined): number[] {
  const set = new Set<number>();
  for (const b of bands ?? []) {
    for (const e of [b.lo, b.hi]) if (Number.isFinite(e) && e > 0 && e < 1) set.add(e);
  }
  return [...set].sort((a, b) => a - b);
}

/** 1-based numbers of the bands whose midpoint falls in range k. */
export function bandsInRange(r: RangesValue, k: number, bands: Array<{ lo: number; hi: number }> | undefined): number[] {
  const out: number[] = [];
  (bands ?? []).forEach((b, i) => {
    if (rangeIndexAt(r, (b.lo + b.hi) / 2) === k) out.push(i + 1);
  });
  return out;
}

/**
 * The bands a card's strip shows: the edited layer's (a "Settings for" ink or a lane's), else
 * the first input layer that has bands. Undefined with none (Grid cells, or before the first run).
 */
export function bandsForCard(layers: LayerInfo[], editing: string | undefined): Array<{ lo: number; hi: number }> | undefined {
  return layers.find((l) => l.id === editing && l.bands)?.bands ?? layers.find((l) => l.bands)?.bands;
}

/** The picked texture range, for the canvas to ring (#216): which bands that is depends on each layer. */
export type RangeFocus = { ranges: RangesValue; k: number };

/**
 * The band numbers to ring in each plot layer for a picked range: each layer's own bands (its
 * Levels cuts), read from Fill's input layers by id. A layer with no bands (Grid cells) gets none.
 */
export function focusLevels(focus: RangeFocus, layerIds: readonly string[], inputs: readonly LayerInfo[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const id of layerIds) {
    const bands = inputs.find((l) => l.id === id)?.bands;
    out.set(id, bands ? bandsInRange(focus.ranges, focus.k, bands) : []);
  }
  return out;
}
