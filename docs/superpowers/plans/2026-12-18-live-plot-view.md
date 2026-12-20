# Live Plot View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Live mode in Plot mode that replays the plot in real time from the machine's time estimate (grey plot underneath, drawn part on top, moving pen head), started by hand when the plotter starts. Issue #188.

**Architecture:** A pure timeline module turns (plot, machine profile) into timed events that add up exactly to `estimatePlot`'s total, and cuts the plot at any elapsed second. A pure wall-clock module handles start/pause/seek/pen-change holds. `PlotPanel` gets the controls; `StageView` gets a grey "ghost" of the whole plot; `App` wires them, as it does for today's Play animation.

**Tech Stack:** TypeScript, React, Vitest, Playwright smoke tests (production build), pnpm monorepo (`@plotlab/engine`, `@plotlab/machines`, `packages/web`).

**Spec:** `docs/superpowers/specs/2026-12-18-live-plot-view-design.md`

## Global Constraints

- Live mode never edits the recipe and never makes a Back step (view state only, like Play).
- The demo Play (`PLAY_MS` = 12 s, `framePlot`, `usePlayback`) keeps working unchanged.
- Live speed is real time (1×), from the selected machine profile (`builtinMachines[recipe.machine]`).
- The timeline's total equals `estimatePlot(plot, m).totalS` (to 1e-9).
- The clock is wall-clock based (`performance.now()`), not frame-accumulated.
- Plain-language UI copy, in the manual's voice. In public text the artist is "bosny", lowercase.
- Smoke tests run against a production build (`pnpm build`, `vite preview --port 5199`, path `/plotlab/`); never the dev server.

## Review Focus

- **Tab in background / laptop busy:** on return, Live shows the right place for the elapsed wall time, not where it was when frames stopped. (Task 2 test `elapsed follows wall time across a gap`.)
- **Recipe or plot changes during Live** (a re-run, a pass-order move, a machine change): Live stops and says so, rather than replaying a different plot against the old clock. (Task 4 test `liveKey changes when plot or machine changes`.)
- **Dots and zero-length strokes** (stipple, halftone): each still takes pen down + up time and turns dark when reached. (Task 1 test `a dot turns dark after its pen time`.)
- **It's here clicked far from any line:** nothing changes (no jump to a random stroke). (Task 1 test `strokeNear returns null beyond the radius`.)
- **Leaving Plot mode or switching to one pen (solo) during Live:** Live stops; the canvas returns to the normal view. (Task 4, wired in `App` and covered by the smoke test.)

---

### Task 1: Timeline (pure)

**Files:**
- Modify: `packages/machines/src/estimate.ts` (export per-segment stroke times)
- Create: `packages/web/src/liveplot.ts`
- Test: `packages/machines/test/estimate.test.ts` (add), `packages/web/test/liveplot.test.ts` (new)

**Interfaces:**
- Produces, in `@plotlab/machines` (re-export from `index.ts`):
  `strokeSegmentTimes(path: Position[], vMax: number, accel: number, cornerSpeedFactor: number): { pts: Position[]; times: number[] }`
  (`pts` = path with repeated points dropped; `times[i]` = seconds for `pts[i]→pts[i+1]`). `strokeTime` becomes the sum of `times`.
- Produces, in `liveplot.ts`:
  ```ts
  type LiveEvent =
    | { kind: "travel"; layer: number; from: Position; to: Position; startS: number; durS: number }
    | { kind: "pen"; layer: number; at: Position; startS: number; durS: number }        // down + up of one stroke
    | { kind: "draw"; layer: number; path: number; pts: Position[]; cumS: number[]; startS: number; durS: number }
    | { kind: "change"; layer: number; startS: number; durS: number };                    // before pass `layer`
  interface Timeline { events: LiveEvent[]; totalS: number }
  function buildTimeline(plot: Plot, m: MachineProfile): Timeline
  interface LiveFrame { plot: Plot; head: { layerId: string; at: Position; down: boolean } | null; changeTo: string | null; pass: number }
  function frameAt(plot: Plot, tl: Timeline, s: number): LiveFrame
  function strokeNear(plot: Plot, tl: Timeline, at: Position, radiusMm: number): number | null  // start second of nearest stroke's pen event
  ```
- Mirror `estimateLayer`/`estimatePlot` exactly: each pass starts at `[0,0]`; per non-empty stroke: travel (`moveTime(d, travelMmS, accel)`), pen (`downS + upS`, placed before the draw), draw (`strokeSegmentTimes`); travel home at the end of each pass; one `change` (`pen.changeS`) before every drawing pass after the first.

