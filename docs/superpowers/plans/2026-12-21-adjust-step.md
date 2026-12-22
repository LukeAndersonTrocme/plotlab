# Adjust step (#223, slice 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new picture-in, picture-out **Adjust** step (Brightness, Contrast, Gamma, Smooth, Local contrast, Sharpen) that goes before Dither, Cell dither, Stipple, Threshold, CMYK and Ink density, keeps colour, and does nothing at its defaults.

**Architecture:** Pure per-plane filters in `packages/steps/src/adjust/filters.ts` (tone curve, guided filter, unsharp mask, base/detail local contrast) built on one shared blur moved from Levels into the engine. The step in `adjust/index.ts` splits the picture into planes, runs the filters in a fixed order, and writes the planes back (alpha untouched). A new `advanced` param flag folds settings under **More settings**.

**Tech Stack:** TypeScript, pnpm workspaces, vitest, React (web), Playwright (smoke).

**Spec:** `gh issue view 223 -R LukeAndersonTrocme/plotlab --comments`. The 2026-12-21 comment is binding (Adjust as its own step; slice 1 = sliders only; `advanced` flag; defaults do nothing; keeps colour; radii in mm). Slice 2 (curve param + histogram) is out of scope.

## Global Constraints

- Vocabulary from `GLOSSARY.md`. In public text the co-designer is "bosny" (lowercase); never a real first name.
- Every number param gets a slider and a numeric field (the existing number control does both). Help must make sense to a non-programmer.
- Steps work in mm: px = mm / (img.frame.widthMm / img.width). Never a fixed pixel radius.
- Engine code imports no DOM or Node APIs.
- No recipe schema bump, no migration: Adjust is new, and the `advanced` flag changes no output.
- Existing goldens must not change (Levels' blur moves but keeps identical output). Only the new Adjust golden is approved.
- After editing any `help.md`: `pnpm --filter @plotlab/steps gen:help`.
- Done means `pnpm typecheck && pnpm test && pnpm build` pass.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions taken in this plan

- **Order of operations:** Smooth → Brightness → Contrast → Gamma → Local contrast → Sharpen. Smooth first so no later step amplifies JPEG noise. Global tone next, so local contrast and sharpen work on the tones dithering will see. Sharpen last so its edge overshoot is not re-boosted by local contrast, and edges are crispest right before dithering.
- **Smooth = edge-preserving guided filter** (self-guided, He et al. 2010), not a plain Gaussian. A Gaussian also blurs the edges that Sharpen and dithering need; a guided filter flattens grain but keeps edges, costs a fixed 4 blurs per plane at any radius (box-based, O(N)), and reuses the shared blur. A bilateral filter would be O(N·r²).
- **Local contrast = base/detail tone map on lightness**, not CLAHE. Base = guided filter of lightness at a large radius (edges kept, so no halos at strong edges); detail = lightness − base, boosted. One guided filter on one plane: fast enough for live. CLAHE adds histogram equalisation (changes the global look), tile and clip settings, and a 256-bin quantisation of float data.
- **Local contrast size is fixed** at 1/25 of the picture's shorter side in mm (no extra slider; see open question).
- **Lightness** = Rec. 709 luminance of the stored (sRGB-encoded) values, `luminance()` from the engine, as Ink density uses.
- **No-op exactness:** each operation is skipped entirely when its param is at its no-op value; with all defaults `run` returns `img` itself. Never compute `(v − 0.5)·1 + 0.5` (float rounding would break byte-identity).
- **Cost "live"** if Task 4's timing holds (≤ 500 ms at 2 MP RGB with every setting on); else "on-demand" (see Task 4 Step 6).

## Review Focus

1. **Default recipe, any channel count (1, 3, 4):** output must be byte-identical to the input → Task 4 `no-op` tests per channel count.
2. **Alpha channel (4 channels):** never touched by any setting → Task 4 `alpha untouched` test with every setting on.
3. **Radius below one working pixel** (coarse working detail, e.g. plotter at 0.5 mm/px with Sharpen radius 0.3 mm): blur is a no-op, so Sharpen/Smooth silently do nothing → Task 4 warning tests.
4. **Near-black pixels under Local contrast:** ratio L'/L blows up → Task 3 `near-black` test (offset fallback, finite, in 0..1).
5. **Proxy vs full resolution:** same mm settings must look the same at both → Task 4 `proxy agrees` test (two resolutions, means within 0.02).

---

### Task 1: Move the blur into the engine as `blurPlane`

**Files:**
- Modify: `packages/engine/src/image.ts` (add `blurPlane`, `MIN_BLUR_SIGMA_PX`)
- Modify: `packages/steps/src/levels/index.ts:29-54` (delete `blurTone`, import `blurPlane`)
- Modify: `packages/steps/test/levels.test.ts:4,44-51` (move the `blurTone` test out)
- Test: `packages/engine/test/image.test.ts`

**Interfaces:**
- Produces: `blurPlane(data: Float32Array, w: number, h: number, sigmaPx: number): Float32Array` (exported from `@plotlab/engine` via `image.ts`). Same body as Levels' `blurTone`. Returns **the input array itself** when the box radius rounds below 1; callers must never mutate the result.
- Produces: `MIN_BLUR_SIGMA_PX = Math.sqrt(3) / 2` (≈ 0.866), the smallest sigma at which `blurPlane` does anything (box radius `round((√(4σ²+1) − 1)/2) ≥ 1` ⇔ σ ≥ √3/2).

- [ ] **Step 1: Write failing tests** in `image.test.ts` under `describe("blurPlane")`:
  - `keeps the mean` (moved from levels.test: 10×10 stripes, σ = 2, means equal to 2 dp).
  - `does nothing below MIN_BLUR_SIGMA_PX`: `blurPlane(d, 10, 10, MIN_BLUR_SIGMA_PX - 0.01)` returns `d` (`toBe`); at `MIN_BLUR_SIGMA_PX + 0.01` it does not.
  - `a flat plane stays flat`: constant 0.3 plane, σ = 5 → every value within 1e-6 of 0.3.
- [ ] **Step 2:** `pnpm --filter @plotlab/engine test image` → FAIL (`blurPlane` not exported).
- [ ] **Step 3:** Move the function body verbatim; rename to `blurPlane`; Levels imports it from `@plotlab/engine`; drop the `blurTone` import/test from `levels.test.ts`.
- [ ] **Step 4:** `pnpm --filter @plotlab/engine test image && pnpm --filter @plotlab/steps test levels && pnpm vitest run golden` → PASS, no golden changes (`git status golden/` clean).
- [ ] **Step 5: Commit** `refactor: move Levels' blur into the engine as blurPlane (#223)`.

### Task 2: `advanced` param flag → More settings

**Files:**
- Modify: `packages/engine/src/params.ts` (`ParamBase`)
- Modify: `packages/web/src/settings.ts:7` (`isMore`)
- Modify: `packages/cli/src/main.ts:47-62` (`describe`)
- Test: `packages/web/test/settings.test.ts`

**Interfaces:**
- Produces: `ParamBase.advanced?: true` with doc comment "Shown under More settings in the app; still validated and used like any other setting."
- `isMore(d) = d.advanced === true || d.type === "table" || (d.type === "number" && d.seed === true)`.
- CLI `describe`: append `  (more settings)` after the range/default for advanced params (before the `only when` condition).

- [ ] **Step 1: Write failing test** `folds params marked advanced, in declaration order`:
  ```ts
  const decls = { a: num(), b: { ...num(), advanced: true }, c: num(), d: { ...enumP(), advanced: true } } as ParamDecls;
  expect(splitSettings(decls)).toEqual({ main: ["a", "c"], more: ["b", "d"] });
  ```
  (`num()`/`enumP()` are tiny local literal helpers.)
- [ ] **Step 2:** `pnpm --filter @plotlab/web test settings` → FAIL (type error / b in main).
- [ ] **Step 3:** Add the field, extend `isMore`, update `describe`.
- [ ] **Step 4:** `pnpm --filter @plotlab/web test settings && pnpm typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: advanced flag folds a setting under More settings (#223)`.

### Task 3: Plane filters

**Files:**
- Create: `packages/steps/src/adjust/filters.ts`
- Test: `packages/steps/test/adjust-filters.test.ts`

**Interfaces:**
- Consumes: `blurPlane` (Task 1).
- Produces (all pure, never mutate inputs, return new `Float32Array`s, results clamped to 0..1 where stated):
  - `EDGE_EPS = 0.01` — guided-filter ε: local spreads above ~0.1 (√ε) count as edges and are kept.
  - `toneValue(v: number, brightness: number, contrast: number, gamma: number): number` — brightness/contrast in %, gamma as factor:
    ```
    t = clamp01(v + brightness/100)            // skip when brightness = 0
    t = clamp01((t − 0.5)·2^(contrast/50) + 0.5) // skip when contrast = 0  (k: 0.25 at −100, 4 at +100)
    t = t^(1/gamma)                            // skip when gamma = 1 (>1 lightens midtones)
    ```
  - `guidedFilter(p: Float32Array, w, h, sigmaPx: number, eps = EDGE_EPS): Float32Array` — self-guided, B = `blurPlane(·, w, h, sigmaPx)`:
    ```
    m = B(p); mm = B(p·p); var = max(0, mm − m²)
    a = var/(var + eps); b = m − a·m
    q = B(a)·p + B(b)
    ```
  - `unsharp(p: Float32Array, w, h, sigmaPx: number, amount: number): Float32Array` — `clamp01(p + amount·(p − B(p)))`, `amount` as a factor (Sharpen % / 100).
  - `localContrast(L: Float32Array, w, h, sigmaPx: number, amount: number): Float32Array` — `base = guidedFilter(L, …)`; `L' = clamp01(base + (1 + 2·amount)·(L − base))`, `amount` = Local contrast % / 100 (detail up to ×3).
  - `applyLightness(data: Float32Array, channels: 1|3|4, L: Float32Array, L2: Float32Array): Float32Array` — returns new interleaved data: for 1 channel, `L2`; else per pixel, colour channels × `L2/L` when `L ≥ 1e-3`, else `+ (L2 − L)`; clamp01; channel 4 (alpha) copied.

- [ ] **Step 1: Write failing tests:**
  - `toneValue`: `(0.5, 20, 0, 1) → 0.7`; `(0.6, 0, 50, 1) → 0.7`; `(0.25, 0, 0, 2) → 0.5`; order: `(0.5, 10, 50, 1) → 0.7` (brightness before contrast); clamp: `(0.5, 100, 0, 1) → 1`, `(0.5, −100, 0, 1) → 0`; identity: `toneValue(v, 0, 0, 1) === v` for v in {0, 0.123456789, 1} (strict `toBe`).
  - `guidedFilter`: flat 0.4 plane stays 0.4 (±1e-5); noise ±0.03 on 0.5 drops in std by ≥ 3×; a 0/1 step edge (40×40, left half 0) keeps pixel values ≤ 0.1 two px left of the edge and ≥ 0.9 two px right (σ = 3).
  - `unsharp`: amount 0 equals input (±0); on a blurred step edge, the dark side dips below its input and the bright side rises above; flat plane unchanged; output within 0..1.
  - `localContrast`: amount 0 → equal to input within 1e-6; on a low-contrast texture (0.5 ± 0.05 checker, 8-px squares, σ = 20) amount 1 multiplies the std by ≥ 2; mean stays within 0.01.
  - `applyLightness`: RGB pixel (0.4, 0.2, 0.1) with L = 0.25, L2 = 0.5 → (0.8, 0.4, 0.2); near-black (0, 0, 0) with L = 0, L2 = 0.05 → (0.05, 0.05, 0.05) (finite); 4 channels: alpha 0.37 kept exactly; 1 channel → L2.
- [ ] **Step 2:** `pnpm --filter @plotlab/steps test adjust-filters` → FAIL (module missing).
- [ ] **Step 3:** Implement the functions above in `filters.ts`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(adjust): tone curve, guided filter, unsharp mask, local contrast (#223)`.

### Task 4: The Adjust step

**Files:**
- Create: `packages/steps/src/adjust/index.ts`, `packages/steps/src/adjust/help.md`
- Modify: `packages/steps/src/index.ts` (import, export, `allSteps` — put `adjust` **first**, so the menu and manual list it first)
- Modify: `packages/steps/src/help.generated.ts` (via `pnpm --filter @plotlab/steps gen:help`)
- Modify: `packages/web/src/strip.ts` ICONS: `adjust: "☼"`
- Modify: `packages/web/test/gaps.test.ts:44,65` (offered lists gain `"adjust"`)
- Test: `packages/steps/test/adjust.test.ts`

**Interfaces:**
- Consumes: Task 3 functions, `blurPlane`/`MIN_BLUR_SIGMA_PX`, `luminance` from `@plotlab/engine`, Task 2's `advanced`.
- Produces: `export const adjust = defineStep({ id: "adjust", version: 1, title: "Adjust", summary: "Brighten, darken, sharpen or smooth the picture before it turns into ink. Colours are kept.", input: "image", output: "image", cost: "live", … })`.

**Params** (declaration order = screen order; `advanced: true` on all but the first two):

| key | label | type / range / step | default (no-op) | unit | help (tooltip) |
|---|---|---|---|---|---|
| `brightness` | Brightness | −100..100, step 1 | 0 | % | Lighter or darker overall. 0 leaves the picture as it is. |
| `contrast` | Contrast | −100..100, step 1 | 0 | % | Above 0 pushes tones apart (darks darker, lights lighter); below 0 makes everything greyer. |
| `gamma` | Gamma | 0.2..5, step 0.01, `scale: "log"` | 1 | "" | Above 1 lightens the middle greys, below 1 darkens them. Black and white stay as they are. |
| `localContrast` | Local contrast | 0..100, step 1 | 0 | % | Brings out detail in flat areas without changing light and dark overall. |
| `sharpen` | Sharpen | 0..300, step 1 | 0 | % | Makes edges crisper, so dithering and stippling keep them. |
| `sharpenRadius` | Sharpen radius | 0.05..5, step 0.05, `scale: "log"` | 0.5 | mm | How wide the edges Sharpen works on are, on the paper. Small = fine detail, large = bold outlines. |
| `smooth` | Smooth | 0..2, step 0.05 | 0 | mm | Smooths away grain and JPEG noise but keeps edges. The number is how wide a speck it smooths out, on the paper. |

**run(img, p, ctx):** `mmPerPx = img.frame.widthMm / img.width`; if every param is at its no-op value (`sharpenRadius` ignored), `return img`. Otherwise split `img.data` into colour planes (1 or 3; alpha plane kept aside) and, in order:
1. `smooth > 0`: each colour plane ← `guidedFilter(plane, w, h, smooth / mmPerPx)`.
2. any of brightness ≠ 0, contrast ≠ 0, gamma ≠ 1: each value ← `toneValue(v, …)`.
3. `localContrast > 0`: `L = luminance(current)`; `L2 = localContrast(L, w, h, σ, localContrast/100)` with `σ = (min(frame.widthMm, frame.heightMm) / 25) / mmPerPx`; data ← `applyLightness(...)`.
4. `sharpen > 0`: each colour plane ← `unsharp(plane, w, h, sharpenRadius / mmPerPx, sharpen/100)`.
Return `{ ...img, data }` (same width, height, channels, frame). Note `luminance()` returns `img.data` itself for 1 channel: never write into it.

**Warnings** (via `ctx.warn?.`), when the setting is on but `radius/mmPerPx < MIN_BLUR_SIGMA_PX`; `need = ceil(MIN_BLUR_SIGMA_PX·mmPerPx·100)/100`:
- Sharpen: `Sharpen radius (${r} mm) is finer than the working detail (${mmPerPx} mm per pixel), so Sharpen does nothing. Set Sharpen radius to ${need} mm or more, or a finer Working detail in Page.`
- Smooth: same shape with "Smooth" and "Smooth".

**help.md** (format of `levels/help.md`): What it does (prepares the picture before Dither, Cell dither, Stipple, Threshold, Ink density or Separate CMYK; colours kept); Analog history: *To be written with bosny* (darkroom dodging and burning, unsharp masking with a blurred film negative); What the settings do physically, one bullet per setting, and a closing line giving the order: Smooth, then Brightness, Contrast and Gamma, then Local contrast, then Sharpen. Mention Gamma, Local contrast, Sharpen, Sharpen radius and Smooth are under **More settings**.

- [ ] **Step 1: Write failing tests** in `adjust.test.ts` (helpers like `reaction.test.ts`: `ctx`, an image builder taking channels, `run(img, params)` via `applyStep` with defaults merged; mm per px = 0.25):
  - `is a live picture-to-picture step; Brightness and Contrast up front`: input/output `"image"`, cost `"live"`, `splitSettings`-equivalent check: params with `advanced` are exactly `gamma, localContrast, sharpen, sharpenRadius, smooth`. Every number default is within range (covered by steps.test contract too).
  - `no-op at defaults, byte for byte` for channels 1, 3 and 4 (random data from `createRng(1)`): `out.data` equals input element-wise (`toEqual`), same frame/size/channels.
  - `alpha untouched` with every setting on (brightness 20, contrast 30, gamma 1.5, localContrast 50, sharpen 100, smooth 0.5): every 4th value equals input exactly; colour values all in 0..1.
  - `tone settings keep greys grey`: RGB with r = g = b everywhere, all settings on → r = g = b in output (±1e-6).
  - `brightness applies equally to every channel`: RGB (0.2, 0.4, 0.6) + Brightness 10 → (0.3, 0.5, 0.7) ±1e-6.
  - `local contrast keeps colour ratios`: a textured orange picture (r:g:b = 1 : 0.6 : 0.3 scaled by a 0.4–0.6 pattern), Local contrast 80 → each pixel's g/r and b/r within 0.01 of input (where no channel clipped).
  - `sharpen raises edge contrast` on a soft grey edge; `smooth lowers grain` (std of noise drops ≥ 2× at Smooth 1 mm).
  - `proxy agrees`: the same 40×40 mm picture at 0.25 and 0.5 mm/px, all settings on; downsample the fine result 2×2 and compare to the coarse one: mean absolute difference < 0.02.
  - Warnings: Sharpen 100, radius 0.1 mm at 0.25 mm/px → one warning containing `Sharpen does nothing` and `0.22 mm`; Smooth 0.1 → one containing `Smooth does nothing`; Sharpen 0 with radius 0.1 → no warning.
  - Update `gaps.test.ts`: `["adjust", "cmyk", "reaction"]` and `["adjust", "cell-dither", "cmyk", "dither", "reaction", "threshold", "tone"]`.
- [ ] **Step 2:** `pnpm --filter @plotlab/steps test adjust && pnpm --filter @plotlab/web test gaps` → FAIL.
- [ ] **Step 3:** Implement the step, register it, add the icon, write `help.md`, run `pnpm --filter @plotlab/steps gen:help`.
- [ ] **Step 4:** `pnpm --filter @plotlab/steps test && pnpm --filter @plotlab/web test` → PASS.
- [ ] **Step 5: Timing check (not a committed test):** in a scratch vitest file or `tsx` script, run `adjust` on a 1600×1250 RGB picture (2 MP) with every setting on (Smooth 1 mm, Local contrast 50, Sharpen 100 at 0.5 mm; 0.1 mm/px), best of 3. Record the ms in the commit message.
- [ ] **Step 6:** If > 500 ms, set `cost: "on-demand"`, update the cost assertion, and note it in the commit message for Luke. Otherwise keep `"live"`.
- [ ] **Step 7: Commit** `feat: Adjust step: brightness, contrast, gamma, local contrast, sharpen, smooth (#223)`.

### Task 5: Golden case and manual

**Files:**
- Create: `golden/cases/mona-adjust-atkinson.recipe.json`, `golden/approved/mona-adjust-atkinson.png` (approved)
- Modify: `docs/manual/en/03-ideas.md:20` (Image row: "the Source, Adjust, Reaction–diffusion")
- Check: `docs/manual/en/06-reference.md` (step text is generated from `help.md`; no hand edit), `docs/manual/README.md` rules.

**Interfaces:** consumes the `adjust` step (Task 4) and `dither` (`method`, `dotMm`).

- [ ] **Step 1:** Write the case (model: `gradient-dither-atkinson.recipe.json`): schemaVersion 2, `"target": { "kind": "raster", "dpi": 50 }`, paper 70×100 mm, margin 5, black ink, `"fixture": "mona-lisa-600.jpg"`, `"export": "png"`, steps `[{ "step": "adjust", "version": 1, "params": { "brightness": 5, "contrast": 25, "gamma": 1.2, "localContrast": 50, "sharpen": 120, "sharpenRadius": 0.8, "smooth": 0.6 } }, { "step": "dither", "version": 1, "params": { "method": "atkinson", "dotMm": 0.8 } }]`.
- [ ] **Step 2:** `pnpm vitest run golden` → FAIL ("no approved output for mona-adjust-atkinson").
- [ ] **Step 3:** `pnpm golden:approve`; `git status golden/` must show only the new case and its PNG (anything else changed = a regression from Task 1; stop and fix). Look at the PNG: the face should read crisper than `mona-atkinson-print.png`.
- [ ] **Step 4:** Manual edit in `03-ideas.md`; build the HTML manual to check the generated reference shows Adjust first: `pnpm --filter @plotlab/web manual -- --out /tmp/manual --no-pdf` (skip if pandoc is missing; say so).
- [ ] **Step 5:** `pnpm vitest run golden` → PASS.
- [ ] **Step 6: Commit** `test: golden for Adjust before Atkinson; manual lists Adjust (#223)` (message says the new golden was approved on purpose).

### Task 6: Browser smoke and verification

**Files:**
- Create: `packages/web/smoke/adjust.smoke.mjs` (structure copied from `smoke/mixed-fill.smoke.mjs`: spawns `vite preview --port $PORT --strictPort`, `check()` list, non-zero exit on failure)
- Modify: `packages/web/package.json` scripts: `"smoke:adjust": "BASE=/plotlab/ vite build && node smoke/adjust.smoke.mjs"`

- [ ] **Step 1: Write the smoke:** open the app; click `.strip .gap[data-gap="0"] .plus`; check `adjust` is offered; click `.add-menu [role=menuitem][data-step="adjust"]`; wait for `.strip .box[data-key="adjust"].sel`. In the Adjust card check: `[data-param="brightness"]` and `[data-param="contrast"]` are visible outside `details.more`; `details.more summary` reads `More settings (5)`; each number param has a range input and a number input. Screenshot the canvas, type 40 into Brightness' number field, wait until nothing is stale (as `mixed-fill` does), screenshot again: the bytes differ. Then set Brightness back to 0 and check the canvas matches the first shot.
- [ ] **Step 2:** `cd packages/web && BASE=/plotlab/ pnpm exec vite build && PORT=5199 node smoke/adjust.smoke.mjs` → all `ok`.
- [ ] **Step 3:** `pnpm typecheck && pnpm test && pnpm build` → all pass.
- [ ] **Step 4:** Run the other smokes once (`PORT=5199 node smoke/layout.smoke.mjs` etc. after one build). The known 2×2 thumbnail failure in the layout smoke is pre-existing, not a regression; anything else is.
- [ ] **Step 5: Commit** `test: browser smoke for the Adjust card (#223)`.
