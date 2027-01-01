# Glossary

Shared vocabulary between Nick (image-making) and Luke (data science). Each concept gets one
canonical term, used in code, UI and help panels. Seeded from the 2026-11 design session and
still to be argued over with Nick. Change a term here first, then rename it everywhere.

| Canonical term | Means | Nick might say | Luke might say |
|---|---|---|---|
| **Source** | The input file(s): photo, scan, SVG, frame sequence | the image | input data |
| **Image** | A raster: a grid of pixels, possibly with several channels | bitmap | XY grid with a Z value per cell |
| **Channel / Z** | The value(s) stored at each pixel (gray, R/G/B, C/M/Y/K) | colors, layers of color | Z-axis, discrete or continuous |
| **Levels** | How many distinct Z values are kept (2 = black/white) | shades | breaks, quantization, contour count |
| **Layer** | One ink pass/plate. Holds **tone** or **categories** | a color, a separation, a plate | a raster band |
| **Tone** | A layer value from 0 to 1: how much ink goes here | shade, density | continuous Z |
| **Categories** | A layer value that is a label 1..N (band 3, paper #7) | zones, areas | categorical raster / factor |
| **Band** | The area of one level, as a polygon with holes (topo-style). Band 1 is the lightest | zone | iso-band |
| **Ink density** | A tone layer made from the image: 1 = full ink, 0 = bare paper | darkness | 1 − luminance |
| **Lattice** | The grid of hatch lines or dots a Fill uses; one lattice per spacing/angle, anchored at the paper corner so bands line up | screen, ruling | regular grid |
| **Cumulative** (cross-hatch) | Darker bands also get the lighter bands' lines | cross-hatching | nested fills |
| **Texture range** (UI: **range**) | A span of ink density that Fill's Mixed by tone draws with one texture | zone | interval of a piecewise map |
| **Contour line** | The border between two levels, drawn on its own | contour | isoline |
| **Separation** (UI: **Split**) | Splitting an image into layers (CMYK, palette, split darks). The UI says "Split into CMYK" and "Undo the split"; the step is Separate CMYK | separating colors, splitting | decomposition |
| **Color mosaic** | Discrete opaque color areas, relying on optical mixing | mosaic, color bitmap | palette reduction, clustering |
| **Screen angle** | Rotation of a layer's halftone/hatch grid; controls moiré | screen angle | grid rotation |
| **Dither** | Spreading dots to fake intermediate tones with 1-bit | dither, halftone-ish | error diffusion / ordered threshold |
| **Cell map** | The cells a picture is cut into for Cell dither, with which cells touch | cells, tiles, tesserae | polygons + adjacency |
| **Cell dither** | Dithering where each cell, of any shape, is full ink or bare paper, or one of the pens on the page. The app shows it as "Cell dither (mosaic)", so people looking for mosaics find it | shaped dither, mosaic dither | error diffusion over a cell map |
| **Halftone** | A regular grid of dots/lines whose size encodes tone | halftone | fixed-resolution tone encoding |
| **Reaction-diffusion** | Turing-pattern transform of an image | Turing pattern | reaction-diffusion system |
| **Geometry** (UI: **Lines**) | Vector paths and polygons derived from layers | vector, lines | spatial features (sf/GeoJSON) |
| **Outlines** | Lines along the places where the picture turns quickly from light to dark | edge | edge detection |
| **Centerline** | A single stroke down the middle of a shape | centerline trace | medial axis / skeleton |
| **Fill** | Strokes that cover a shape's area (hatch, halftone, pattern) | fill | area coverage |
| **Ink** | A layer's colour, mix mode (multiply/normal) and width | ink, colour | render style |
| **Pen** | Plotter wording for an ink with a physical width. A pen on the page can be a copy of a library pen | marker, pen | stroke width parameter |
| **Library pen** | A pen you own, kept across projects: name, width, notes, tip and swatches | my pens | reference record |
| **Pen library** | All your library pens, kept in the browser and moved with Export and Import | my pen box | reference table |
| **Swatch** | The colour a library pen gives on a paper, solid or as parallel lines at one spacing | swatch, test patch | calibration sample |
| **Predicted hatch colour** | The colour a pen's parallel lines give at one spacing, worked out from the pen's width and the paper, not measured | how the hatch will look | area coverage × ink + the rest × paper, in linear light |
| **Swatch sheet** | A plotted page of test patches, one row per pen, that is scanned to measure the pens on one paper | test page | calibration target |
| **Drawn width** | The line width a pen really gave on a swatch sheet, fitted from its lines 0.8 mm apart (3 mm for a wide pen) | how thick it really draws | fitted parameter |
| **Measured** (pen) | A pen that carries its scan: solid colour, paper, patches and drawn width. Its hatch colours come from these | measured | calibrated |
| **Plot** | Lines on paper in mm, one pass per ink, in pass order | the print, the file for the machine | path / job |
| **Travel** | Pen-up moves between strokes | | TSP edges |
| **Time estimate** | Predicted plot duration from the machine profile | how long it'll take (and cost) | runtime estimate |
| **Machine profile** | Description of a plotter: bed, speeds, protocol | the machine settings | device config |
| **Step** | One operation in the pipeline, with its own parameters | a trick, a move | function |
| **Recipe** | The ordered steps + all parameter values, as JSON | the settings, the process | pipeline config |
| **Checkpoint** | A saved moment while exploring: recipe + thumbnail + optional name/note, tied to its source. Saved by hand (Save checkpoint, ⌘S, Branch from here), and automatically before a preset or a restore replaces the recipe; clicking one restores it (undoable). Working name, open to Nick | a version, a save | snapshot / parameter set |
| **Pin** | Keep a step's settings in the sidebar while looking at other steps (the Pin button, or drag its box onto the sidebar). Saved with the project, not in the recipe or its checkpoints | keep it open | |
| **Variant** | A randomized suggestion from Explore. Temporary; starring one keeps it as a checkpoint | a try, an option | random sample |
| **Project** | One source with its recipe and checkpoints, stored as a project folder | a piece, a project | workspace |
| **Bundle** | A project folder zipped into one file, for sharing or moving between devices | the file | archive |
| **Library** | Full-screen view of all sources and their checkpoints, for browsing | the archive, my work | index |
| **Reset** | Back to defaults, at three levels: one slider, one step, or the whole recipe (keeps the source) | start over | restore defaults |
| **Experimental step** | A step still being worked out; badged in the UI, its params may change (old recipes warn, not break) | work in progress | unstable API |
| **Stage** | UI grouping of steps by data type (Input, Image, Layers, Lines, Plot; provisional) | step in the process | pipeline phase |
| **Output target** | Where the work ends up: plotter, digital raster, digital vector, print prep | the output | sink |
| **Plate** | One ink's file for print prep: where that ink goes, 1-bit or gray | plate, separation, film, screen | per-ink raster mask |
| **Proof** | A picture of how the plates (or lines) will print together | proof | composite preview |
| **Registration marks** | Circle-and-cross marks at each edge, on every plate/pass, for lining the inks up | reg marks | alignment fiducials |
| **Mirror** | Flip left-right, for plates printed face down, screens, transfers | flop, wrong-reading | horizontal reflection |
| **Film negative** | Plate with ink areas clear and the rest black | negative | inverted mask |
| **Working resolution** | mm per pixel the pipeline works at, derived from the target | detail | grid resolution |
| **Reference** | An extra image in a project, e.g. a paper texture for collage | a texture, a paper | auxiliary raster |
| **Flatten** | Turn layers back into an image to keep processing | flatten | rasterize |
| **Preset** | A saved piece of recipe (one step or a short chain). Picking one replaces the steps; it may also switch the output target (e.g. a print-only look). A preset without a target keeps the current one | a recipe, a look | template |
| **Seed** | Number that fixes a step's randomness so it can be reproduced | | RNG seed |
| **Drawing** | One recipe strip's worth of steps on the page. A page can hold several, all of the same source: dots, then outlines over them. Each has its own steps and pens; paper, output and pass order are shared. Not a layer (one ink pass) | a layer, a pass over the top | overlay / feature class |
| **Mask** | Where on the page a drawing goes: a fade across the picture, its dark or light parts, or the opposite of another drawing. In a fade, lines end at different places and dots get fewer, since a pen can't draw at half strength | a stencil, a layer mask | weight field |
| **Lane** | One ink's row of steps after a split (CMYK): the steps that act on that ink, with its settings. A view of the one recipe, not a copy | the cyan, a plate's steps | per-layer projection |
| **Linked / Independent inks** | Linked: one set of steps and settings drives every ink. Independent: each ink has its own steps and settings (pixelated magenta, stippled yellow). Linking again copies one lane to all and saves a checkpoint first | same for all / each its own | shared / per-layer params |
| **Stack** | Where the lanes merge: all the inks together, in pass order (lane order is the pass order) | the print, all inks | composite |
| **Four panels** | The canvas showing C, M, Y and K side by side, each ink on its own paper, at the split, a step or the stack (the other choice is Stacked) | the channels, side by side | small multiples |
| **See-through / Opaque** | How the stack preview mixes the inks: see-through multiplies them (transparent inks); opaque lays each ink over the earlier ones in pass order | transparent / opaque ink | multiply / normal blend |
| **Show other inks** | While looking at one ink's step, the other inks show faintly underneath, for context | ghosting | context layers |

## Open terminology questions

- "Layer" vs "separation" vs "plate": Nick's preference?
- Is "bitmap" 1-bit only, or any raster? (It varies in common usage. Pick one meaning.)
- Mosaic vs color bitmap: confirm the term Nick uses.
- "Checkpoint": working name (2026-11-13). Does Nick have a better word?

## Code-level terms

| Term | Means |
|---|---|
| **Stage data** | The typed value passed between steps: `Image`, `Layers`, `Geometry` or `Plot` (`packages/engine/src/types.ts`). |
| **Frame** | Where a raster sits on the paper, in mm. Pixel → mm goes through it (`pxToMm`). |
| **Placed source** | The source after layout and resampling to the working resolution: what step 1 receives. |
| **1-bit tone** | A tone layer whose values are only 0 or 1 (what Threshold makes). |
| **Band tone range** | The ink-density range a category label came from (`bands` on categories values) |
| **Preset (code)** | `packages/steps/src/presets.ts`: a starting chain of steps, plus an optional target request, each proven by a golden case. `applyPreset` applies it; the target goes through `retarget` (as the Output panel does), so mirror, registration and dpi carry over and print prep stays at 600 dpi or more |
| **Raster layers** (UI: "not lines yet") | Layers whose chain stopped before becoming lines; they ride along to the end (`rasterLayers`). |
| **Pass** | One ink's strokes in a plot; passes are separated by pen changes. |
| **On-demand step** | A slow step (e.g. Stroke order) that runs when you press Run, not on every change. |
| **Proxy** | A downscaled copy of the Source (400 px) used while a slider is being dragged: for the marks, and for the picture you're looking at when its step is too slow to draw at full size. |
| **Marks** | While a slider is being dragged, everything but the picture you're looking at: the lines, the strip's pictures, the time. They come a moment after it. |
| **Step id** | A step's stable name within its recipe (`RecipeStep.id`, e.g. `fill`, `fill-2`). It survives reordering, setting changes, undo and save/load, so the UI refers to steps by id, not by position. |
| **Step contract** | A step = `run` function + param declarations + `help.md` + tests (`defineStep`). |
| **Cost** | A step's `live` / `on-demand` hint for the UI. |
| **Storage adapter** | One implementation of the storage interface (IndexedDB, connected folder, later desktop) (ADR 0014). |
| **Project folder** | The on-disk layout of a project: `source`, `recipe.json`, `view.json`, `checkpoints/`, `README.md` (ADR 0014). |
| **View block** | `view.json` in a project folder: what the screen keeps for that project (pins; later the comparison), versioned on its own and never part of the recipe, so changing it is not a recipe edit (`packages/web/src/view.ts`). |
| **Golden test** | A recipe + fixture whose output is compared to a human-approved file in `golden/approved/`. |