- [ ] **Step 1: Write failing tests**
  - `estimate.test.ts` › `strokeSegmentTimes sums to strokeTime`: for an L-shaped path and a 1 mm circle of 64 chords, `sum(times)` ≈ `strokeTime(...)` (1e-12).
  - `liveplot.test.ts` (reuse the two-pass `plot` fixture from `plotmode.test.ts`, `getMachine("generic")`):
    - `total equals estimatePlot`: `buildTimeline(plot,m).totalS` ≈ `estimatePlot(plot,m).totalS` (1e-9); also for a plot with an empty layer.
    - `nothing drawn at 0, everything at total`: `frameAt(...,0).plot` has no paths; `frameAt(...,total).plot === plot`, `head === null`.
    - `head moves along the stroke`: at the midpoint second of the first `draw` event of a straight 10 mm stroke, head `down === true` and its x is strictly between 0 and 10 and ≈ 5 (symmetric profile).
    - `travel is pen up`: during a `travel` event, `head.down === false`.
    - `a dot turns dark after its pen time`: the dot `[[50,50]]` is absent just before its pen event ends and present right after.
    - `pen change reports the next pen`: during the `change` event, `changeTo === "dark"` and all of layer `light` is drawn.
    - `strokeNear returns the stroke's start`: a point 0.2 mm from the dark 20 mm stroke with radius 2 returns that stroke's pen-event `startS`.
    - `strokeNear returns null beyond the radius`: a point 30 mm from every line returns `null`.
