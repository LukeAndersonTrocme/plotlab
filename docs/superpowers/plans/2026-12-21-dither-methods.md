# #217 More dither methods: plan

Branch `feat/217-dither-methods`, worktree `plotlab-wt/217-dither-methods`. Issue #217 is the spec.

Decisions (Luke, 2026-12-21):
- Method stays a flat dropdown, ordered by family: error diffusion, then ordered, then random.
- Clustered dot is its own method, "Ordered (clustered dot)", and shares Pattern size with Bayer.
- Cell dither's "How error is passed on" (squares) gets the six fixed-weight kernels only. It leaves out Ostromoukhov (its weights depend on tone, which the cell kernel can't see) and Riemersma (Visit order → Hilbert curve is the nearest thing). The help text says so.

No step version bump and no migration: old params give the same output. Goldens must not change.

Final Method order: Floyd–Steinberg, Atkinson, Jarvis–Judice–Ninke, Stucki, Burkes, Sierra, Two-row Sierra, Sierra Lite, Ostromoukhov, Riemersma (Hilbert curve), Ordered (Bayer), Ordered (clustered dot), Random, Blue noise.

## Task 1: fixed-weight kernels (engine + both steps)

`packages/engine/src/cellmap/kernels.ts`: widen `OffsetKernelName` and add these to `OFFSET_KERNELS` as `[dx, dy, w]` for a left-to-right scan:

| name | divisor | taps (dx, dy, numerator) |
|---|---|---|
| `jarvis-judice-ninke` | 48 | (1,0,7) (2,0,5) · (-2,1,3) (-1,1,5) (0,1,7) (1,1,5) (2,1,3) · (-2,2,1) (-1,2,3) (0,2,5) (1,2,3) (2,2,1) |
| `stucki` | 42 | (1,0,8) (2,0,4) · (-2,1,2) (-1,1,4) (0,1,8) (1,1,4) (2,1,2) · (-2,2,1) (-1,2,2) (0,2,4) (1,2,2) (2,2,1) |
| `burkes` | 32 | (1,0,8) (2,0,4) · (-2,1,2) (-1,1,4) (0,1,8) (1,1,4) (2,1,2) |
| `sierra` | 32 | (1,0,5) (2,0,3) · (-2,1,2) (-1,1,4) (0,1,5) (1,1,4) (2,1,2) · (-1,2,2) (0,2,3) (1,2,2) |
| `sierra-2` | 16 | (1,0,4) (2,0,3) · (-2,1,1) (-1,1,2) (0,1,3) (1,1,2) (2,1,1) |
| `sierra-lite` | 4 | (1,0,2) · (-1,1,1) (0,1,1) |

Dither: add them to `DitherMethod`, the Method options, and serpentine's `visibleWhen`. `ditherTone` already reads `OFFSET_KERNELS[method]`.
Cell dither: add them to `squareKernel` options (same labels).

Tests (TDD): every kernel sums to 1 except Atkinson (6/8); no tap has dy < 0 or (dy = 0, dx ≤ 0). Add the six to `methods` in `dither.test.ts`, so they get the flat-50%-grey, black/white, gradient, frame and determinism tests. In `cell-dither.test.ts`, square + each new kernel on 50 % grey gives 47–53 % ink.

## Task 2: Ostromoukhov

Table: `packages/steps/src/dither/ostromoukhov.ts` (already in the worktree). It comes from Ostromoukhov's reference code `varcoeffED.c` v1 (Aug 2001). Two independent GitHub copies agree, every row adds up, and the table is symmetric. Rows are `[right, down-left, down, sum]` by input level 0..255.

In `ditherTone`, method `ostromoukhov`: scan like the others (serpentine honoured, default on, as in the paper). Row = `Math.round(t0 * 255)` where `t0` is the cell's **original** tone, not the running value with error added (the reference code indexes by input level; the table is symmetric, so ink vs lightness doesn't matter). Error split: right gets `err·r/sum`, down-left gets `err·dl/sum`, down gets the rest (mirror dx on reversed rows).
Test: in `methods`, plus the table has 256 rows, each row adds up, and it is symmetric.

## Task 3: Riemersma

Method `riemersma`: visit the `w×h` cells along a Hilbert curve on the smallest 2^k square that covers them, skipping points outside. Keep a queue of the last 16 errors. Weights: `wt[i] = round(16^(i/15))` for i = 0..15 (1 … 16, newest = 16). For each cell: `v = t + Σ err[i]·wt[i] / 16`, `on = v >= 0.5`. Then shift the queue and push `t - on`. Note that's the **original** tone minus output, as in Riemersma 1998 ("A balanced dithering technique", C/C++ Users Journal). Serpentine is hidden for it.
Hilbert: export a small `hilbertD2xy`/walk helper from the engine, or reuse `hilbertIndex` from `cellmap/order.ts` by exporting it and sorting cell indices by it. Either is fine; don't duplicate the bit-twiddling.
Test: in `methods`, plus "visits every cell exactly once" on a non-power-of-two grid (e.g. 13×7).

## Task 4: Bayer 16 × 16 and clustered dot

Pattern size gains `{ value: "16", label: "16 × 16" }`, visible for `bayer` and `clustered`.
`clusteredDotMatrix(n)` (exported, like `bayerMatrix`): a 45° screen with two dot centres per tile, at (0,0) and (n/2, n/2), wrapping around. Rank cells 0..n²-1 by toroidal distance to the nearest centre, nearest first. Break ties by angle around that centre, then by index, so the result is deterministic. Thresholding is as in Bayer (`t > (rank + 0.5)/n²`), so ink dots grow from the centres and merge into shrinking paper holes past 50 %.
Tests: `bayerMatrix(16)` is a permutation of 0..255. `clusteredDotMatrix(n)` is a permutation for n = 2, 4, 8, 16. At 25 % grey, the inked cells of a tile form two connected clumps (the "clustered" property). `clustered` joins `methods`.

## Task 5: help, docs, verification

- `dither/help.md`: one line per new method saying what it looks like (e.g. JJN/Stucki: "spread wider than Floyd–Steinberg: smoother, softer grain, less wormy"; Burkes: "close to Stucki, a bit faster and crisper"; the Sierras: from wide and soft to Lite's near-Floyd–Steinberg; Ostromoukhov: "weights change with the tone, so mid-greys lose the regular textures Floyd–Steinberg leaves"; Riemersma: "follows a winding curve, so the grain has no rows or diagonals"; Bayer 16: 257 levels; clustered dot: "dots grow from centres like a newspaper halftone"). Update the `method` param's short help and the Pattern size text.
- `cell-dither/help.md` and the `squareKernel` help: list the six and say why Ostromoukhov and Riemersma aren't there.
- `pnpm --filter @plotlab/steps gen:help`.
- `docs/processes/tone-as-marks/dithering.md`: one sentence naming the wider-spread kernels plotlab offers, and clustered dot as the halftone-like ordered pattern. Manual: check `docs/manual/en/` for any method list (03-ideas only names the step, so it probably needs nothing).
- `pnpm typecheck && pnpm test && pnpm build`. Goldens unchanged. Browser smoke on a production build (`vite preview --port 5199`): pick each new method on the default picture and check that it renders. The 2×2 lane-thumbnail smoke failure is pre-existing.
- PR to main; **merge only on Luke's yes**.

Execution: subagent-driven. Tasks 1–4 touch the same `ditherTone`, so run them in order on this branch, with a review after each, then Task 5.
