# Cell dither: more cell families (vector port of the paper's patterns)

Date: 2026-12-16. Status: approved by Luke 2026-12-16.

## Intent

The cell-dither step cuts the picture into cells and gives each cell ink or no ink (or one paint). Today it offers four cell shapes: squares, hexagons, triangles and Voronoi. The cell-dithering paper (bosny and Luke, in a private repo) has built many more in Python: random dots, a gallery of classic tilings, bosny's own patterns, our patterns in his manner, and moiré. Luke wants everything the paper learns to fold back into plotlab, so bosny and anyone else can use these patterns on the live site, labelled experimental. Luke picked a **vector port**: the generators are rewritten in TypeScript inside plotlab and produce exact cell outlines with real settings.

A second reason: General Fill (#117–#121, being designed in parallel) needs closed shapes as vector outlines, for tilings as shape sources and for stencil cut lines. The region-finding module built here is meant to serve it too.

## Goals

- New cell families in the cell-dither step, each with its own settings, all under the step's experimental badge:
  1. **Random dots** (bosny's pattern): equal discs, each new centre outside every earlier disc, placed to saturation, later discs on top. Each visible piece is one cell, and slivers are kept. Settings: cell size, seed.
  2. **Tilings**: 24 named tilings. 8 Archimedean, 4 Laves (rhombille, Cairo, floret, kites), 4 floors and walls (herringbone, basketweave, two squares, fish scales), 4 aperiodic (Penrose rhombs, Penrose kites and darts, Ammann–Beenker, the hat), and 4 irregular (jigsaw, L-trominoes, plus pentominoes, quadtree). Settings: which tiling, cell size, seed where random.
  3. **bosny's patterns**: nested diamonds, two diamonds, stained glass, hexagons, overlapping rings. Luke confirmed 2026-12-16 that these may ship in the public app.
  4. **Our patterns** in bosny's manner: concentric Truchet, zigzag Truchet, hexagonal Truchet, overlapping circles, spiral, waves, stacked squares, stacked triangles, stacked spirals, stacked mixed shapes, ripples.
  5. **Moiré**: two or three sets of concentric rings, or rings crossed with straight lines. Cells are smallest where the sets cross at right angles, so moving the centres moves the detail. Settings (Luke, 2026-12-12): the centres, the ring spacing and the number of rings, plus a different spacing per centre, a third centre, and rings × lines.
  6. **Cells from a file** (deferred to #29): the web app takes the same polygons file the command line's `--cells` already reads (`{ "polygons": [[[x, y], ...], ...] }`, mm, picture frame, origin top-left). SVG upload is a stretch goal.
- A reusable **region finder** in `packages/engine`: given lines, polylines and closed curves in mm, it returns the closed regions between them as hole-free rings, clipped to a frame. It can also merge neighbouring regions that share a label (needed for random dots, and later for General Fill's bands).
- Same output contract as today's families. Every new family produces a `CellMap` (`packages/engine/src/cellmap/types.ts`) through `buildCellMap`, so dithering, kernels, orders, colour, the CLI JSON and the paper's measurements work unchanged.

## Non-goals

- Patterns placed on the picture (moiré centres chosen from a face, image contours) are **phase 4**. For now, moiré centres are settings the user sets.
- No change to how dithering works, and no new defaults. Which kernel and tone space become defaults waits on the paper's Plan 3 ablations.
- The paper repo does not switch to plotlab's generators in this work. Whether its measurements should later come from plotlab's code (one source of truth) is Luke's call, and it affects the paper's reproducibility pin.
- No polygon library dependency unless the builder finds one that does noding and face extraction well. Booleans alone (clipper, martinez) aren't enough.

## Anti-goals

- Slow or fragile output: a pattern that silently drops cells, leaves gaps, or overlaps. Every family must tile the frame exactly; there is a test for that.
- Settings nobody can read. Labels and help say what the setting does to the picture, in plotlab's plain help voice.
- Calling bosny anything but "bosny" in public text; calling plotlab "open source".

## Constraints

- `MAX_CELLS` (250 000) still applies. Refuse with the existing message style.
- `cellMm` keeps its meaning for every family: the square root of the mean cell area. The paper's `mean_area` is `cellMm²`. Moiré's ring spacing replaces cell size: it hides `cellMm`. (Showing the resulting mean cell size waits on the info line in #162.)
- Deterministic for a given seed (`createRng`). Random families will not match Python's numpy output point for point; they must match it statistically.
- Must work in every browser (no SharedArrayBuffer). It runs in the existing worker, and the step stays `cost: "on-demand"`.
- New params need a step version bump (cell-dither is v4), and old recipes keep working.

## Approaches (Luke picked 1, 2026-12-16)

1. **Vector port (picked).** A TS region finder plus each generator ported. Exact outlines, real settings, and the same module serves General Fill and stencils. The most work; the risk is the region finder's edge cases.
2. **Raster labelling.** Draw the lines on a fine pixel grid and label the connected regions. Cheap and robust, but the outlines are approximate and no use to General Fill or stencils.
3. **Ship pre-made files** from Python, plus an upload. Quickest, but no settings (no moiré centres, no new dot seed).

## Decided design

### Region finder (`packages/engine/src/geometry/`, new)

- Input: curves as point lists (open or closed) in mm, plus a frame rectangle.
- Snap every point to a fixed grid (1e-6 mm), so equal circles and shared tile edges coincide exactly. The Python version needed the same care: it builds every circle with the same point count and start angle.
- Node all segments at their crossings, using a spatial hash so the work scales with the number of segments.
- Build a planar graph and walk its faces. Drop the outer face and faces under 1e-6 mm².
- **Regions keep their holes.** The finder returns each region as an outer ring plus hole rings, so General Fill and stencils get exactly the drawn lines, with no extra cuts. A separate helper, `splitHoles`, turns a region with holes into hole-free pieces for cell maps. It cuts through each hole with a vertical line, as the Python `_split_holes` does, so cell counts match the paper. *(Claude's call, after the builder check.)*
- **Label and merge**: a caller can give each face a label (for random dots, the topmost disc covering the face; for the stacked patterns, the topmost target and band) and ask for neighbouring faces with the same label to be merged into one region.
- **Small pieces**: by default, faces under a caller-given area are dropped, matching Python per family: 1e-6 mm² for moiré and line patterns, and 1e-4 band-width² for the stacked patterns. Ripples instead merge pieces under 0.05 into a neighbour (an optional "merge small into neighbour" operation), and random dots keep every sliver (Luke's choice for dots). *(Claude's call: parity with the paper first.)*

### Generators (`packages/engine/src/cellmap/families/`, new)

- **Periodic tilings**: one repeat unit plus two lattice vectors, copied across the frame (as `_repeat` and `_arrangement` do in Python), scaled so the mean cell area is `cellMm²`.
- **Aperiodic tilings**: substitution, ported from `_penrose_*`, `_ammann_beenker` and `_hat`.
- **Line patterns** (bosny's, ours, moiré): the curves, then the region finder.
- **Stacked patterns** (overlapping rings, waves, stacked squares, triangles, spirals and mixed shapes, ripples): Python builds these by subtracting shapes. In TS they go through the region finder with the "topmost target and band" label and merge, which gives the same cells.
- **Parity details are requirements, not choices**: the same point counts on circles and arcs as Python (96 per circle in `_circle`, 24 per arc, about 0.3 mm spacing for moiré rings, and the spiral's sampling), the same drop thresholds, and each pattern centred on the frame's centre.
- **Seed**: every random pattern uses the step's seed (dots, Truchet variants, rings, stacked patterns, ripples, quadtree, jigsaw, L-trominoes).
- **Irregular tilings** are generated to cover any frame, not the paper's fixed 100 × 100 mm.
- **Random dots**: disc centres by dart throwing with a bucket grid, then a jittered sweep to saturation (`_dots_discs`). Then the region finder with the label "topmost disc" and merge.
- The source is the paper repo's `measure/mosaics.py` and `measure/tilings.py` (private, `~/Documents/cell-dithering-paper`). Port behaviour, not code style.

### Step params (cell-dither v5)

- `family` gains `dots`, `tiling`, `pattern`, `moire` and `file`.
- `tiling` (enum of the 24) shows for `family = tiling`. `pattern` (enum: bosny's 5, then our 11) shows for `pattern`. In the list, bosny's patterns are grouped under "bosny's patterns".
- Moiré: centre A and centre B (x and y as % of the frame), "Third centre" (off by default, with its own x and y), "Cross with" (rings | straight lines), ring spacing in mm, spacing for B (default: the same as A), and number of rings (default: enough to cover the frame).
- `seed` (already a param) drives dots and the random tilings.

### Cells from a file (web)

Deferred to #29 (Luke, 2026-12-16): ship the families first, and build the upload when #29 builds the file route for both. The command line's `--cells` keeps working meanwhile. Why: a step can't see stored files today: `run` gets only the image, params and `StepContext`, so an upload needs a new route through the pipeline cache key, the worker messages and storage. That is the same route #29 (reference images in projects) needs.

## Phasing (each phase is a PR that ships as experimental)

1. The region finder and the periodic tilings (the Archimedean builder already needs face finding).
2. The region finder, then bosny's patterns, our patterns, moiré and random dots.
3. The aperiodic and irregular tilings.
4. Patterns placed on the picture (image contours; moiré centre presets).

## Verification

- **Exact cover**: for every family at two cell sizes, the cell areas plus the area of dropped small pieces sum to the frame's area (to 1e-6), no two cells overlap (sampled point tests), and every ring is simple. The dropped area is reported in the test output.
- **Parity with the paper**: a small fixtures file made by a new export script in the paper repo (`measure/export_fixtures.py`, on its own branch there) (cell count, mean area, area quantiles per pattern at a fixed frame and size) goes in `packages/engine/test/fixtures/`. Deterministic families must match the counts exactly and the areas to 1e-6; random families must match them to within a stated tolerance.
- **Region finder unit tests**: crossing lines, tangent circles, an island inside a face, shared edges, collinear overlaps, and label merging.
- Existing goldens unchanged, because the old families don't change.

## Left to the builder

The graph data structure, the noding algorithm, how islands are split, the file and module layout below the two folders named above, the help wording (plain plotlab voice), the param ids, and the performance work, as long as a 210 × 297 mm frame at 1 mm cells builds in a few seconds in the browser.

