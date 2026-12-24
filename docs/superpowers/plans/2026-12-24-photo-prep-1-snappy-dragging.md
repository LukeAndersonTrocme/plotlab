# Photo prep, part 1: snappier dragging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While any step's slider moves, the picture being looked at follows it smoothly and sharply, instead of waiting for every later step.

**Architecture:** A second worker, the *view worker*, draws only the viewed stage (or Compare's quick strips). It starts from the picture already placed on the paper, which the pipeline worker hands over after a full run. The pipeline worker keeps doing what it does today: the small preview chain while dragging (the *marks*: lines, strip pictures, time) and the full run on release. `Runner` merges the two, so a late or smaller picture never replaces a newer, sharper one.

**Tech Stack:** TypeScript, React 18, Vite module workers, Vitest, Playwright smokes against a production build.

**Spec:** `docs/superpowers/specs/2026-12-24-photo-prep-design.md`, section "Dragging" and "Parts" item 1. Issue #223.

## Global Constraints

- "**Snappier dragging** on every step. No new controls." Quick previews of slow steps (Stipple, Cell dither, Turing) are Part 2, not here.
- Targets, on the sample picture with the default recipe plus Adjust, in a production build on Luke's laptop: viewed picture median gap **40 ms or less**; slowest 5% of gaps **100 ms or less**; the picture **stays at full working size** for tone sliders; marks update **at least 3 per second**; the full result after release is **no slower than today**.
- "Drawn at full working size when its own work takes under about **25 ms**, otherwise at the **400 px** preview size."
- End result and Compare "must get no slower than today, and Compare shows each strip as its stage is ready."
- The view worker must not "hold a second full copy of a large photo": it gets the placed picture only up to **2,000,000 pixels**, else just the 400 px one.
- `PhoneViewer` and SVG sources behave exactly as now (no view worker).
- Engine code has no DOM or Node-only APIs. Units are mm on paper. Use GLOSSARY words.
- `pnpm typecheck && pnpm test && pnpm build` pass from the repo root before any "done".
- Smokes run against a production build, never the dev server: `BASE=/plotlab/ pnpm exec vite build`, then `PORT=5299 node smoke/<name>.smoke.mjs`, from `packages/web`.
- Public text says "bosny", never his first name. Merging needs Luke's yes.
- Work on branch `feat/snappy-drag` made from `docs/photo-prep`, so the design and this plan land with the code.

## What the trial showed (why it's built this way)

A throwaway version was timed on 2026-12-24 (sample picture, Adjust in front of the default recipe). "Slowest 5%" is the 95th percentile of the gaps.

| | Today | View worker draws the picture (this plan) |
|---|---|---|
| Median gap, Brightness / Sharpen | 25 / 76 ms | 28 / 25 ms |
| Slowest 5%, Brightness / Sharpen | 278 / 79 ms | 46 / 46 ms (worse of two runs) |
| Size while dragging, Brightness / Sharpen | 400 / 400 px | 600 (full) / 600, then 400 px |
| Full run after release, first three of eight | 910, 575, 608 ms | 950, 591, 608 ms |

The other way round (new worker does the marks, the old one draws the picture) dragged just as well, but **the first release took 3.3 s instead of 0.9 s**. Browsers only make code fast after it has run a while, and in that version the worker doing the full run had never been warmed up by the drags. Don't swap the roles back.

One worker isn't enough: Centerline alone takes 34–166 ms per drag update and can't be interrupted.

## Decisions this plan makes (for Luke to check)

- **One change from the design.** It said release would "reuse what the drag already computed at full size". It doesn't: the full run redoes that one step (about 14 ms for Brightness), because the drag's work is in the other worker. The trial shows release is about as fast as today.
- **A slow detail slider goes small while it moves.** Sharpen takes about 31 ms at full size, over the 25 ms limit, so it drops to 400 px during the drag and comes back sharp on release.
- **CI checks the order of events with unit tests.** This repo's CI doesn't run browser checks. The new browser check and the timings are run by hand before merging, and go in the pull request.
- **A short decision record (ADR 0018)** says why there are two workers and which does what, so nobody simplifies it back into the 3.3 s release.

## Review Focus

1. **Letting go of the slider:** the last small preview lands after the sharp picture. The canvas must not flash blurry before the full result (seen in the trial). Runner test in Task 3, smoke in Task 4.
2. **Opening another photo just after a drag:** no picture of the old photo may appear. ViewChannel and Runner tests in Task 3.
3. **Dragging something that moves or resizes the picture on the paper** (margin, paper, pen width): the handed-over picture no longer fits, so the canvas follows the marks as today and doesn't freeze. Runner test in Task 3.
4. **A step that fails while dragging:** the picture isn't stuck on the last good one, and the usual error shows. DragViews test in Task 2, Runner test in Task 3.
5. **Grabbing the slider again before the full result lands:** the older full result must not replace the newer picture. Runner test in Task 3.

---

## File structure

- `packages/engine/src/pipeline.ts` (modify): `PlacedStage`, `Pipeline.placeStage`, `Pipeline.runFrom`, `RunOptions.before`.
- `packages/engine/src/project.ts` (modify): `placementKey`.
- `packages/web/src/dragViews.ts` (create): what the view worker decides: which size, which strips, what's unchanged. No DOM.
- `packages/web/src/dragProtocol.ts` (create): messages to and from the view worker.
- `packages/web/src/viewChannel.ts` (create): the main thread's end of the view worker, and `mergeStages`.
- `packages/web/src/views.ts` (create): the picture drawing moved out of `worker.ts`, shared by both workers.
- `packages/web/src/viewWorker.ts` (create): the view worker; a few lines around `DragViews`.
- `packages/web/src/worker.ts`, `protocol.ts`, `runner.ts`, `App.tsx` (modify).
- Tests: `packages/engine/test/recipe-pipeline.test.ts` (modify), `packages/web/test/dragViews.test.ts`, `viewChannel.test.ts`, `runnerDrag.test.ts` (create).
- `packages/web/smoke/drag.smoke.mjs`, `drag-timing.mjs` (create), `adjust.smoke.mjs` (modify).

---

### Task 1: The engine can run from a picture that's already placed

**Files:**
- Modify: `packages/engine/src/pipeline.ts:39-51` (options), `:93-151` (place), `:153-219` (run)
- Modify: `packages/engine/src/project.ts:117-124`
- Test: `packages/engine/test/recipe-pipeline.test.ts` (in `describe("Pipeline")`)

**Interfaces:**
- Produces:
  - `interface PlacedStage { data: Placed; key: string; warnings: string[]; preview?: true }` (what the private `place` already returns, now exported)
  - `Pipeline.placeStage(source: Source, recipe: Recipe, opts?: Pick<RunOptions, "sourceKey" | "maxSidePx">): PlacedStage` (public; shares the cache `run` uses)
  - `Pipeline.runFrom(placed: PlacedStage, recipe: Recipe, opts?: RunOptions): Promise<RunOutput>`
  - `RunOptions.before?: (index: number, cached: boolean) => boolean`: asked before each switched-on step that isn't held back as stale; `false` ends the run there, and `output` is what the chain had made so far
  - `placementKey(recipe: Pick<Recipe, "paper" | "layout" | "target" | "inks" | "workingMmPerPx">): string`: equal for two recipes exactly when one source lands on the paper the same way, at the same working size (`JSON.stringify([paper, layout, workingMmPerPx(recipe)])`)

- [ ] **Step 1: Write the failing tests**

```ts
it("runs from a placed picture exactly as it runs from the source", async () => {
  // registry: "a" doubles each value into a new array, "b" turns it into layers; source 40×40 noise, paper 100×100
  const whole = await new Pipeline(reg).run(src, recipe, { sourceKey: "s", maxSidePx: 20 });
  const placed = new Pipeline(reg).placeStage(src, recipe, { sourceKey: "s", maxSidePx: 20 });
  const from = await new Pipeline(reg).runFrom(placed, recipe);
  expect(from.output).toEqual(whole.output);
  expect(from.placed).toBe(placed.data);
  expect(placed.preview).toBe(true); // and steps saw ctx.preview, as in the "StepContext.preview" test
});
it("before(): false ends the run ahead of that step and says whether it was cached", async () => {
  const asked: Array<[number, boolean]> = [];
  const p = new Pipeline(reg);
  const r = await p.run(src, recipe, { before: (i, cached) => (asked.push([i, cached]), i < 1) });
  expect(asked).toEqual([[0, false], [1, false]]);
  expect(r.results.map((x) => x.index)).toEqual([0]);
  expect(r.output.kind).toBe("image");
  asked.length = 0;
  await p.run(src, recipe, { before: (i, cached) => (asked.push([i, cached]), true) });
  expect(asked).toEqual([[0, true], [1, false]]);
});
it("placementKey changes with paper, layout and pen width, not with a step's settings", () => {
  const k = placementKey(recipe);
  expect(placementKey({ ...recipe, steps: [] } as Recipe)).toBe(k);
  expect(placementKey({ ...recipe, layout: { ...recipe.layout, marginMm: 3 } })).not.toBe(k);
  expect(placementKey({ ...recipe, paper: { widthMm: 90, heightMm: 100 } })).not.toBe(k);
  expect(placementKey({ ...recipe, inks: [{ ...recipe.inks[0]!, widthMm: 1 }] })).not.toBe(k);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run packages/engine/test/recipe-pipeline.test.ts`
Expected: FAIL, `placeStage is not a function`, `placementKey is not a function`, and `asked` empty.

- [ ] **Step 3: Implement**

Split `run` in two: `run` keeps its entry-stage check, calls `placeStage`, then `runFrom`. `runFrom` does the rest and makes the same entry-stage check against `placed.data.kind`. `before` is asked after the stale check and before the step runs. The golden outputs must not change.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run packages/engine && pnpm typecheck`
Expected: all pass, no type errors.

- [ ] **Step 5: Commit**

```bash
git add packages/engine
git commit -m "feat(engine): run a recipe from a picture already on the paper (#223)"
```

---

### Task 2: Deciding what to draw, and how big

**Files:**
- Create: `packages/web/src/dragViews.ts`, `packages/web/src/dragProtocol.ts`
- Test: `packages/web/test/dragViews.test.ts`

**Interfaces:**
- Consumes: Task 1's `PlacedStage`, `placeStage`, `runFrom`, `before`, `placementKey`; `shownAt` from `strip.ts`; `InspectTarget`, `InspectView` from `protocol.ts`.
- Produces, in `dragProtocol.ts`:

```ts
/** The picture on the paper, handed to the view worker after a full run. `full` is null above VIEW_MAX_PIXELS. */
export interface PlacedPicture { sourceKey: string; placement: string; full: PlacedStage | null; preview: PlacedStage; /** preview pixels / full pixels */ scale: number }
/** Draw these stages of `recipe`: one (the step looked at) or Compare's strips. `fullMs`: each step's last full-size time, by step id. */
export interface ViewRequest { type: "view"; id: number; recipe: Recipe; targets: InspectTarget[]; fullMs: Record<string, number> }
export type ToViewWorker = ({ type: "placed" } & PlacedPicture) | ViewRequest;
export type FromViewWorker =
  | { type: "view"; id: number; at: number; view: InspectView }
  /** The request is done. `left`: places in `targets` it didn't draw; the marks show those. */
  | { type: "viewed"; id: number; left: number[] };
```

- Produces, in `dragViews.ts`:
  - `PROXY_SIDE = 400` (moved from `worker.ts`), `VIEW_BUDGET_MS = 25`, `VIEW_MAX_PIXELS = 2_000_000`
  - `placedPicture(full: Pipeline, proxy: Pipeline, src: { source: Source; key: string }, recipe: Recipe): PlacedPicture | null` (null when the source is lines)
  - `interface DrawnStage { data: StageData; target: number; size: "full" | "preview" }` (`target` is -1 for the source)
  - `class DragViews { constructor(registry: StepRegistry); take(p: PlacedPicture): void; answer(req: ViewRequest, draw: (s: DrawnStage, recipe: Recipe) => Promise<InspectView>, post: (m: FromViewWorker) => void): Promise<void> }`

The rules `answer` follows, for each target in order:

1. A null target, or a step index that isn't in the recipe, goes in `left`.
2. **Full size** if the picture has a `full` and the estimated full-size time of the steps up to the target that aren't cached adds up to `VIEW_BUDGET_MS` or less. A step's estimate is this worker's own running average (`0.7 × old + 0.3 × new`, starting from `fullMs`), dropped when `fullMs` for that step changes. A step in neither counts as `Infinity`.
3. Otherwise **preview size**. With several targets (Compare), only if the preview estimate (full estimate × `scale`, or this worker's own preview average once it has one) is also within the budget; else `left`, so a slow strip never holds up the quick ones.
4. If the stage's data is the same object last posted for that place, post nothing (it's already on screen); it is not `left`.
5. A step that throws puts that target in `left`. `viewed` is always posted, once, last.

On-demand steps never run here (`runOnDemand: false`).

- [ ] **Step 1: Write the failing tests**

Steps `a`, `b`, `c` (image → image, live) each return a new array. `spin: Record<string, number>` makes a step really busy for that many ms, `throws` makes one fail. Source: 800×800 RGB noise. Paper 200×200 mm, margin 0, 0.5 mm pen, so full size is 800 px and preview 400 px. `ask(recipe, targets, fullMs)` returns the posted messages; `draw` returns an `InspectView` whose `rasters[0].name` is `` `${size} ${width}` ``.

```ts
it("a quick step is drawn at full size, and bit for bit what the full run gives", async () => {
  // compare the DrawnStage data with new Pipeline(reg).run(source, recipe).results[0].output
  expect(names(await ask(r, [0], { a: 10 }))).toEqual(["full 800"]);
  expect(drawn.data).toEqual(fullRun.results[0]!.output);
});
it("a step over 25 ms, or never timed, is drawn at 400 px", async () => {
  expect(names(await ask(r, [0], { a: 26 }))).toEqual(["preview 400"]);
  expect(names(await ask(r, [0], {}))).toEqual(["preview 400"]);
});
it("only the steps that changed count: moving b's slider doesn't pay for a again", async () => {
  await ask(r, [1], { a: 20, b: 4 });            // 24 ms: full
  const moved = withParam(r, "b", 2);
  expect(names(await ask(moved, [1], { a: 24, b: 24 }))).toEqual(["full 800"]); // a is cached
});
it("steps after the one looked at never run", async () => {
  await ask(r, [0], { a: 1 });
  expect(ran).toEqual(["a"]);
});
it("goes small once a step turns out slow, and tries full again after a new full-size time", async () => {
  spin.a = 200;
  expect(names(await ask(withParam(r, "a", 1), [0], { a: 5 }))).toEqual(["full 800"]);
  expect(names(await ask(withParam(r, "a", 2), [0], { a: 5 }))).toEqual(["preview 400"]);
  spin.a = 0;
  expect(names(await ask(withParam(r, "a", 3), [0], { a: 6 }))).toEqual(["full 800"]);
});
it("Compare: quick strips are drawn, a slow one is left to the marks and never run", async () => {
  const m = await ask(r, ["source", 0, 2], { a: 5, b: 5, c: 900 }); // c at preview size: 225 ms
  expect(m.filter((x) => x.type === "view").map((x) => x.at)).toEqual([0, 1]);
  expect(m.at(-1)).toEqual({ type: "viewed", id: 1, left: [2] });
  expect(ran).not.toContain("c");
});
it("looking at one slow step still draws it, small", async () => {
  expect(names(await ask(r, [2], { a: 5, b: 5, c: 900 }))).toEqual(["preview 400"]);
});
it("a strip that didn't change isn't sent again", async () => {
  await ask(r, [0, 1], { a: 1, b: 1 });
  const m = await ask(withParam(r, "b", 5), [0, 1], { a: 1, b: 1 });
  expect(m.map((x) => (x.type === "view" ? x.at : x.left))).toEqual([1, []]);
});
it("a step that fails is left to the marks, and the request still ends", async () => {
  throws = "a";
  expect(await ask(r, [0], { a: 1 })).toEqual([{ type: "viewed", id: 1, left: [0] }]);
});
it("a new placed picture replaces the old one, cached steps included", async () => {
  await ask(r, [0], { a: 1 });
  views.take(placedPicture(full2, proxy2, { source: black, key: "k2" }, r)!);
  await ask(r, [0], { a: 1 });
  expect(drawn.data).toEqual((await new Pipeline(reg).run(black, r)).results[0]!.output);
});
it("placedPicture: nothing for an SVG, and no full picture above 2,000,000 px", () => {
  expect(placedPicture(full, proxy, { source: svgLines, key: "s" }, linesRecipe)).toBeNull();
  expect(placedPicture(full, proxy, { source: noise(800, 800), key: "k" }, r)).toMatchObject({ sourceKey: "k", placement: placementKey(r), scale: 0.25 });
  const big = placedPicture(full, proxy, { source: noise(1500, 1500), key: "b" }, onPaper(400, 400))!; // 2.25 million px
  expect(big.full).toBeNull();
  expect(big.preview.data).toMatchObject({ width: 400 });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run packages/web/test/dragViews.test.ts`
Expected: FAIL, cannot find `../src/dragViews.ts`.

- [ ] **Step 3: Implement both files**

`DragViews` holds two `Pipeline`s (full and preview), reset by `take`. Tell "over budget" apart from "reached the target" inside `before`: a full-size run stopped by the budget is thrown away and the preview pipeline runs instead.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run packages/web/test/dragViews.test.ts && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/web/src/dragViews.ts packages/web/src/dragProtocol.ts packages/web/test/dragViews.test.ts
git commit -m "feat(web): decide what to draw, and how big, while a slider moves (#223)"
```

---

### Task 3: The main thread merges the picture and the marks

**Files:**
- Create: `packages/web/src/viewChannel.ts`
- Modify: `packages/web/src/runner.ts`, `packages/web/src/protocol.ts`
- Test: `packages/web/test/viewChannel.test.ts`, `packages/web/test/runnerDrag.test.ts`

**Interfaces:**
- Consumes: Task 2's messages; `placementKey`.
- Produces, in `protocol.ts`: the `run` message gains `placed: boolean` ("also send the placed picture when it changed"); `FromWorker` gains `{ type: "placed" } & PlacedPicture`. Add `placed: false` to the literal in `packages/web/test/pictures.test.ts:35`.
- Produces, in `viewChannel.ts`:

```ts
export type Stages = Pick<RunState, "inspected" | "compared">;
/** The marks' stages, except the places the view worker holds (0 = the single stage looked at). */
export function mergeStages(now: Stages, marks: Stages, holds: (at: number) => boolean): Stages;

export class ViewChannel {
  constructor(on: { view(at: number, view: InspectView): void; left(places: number[]): void });
  /** Start the view worker if needed and hand it the picture (its pixel buffers are transferred). */
  take(p: PlacedPicture): void;
  /** One request out at a time; only the newest waits. Does nothing but let go of its places when no picture is held for this recipe's placement. */
  request(recipe: Recipe, targets: InspectTarget[], fullMs: Record<string, number>): void;
  holds(at: number): boolean;
  /** Let go of every place; answers still on their way are ignored. */
  stop(): void;
  /** stop(), and drop the picture (another photo is open). */
  forget(): void;
  dispose(): void;
}
```

- Produces, in `runner.ts`: `new Runner(onChange, opts?: { dragViews?: boolean })`, off by default.

The channel numbers its own requests from 1. `Runner` sets `placed: true` on full runs only, and only with `dragViews`.

**Which places are held.** From the first request of a drag, all its places are held, before any answer, so the first small preview can't blur a sharp canvas. `viewed.left` lets those go and `view` takes them back. Different targets start over. `mergeStages` uses the marks' stage anyway when there's nothing to hold: no current picture, a different step, or a different number of strips.

**What `Runner` does with it:**

| Event | Then |
|---|---|
| `request(…, true)` | the marks as today; also `views.request(recipe, compare ?? [inspect], fullMs)`, or `stop()` when looking at the end result |
| `request(…, false)` | as today; `stop()` only if the targets changed |
| `view` arrives | goes into `inspected`, or `compared[at]`; sets `refining: true`, so the canvas doesn't dim |
| `left` arrives | those places take their stage from the last marks result, if it already came |
| preview result | merged with `mergeStages`; everything else as today |
| full result, nothing newer asked | `stop()`, then the result as it is |
| full result while a drag is on, or another run waits | merged like a preview; `refining` stays true during a drag |
| `placed` arrives | `views.take`, if its `sourceKey` is the current source's |
| `setSource` | `forget()` |
| `cancel` / `dispose` | `stop()` / `dispose()` |

`fullMs` collects `ms` by step id from full results, for steps that weren't cached.

- [ ] **Step 1: Write the failing tests**

A `FakeWorker` like the one in `runner.test.ts`, that also records the URL it was made from: `pipe()` is the latest one made from `worker.ts`, `eye()` the latest from `viewWorker.ts` (undefined if none). Helpers: `placed(key = "k", recipe = r)`, `view(id, at, name)`, `marks(id, name)`, `full(id, name)`, where `name` labels the picture so tests can read `shown()`.

`viewChannel.test.ts`:

```ts
it("sends one request at a time and only the newest waits", …)       // 3 requests → 1 sent; after `viewed` 1 → the third is sent, never the second
it("makes no worker until it's given a picture, and sends nothing before that", …) // request() first: eye() undefined, holds(0) false
it("holds every place from the first request, and lets go of those left", …) // holds(0), holds(1) true; after left:[1] → true, false, and on.left got [1]
it("sends nothing and holds nothing when the picture lands elsewhere on the paper", …) // recipe with marginMm changed: only `placed` was sent, holds(0) false
it("after stop() or forget(), an answer still on its way is ignored", …) // on.view and on.left not called; the next request still goes out
it("transfers the picture's buffers instead of copying them", …)     // postMessage's transfer list is [full data buffer, preview data buffer]
```

`runnerDrag.test.ts`, with `new Runner(onChange, { dragViews: true })`, source `"k"`, and a full result plus `placed` already in:

```ts
it("the sharp picture shows before the marks, and isn't dimmed", () => {
  runner.request(r, true);
  eye().reply(view(1, 0, "sharp"));
  expect(shown()).toBe("sharp");
  expect(runner.state).toMatchObject({ busy: true, refining: true });
});
it("marks that land first never blur the picture", …)                  // request; marks(…, "small") before any view → shown() still "full"
it("marks that land after letting go never blur the picture", () => {   // Review Focus 1
  runner.request(r, true); eye().reply(view(1, 0, "sharp"));
  runner.request(r, false);
  pipe().reply(marks(lastId(), "small"));
  expect(shown()).toBe("sharp");
  pipe().reply(full(lastId(), "full"));
  expect(shown()).toBe("full");
  expect(runner.state.refining).toBe(false);
});
it("an old full result doesn't replace the picture of a new drag", …)   // Review Focus 5: release, drag again, full lands → shown() is the new drag's, refining true
it("the marks still update while the picture is held", …)               // state.plot and steps come from the marks result
it("a slow Compare strip comes from the marks, even if they landed first", …) // marks, then viewed left:[1] → compared[1] is the marks'
it("dragging the margin shows the marks' picture", …)                   // Review Focus 3: nothing sent to eye(); shown() is "small"
it("a step that fails lets go of the picture, and the error shows", …)  // Review Focus 4: viewed left:[0]; pipe error → state.error set, next marks shown
it("nothing of the old photo shows after opening another", …)           // Review Focus 2: setSource("k2"); old view and old placed("k") ignored
it("looking at the end result asks the view worker for nothing", …)     // inspect null: only `placed` was sent to eye(); marks show as today
it("without dragViews there is no second worker, and runs ask for no placed picture", …) // eye() undefined; every run has placed: false
```

- [ ] **Step 2: Run them to see them fail**

Run: `pnpm exec vitest run packages/web/test/viewChannel.test.ts packages/web/test/runnerDrag.test.ts`
Expected: FAIL, cannot find `../src/viewChannel.ts`; no second worker is made.

- [ ] **Step 3: Implement `viewChannel.ts`, then the `Runner` changes in the table**

The worker is made with `new Worker(new URL("./viewWorker.ts", import.meta.url), { type: "module" })`.

- [ ] **Step 4: Run the tests**

Run: `pnpm exec vitest run packages/web && pnpm typecheck`
Expected: PASS, with every existing test in `runner.test.ts` unchanged.

- [ ] **Step 5: Commit**

```bash
git add packages/web/src/viewChannel.ts packages/web/src/runner.ts packages/web/src/protocol.ts packages/web/test
git commit -m "feat(web): the picture and the marks arrive separately while dragging (#223)"
```

---

### Task 4: The view worker, switched on in the editor

**Files:**
- Create: `packages/web/src/views.ts`, `packages/web/src/viewWorker.ts`, `packages/web/smoke/drag.smoke.mjs`
- Modify: `packages/web/src/worker.ts:33-82` (moved out), `:198-280` (send `placed`), `packages/web/src/App.tsx:138`, `packages/web/smoke/adjust.smoke.mjs` (last check), `packages/web/package.json` (`"smoke:drag"`)

**Interfaces:**
- Consumes: `DragViews`, `placedPicture`, `PROXY_SIDE`, `ViewChannel` through `Runner`.
- Produces: `views.ts` exports `imageView`, `layerViews`, `stageView` (today's `view` in `worker.ts`) and `resetPngs()`, moved unchanged.

- [ ] **Step 1: Write the browser check, `drag.smoke.mjs`**

Same frame as `adjust.smoke.mjs` (server, `check`, `settled`, `picPx`). Record changes with a `MutationObserver` on the canvas's `image[href]` and on `.strip .box[data-key="centerline"] img.now[src]`, each with `performance.now()` and, for the canvas, the picture's long side. Add Adjust after the source, look at it, let it settle, then:

1. Press Brightness, make **one** move and hold: "the picture changes before Centerline's strip picture does".
2. Drag back and forth 90 moves, 16 ms apart: "every picture while dragging is full size", and "Centerline's strip picture changed at least 3 times".
3. Hold still 1 s, screenshot the canvas, let go, settle, screenshot: "the picture under a resting slider is already the final one" (identical bytes).
4. From letting go until settled: "no picture smaller than full size appears".
5. Turn on Compare with strips source, adjust, centerline. One move and hold: "Adjust's strip changes before Centerline's", "both change without letting go", "the source strip doesn't change".
6. Look at the end result and drag: "the lines change while dragging".
7. "no errors in the console".

In `adjust.smoke.mjs`, the last check now expects Threshold's Level to stay sharp: `dragged === sharp && released === sharp`, worded `the picture stays sharp while Level moves and after`.

- [ ] **Step 2: Run both to see them fail**

Run (from `packages/web`): `BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/drag.smoke.mjs; PORT=5299 node smoke/adjust.smoke.mjs`
Expected: FAIL on "every picture while dragging is full size" (400 px) and on the changed Adjust check.

- [ ] **Step 3: Implement**

- `views.ts`: move the code; `worker.ts` imports it.
- `viewWorker.ts`: `placed` → `DragViews.take` and `resetPngs()`; `view` → `answer`, with `stageView` as `draw`. Handle messages one at a time, in order.
- `worker.ts`: after a full run's thumbnails, if `msg.placed` and the pair (source key, `placementKey(recipe)`) differs from the last one sent, post `placedPicture(full, proxy, src, msg.recipe)`. A new source clears that memory.
- `App.tsx`: `new Runner(setRun, { dragViews: true })`.

- [ ] **Step 4: Run the checks**

Run: `pnpm typecheck && pnpm test` from the root, then from `packages/web` build and run `drag`, `adjust`, `stale-dim`, `turing-cancel`, `mixed-fill` and `layout` smokes.
Expected: all pass, except layout's "a lane step's thumbnail is 2×2 too", which already fails on main.

- [ ] **Step 5: Commit**

```bash
git add packages/web
git commit -m "feat(web): the picture follows the slider, sharp, in its own worker (#223)"
```

---

### Task 5: Timings and docs

**Files:**
- Create: `packages/web/smoke/drag-timing.mjs`, `docs/adr/0018-a-second-worker-draws-the-picture-while-dragging.md`
- Modify: `CHANGELOG.md`, `GLOSSARY.md:88`, `docs/manual/en/02-editor.md:38`, `docs/superpowers/specs/2026-12-24-photo-prep-design.md` ("Dragging")

- [ ] **Step 1: Write `drag-timing.mjs`**

`node smoke/drag-timing.mjs [dist folder] [photo]`. Not a pass/fail check: it prints a table. For Brightness and Sharpen on Adjust, and for Brightness in Compare and at the end result: pictures per second, first picture, median gap, 95th percentile gap, largest gap, sizes seen, Centerline strip changes per second. Then eight Brightness drags that each end somewhere different, with the time from letting go to the full result.

- [ ] **Step 2: Time today's build and the new one, two runs each, on the sample and on a 12-megapixel photo**

Build main (24504dc or newer) into one folder and this branch into another. Expected: every target in Global Constraints holds; the end result, Compare and release are no slower than main beyond run-to-run noise. If one misses, stop and use superpowers:systematic-debugging; don't move the target.

- [ ] **Step 3: Write the docs**

- ADR 0018, in the shape of 0017: context (one worker, Centerline can't be interrupted), decision (the view worker draws the picture; the pipeline worker keeps the marks, full runs and exports), consequences (at most about 24 MB for the second copy of the placed picture, plus each step's result up to the one looked at; the full run redoes one quick step; the swapped version's first release took 3.3 s and why).
- Glossary, **Proxy**: "A downscaled copy of the Source (400 px) used while a slider is being dragged: for the marks, and for the picture you're looking at when its step is too slow to draw at full size."
- Manual §2, **Live**: "When it's ticked, the picture updates while you drag a slider: the step you're looking at first, then the lines and the strip. A slow step shows a coarser picture until you let go." Keep the sentence about unticking.
- Changelog, Unreleased: "**Dragging a slider is smoother (#223).** The picture you're looking at now follows the slider at full detail instead of waiting for the lines, and Compare's quick strips update first. Slow steps still show a coarser picture until you let go."
- Design doc, "Dragging": the release bullet and the two-traps bullet now say what was built, with a link to ADR 0018.

- [ ] **Step 4: Run everything**

Run: `pnpm typecheck && pnpm test && pnpm build`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -A docs GLOSSARY.md CHANGELOG.md packages/web/smoke/drag-timing.mjs
git commit -m "docs: smoother dragging: timings, ADR 0018, manual and changelog (#223)"
```

Then a fresh review of the whole branch, and Luke's yes before merging and deploying.
