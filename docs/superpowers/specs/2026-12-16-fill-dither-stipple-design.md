# Fill dither and stipple textures (#120, part 1): design

Agreed with Luke 2026-12-16 ("looks good, carry on"). Parent: #104. Follows per-band textures (#119, Fill v5).
Target: live before the test prints with bosny on the GCC Expert II, Friday 2026-12-18.

## Why

bosny's General Fill: shapes from one part of the chain, a texture inside each, darkness setting
density. #120 asks for dither, Turing and stipple as textures, computed once over the page and
clipped to each shape, with an option to line them up with each shape instead, and a warning when
the texture is too coarse for the shapes.

## Goals

- **Dither** and **Stipple** join Fill's "Fill with" choice and the per-band Texture column.
- By default each texture is computed once over the page and clipped to each shape, so it runs on
  unbroken across shape edges. "Line up with each shape" (the existing setting) computes it per shape
  instead: the dither grid starts at the shape's corner, and each shape gets its own scatter.
- A warning when the texture is too coarse for the shapes.
- Old recipes load and draw exactly as before.

## Non-goals

- **Turing: a follow-up issue, filed after this design is approved.** Its simulation takes up to a
  minute in workers and runs on demand, while Fill redraws live, and it gives a field that has to be
  traced into outlines before clipping. That needs its own design.
- The picture's own tone inside a shape. Fill only sees shapes, and the texture follows each shape's
  single darkness (Luke agreed to this proposal). Passing the picture into Fill is a separate change.
- New dither methods. Fill reuses Dither's five.

## Anti-goals

- A slow Fill. Fill is a live step, so a default A4 recipe must not lag on every slider move.
- Changing the Dither or Stipple steps' output. Their goldens stay unchanged.

## Approaches

1. **Feed a page-sized tone grid built from the shapes into the existing `ditherTone` and
   `stipplePoints` functions. Picked.** Each grid cell gets the darkness of the shape containing its
   centre. One run covers the page, then every mark goes to the shape it falls in. The algorithms stay
   in one place and are already tested.
2. Run Dither or Stipple per shape only. That is simpler, but it is not "computed once over the page",
   so dither grids would break at every shape edge, which #120 asks to avoid by default.
3. Chain the Dither or Stipple steps before Fill. That is the "chain inside the chain" that #104 ruled out.

## Design

### Shared: the tone grid

For one layer, take every shape whose band texture is dither (or stipple). Build a grid over their
combined bounding box, snapped to the paper's (0, 0) so neighbouring runs line up. A cell's value is
the darkness of the shape containing the cell centre, or 0 outside every such shape. Run the method
once, then give each mark to the shape containing it. Marks outside every shape are dropped.

- "Containing" uses Fill's existing odd-ring test, so holes count as outside. Bands and grid squares
  don't overlap. If shapes ever do, the last one in the layer wins, matching the drawing order (Claude's call).
- Shapes with other textures count as 0 in the grid. Dither and stipple each get their own grid and
  run, independent of each other.
- Darkness runs 0..1 (`shapeTone`), and 0 means no ink. A paper-white shape gets no marks.
- The texture a band uses follows the #119 rule: the row's Texture, else "Fill with".

With **Line up with each shape** on, each shape gets its own grid starting at its bounding box's
corner and its own run. The corner, not the centre that lines and dots use, because #120 asks for a dither
grid aligned to square edges (Claude's call). The setting's help is updated to say so. Seeded methods use `seed` mixed with the shape's index, so tiles don't
repeat each other.

### Dither texture

- Settings (shown when any band uses dither): **Dither method** (Ordered 4 × 4, Ordered 8 × 8,
  Floyd–Steinberg, Atkinson, Random, Blue noise; default Ordered 4 × 4, since flat shapes make error
  diffusion look like noise. The pattern size is folded into the method because `visibleWhen` can't
  combine two conditions, and 2 × 2 is dropped: Claude's call, from the plan), **Dither cell** (mm, default 1, log slider 0.3–5), and **Seed** (random and blue
  noise). Serpentine is always on.
- Each inked cell is a filled disc (`discPath`, `rings` mode, solid ink) of diameter = Dither cell, drawn with `discPath` at the layer's pen
  width. A cell no wider than the pen is a pen tap.

### Stipple texture

- Settings (shown when any band uses stipple): **Stipple spacing** (darkest spacing, mm, default 1),
  **Even out** (relaxation rounds, 0–20, default 5), and **Seed**.
- Each dot is a pen tap, as in the Stipple step. Density curve stays at 1, so the dots follow the darkness.
- Lined up with each shape, the grid is the shape's bounding box. `stipplePoints` picks its own
  density cell from the spacing.
- Dots whose relaxed position lands outside their shape are dropped. Edges come out slightly
  sparser, which is acceptable (Claude's call). The dot-count test allows for it.

### Per-band and cross-hatch

The Texture column and "Fill with" both gain Dither and Stipple. Like Solid, they don't stack in
cross-hatch: a dither band draws only itself and adds nothing to darker bands. A band's spacing or
angle override doesn't apply to these two textures.

### Too-coarse warning

After filling a layer, count the dither and stipple shapes whose room is less than 1.5 texture cells,
where room is twice the distance from `insidePoint` to the edge, and the cell is Dither cell or
Stipple spacing. If any are found, warn once per layer, for example: "37 of 410 shapes are too small
for a 1 mm dither cell and get at most a dot or two. Try a smaller Dither cell, or bigger shapes."
The stipple wording is the same, with "stipple spacing".

### Version and migration

Fill goes to version 6. Migrating from v5 changes no params. The note reads: "Fill can now dither
or stipple inside shapes; nothing changes for this recipe." Both new textures are labelled
experimental.

### Speed

Check on an A4 page with the defaults. A stipple run over the whole page costs about as much as the
Stipple step at the same spacing, which is an on-demand step. If Fill with stipple takes more than
about a second on Luke's laptop (production build), the builder lowers the maximum of Even out, or caps
the dot count with a warning as the Stipple step does, and says so in the PR. A user's setting is never
silently changed.
Fill does not become on-demand.

### Preset and goldens

- **Preset "Dithered mosaic"** (experimental): Tone → Levels (5) → Grid cells (full-size squares,
  3 mm) → Fill (dither, Bayer 4×4, Line up with each shape) → Order. Its golden is A6.
- **Golden case** for stipple: Topographic hatching with the middle band set to stipple through
  Per-band settings, on A6.
- The goldens of existing Fill presets change only in the recipe version embedded in each file.
  The commit says so.
- `gallery.test.ts` is updated for the new preset.

### Help

Add a paragraph to `fill/help.md` on dither and stipple, covering page-wide versus lined up with
each shape, and the warning. Then run `gen:help`.

## Tests

- **Tone grid:** cells take their containing shape's darkness, and cells outside every shape are 0.
- **Dither:** a flat 50% square with Bayer inks about half its cells. With Line up with each shape
  on, the grid starts at the square's corner. Without it, the grid is continuous across two touching
  squares.
- **Stipple:** the dot count follows darkness. With Line up with each shape on, two shapes get
  different scatters.
- **Warning:** tiny squares with a big Dither cell trigger it, and big squares don't.
- **Migration:** v5 → v6 leaves params unchanged.
- **Per-band:** dither and stipple bands don't stack in cross-hatch.

## Left to the builder

- Where the new code lives (a `fill/raster.ts` next to `textures.ts` is the obvious place).
- How to find which shape contains a point quickly (a bounding-box prefilter, then `pointInRing`).
- Exact preset numbers after a visual check.
- The exact wording of help and labels.
