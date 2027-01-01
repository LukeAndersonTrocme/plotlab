import type { Plot, Position } from "@plotlab/engine";
import { moveTime, strokeSegmentTimes, type MachineProfile } from "@plotlab/machines";

/**
 * The live plot view (#188): the plot replayed in real time from the machine's time estimate,
 * so you can follow a plot while the machine draws it. Pure, so it's tested without a browser;
 * `useLive.ts` runs the clock and `PlotPanel.tsx` / `StageView.tsx` show it.
 *
 * The timeline mirrors `estimateLayer` / `estimatePlot` event by event, so it adds up to the
 * same total: each pass starts at the origin; each stroke is a pen-up travel, the pen going
 * down and up, then the drawing; each pass ends with the travel home; a pen change comes
 * before a pass that draws with another pen than the one before it.
 */

export type LiveEvent =
  | { kind: "travel"; layer: number; from: Position; to: Position; startS: number; durS: number }
  /** The pen going down and up for one stroke (`downS + upS`), placed before its drawing. */
  | { kind: "pen"; layer: number; path: number; at: Position; startS: number; durS: number }
  /** `cumS[i]`: seconds from the start of the stroke to `pts[i]`. */
  | { kind: "draw"; layer: number; path: number; pts: Position[]; cumS: number[]; startS: number; durS: number }
  /** A pen change before pass `layer`. */
  | { kind: "change"; layer: number; startS: number; durS: number };

export interface Timeline {
  events: LiveEvent[];
  totalS: number;
  /** Per pass, per stroke: the second the stroke is fully drawn (non-decreasing within a pass). */
  doneS: number[][];
  /** Per pass, per stroke: the second its pen event starts (null for an empty stroke). */
  penS: (number | null)[][];
}

const dist = (a: Position, b: Position) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a: Position, b: Position, k: number): Position => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

export function buildTimeline(plot: Plot, m: MachineProfile): Timeline {
  const { drawMmS, travelMmS, accelMmS2, cornerSpeedFactor } = m.motion;
  const events: LiveEvent[] = [];
  const doneS: number[][] = [];
  const penS: (number | null)[][] = [];
  let t = 0;
  let pen: string | null = null;
  plot.layers.forEach((l, li) => {
    const draws = l.paths.some((p) => p.length > 0);
    if (draws) {
      if (pen !== null && pen !== l.ink.id) {
        events.push({ kind: "change", layer: li, startS: t, durS: m.pen.changeS });
        t += m.pen.changeS;
      }
      pen = l.ink.id;
    }
    const done: number[] = [];
    const pens: (number | null)[] = [];
    let at: Position = [0, 0];
    l.paths.forEach((p, pi) => {
      if (p.length === 0) {
        done.push(t);
        pens.push(null);
        return;
      }
      const tr = moveTime(dist(at, p[0]!), travelMmS, accelMmS2);
      events.push({ kind: "travel", layer: li, from: at, to: p[0]!, startS: t, durS: tr });
      t += tr;
      const landS = m.pen.downS + m.pen.upS;
      pens.push(t);
      events.push({ kind: "pen", layer: li, path: pi, at: p[0]!, startS: t, durS: landS });
      t += landS;
      const { pts, times } = strokeSegmentTimes(p, drawMmS, accelMmS2, cornerSpeedFactor);
      if (times.length) {
        const cumS = [0];
        for (const x of times) cumS.push(cumS[cumS.length - 1]! + x);
        const dur = cumS[cumS.length - 1]!;
        events.push({ kind: "draw", layer: li, path: pi, pts, cumS, startS: t, durS: dur });
        t += dur;
      }
      done.push(t);
      at = p[p.length - 1]!;
    });
    const home = moveTime(dist(at, [0, 0]), travelMmS, accelMmS2);
    events.push({ kind: "travel", layer: li, from: at, to: [0, 0], startS: t, durS: home });
    t += home;
    doneS.push(done);
    penS.push(pens);
  });
  return { events, totalS: t, doneS, penS };
}

const cache = new WeakMap<Plot, Map<string, Timeline>>();
/** `buildTimeline`, worked out once per plot and machine. */
export function timelineFor(plot: Plot, m: MachineProfile): Timeline {
  let byMachine = cache.get(plot);
  if (!byMachine) cache.set(plot, (byMachine = new Map()));
  let tl = byMachine.get(m.id);
  if (!tl) byMachine.set(m.id, (tl = buildTimeline(plot, m)));
  return tl;
}

export interface LiveFrame {
  /** What's been drawn by then. Finished passes are the plot's own layers. */
  plot: Plot;
  /** Where the pen is; `down` false while it travels or waits for a pen change. */
  head: { layerId: string; at: Position; down: boolean } | null;
  /** During a pen change: the id of the pass that comes next. */
  changeTo: string | null;
  /** The pass the machine is on (index in `plot.layers`). */
  pass: number;
}

/** Index of the last event starting at or before `s` (-1 if none). */
function eventAt(tl: Timeline, s: number): number {
  let lo = 0, hi = tl.events.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tl.events[mid]!.startS <= s) (found = mid), (lo = mid + 1);
    else hi = mid - 1;
  }
  return found;
}