- [ ] **Step 2: Run** `pnpm -F @plotlab/machines test && pnpm -F @plotlab/web test -- liveplot` — expect FAIL (missing exports).
- [ ] **Step 3: Implement** `strokeSegmentTimes` (refactor `strokeTime` to call it), then `liveplot.ts`. `frameAt`: binary search events by `startS`; earlier events fully drawn; inside a `draw` event, find the segment in `cumS` and interpolate linearly by time; reuse the cut-path idea from `plotmode.ts` (copy the small helper, don't export from plotmode). Cache the timeline per plot with a `WeakMap<Plot, Map<string, Timeline>>` keyed by machine id.
- [ ] **Step 4: Run** the same command — expect PASS; then `pnpm -r typecheck`.
- [ ] **Step 5: Commit** `feat(web): live plot timeline from the time estimate (#188)`.

### Task 2: Live clock (pure)

**Files:**
- Modify: `packages/web/src/liveplot.ts`
- Test: `packages/web/test/liveplot.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface LiveClock { startMs: number; offsetS: number; pausedAtS: number | null }
  function clockStart(nowMs: number, fromS?: number): LiveClock
  function clockElapsed(c: LiveClock, nowMs: number): number         // seconds; frozen while paused
  function clockPause(c: LiveClock, nowMs: number): LiveClock
  function clockResume(c: LiveClock, nowMs: number): LiveClock
  function clockSeek(c: LiveClock, s: number, nowMs: number): LiveClock  // keeps paused state
  function nextHold(tl: Timeline, fromS: number, toS: number): number | null  // startS of the first `change` event in (fromS, toS]
  ```

- [ ] **Step 1: Write failing tests**
  - `elapsed follows wall time across a gap`: start at 1000 ms; `clockElapsed(c, 61000)` === 60.
  - `pause freezes, resume continues`: pause at 10 s elapsed, read at +30 s wall → 10; resume, +5 s → 15.
  - `seek sets elapsed and keeps pause`: seek a paused clock to 42 → elapsed 42 and still paused.
  - `nextHold finds the pen change`: for the two-pass fixture, `nextHold(tl, 0, tl.totalS)` equals the `change` event's `startS`; `nextHold(tl, changeStart, total)` is `null`.
- [ ] **Step 2: Run** `pnpm -F @plotlab/web test -- liveplot` — expect FAIL.
- [ ] **Step 3: Implement** in `liveplot.ts`.
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `feat(web): live plot clock with pause, seek and pen-change holds (#188)`.

### Task 3: Ghost plot under the live frame

**Files:**
- Modify: `packages/web/src/StageView.tsx`, `packages/web/src/styles.css`
- Test: `packages/web/test/stageview.test.tsx` only if the repo already renders components in vitest; otherwise covered by Task 4's smoke test.

**Interfaces:**
- Produces: `StageView` prop `ghost?: Plot | null` — drawn first, every layer as one `<path>` with class `ghost`, stroke `var(--ghost-line)` (light grey, ~`#c8c8c8`; dark-theme value if the stylesheet has one), the ink's width, no chisel, no travel. `head` gains optional `down?: boolean`; `down === false` draws the circle hollow (stroke only).

- [ ] **Step 1:** Add the prop and CSS variable; existing call sites pass nothing, so nothing else changes.
- [ ] **Step 2: Run** `pnpm -F @plotlab/web test && pnpm -r typecheck` — expect PASS.
- [ ] **Step 3: Commit** `feat(web): StageView ghost plot and pen-up head (#188)`.

### Task 4: Live controls and wiring, smoke test, manual

**Files:**
- Create: `packages/web/src/useLive.ts`
- Modify: `packages/web/src/PlotPanel.tsx` (the "Watch it plot" section), `packages/web/src/App.tsx` (~lines 680–700 and the `StageView`/`PlotPanel` props), `packages/web/src/styles.css`
- Create: `packages/web/smoke/live-plot.smoke.mjs`
- Modify: `docs/manual/en/05-howto.md` (new how-to "Follow a plot while it runs"), `docs/manual/en/07-limits.md` (estimate-based; reordering must be off)
- Test: `packages/web/test/liveplot.test.ts` (`liveKey`)

**Interfaces:**
- Consumes: Task 1 `buildTimeline`, `frameAt`, `strokeNear`; Task 2 clock functions; Task 3 `ghost`, `head.down`.
- Produces:
  - `liveKey(plot: Plot, machineId: string): string` in `liveplot.ts` (changes when the plot object or machine changes; use a WeakMap object id + machine id).
  - `useLive(plot: Plot | null, machine: MachineProfile, active: boolean)` returning `{ on, running, elapsedS, totalS, frame: LiveFrame | null, changeTo: string | null, stoppedNote: string | null, start(), pause(), resume(), stop(), penSwapped(), armHere(), hereAt(p: Position) }`. Ticks with `requestAnimationFrame` only while running; reads `clockElapsed`; on reaching `nextHold` it seeks to the hold, pauses, and sets `changeTo`; `penSwapped()` seeks to the end of that `change` event and resumes. Stops (with `stoppedNote` "The plot changed, so Live stopped.") when `liveKey` changes, and silently when `active` goes false.
  - Requests a screen wake lock while running (`navigator.wakeLock?.request("screen")`, errors ignored), released on pause/stop.

- [ ] **Step 1: Write failing test** `liveKey changes when plot or machine changes`: same plot + same machine → equal; a new plot object → different; same plot, other machine id → different.
- [ ] **Step 2: Implement** `liveKey`, `useLive`, then the UI:
  - In "Watch it plot", when the target is Plotter: a **Live** button next to Play. In Live: **Start** (before starting) → then **Pause/Resume**, **It's here**, **Stop**; a progress bar (`elapsed / total`), "12 min of 47 · 35 min left" (`fmtTime`), and, when held, "Swap to <pen name>, then press **Pen swapped**." The scrubber and Play are hidden while Live is on.
  - Hint under Start: "Press Start the moment the plotter starts. This follows plotlab's time estimate, so it can drift: tap **It's here**, then the line the pen is on, to catch up."
  - `App.tsx`: while Live is on, the canvas shows `ghost = plot` (whole plot, all pens), `plot = live.frame.plot`, `head` from the frame with the pen's colour and `down`; solo is ignored, and choosing a pen in the pass strip stops Live. While It's here is armed, a click on the canvas maps to paper mm (reuse the existing zoom/stage coordinate mapping) and calls `hereAt` with radius `max(2, 3 × ink width)` mm.
- [ ] **Step 3: Run** `pnpm -F @plotlab/web test && pnpm -r typecheck` — expect PASS.
- [ ] **Step 4: Smoke test** `live-plot.smoke.mjs`, same harness as `paper-size.smoke.mjs`: load the sample, go to Plot mode, press Live → Start; assert a `.ghost` path exists and the drawn `<path>` length grows between two reads 1.5 s apart; Pause → length unchanged after 1 s; switch to Design mode → `.ghost` gone. Run `pnpm build`, then the smoke test 3 times in a row — expect PASS each time.
- [ ] **Step 5: Manual** — how-to "Follow a plot while it runs" (Live → Start with the machine; Pause with the machine's pause; pen swaps; It's here; Bantam's software: turn path reordering off so it plots in plotlab's order). Limits: the view is an estimate, as good as the machine profile's speeds (NextDraw speeds are still guesses, `untested`).
- [ ] **Step 6: Commit** `feat(web): Live mode in Watch it plot (#188)`.

---

## Self-review notes

- Spec coverage: grey + black + head (Tasks 1, 3, 4); estimate timing (1); Start/progress/time left (4); Pause (2, 4); It's here (1, 4); pen-change hold (1, 2, 4); wall clock (2); never edits recipe (4, view state only); demo Play unchanged (no edits to `framePlot`/`usePlayback`); wake lock (4).
- Calls made here (not in the spec): drawn part uses each pen's colour (spec allowed black or the pen's colour; colour matters for multi-pen); solo is ignored during Live; any plot or machine change stops Live with a note.
