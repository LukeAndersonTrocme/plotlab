# UI slice 3: edge knobs to hide bars Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the top bar, the sidebar and the bottom strip each slide away behind a small knob, with F toggling them all and the choice remembered per mode (#203). The Checkpoints panel becomes an overlay, and the mode switch's highlight glides.

**Architecture:** The pure parts go in a new `bars.ts` (which bars a mode has, the hidden state per mode, F's rule, reading and writing localStorage), plus an `"bars"` shortcut in `keys.ts`, all unit-tested. A small `EdgeKnob` component (in `Shell.tsx`) renders one knob. `App.tsx` holds the hidden state, sets `data-hide-*` attributes on `.app`, and marks hidden bars `inert`. CSS does the slide. The checkpoint panel and the pill glide are CSS plus a few lines of React each.

**Tech Stack:** React 18 + TypeScript, Vite, Vitest (pure functions, no DOM), Playwright smoke tests against a production build.

**Spec:** `docs/superpowers/specs/2026-12-20-image-first-ui-design.md`: sections "Edge knobs (layout A)", "Motion" (pill glide, knob slide), "Calls made after the builder check" (the Checkpoints panel is not a knob bar), "Left to the builder" (knob storage). Issue #203, parent #199.

## Global Constraints

- Browser smoke tests run against a production build, never the dev server: `BASE=/plotlab/ pnpm exec vite build`, then `PORT=5299 node smoke/<name>.smoke.mjs` from `packages/web`.
- `pnpm typecheck` and `pnpm test` from the repo root pass after every task.
- Bars per mode: Design has top, side and strip (the step strip); Page has top and side; Plot has top, side and strip (the passes strip, which only shows when the plot has layers).
- "F toggles all the bars in the current mode, except while typing. If any bar is showing, F hides them all; otherwise it shows them all." A bar that isn't on screen (Plot's strip with no layers) doesn't count as showing.
- "Which bars are hidden is remembered per mode (Design, Page, Plot) in localStorage, and survives a reload." Missing or broken storage falls back to every bar shown.
- "The knobs are buttons: keyboard-focusable, with aria-labels and aria-expanded."
- "While the top bar is hidden, its knob stays at the very top edge. Nothing else floats over the image except the floating tool row."
- "Knob slide: a bar and the canvas animate together (about 250 ms)." Every animation is off under `prefers-reduced-motion` (the existing block at `styles.css:529` already zeroes transitions; check nothing escapes it).
- "The Checkpoints panel is not a knob bar. S opens and closes it as now, and F closes it as well. It overlays from the right, over the sidebar, whether or not the sidebar is hidden."
- "Pill glide: the highlight in Design/Page/Plot slides to the chosen mode." Only the mode switch in this slice; the other segmented switches wait for the slices that restyle them.
- A hidden bar takes no keyboard focus (`inert`), and its controls can't be reached by Tab.
- The header at 1200 × 750 stays ≤ 48 px tall, and the drawing ≥ 419 px tall with every bar shown (slice 2's floor).
- Saved state (projects, checkpoints, bundles, recipe URLs) loads as before. Bar state lives under its own localStorage key, never in the recipe or the view block.
- The phone layout (`PhoneViewer`, below 700 px) is unchanged.
- Public text says "bosny", never his first name.
- A UI change updates the manual (`docs/manual/en`) in the same PR; `scripts/manual-shots.mjs` keeps working.
- Each merge needs Luke's yes.

## Decisions this plan makes (for Luke to check)

- **Where the knobs sit.** Each knob is a small tab (about 36 × 14 px; 14 × 36 on the sidebar) on the bar's inner edge, sticking into the canvas: the top bar's knob centred on the canvas's top edge, the sidebar's vertically centred on its left edge, and the strip's at the **right end** of the strip's top edge. The strip's knob is not centred because the floating tool row sits at the canvas's bottom-left and can reach past the middle, and the strip's resize grip is already at its centre.
- **The knob glyph** is a chevron pointing the way the bar will go (up for the top bar while it's shown, down while it's hidden, and so on), drawn inline in `icons.tsx` like slice 2's icons.
- **F also closes the Checkpoints panel**, but only when it hides the bars. Showing the bars leaves the panel as it is.
- **A new image or Start over keeps the bars as they are.** They belong to the person's screen, not the work.

## Review Focus

1. **Focus inside a bar when it hides** (a slider in the sidebar, then F): focus moves to that bar's knob instead of being lost on `<body>`, and Tab can't reach the hidden controls. Smoke in Task 2.
2. **Plot mode with no layers** (an export target whose recipe ends in rasters): F hides the top bar and sidebar on the first press, not the second, and there's no strip knob. Unit test in Task 1 (`toggleAll` with `present` lacking `"strip"`), smoke in Task 2.
3. **Broken or foreign storage** (`plotlab:bars` holds `"{oops"`, `null`, an array, a mode missing, or a non-boolean): every bar shows and nothing throws. Unit test in Task 1.
4. **Switching mode with bars hidden** (hide everything in Design, switch to Page): Page shows its own remembered state, and going back to Design hides them again. Unit test in Task 1, smoke in Task 2.
5. **F while a menu, the preset gallery or the shortcuts dialog is open, or while typing in the title:** nothing happens (the menu keeps its letter keys, the title gets an "f"). Unit test in Task 1 (`shortcut` returns `null` for `typing` and `menu`), smoke in Task 2 (the gallery is open).

---

## File structure

- `packages/web/src/bars.ts` (create): `Bar`, `BarsHidden`, `BARS_KEY`, `barsOf`, `noneHidden`, `toggleBar`, `toggleAll`, `readBars`, `writeBars`.
- `packages/web/src/keys.ts` (modify): the `"bars"` shortcut and its row in `shortcutList`.
- `packages/web/src/icons.tsx` (modify): `IconChevron`.
- `packages/web/src/Shell.tsx` (modify): `EdgeKnob`; `ModeSwitch` gains the gliding pill.
- `packages/web/src/App.tsx` (modify): the bar state, the knobs, `inert` on hidden bars, the F handler; the checkpoint panel's placement.
- `packages/web/src/styles.css` (modify): knob, slide, overlay and pill rules.
- `packages/web/test/bars.test.ts` (create), `packages/web/test/keys.test.ts` (modify).
- `packages/web/smoke/layout.smoke.mjs` (modify): new checks.
- `docs/manual/en/02-editor.md` (modify): the knobs, F, the Checkpoints overlay.

---

### Task 1: The bar state, its storage and the F shortcut

**Files:**
- Create: `packages/web/src/bars.ts`
- Modify: `packages/web/src/keys.ts`
- Test: `packages/web/test/bars.test.ts`, `packages/web/test/keys.test.ts`

**Interfaces:**
- Produces:
  - `type Bar = "top" | "side" | "strip"`
  - `type BarsHidden = Record<Mode, Record<Bar, boolean>>` (`Mode` from `view.ts`; `true` = hidden; Page's `strip` is always `false`)
  - `const BARS_KEY = "plotlab:bars"`
  - `barsOf(mode: Mode): Bar[]`: design → `["top","side","strip"]`, page → `["top","side"]`, plot → `["top","side","strip"]`
  - `const noneHidden: BarsHidden`
  - `toggleBar(s: BarsHidden, mode: Mode, bar: Bar): BarsHidden`
  - `toggleAll(s: BarsHidden, mode: Mode, present: readonly Bar[]): BarsHidden`: if any bar in `present` is shown, hides every bar in `present`; otherwise shows them. Bars of `mode` not in `present` are left as they are.
  - `readBars(storage: KeyValue | null): BarsHidden` and `writeBars(storage: KeyValue | null, s: BarsHidden): void`, with `KeyValue` shaped as in `view.ts:94`. Both swallow storage errors like `readThumbSize`/`writeThumbSize`.
  - `Shortcut` gains `"bars"`; `shortcut()` returns it for a plain `f` or `F` (no modifier, no Shift, not `repeat`, not `typing`, not `menu`).

- [ ] **Step 1: Write the failing tests** in `test/bars.test.ts`:

```ts
it("starts with every bar shown in every mode", () => {
  for (const m of ["design", "page", "plot"] as const) for (const b of barsOf(m)) expect(noneHidden[m][b]).toBe(false);
});
it("toggleBar changes one bar in one mode", () => {
  const s = toggleBar(noneHidden, "design", "side");
  expect(s.design.side).toBe(true);
  expect(s.page.side).toBe(false);
  expect(s.plot.side).toBe(false);
});
it("toggleAll hides everything if any bar shows, else shows everything", () => {
  const one = toggleBar(noneHidden, "design", "top");
  const all = toggleAll(one, "design", barsOf("design"));
  expect(all.design).toEqual({ top: true, side: true, strip: true });
  expect(toggleAll(all, "design", barsOf("design")).design).toEqual({ top: false, side: false, strip: false });
});
it("toggleAll ignores a bar that isn't on screen (Plot with no layers)", () => {
  const s = toggleAll(noneHidden, "plot", ["top", "side"]);
  expect(s.plot).toEqual({ top: true, side: true, strip: false });
  expect(toggleAll(s, "plot", ["top", "side"]).plot).toEqual({ top: false, side: false, strip: false });
});
it("each mode keeps its own state", () => {
  const s = toggleAll(noneHidden, "design", barsOf("design"));
  expect(s.page).toEqual(noneHidden.page);
});
it("reads back what it wrote", () => {
  const mem = new Map<string, string>();
  const kv = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const s = toggleBar(toggleBar(noneHidden, "plot", "strip"), "page", "top");
  writeBars(kv, s);
  expect(readBars(kv)).toEqual(s);
});
it.each(["{oops", "null", "[]", '{"design":{"top":"yes"}}', '{"page":{"top":true}}'])("falls back on broken storage: %s", (raw) => {
  const r = readBars({ getItem: () => raw, setItem: () => {} });
  // Only well-formed booleans survive; everything else reads as shown.
  expect(r.design).toEqual(noneHidden.design);
  expect(r.plot).toEqual(noneHidden.plot);
});
it("survives storage that throws or is off", () => {
  expect(readBars(null)).toEqual(noneHidden);
  expect(readBars({ getItem: () => { throw new Error("blocked"); }, setItem: () => {} })).toEqual(noneHidden);
  expect(() => writeBars({ getItem: () => null, setItem: () => { throw new Error("full"); } }, noneHidden)).not.toThrow();
});
```

The fifth `it.each` row (`{"page":{"top":true}}`) is well-formed for Page: also assert `readBars(...).page.top === true` for that row in a separate `it`, so a partial record keeps what it does say.

In `test/keys.test.ts`, following the file's existing `press(...)` style:
  - `f` and `F` (no Shift on the press) give `"bars"`;
  - `f` with `typing`, `menu`, `repeat`, ⌘, Ctrl, Alt or Shift gives `null`;
  - `shortcutList("⌘")` has a row `{ keys: "F", what: "Hide or show the bars around the picture" }`.

- [ ] **Step 2: Run and see them fail**

Run: `pnpm --filter @plotlab/web exec vitest run test/bars.test.ts test/keys.test.ts`
Expected: FAIL (`bars.ts` doesn't exist; no `"bars"` shortcut).

- [ ] **Step 3: Implement `bars.ts` and the shortcut.** `readBars` parses JSON and copies over only `true`/`false` values under known modes and bars, starting from `noneHidden`. Every function returns a new object; `toggleAll` returns `s` itself when `present` is empty. Put the F row in `shortcutList` after the S row.

- [ ] **Step 4: Run the tests**

Run: `pnpm --filter @plotlab/web exec vitest run test/bars.test.ts test/keys.test.ts && pnpm typecheck`
Expected: PASS. (`App.tsx` won't compile until it handles `"bars"` in `keys.current`: add `bars: () => {}` there as a stub in this task, so typecheck passes.)

- [ ] **Step 5: Commit**

```bash
git add packages/web/src/bars.ts packages/web/src/keys.ts packages/web/src/App.tsx packages/web/test/bars.test.ts packages/web/test/keys.test.ts
git commit -m "feat(web): bar state per mode, its storage, and the F shortcut (slice 3)"
```

---

### Task 2: The knobs, the slide and F

**Files:**
- Modify: `packages/web/src/Shell.tsx`, `packages/web/src/icons.tsx`, `packages/web/src/App.tsx`, `packages/web/src/styles.css`
- Modify: `packages/web/smoke/layout.smoke.mjs`, `docs/manual/en/02-editor.md`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:
  - `IconChevron(props: { dir: "up" | "down" | "left" | "right"; size?: number })` in `icons.tsx`, `aria-hidden`.
  - `EdgeKnob(props: { bar: Bar; label: string; shown: boolean; controls: string; onToggle: () => void; knobRef?: Ref<HTMLButtonElement> })` in `Shell.tsx`. It renders `<button className="edge-knob" data-bar={bar} aria-label={label} aria-expanded={shown} aria-controls={controls} title=…>`. Titles: shown → `Hide the ${label.toLowerCase()} · F hides every bar`; hidden → `Show the ${label.toLowerCase()} · F`.
  - Labels: `"Top bar"`, `"Sidebar"`, and `"Step strip"` (Design) or `"Passes"` (Plot).
  - On `.app`: `data-hide-top`, `data-hide-side`, `data-hide-strip` attributes, present only while that bar is hidden in the current mode. Bars get ids `top-bar`, `side-bar`, `bottom-strip` (the `Strip`/`PassStrip` root takes `id` through a new optional prop).

- [ ] **Step 1: Write the failing smoke checks** in `layout.smoke.mjs`, in a new block at 1200 × 750 that starts from cleared storage:
  - `knobs: three knobs in Design, each a button with an aria-label and aria-expanded="true"`; and two in Page.
  - `the sidebar knob hides the sidebar: aria-expanded="false", aside.side is inert, the canvas gets wider`. Measure `.canvas-frame` before and after (wider by at least 250 px), after waiting ≥ 300 ms.
  - `the top bar knob hides the top bar; its knob stays at the top edge (top ≤ 2 px) and the canvas gets taller`.
  - `F hides every bar in Design; F again shows them all`; with the drawing ≥ 600 px tall while hidden.
  - `focus in a hidden bar goes to its knob`: focus a range input in the sidebar, press F, expect `document.activeElement` to be `.edge-knob[data-bar="side"]`; Tab from there never lands inside `aside.side`.
  - `bars are remembered per mode`: hide all in Design, switch to Page (all shown), back to Design (all hidden), reload (still hidden in Design).
  - `F does nothing while the preset gallery is open` and `typing "f" in the title types it`.
  - `F closes the Checkpoints panel when it hides the bars`.
  - `Plot mode: with the passes strip, its knob is "Passes"`. With a Digital image target (re-use the existing digital-target setup in this file), F hides top and side on the first press.
  - `reduced motion: no transition on the bars` (`page.emulateMedia({ reducedMotion: "reduce" })`, then the computed `transition-duration` of `aside.side` is `0s`).
  - Every existing check still passes with all bars shown (the header ≤ 48 px and drawing ≥ 419 px checks included).

- [ ] **Step 2: Build and run it; see the new checks fail**

Run: `cd packages/web && BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/layout.smoke.mjs`
Expected: the new checks FAIL; the only other FAIL is main's known "a lane step's thumbnail is 2×2 too".

- [ ] **Step 3: Implement.**
  - In `App.tsx`: `const [bars, setBars] = useState(() => readBars(safeLocalStorage()))` (use whatever the thumb-size code already uses to reach storage), write it back in an effect on change. `present` = `barsOf(view.mode)` minus `"strip"` when Plot has no passes strip on screen. `keys.current.bars` runs `toggleAll`, and if that hid the bars, also `setSidebar(false)`.
  - Render the three knobs as siblings of the bars, not inside them, so they stay visible while the bar is hidden. Set `inert` on a hidden bar (React 18 doesn't type it: set it through a ref effect, or spread `{ inert: "" }`, as long as typecheck passes and the attribute appears in the DOM).
  - Focus: before hiding a bar, if `document.activeElement` is inside it, focus its knob.
  - CSS: the slide is a transition of about 250 ms on the bar's size (sidebar `width`/`padding`; top bar and strip their height, through the grid rows or `margin`), so the canvas grows in the same frames; no layout jump at the end. The hidden top bar's knob sits at `top: 0`. Knobs follow the placement in "Decisions this plan makes", and none overlaps the floating tool row at 1200 × 750.
  - Plot-mode pass strip and Design strip both take the strip knob; Page has none.
- [ ] **Step 4: Update the manual.** In `02-editor.md`, after the four areas: each bar has a small knob on its inner edge that hides or shows it; F hides or shows them all; the app remembers this per mode. Add F to the shortcut list if the manual has one (§ on shortcuts). If a manual screenshot's selector changed, update `scripts/manual-shots.mjs`.
- [ ] **Step 5: Run everything**

Run: `pnpm typecheck && pnpm test && cd packages/web && BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/layout.smoke.mjs`
Expected: PASS, except the known lane-thumbnail FAIL. Also run the other `smoke/*.smoke.mjs` files that start in Design mode; none should regress.

- [ ] **Step 6: Commit**

```bash
git add packages/web/src packages/web/smoke/layout.smoke.mjs docs/manual/en/02-editor.md
git commit -m "feat(web): edge knobs hide the top bar, sidebar and strip; F toggles them all (slice 3)"
```

---

### Task 3: The Checkpoints panel overlays from the right

**Files:**
- Modify: `packages/web/src/styles.css` (`.ckpt-sidebar`, `main.work`'s third column), `packages/web/src/App.tsx` only if placement needs it
- Modify: `packages/web/smoke/layout.smoke.mjs`, `docs/manual/en/02-editor.md`

**Interfaces:**
- Consumes: the `data-hide-*` attributes and knobs from Task 2.

- [ ] **Step 1: Write the failing smoke checks** at 1200 × 750:
  - `the Checkpoints panel overlays the sidebar`: open it with S; the canvas width is unchanged (±1 px), and the panel's right edge is the window's right edge.
  - `with the sidebar hidden, the Checkpoints panel still opens at the right edge, over the canvas`.
  - `the Checkpoints panel sits above the knobs`: while it's open, `document.elementFromPoint` at the sidebar knob's centre is inside `.ckpt-sidebar` (the panel covers the knob; S or its own close button closes it).
  - The existing "Escape closes the popover … the Checkpoints panel still open" check still passes.
- [ ] **Step 2: Build, run, see them fail.** Same command as Task 2.
- [ ] **Step 3: Implement.** `main.work` goes back to two columns (canvas, sidebar); `.ckpt-sidebar` becomes `position: absolute` (relative to `main.work`) at the right, full height, with a shadow on its left edge and a z-index above the knobs. The ≤ 760 px bottom-sheet rule stays as it is. It slides in from the right over about 200 ms (off under reduced motion).
- [ ] **Step 4: Update the manual's checkpoint paragraph:** the panel opens over the sidebar, from the right.
- [ ] **Step 5: Run everything** (as in Task 2, Step 5). Expected: PASS except the known FAIL.
- [ ] **Step 6: Commit**

```bash
git add packages/web/src/styles.css packages/web/src/App.tsx packages/web/smoke/layout.smoke.mjs docs/manual/en/02-editor.md
git commit -m "feat(web): the Checkpoints panel overlays from the right (slice 3)"
```

---

### Task 4: Pill glide on the mode switch

**Files:**
- Modify: `packages/web/src/Shell.tsx` (`ModeSwitch`), `packages/web/src/styles.css` (`.modes`)
- Modify: `packages/web/smoke/layout.smoke.mjs`

**Interfaces:**
- Produces: inside `nav.modes`, one `<span className="modes-pill" aria-hidden="true">` positioned under the pressed button. Buttons keep `aria-pressed` and lose their own background/shadow (the pill draws them); the pressed button keeps `font-weight: 600`.

- [ ] **Step 1: Write the failing smoke checks:**
  - `the mode pill sits under the pressed mode`: its rect matches the pressed button's (±1 px) after load, after clicking Page, and after resizing the window from 1200 to 1000 px (the buttons' padding changes at 1100 px).
  - `the pill glides`: right after clicking Plot, its `transition-property` includes `left` or `transform`, with a duration between 150 and 300 ms.
  - `reduced motion: the pill jumps` (computed duration `0s`).
- [ ] **Step 2: Build, run, see them fail.**
- [ ] **Step 3: Implement.** Measure the pressed button (`offsetLeft`, `offsetWidth`) in a `useLayoutEffect` on `mode`, and again from a `ResizeObserver` on the nav. Set the pill's `transform: translateX(…)` and `width`. Transition about 200 ms, ease-out. No pill on first paint until measured (`visibility: hidden` until then), so it never slides in from 0.
- [ ] **Step 4: Run everything** (as in Task 2, Step 5). Expected: PASS except the known FAIL.
- [ ] **Step 5: Commit**

```bash
git add packages/web/src/Shell.tsx packages/web/src/styles.css packages/web/smoke/layout.smoke.mjs
git commit -m "feat(web): the mode switch's highlight glides (slice 3)"
```