/** How many strokes of a pass are fully drawn at `s` (`done` is non-decreasing). */
function doneCount(done: number[], s: number): number {
  let lo = 0, hi = done.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (done[mid]! <= s) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The plot as drawn `s` seconds after the machine started. */
export function frameAt(plot: Plot, tl: Timeline, s: number): LiveFrame {
  if (s >= tl.totalS) return { plot, head: null, changeTo: null, pass: plot.layers.length - 1 };
  s = Math.max(0, s);
  const i = eventAt(tl, s);
  const e = i >= 0 ? tl.events[i]! : null;
  const u = e ? s - e.startS : 0;
  const layers = plot.layers.map((l, li) => {
    const n = doneCount(tl.doneS[li] ?? [], s);
    const paths = l.paths.slice(0, n);
    if (e?.kind === "draw" && e.layer === li && e.path === n) {
      let k = 0;
      while (k + 1 < e.cumS.length - 1 && e.cumS[k + 1]! <= u) k++;
      const seg = e.cumS[k + 1]! - e.cumS[k]!;
      paths.push([...e.pts.slice(0, k + 1), lerp(e.pts[k]!, e.pts[k + 1]!, seg > 0 ? (u - e.cumS[k]!) / seg : 1)]);
    }
    // The layer itself only when every stroke is finished (a partly drawn last stroke isn't).
    return n === l.paths.length ? l : { ...l, paths };
  });
  let head: LiveFrame["head"] = null;
  let changeTo: string | null = null;
  const pass = e ? e.layer : 0;
  const id = plot.layers[pass]?.id ?? "";
  if (e?.kind === "draw") {
    const drawn = layers[e.layer]!.paths;
    head = { layerId: id, at: drawn[drawn.length - 1]!.at(-1)!, down: true };
  } else if (e?.kind === "travel") head = { layerId: id, at: lerp(e.from, e.to, e.durS > 0 ? Math.min(1, u / e.durS) : 1), down: false };
  else if (e?.kind === "pen") head = { layerId: id, at: e.at, down: true };
  else if (e?.kind === "change") {
    head = { layerId: id, at: [0, 0], down: false };
    changeTo = id;
  }
  return { plot: { ...plot, layers }, head, changeTo, pass };
}

/** Distance from `p` to the polyline `path`. */
function toPath(p: Position, path: Position[]): number {
  if (path.length === 1) return dist(p, path[0]!);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = dx * dx + dy * dy;
    const k = L > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
    best = Math.min(best, dist(p, [a[0] + dx * k, a[1] + dy * k]));
  }
  return best;
}

/**
 * "It's here": the start second (its pen event) of the stroke the pen is on, from a tap at
 * `at`. Among the strokes within `radiusMm`, the one starting closest in time to `nearS`
 * (where the clock is now) wins, so overlapping passes and dense hatching don't send the
 * clock far away; without `nearS`, the nearest one. Null when no stroke is that close.
 */
export function strokeNear(plot: Plot, tl: Timeline, at: Position, radiusMm: number, nearS?: number): number | null {
  let bestScore = Infinity, found: number | null = null;
  plot.layers.forEach((l, li) =>
    l.paths.forEach((p, pi) => {
      const start = tl.penS[li]?.[pi];
      if (p.length === 0 || start == null) return;
      const d = toPath(at, p);
      if (d > radiusMm) return;
      const score = nearS === undefined ? d : Math.abs(start - nearS);
      if (score < bestScore) (bestScore = score), (found = start);
    }),
  );
  return found;
}

// ---------------------------------------------------------------- clock

/**
 * The live clock: seconds since the machine started, read from the wall clock (not added up
 * frame by frame), so a background tab or a busy laptop doesn't fall behind. Elapsed is
 * `(now - startMs) / 1000 + offsetS`; while paused it stays at `pausedAtS`.
 */
export interface LiveClock {
  startMs: number;
  offsetS: number;
  pausedAtS: number | null;
}

export const clockStart = (nowMs: number, fromS = 0): LiveClock => ({ startMs: nowMs, offsetS: fromS, pausedAtS: null });

export const clockElapsed = (c: LiveClock, nowMs: number): number => c.pausedAtS ?? (nowMs - c.startMs) / 1000 + c.offsetS;

export const clockPause = (c: LiveClock, nowMs: number): LiveClock => (c.pausedAtS !== null ? c : { ...c, pausedAtS: clockElapsed(c, nowMs) });

export const clockResume = (c: LiveClock, nowMs: number): LiveClock => (c.pausedAtS === null ? c : clockStart(nowMs, c.pausedAtS));

/** Jump to `s` seconds, staying paused if it was. */
export const clockSeek = (c: LiveClock, s: number, nowMs: number): LiveClock => (c.pausedAtS !== null ? { ...c, pausedAtS: s } : clockStart(nowMs, s));

/** The start of the first pen change after `fromS`, up to and including `toS`; null if none. */
export function nextHold(tl: Timeline, fromS: number, toS: number): number | null {
  for (const e of tl.events) if (e.kind === "change" && e.startS > fromS && e.startS <= toS) return e.startS;
  return null;
}

// ---------------------------------------------------------------- identity

const contentKeys = new WeakMap<Plot, string>();
/**
 * Which plot on which machine Live is following. From the lines themselves, not the plot
 * object: a re-run that gives the same lines (Preview as exported, entering Plot mode) keeps
 * the same key, while a new pass order, new lines or another machine gives a new one.
 */
export function liveKey(plot: Plot, machineId: string): string {
  let k = contentKeys.get(plot);
  if (k === undefined) {
    // FNV-1a over the pass ids, stroke lengths and coordinates (to 1/1000 mm).
    let h = 0x811c9dc5;
    const mix = (x: number) => {
      h ^= x | 0;
      h = Math.imul(h, 0x01000193);
    };
    for (const l of plot.layers) {
      for (let i = 0; i < l.id.length; i++) mix(l.id.charCodeAt(i));
      mix(l.paths.length);
      for (const p of l.paths) {
        mix(p.length);
        for (const q of p) mix(Math.round(q[0] * 1000)), mix(Math.round(q[1] * 1000));
      }
    }
    contentKeys.set(plot, (k = `${plot.layers.length}:${(h >>> 0).toString(36)}`));
  }
  return `${k}:${machineId}`;
}
