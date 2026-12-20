# UI slice 0: stale-dim handoff and button-to-progress — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While plotlab recomputes, the old pictures stay on screen, dimmed, and then crossfade to the new ones. Busy buttons turn into their own progress bar.

**Architecture:**
- The runner records which strip thumbnails have arrived since the current run began. A pure helper turns that into the set of stale thumbnails.
- Strip, canvas and gallery get a `stale` class, styled in CSS. The existing global reduced-motion rule (`styles.css`, the `@media (prefers-reduced-motion: reduce)` block) already removes the transitions.
- A new `ProgressButton` in `Progress.tsx` replaces the busy states of Download, Send and an on-demand step's Run.

**Tech Stack:**
- React and TypeScript, built with Vite.
- vitest for logic tests. Playwright smoke tests run against a production build.

**Spec:** `docs/superpowers/specs/2026-12-20-image-first-ui-design.md` (sections "Motion", "Slices" item 0)

## Global Constraints

- Every animation is off under `prefers-reduced-motion` (already global in `styles.css`; don't add `!important` transitions that escape it).
- Stale-dim keeps the old image visible: **no grey skeleton**, and nothing blanks while a slider is scrubbed.
- Smoke tests run against a production build (`BASE=/plotlab/ pnpm exec vite build`, then `PORT=5299 node smoke/<name>.smoke.mjs` from `packages/web`), never the dev server.
- Tests: `pnpm typecheck` and `pnpm test` from the repo root; for a single file, `pnpm vitest run <path>`.
- Public text says "bosny", never his first name.

## Review Focus

1. **Fast slider scrubbing:** a run under about 150 ms must not flicker. The dim waits before it starts (CSS `transition-delay` on the strip, `useAfter` on the canvas). Covered by the Task 3 smoke check that a quick change leaves no `.stale`.
2. **A cancelled or failed run:** the `stale` classes must clear, with nothing left dimmed for good. The failed dim (`.canvas-frame.failed`) takes over instead. Task 1 test `clears freshness when a run errors`.
3. **A thumbnail that never comes back,** such as a step removed mid-run. It must not stay dimmed after `busy` ends. Task 1 `staleThumbKeys` returns empty when not busy.
4. **Reopening the gallery on a different image:** pictures of the old image must not show. Task 4 test `cache misses on another image`.
5. **Clicking a busy Download button** cancels the export; it doesn't start a second one. Task 5 smoke check.

---

### Task 1: Thumbnail freshness in the runner and the stale-key helper

**Files:**
- Modify: `packages/web/src/runner.ts` (`RunState`, run start around line 142, the `thumbs` message around line 229, the `error` message around line 239)
- Modify: `packages/web/src/strip.ts`
- Test: `packages/web/test/runner.test.ts`, `packages/web/test/strip.test.ts`

**Interfaces:**
- Produces: `RunState.freshThumbs: string[]`. These are the thumbnail keys received since the latest run started: reset to `[]` when a run starts (where `busy: true` is set), with keys added on each `thumbs` message.
- Produces: `staleThumbKeys(keys: string[], busy: boolean, fresh: string[]): Set<string>` in `strip.ts`. When not busy it returns an empty set; when busy, it returns the keys not in `fresh`.

- [ ] **Step 1: Write the failing tests.** Follow the FakeWorker pattern already in `runner.test.ts`.

```ts
it("tracks which thumbnails arrived since the run began", () => {
  // start a run → state.freshThumbs equals []
  // reply { type: "thumbs", keys: ["a","b"], items: [{ key: "a", png }] } → freshThumbs equals ["a"]
  // start another run → freshThumbs equals [] and state.thumbs.a is still the old Blob
});
it("clears freshness when a run errors", () => {
  // start a run, reply { type: "error", ... } → busy false; staleThumbKeys(keys, false, fresh) is empty
});
```

```ts
// strip.test.ts
expect(staleThumbKeys(["a", "b"], false, [])).toEqual(new Set());
expect(staleThumbKeys(["a", "b"], true, ["a"])).toEqual(new Set(["b"]));
```

- [ ] **Step 2: Run the tests and check they fail.** Run `pnpm vitest run packages/web/test/runner.test.ts packages/web/test/strip.test.ts`. Expected: FAIL, because `freshThumbs` is undefined and `staleThumbKeys` isn't exported.
- [ ] **Step 3: Implement `freshThumbs` and `staleThumbKeys`.** The initial state gets `freshThumbs: []`.
- [ ] **Step 4: Run the tests and check they pass.** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(web): track fresh strip thumbnails during a run (slice 0)`.

### Task 2: Dim and crossfade the strip thumbnails

**Files:**
- Modify: `packages/web/src/Strip.tsx`: `Thumb`, the box rendering near line 265, and the props
- Modify: `packages/web/src/App.tsx`: where `<Strip … thumbs={run.thumbs}` is rendered, near line 1127
- Modify: `packages/web/src/styles.css`

**Interfaces:**
- Consumes: `staleThumbKeys` and `RunState.freshThumbs` from Task 1.
- Produces: a new Strip prop, `stale: Set<string>`. A box whose key is in it gets the class `stale`.
- Produces: `Thumb` keeps the previous image URL underneath while the new one fades in.
  - It renders `<span class="pic"><img class="was"/><img class="now"/></span>`.
  - `.now` fades from 0 to 1 over 200 ms, and `.was` is dropped when the fade's `transitionend` fires.
  - The old URL is revoked only after that, so there's never a broken image.
  - `useBlobUrl`'s revoke-on-change becomes revoke-on-drop. Keep `useBlobUrl` working the same way for its other users, `PhoneViewer` and `StageView`, by writing a separate hook such as `useCrossfadeUrls(blob)` in `Strip.tsx`.

- [ ] **Step 1: Pass `stale={staleThumbKeys(boxKeys, run.busy, run.freshThumbs)}` from App.** `boxKeys` is the keys of the boxes Strip renders. The stack box (`STACK_KEY`) and the lane boxes count too.
- [ ] **Step 2: Add the CSS.** `.box.stale .pic img { opacity: .45; transition: opacity .2s ease .15s }`. The 150 ms delay stops quick runs from flickering. Add `.pic { position: relative }`, and `.pic img.was { position: absolute; inset: 0 }`.
- [ ] **Step 3: Implement the crossfading `Thumb`** as described under Interfaces.
- [ ] **Step 4: Run `pnpm typecheck && pnpm test`.** Expected: all pass, with no change to the existing strip tests.
- [ ] **Step 5: Commit** with the message `feat(web): stale strip thumbnails dim and crossfade (slice 0)`.

### Task 3: Dim the canvas while it recomputes, and add the smoke test

**Files:**
- Modify: `packages/web/src/App.tsx`: the canvas frame's className, plus `useAfter` (`Progress.tsx`)
- Modify: `packages/web/src/styles.css`, next to `.canvas-frame.failed` (line 130)
- Create: `packages/web/smoke/stale-dim.smoke.mjs`, modelled on `smoke/live-plot.smoke.mjs` (preview server, wait for `.stats .big`)

**Interfaces:**
- Produces: `.canvas-frame.stale`. It's set when `run.busy && !run.refining && !failed` has held for at least 250 ms (`useAfter(…, 250)`).
- CSS: `.canvas-frame.stale .preview, .canvas-frame.stale .compare-canvas { opacity: .6; transition: opacity .2s }`. Opacity is set back to 1 with the same transition, so the new result fades in. No grayscale: grayscale is reserved for failed.

- [ ] **Step 1: Write the smoke test.**
  - Load the app.
  - Change a slow setting to start a long run, such as a step slider with Live on. If the sample doesn't take long enough, use the Turing preset.
  - Assert that `.canvas-frame.stale` appears within 2 s and is gone once `.stats .big` updates.
  - Assert that at least one `.box.stale` appeared during the run.
  - Assert that after a quick change (one key-press nudge on a fast step), `.canvas-frame.stale` never appeared. Poll every 50 ms until the run ends.
  - Repeat the slow run with `page.emulateMedia({ reducedMotion: "reduce" })`, and assert that `getComputedStyle(frame.querySelector(".preview")).transitionDuration` is `"0s"`.
- [ ] **Step 2: Build, run the smoke test, and check it fails.** Run `BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/stale-dim.smoke.mjs` from `packages/web`. Expected: FAIL on `.canvas-frame.stale`.
- [ ] **Step 3: Implement the class and the CSS.**
- [ ] **Step 4: Rebuild and rerun the smoke test.** Expected: every line `ok`.
- [ ] **Step 5: Commit** with the message `feat(web): canvas dims while recomputing (slice 0)`.

### Task 4: Stale-dim the preset gallery

**Files:**
- Modify: `packages/web/src/gallery.ts`
- Modify: `packages/web/src/App.tsx`: `openGallery` and `galleryThumbs`, lines 335–351
- Modify: `packages/web/src/PresetGallery.tsx`: `Picture`
- Modify: `packages/web/src/styles.css`
- Test: `packages/web/test/gallery.test.ts`

**Interfaces:**
- Produces: `class GalleryCache { remember(image: string, key: string, png: Blob): void; recall(image: string): Record<string, Blob> }` in `gallery.ts`.
  - It holds one image at a time: remembering an image other than the current one empties the cache first.
  - `image` is the current project's id (`project?.id`, the content hash), or `"sample"` when no project is open.
- Produces: the `PresetGallery` prop `stale: Set<string>`, holding the preset ids whose picture is a recalled one not yet redrawn. A stale `Picture` gets the class `stale`, which uses the same dim and fade as the strip.

- [ ] **Step 1: Write the failing tests.**

```ts
const c = new GalleryCache();
c.remember("img1", "p1", blobA);
expect(c.recall("img1")).toEqual({ p1: blobA });
it("cache misses on another image", () => {
  c.remember("img2", "p2", blobB);
  expect(c.recall("img1")).toEqual({});
  expect(c.recall("img2")).toEqual({ p2: blobB });
});
```

- [ ] **Step 2: Run the tests and check they fail.** Run `pnpm vitest run packages/web/test/gallery.test.ts`. Expected: FAIL, because `GalleryCache` isn't defined.
- [ ] **Step 3: Implement `GalleryCache`.** In `openGallery`:
  - Seed `galleryThumbs` from `cache.recall(image)` and set `stale` to those keys, instead of `{}`.
  - In the per-thumbnail callback, `remember` the new picture and remove its key from `stale`.
  - Keep the cache in a `useRef`.
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(web): preset gallery shows its last pictures dimmed while redrawing (slice 0)`.

### Task 5: Button to progress

**Files:**
- Modify: `packages/web/src/Progress.tsx`
- Modify: `packages/web/src/PlotPanel.tsx`: Send at line 192, and the Download buttons at lines 197–198
- Modify: `packages/web/src/StepList.tsx`: the Run row at lines 398–406
- Modify: `packages/web/src/App.tsx`: the on-canvas `RunProgress` at line 972, and the props passed to PlotPanel
- Modify: `packages/web/src/styles.css`
- Modify: `packages/web/smoke/stale-dim.smoke.mjs` (Task 3)

**Interfaces:**
- Produces: in `Progress.tsx`:

```ts
export function ProgressButton(props: {
  busy: boolean; fraction: number | null; label: string; busyLabel: string;
  onClick: () => void; onCancel: () => void;
  className?: string; disabled?: boolean; title?: string;
}): JSX.Element
```

  - When `busy` is false, it's a plain `<button>` showing `label`.
  - When `busy` is true:
    - It keeps the same element and width, gets the class `progress-button busy` and `aria-busy="true"`, and sets the CSS variable `--p` to the fraction (0 when it's null).
    - Its text is `` `${busyLabel} ${percent(fraction)}` ``, and its title is "Click to cancel".
    - A click calls `onCancel`.
  - The CSS fills the button from the left: `background: linear-gradient(to right, var(--accent-soft) calc(var(--p) * 100%), transparent 0)`. The fill width eases over 0.2 s. When the fraction is null, it shows an indeterminate stripe animation, which reduced motion stops.
- Consumes: from App, PlotPanel needs `progress: { fraction: number | null } | null` (`run.busy ? run.progress : null`) and `onCancel` (`cancelRun`).

- [ ] **Step 1: Extend the smoke test.**
  - In Plot mode, click Download SVG.
  - Assert that `button[data-format=svg].progress-button` has `aria-busy="true"` at some point, or else that the export ends within 300 ms; a quick SVG export never shows the busy state.
  - Assert that no `.run-progress.on-canvas` is visible during an export.
  - Then, on the sample, switch Stroke order to an on-demand slow setting, press its Run button, and assert that the same button element gets `.busy`.
  - Click it, and assert the run was cancelled: the busy state ends and the "Cancelled" notice shows.
- [ ] **Step 2: Build, run the smoke test, and check it fails.** Use the command from Task 3, Step 2. Expected: FAIL on `.progress-button`.
- [ ] **Step 3: Implement `ProgressButton` and wire it in:**
  - Send uses `busy: exporting !== null && sending`. Keep a `sending` flag in App, set by `sendToPlotter`, so Send and Download don't both show busy.
  - Each Download button uses `busy: exporting === f`.
  - A step's Run button uses `busy: props.progress?.index === index`. It replaces the on-card `RunProgress` for on-demand steps. Steps that aren't on-demand keep the on-card `RunProgress`.
  - Hide the on-canvas `RunProgress` while `exporting !== null`.
- [ ] **Step 4: Rebuild, rerun the smoke test, and run `pnpm typecheck && pnpm test`.** Expected: all `ok`, all pass.
- [ ] **Step 5: Update the manual.** Find the manual pages that describe "Exporting…", the on-canvas Cancel during an export, or the Run row (`grep -rn "Exporting\|Cancel" docs/manual/en`). Change them to say that the button shows its own progress, and that clicking it cancels.
- [ ] **Step 6: Commit** with the message `feat(web): busy buttons become their own progress bar (slice 0)`.
