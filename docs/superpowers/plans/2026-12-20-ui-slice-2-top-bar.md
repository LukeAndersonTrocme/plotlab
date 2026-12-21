# UI slice 2: one-line top bar and canvas trims Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the canvas back the rows above it (#202): the figures move into the setup chip and its ⓘ popover, messages share one slim notice line, the view switches and zoom become a floating tool row at the canvas's bottom-left, "Result" goes, and the top bar stays one line with the image name giving way first.

**Architecture:** The pure parts go in `setup.ts` (what the chip and its ⓘ say) and a new `notices.ts` (which messages the notice line shows, in what order), with unit tests. Three small components carry the UI: `NoticeLine.tsx`, a `Popover.tsx` used by the chip's ⓘ, and `CanvasTools.tsx` for the floating row. `App.tsx` loses the `.stats` row and the `.view-bar` and wires these in. Each task removes the old control in the same commit as it adds the new one, so nothing shows twice.

**Tech Stack:** React 18 + TypeScript, Vite, Vitest (pure functions, no DOM), Playwright smoke tests against a production build.

**Spec:** `docs/superpowers/specs/2026-12-20-image-first-ui-design.md`: sections "Top bar", "Canvas", and "Calls made after the builder check" (notices, pen changes and metres, the setup chip, the rest of the view bar, the image's file name). Issue #202, parent #199.

## Global Constraints

- Browser smoke tests run against a production build, never the dev server: `BASE=/plotlab/ pnpm exec vite build`, then `PORT=5299 node smoke/<name>.smoke.mjs` from `packages/web`.
- `pnpm typecheck` and `pnpm test` from the repo root pass after every task.
- Top bar order, from the spec: `plotlab ▾ · <title> · <image name> · ← → · Presets · [Design|Page|Plot] · ─── · <setup chip> ⓘ · Live · (Update) · Save · Checkpoints`. It never wraps, and no button is cut off.
- When the bar is short of room, the image name truncates first (full name in its tooltip), then the title. The chip's time and its ⓘ always stay (above the 960 px phone breakpoint, where the chip already leaves the bar).
- Clicking the chip still opens Page mode. Only the ⓘ opens the popover.
- The over-budget message keeps `role="alert"`.
- The notice line pushes the canvas down; it never covers the image. A long message expands on click.
- "Viewing: <name>" shows only when viewing one step, the source, one pen, or the four ink panels. The word "Result" is gone.
- Every toggle in the floating row has a tooltip and an `aria-label` with its full name: "Preview as exported", "Show pen-up travel", "Show source underneath". They are buttons with `aria-pressed`.
- Icons in this slice are small inline SVGs in one file (`icons.tsx`). Slice 7 swaps the icon set; don't add a package.
- Every animation is off under `prefers-reduced-motion` (the chip's working spinner becomes a still dot).
- Saved state (projects, checkpoints, bundles, recipe URLs) loads as before. The view state (`view.ts`) is unchanged.
- Public text says "bosny", never his first name.
- The phone layout (`PhoneViewer`) is unchanged.
- Each merge needs Luke's yes.

## Open question for Luke (asked before building)

- **Sample wording.** The top bar says "Sample image"; the main menu, Recent images and the canvas banner say "Sample picture". This plan uses **"Sample picture"** everywhere (`App.tsx:840` and manual §2.1) unless Luke prefers otherwise.

## Review Focus

1. **A target that isn't a plotter (Digital image, vector, Print prep):** the chip shows no time and no ⓘ time rows, the stroke count still shows when there are lines, and nothing crashes. Tested in Task 1 (`estimateDetails` returns `null`), smoke in Task 3.
2. **No lines at all (a failed run, or a recipe that ends in rasters):** no stroke count, no ⓘ, and the notice line shows only real messages. Tested in Task 1 (`strokes` null when `plot` is null), smoke in Task 3.
3. **A long multi-line notice** (a restored checkpoint with warnings): one line with an ellipsis until clicked; the × clears it; run warnings stay until the run changes. Tested in Task 2 (`canvasNotices` order and dismissable flags), smoke in Task 2.
4. **Escape with the ⓘ popover open:** it closes the popover only, with focus back on the ⓘ; the Checkpoints panel and the preset gallery stay as they were. Clicking the chip body still goes to Page mode. Smoke in Task 3.
5. **A narrow canvas (961 px window, sidebar open, Design mode, viewing a step):** the floating row wraps inside the canvas, never past its right edge, and its second line (layer chips) also stays inside. Smoke in Task 4.

---

## File structure

- `packages/web/src/setup.ts` (modify): `SetupSummary` gains `strokes`, `fmtMetres`, `estimateDetails`.
- `packages/web/src/notices.ts` (create): `canvasNotices`.
- `packages/web/src/Popover.tsx` (create): an anchored popover, fixed-positioned under its button (the top bar clips overflow, as `MainMenu.tsx:69` already handles).
- `packages/web/src/NoticeLine.tsx` (create): the slim line at the top of the canvas area.
- `packages/web/src/CanvasTools.tsx` (create): the floating tool row.
- `packages/web/src/icons.tsx` (create): `IconExported`, `IconTravel`, `IconSource`, `IconInfo`, each `(props: { size?: number }) => JSX.Element`, `aria-hidden`.
- `packages/web/src/Shell.tsx` (modify): `SetupChip` gains strokes, a status mark and the ⓘ.
- `packages/web/src/ZoomControls.tsx` (modify): `ZoomBar` loses its own absolute position (the row places it).
- `packages/web/src/PlotPanel.tsx` (modify): one "Drawn … · travel …" line under the Time breakdown.
- `packages/web/src/App.tsx` (modify): removes `.stats` (~954-985), the notice divs (~986-995) and `.view-bar` (~996-1048); wires the new parts; "Sample picture".
- `packages/web/src/styles.css` (modify): new rules; removes `.stats`, `.view-bar`, `.refining` and `.zoom-bar`'s positioning.
- `packages/web/test/setup.test.ts`, `packages/web/test/notices.test.ts`: unit tests.
- `packages/web/smoke/*.smoke.mjs` (modify): `.stats .big` and `.view-bar` selectors; new checks in `layout.smoke.mjs`.
- `docs/manual/en/02-editor.md`, `04-first.md`, `05-howto.md` (modify).

---

### Task 1: What the chip and its ⓘ say (setup.ts)

**Files:**
- Modify: `packages/web/src/setup.ts`
- Test: `packages/web/test/setup.test.ts`

**Interfaces:**
- Produces:
  - `SetupSummary.strokes: string | null`: "1 stroke" / "2,345 strokes" (`toLocaleString("en")`), null when there's no plot.
  - `setupSummary(r: Recipe, estimate: { totalS: number } | null, plot: Plot | null = null): SetupSummary`: the third argument is new and optional, so existing callers still compile.
  - `fmtMetres(mm: number): string`: "12.3 m" (one decimal, like the old stats row).
  - ```ts
    interface EstimateDetails {
      time: string;                 // "~17 min"
      traced: boolean;              // plot not ordered: show the caveat
      penChanges: number;
      drawn: string;                // fmtMetres of the summed drawLengthMm
      travel: string;               // fmtMetres of the summed travelLengthMm
      budget: { over: boolean; message: string } | null;  // from budgetCheck when target.budgetMin is set
    }
    estimateDetails(r: Recipe, plot: Plot | null, estimate: PlotEstimate | null): EstimateDetails | null
    ```
    Null unless the target is a plotter and both `plot` and `estimate` exist.

- [ ] **Step 1: Write the failing tests** in `setup.test.ts`, reusing its `recipe()` helper and a two-layer `Plot` literal.

```ts
it("setupSummary counts strokes across layers, singular for one, null without a plot", () => {
  expect(setupSummary(recipe(), null, plotOf([[p, p], [p]])).strokes).toBe("3 strokes");
  expect(setupSummary(recipe(), null, plotOf([[p]])).strokes).toBe("1 stroke");
  expect(setupSummary(recipe(), null, plotOf([Array(2345).fill(p)])).strokes).toBe("2,345 strokes");
  expect(setupSummary(recipe(), null).strokes).toBeNull();
});
it("fmtMetres: one decimal", () => {
  expect(fmtMetres(12345)).toBe("12.3 m");
  expect(fmtMetres(0)).toBe("0.0 m");
});
it("estimateDetails: time, caveat, pen changes, metres", () => {
  const e = { passes: [{ drawLengthMm: 1000, travelLengthMm: 500 }, { drawLengthMm: 2000, travelLengthMm: 0 }], penChanges: 1, penChangeS: 30, totalS: 754 };
  expect(estimateDetails(recipe(), { ...plotOf([[p]]), ordered: false }, e as PlotEstimate)).toEqual({
    time: "~13 min", traced: true, penChanges: 1, drawn: "3.0 m", travel: "0.5 m", budget: null,
  });
});
it("estimateDetails: budget message when the target has one, over or within", () => {
  const over = estimateDetails(recipe({ target: { kind: "plotter", budgetMin: 5 } }), plotOf([[p]]), est(754));
  expect(over?.budget?.over).toBe(true);
  expect(estimateDetails(recipe({ target: { kind: "plotter", budgetMin: 60 } }), plotOf([[p]]), est(754))?.budget?.over).toBe(false);
});
it("estimateDetails: null for other targets, or without a plot or estimate", () => {
  expect(estimateDetails(recipe({ target: { kind: "raster" } }), plotOf([[p]]), est(60))).toBeNull();
  expect(estimateDetails(recipe(), null, est(60))).toBeNull();
  expect(estimateDetails(recipe(), plotOf([[p]]), null)).toBeNull();
});
```

`plotOf(layers)` and `est(totalS)` are small helpers at the top of the test file; shape the target literals to whatever `recipe()` and the `Target` type accept.

- [ ] **Step 2:** Run `pnpm --filter @plotlab/web exec vitest run test/setup.test.ts`. Expected: FAIL (`fmtMetres`, `estimateDetails` not exported; `strokes` undefined).
- [ ] **Step 3: Implement** in `setup.ts`. `budget` comes from `budgetCheck` in `@plotlab/machines` (keep only `over` and `message`).
- [ ] **Step 4:** Same command, then `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): setup summary strokes, estimate details (slice 2)`

---

### Task 2: The notice line

**Files:**
- Create: `packages/web/src/notices.ts`, `packages/web/src/NoticeLine.tsx`, `packages/web/test/notices.test.ts`
- Modify: `packages/web/src/App.tsx` (~956-995), `packages/web/src/styles.css`, `packages/web/smoke/layout.smoke.mjs`, `packages/web/smoke/bundle.smoke.mjs`

**Interfaces:**
- Consumes: `EstimateDetails` (Task 1).
- Produces:
  - ```ts
    interface CanvasNotice { key: string; text: string; kind: "alert" | "warning" | "notice"; dismissable: boolean }
    canvasNotices(input: { budget: EstimateDetails["budget"]; warnings: string[]; notLines: string | null; notice: string | null }): CanvasNotice[]
    ```
    Order: the over-budget alert first (only when `budget.over`; text `⚠ Over budget: <message>`, kind "alert"), then run warnings, then `notLines`, then `notice` (kind "notice", the only dismissable one). A within-budget message is not a notice (it goes in the ⓘ, Task 3). Repeated warning text shows once. Keys: "budget", `w:<text>`, "notlines", "notice".
  - `NoticeLine(props: { items: CanvasNotice[]; onDismiss(): void })`: renders nothing for an empty list.

- [ ] **Step 1: Write the failing tests** in `notices.test.ts`:

```ts
it("over-budget first, then warnings, not-lines, the notice; only the notice dismisses", () => {
  const n = canvasNotices({ budget: { over: true, message: "about 2× the 30 min budget; …" }, warnings: ["w1"], notLines: "2 layers aren't lines yet", notice: "Saved" });
  expect(n.map((x) => [x.kind, x.dismissable])).toEqual([["alert", false], ["warning", false], ["warning", false], ["notice", true]]);
  expect(n[0]!.text).toBe("⚠ Over budget: about 2× the 30 min budget; …");
});
it("within budget, no warnings, no notice: nothing", () => {
  expect(canvasNotices({ budget: { over: false, message: "within" }, warnings: [], notLines: null, notice: null })).toEqual([]);
});
it("keys stay distinct for repeated warnings text", () => {
  // duplicates are dropped, so React keys never clash
  expect(canvasNotices({ budget: null, warnings: ["a", "a"], notLines: null, notice: null })).toHaveLength(1);
});
```

- [ ] **Step 2:** Run `pnpm --filter @plotlab/web exec vitest run test/notices.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `notices.ts`, then `NoticeLine.tsx`.** Markup: `<div className="notice-line">` holding one `<div className="notice notice-<kind>">` per item, `role="alert"` on the alert. Each row is one line (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`); clicking the row toggles a `.open` class that shows the full `pre-wrap` text (keyboard: the row is a `button`-like element with `tabIndex={0}`, `aria-expanded`, Enter/Space toggles). The dismissable row ends with a `×` button (`aria-label="Dismiss"`, `stopPropagation`) that calls `onDismiss`. Keep the text in a `<span className="notice-text">` so smokes can read it without the ×.
- [ ] **Step 4: Wire into App.** The line sits between the top of `section.view` and the canvas, in normal flow (it pushes the canvas down). Feed it `estimateDetails(...)?.budget`, `run.warnings`, `notLinesNotice(notLines)` (when plotter and any), `notice`; `onDismiss={() => setNotice(null)}`. Remove the two notice blocks and the budget span from `.stats` (the big time stays there until Task 3). Set the expanded row back to closed when its text changes.
- [ ] **Step 5: Smoke.** In `layout.smoke.mjs` and `bundle.smoke.mjs`, read notice text from `.notice .notice-text` where a check compares text with `startsWith`/`===`; `includes`/regex checks on `.notice` keep working. Add to `layout.smoke.mjs` (after a checkpoint restore, which makes a long notice): the row's height is one line (≤ 32 px) before a click and taller after; clicking × removes it; the `.canvas-frame` top moves up by the row's height when it goes.
- [ ] **Step 6:** `pnpm typecheck && pnpm test`, build, run `layout.smoke.mjs` and `bundle.smoke.mjs`. Expected: PASS apart from the known "a lane step's thumbnail is 2×2 too" failure.
- [ ] **Step 7: Commit** `feat(web): one slim notice line over the canvas (slice 2)`

---

### Task 3: The setup chip carries the figures; the stats row goes

**Files:**
- Create: `packages/web/src/Popover.tsx`, `packages/web/src/icons.tsx` (`IconInfo` now; Task 4 adds the rest)
- Modify: `packages/web/src/Shell.tsx`, `packages/web/src/App.tsx` (header ~925, `.stats` ~954-985, `projectName` ~840), `packages/web/src/PlotPanel.tsx` (~116), `packages/web/src/styles.css` (chip rules ~95-108, media queries ~299-329), every `packages/web/smoke/*.smoke.mjs` that waits on `.stats .big`, `docs/manual/en/02-editor.md`

**Interfaces:**
- Consumes: `SetupSummary.strokes`, `estimateDetails`, `fmtMetres` (Task 1).
- Produces:
  - `Popover(props: { anchor: RefObject<HTMLElement>; open: boolean; onClose(): void; label: string; children: ReactNode })`: `role="dialog"`, `aria-label={label}`, `position: fixed` under the anchor's rect (right-aligned to it when it would run off the window). Escape and a pointerdown outside both close it; Escape calls `stopPropagation` and `preventDefault` and puts focus back on the anchor. It renders nothing when closed.
  - `SetupChip(props: { summary: SetupSummary; details: EstimateDetails | null; status: "working" | "refining" | null; onOpen(): void })`. The component returns a `<span className="setup">` holding the chip `button` and, when `details` is non-null, a sibling `button.setup-info` (`aria-label="About the time estimate"`, `aria-expanded`, `aria-haspopup="dialog"`). A button can't sit inside a button.

- [ ] **Step 1: The chip.** Inside `.setup-chip`, after the time: `<span className="strokes">` with `summary.strokes` (and a `.sep` before it). The status mark, when `status` is set, is `<span className="chip-status" role="status" aria-label="Working…" | "Low-res preview…">` with a CSS ring spinner (a still dot under reduced motion). When `details?.budget?.over`, the `.time` gets class `over-budget` (warn colour). When `details?.traced`, the ⓘ gets class `attn` (accent colour) so the caveat has a visible cue.
- [ ] **Step 2: The ⓘ popover** lists, in order: `Time ~17 min` (with `Traced order: add Stroke order in Design for a better estimate.` under it when `traced`), `Strokes`, `Pen changes` (only when > 0), `Drawn`, `Pen-up travel`, and the budget message when there is one (`Within the 30 min budget (45%)` or the over message, capitalised). It's a `<dl className="setup-pop">`.
- [ ] **Step 3: Wire into App and remove `.stats`.** `summary = setupSummary(recipe, run.estimate, run.error ? null : plot)`; `status = run.refining ? "refining" : run.busy ? "working" : null`. Delete the whole `.stats` div; the Preview-as-exported and Show-pen-up-travel checkboxes move temporarily to the `.view-bar` (Task 4 replaces both). Set `projectName` to "Sample picture" (pending Luke's answer above).
- [ ] **Step 4: Plot's Time panel** gets one line under the breakdown: `<p className="hint metres">Drawn {drawn} · pen-up travel {travel}</p>` from `estimateDetails`.
- [ ] **Step 5: CSS.** The chip drops parts in this order as the bar narrows: pens (≤ 1760 px, as now), then strokes and machine (≤ 1360 px), then orientation (≤ 1240 px). The time, the status mark and the ⓘ never drop. Remove `.stats` and `.refining` rules. Spinner animation sits under the existing `prefers-reduced-motion` block's reach.
- [ ] **Step 6: Smoke.** Replace every wait on `.stats .big` with `.setup-chip .time` using `{ state: "attached" }` (at 960 px the chip is `display: none`, and a plain wait would hang). Replace text reads of `.stats .big` with `.setup-chip .time`; `estimate-reload.smoke.mjs:65`'s strokes check reads `.setup-chip .strokes`. In `layout.smoke.mjs` add: (a) the ⓘ opens a popover listing "Drawn" and "Pen-up travel"; Escape closes it with focus back on the ⓘ, and the Checkpoints panel, opened beforehand, is still open; (b) clicking the chip body still opens Page mode; (c) with Machine set to Digital image (Page mode), the chip shows no `.time`, no `.setup-info`, and still shows `.strokes`; (d) the existing 961–1900 px sweep also requires the ⓘ to be visible and inside the bar.
- [ ] **Step 7: Manual §2.1 and §2.2** (`02-editor.md`): the chip now ends with the stroke count; the ⓘ next to it shows pen changes, metres drawn and travel, and the budget; the canvas no longer has a line of figures. Name the sample "Sample picture".
- [ ] **Step 8:** `pnpm typecheck && pnpm test`, build, run every smoke file. Expected: PASS apart from the known failure.
- [ ] **Step 9: Commit** `feat(web): figures move into the setup chip and its ⓘ (slice 2)`

---

### Task 4: The floating tool row; "Result" goes

**Files:**
- Create: `packages/web/src/CanvasTools.tsx`
- Modify: `packages/web/src/icons.tsx`, `packages/web/src/App.tsx` (`.view-bar` ~996-1048, `ZoomBar` ~1113), `packages/web/src/ZoomControls.tsx`, `packages/web/src/styles.css` (`.view-bar` ~238-240, `.zoom-bar` ~172-175), `packages/web/smoke/layout.smoke.mjs` (every `.view-bar` and `Compare stages` selector), `docs/manual/en/02-editor.md`, `04-first.md`, `05-howto.md`

**Interfaces:**
- Consumes: `ZoomBar` (unchanged props).
- Produces: `CanvasTools(props: { children: ReactNode; second?: ReactNode })`: a `<div className="canvas-tools" role="toolbar" aria-label="View">` absolutely placed at the canvas frame's bottom-left (`left: 8px; bottom: 8px; max-width: calc(100% - 16px)`), its first line `.tools-main` (flex, wraps) and an optional `.tools-second` line under it. App fills the slots; the component only lays them out.

- [ ] **Step 1: Contents, in order** (App builds them; these rules come from today's `.view-bar` at ~996-1047):
  - Compare **off**, first line: in Design, the view label when there is one (`Viewing: <strong>…</strong>` + **Show final**, or the four-panels title without Show final), then a **Compare** text button (`aria-pressed`, the old title). In Plot with a solo pen: `Showing only <strong>pen</strong>` + **All pens**. Then the icon toggles: Preview as exported (always), Show pen-up travel (plotter and not as exported), Show source underneath (not inspecting the source). Then `ZoomBar`.
  - Second line, only when it applies: `InkViewBar` and the layer chips (when `viewLayers.length > 1`).
  - Compare **on**: the first line is the sliders hint (`Sliders for <strong>…</strong>` or `shiftHint`), `CompareBar`, a **Done comparing** button (calls the same `toggleCompare`), then `ZoomBar`. No view toggles, no second line.
  - Nothing reads "Result" any more.
- [ ] **Step 2: Icons.** `IconExported` (a page with a corner fold), `IconTravel` (a dashed curve), `IconSource` (two stacked squares), 16 px, `stroke="currentColor"`. The toggles are `<button className="tool-toggle" aria-pressed={…} aria-label="Preview as exported" title="Preview as exported: <the old tooltip text>">`.
- [ ] **Step 3: Remove** the `.view-bar` div and its CSS. `ZoomBar` loses `position/right/bottom/box-shadow` (the row has them); keep its class and `.zoom-fit` so the zoom smoke selectors still work.
- [ ] **Step 4: Smoke.** In `layout.smoke.mjs`, `.view-bar` becomes `.canvas-tools`, `button:has-text('Compare stages')` becomes `.canvas-tools button:has-text('Compare')` for turning on and `button:has-text('Done comparing')` for turning off, the Show source / travel checkbox reads become `button[aria-label="…"]` with `aria-pressed`, and line ~900's "Result" check becomes "the row has no Viewing label". Add: (a) at 1280 px with nothing selected, `.canvas-tools` text contains neither "Result" nor "Viewing"; (b) at 961 px in Design, viewing a step, with a split CMYK recipe so layer chips show, every `.canvas-tools` child's right edge ≤ the `.canvas-frame`'s right edge; (c) each tool toggle has an `aria-label` and a `title`.
- [ ] **Step 5: Manual.** §2.2 "The canvas": the switches are now icons in a row at the bottom-left of the canvas, with the zoom; name each by its tooltip. Replace "Compare stages" with "Compare" (and "Done comparing" for leaving) in `02-editor.md`, `04-first.md` (steps 4, 7) and `05-howto.md` (~10-32). "Tick Show pen-up travel / Preview as exported / Show source underneath" becomes "Turn on …".
- [ ] **Step 6:** `pnpm typecheck && pnpm test`, build, run every smoke file. Expected: PASS apart from the known failure.
- [ ] **Step 7: Commit** `feat(web): floating tool row replaces the view bar (slice 2)`

---

### Task 5: The image gets the rows: 1200 × 750 check

**Files:**
- Modify: `packages/web/smoke/layout.smoke.mjs`, `packages/web/src/styles.css` (only if a check fails)

- [ ] **Step 1: Add the check** at 1200 × 750, sample picture, Design mode, no notices: the header is one line (`header.top` height ≤ 48 px), and `.canvas-frame`'s top is within 4 px of `header.top`'s bottom plus `section.view`'s top padding (nothing sits between them). Put the `svg.preview` height and its share of the window height in the check's message, so the PR can quote it against main (measure main the same way once, by hand, and note both numbers in the commit body).
- [ ] **Step 2:** Build and run `layout.smoke.mjs`. If a check fails, fix spacing in `styles.css`; don't change the strip (that's slice 4).
- [ ] **Step 3: Commit** `test(web): canvas gets the rows back at 1200 × 750 (slice 2)`
