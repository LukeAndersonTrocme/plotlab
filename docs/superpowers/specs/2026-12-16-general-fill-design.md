# General Fill v1.0: design

Issue #117 (parent #104). Agreed with Luke 2026-12-16. Target: live on GitHub Pages before the test-print session with bosny on the GCC Expert II, Friday 2026-12-18.

## Why

bosny's feedback on v0.1: "steps within a feature, not on top of a feature". One part of the chain makes closed shapes, and a texture fills each shape. Darkness sets the texture's density. Halftone, filled mosaic, stencil and pixel hatching are all versions of this, so they should be presets of one Fill step, not separate tools. Friday is the first chance to print it on a real plotter.

## Goals (v1.0)

- Fill accepts any closed shapes: tone bands (Bands) and mosaic squares (Grid cells), with tilings and contour shapes coming later from the same input.
- Textures: **lines**, **dots**, **single dot**, **solid**. The same texture goes in every shape, and darkness sets its density.
- A **Line up with each shape** option, besides the paper-anchored grid used today.
- **Halftone** and **Filled mosaic** presets, with golden cases.
- Everything is plottable, and the new textures and presets are labelled experimental.

## Non-goals (for now)

- Per-band textures (#119): the next PR, if time allows before Friday.
- Centre-line and concentric textures, and the Single-line trace rework (#118).
- Dither, Turing and stipple textures (#120).
- Stencil cut lines with bridges (#121), and chisel textures (#123).
- A region-finding (polygonize) module. The cell-families thread owns that. Fill keeps its small, local scanline clipping.

## Anti-goals

- A chain of steps inside each shape.
- A second Fill step beside the old one.
- Breaking existing recipes: Topographic hatching, Pixel hatching and Dotted bands must render exactly as before (their goldens don't change).

## Approaches considered

1. **Extend the existing Fill to version 3. Chosen.** Bands and Grid cells already make shapes, and Fill already fills them, so the shapes-plus-texture split is already in the chain. Old recipes keep working, and #119 has one place to go.
2. A new "General Fill" step beside the old one. Nothing old could break, but bosny would see two overlapping Fills and every preset would have to pick one. Rejected.
3. One step per texture. This goes against "one texture chosen in one place", and per-band choice would then need a chain inside the chain. Rejected.

## Design

### Shapes in

Every `Polygon` feature in a layer is a shape. Anything else passes through untouched, as today.

**Darkness of a shape**, 0..1, read in this order:
1. `toneLo`/`toneHi` midpoint (Bands, as today);
2. `tone` (Grid cells);
3. `level / count` (fallback, as today).

**Band number.** Cycle mode, per-band settings, cumulative and "leave the lightest band as paper" all need a band number. When shapes carry no `level` (Grid cells), Fill ranks their distinct darkness values. Levels upstream gives a handful of values, so the squares fall into those bands. With continuous tone there are many values: Fill then splits darkness into 5 even bands, for these options only. *(Builder's call: the number 5.)* Lines and dots in Smooth mode use the shape's own darkness directly.

This fixes today's bug where Grid cells → Fill renders a blank page: every square counted as band 1, which "leave the lightest band as paper" then skipped.

### Textures (`Fill with`)

- **Lines** (as today): spacing from darkness, angle settings as today.
- **Dots** (as today): a lattice of dots, spacing from darkness.
- **Single dot (new):** one filled disc per shape, drawn with `discPath` (#152, `fill/disc.ts`, `rings` mode). It sits at the shape's centre: the bounding-box centre if that point is inside the shape, otherwise the inside point farthest from the edge (sampled on a coarse grid). Its area grows with darkness, so radius = `maxR · √darkness`. `maxR` is the largest radius that fits around that point, times a **Largest dot** setting (% of that, default 100). A disc too small to fill is a pen tap (the helper already does this).
- **Solid (new):** a hatch spaced at 0.8 × **Pen width**, the same share `discPath` uses, plus the shape's outline. It ignores darkness and spacing. In Filled mosaic, darkness is already in the square's size.

**Pen width** is a new setting (default 0.5 mm), shown for Single dot and Solid. Steps don't know the machine's pen today. Reading it from the pen profile is a later improvement.

**Dot size** stays for Dots.

### Line up with each shape (new, boolean, default off)

Off: every lattice is anchored at the paper's (0, 0), as now (ADR 0009), so neighbouring shapes line up. On: each shape's lattice is anchored at its centre, so lines and dots sit centred in each square. This matters for Lines, Dots and Solid. Single dot is always centred.

### Version and migration

Fill goes to version 3. `migrate` from v2 changes nothing, because v2 recipes have no new texture and the alignment default is off. The old texture values `lines` and `dots` keep their ids. The new options get the experimental badge in their labels or help.

### Presets

- **Halftone (experimental):** Tone → Grid cells (outline, cell 3 mm, threshold 0) → Fill (single dot, Line up with each shape, Leave lightest as paper off) → Order (nearest).
- **Filled mosaic (experimental):** Tone → Levels (5) → Grid cells (sized by darkness, as Vector mosaic) → Fill (solid) → Order.
- Goldens for both. A gallery picture if the gallery needs one per preset.

### Plot order

The Order step (nearest first) handles it. Check: a Halftone of an A4 page at 3 mm cells (~7,000 dots) orders in reasonable time in the browser, and the pen path doesn't zigzag across the page. If it's too slow, report it rather than redesign it in this PR.

### Help

Update `fill/help.md`: the textures, Pen width, Line up with each shape, and the fact that Fill now takes Grid cells too. Run `gen:help`.

## Tests

- Unit tests: darkness and band reading (Bands, Grid cells with Levels, continuous Grid cells); single-dot placement and size, including a concave or holed shape where the centre falls outside; solid spacing; per-shape alignment.
- Goldens: the existing Fill presets are unchanged, and there are new Halftone and Filled mosaic goldens.
- A smoke test on a production build: both presets render.

## Left to the builder

- The farthest-inside-point method (a coarse grid is fine).
- Ordering of paths within one shape (rings, then hatch).
- Exact preset numbers after a visual check.
