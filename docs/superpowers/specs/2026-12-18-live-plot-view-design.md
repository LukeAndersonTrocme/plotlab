# Live plot view: design (short)

Date: 2026-12-18. Status: approved by Luke 2026-12-18 (option 1). Issue #188.

## Why

At the first real test prints (meeting 4), Luke wanted to see where a plot is while it
runs: the plot preview drawing itself in real time, pen moving along each stroke, in step
with the machine. Luke drives the NextDraw 1117 from the Neo with Bantam's software
(Inkscape extension now, their CLI soon), so plotlab does not control the machine. The
view is an estimate from plotlab's time model, re-synced by hand when it drifts.

## Goals

- In Plot mode, a **Live** mode of the existing plot-order animation: the whole plot shown
  in light grey, the drawn part in black on top, the pen head moving along the current
  stroke at the machine's estimated speed.
- Timing comes from the machine profile's time estimate, so travel moves, pen up/down,
  acceleration and corner slow-downs take real time on screen.
- Start the clock when the machine starts. Progress bar and time left.
- **Pause / resume** (the machine has a pause button; the clock must stop with it).
- **It's here:** click/tap a point on the plot to re-sync the clock to that stroke.
- Multi-pen plots: when the clock reaches a pass change, stop and prompt "Swap to <pen>",
  resume on confirm (matches the pen-change pause the machine software makes).

## Non-goals

- plotlab driving the machine (NextDraw via EBB/Web Serial, GCC via WebUSB): separate,
  later. When it exists, the same view takes real progress instead of the clock.
- Watching from a second device (phone). The view runs in the browser that holds the recipe.
- A separate full-screen plotting screen (option 2, rejected: duplicates the preview and
  adds GUI while we are trying to reduce crowding).

## Anti-goals

- Live mode must never edit the recipe (same rule as Play today).
- The demo Play (fixed 12 s, `PLAY_MS`) keeps working as it does.

## Approaches considered

1. **Live mode on the existing Play animation (picked).** Reuses `framePlot` /
   `usePlayback` / the plot preview and `@plotlab/machines` estimate. Small.
2. Separate full-screen plotting screen. Cleaner across-the-room monitor, but duplicate
   preview code and more GUI.
3. Wait for direct machine control for exact position. Blocks on a multi-week project.

## How it works today

- `packages/web/src/plotmode.ts`: `framePlot(plot, t)` cuts the plot at fraction `t` of the
  total *pen-down length* (plus a 0.5 mm landing per stroke). `advance`/`PLAY_MS` play it in
  a fixed 12 s. The undrawn part is not shown.
- `packages/web/src/PlotPanel.tsx`: `usePlayback` (t, play, pause, scrub) and the sidebar.
- `packages/machines/src/estimate.ts`: `strokeTime`, `moveTime`, `estimateLayer`,
  `estimatePlot` give per-stroke draw time, travel and pen times from the profile.

## Design

- **Time timeline.** Build, once per (plot, machine), a list of events in plot order:
  pen down, stroke draw (duration from `strokeTime`), pen up, travel (`moveTime` over the
  jump), pen change at pass boundaries. Cumulative seconds give a map from elapsed time to
  (layer, stroke, distance along stroke), using the same trapezoid profile so the head
  slows into corners. It must sum to the same total as `estimatePlot` (test this).
- **Frame.** A time-based variant of `framePlot` (or `framePlot` taking a timeline) cuts
  the plot at elapsed seconds. During travel the head moves along the jump, pen up.
- **Rendering.** Live mode draws the full plot in light grey underneath, the cut plot in
  black (or the pen's colour) on top, and the pen head.
- **Clock.** Wall-clock based (`performance.now()` minus start, minus paused time), not
  frame-accumulated, so a background tab does not fall behind. Real-time speed (1×).
- **Controls** in the Plot sidebar: Live toggle / Start, Pause/Resume, progress bar with
  elapsed and time left, It's here (next click on the preview snaps to the nearest stroke
  and sets the clock to that stroke's start), Stop.
- **Pass change.** Clock stops at a pen change and shows the swap prompt.

## Left to the builder

- Exact control placement and wording in the Plot sidebar (keep it compact).
- Whether Live is a separate hook or a mode of `usePlayback`.
- Nearest-stroke hit-testing approach for It's here.
- Whether the wake lock API keeps the laptop screen on during Live (nice to have).

## Related, filed separately (not in this design)

From the meeting-4 notes: Turing centerline looking pixelated (0/45/90 degree segments)
and better defaults; Finlay preset (stipple → cross-hatch → lines → solid) and stipple on
black; tone by line weight and count, not spacing only; joining strokes whose ends are
within about a pen width instead of lifting; Sharpie pressure note for the manual;
GCC Send button and plotlab driving the NextDraw directly; frame trace / corner ticks
zero step; GUI crowding.
