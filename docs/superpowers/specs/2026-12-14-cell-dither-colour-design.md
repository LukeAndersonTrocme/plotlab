# Cell dither in colour: a few paints mixed by the eye

Date: 2026-12-14. Status: design for Luke's approval. Builds on the cell-dither step (`packages/steps/src/cell-dither`,
`packages/engine/src/cellmap/`) and the original cell-dithering design (vault
`Professional/Grants/awarded/2026_Art-Science/cell-dithering/2026-12-06-cell-dithering-design.md`, goal 6).

## Intent and the why

bosny paints murals and makes mosaics. In his words (quoted in the paper draft): what needed nearly a hundred spray
paints could be made with a reduced, latex-based palette. Cell dithering in colour does this: every cell gets one of a
few paints, and from a distance neighbouring cells mix in the eye into the colours in between. The palette is chosen for
each piece, so it is a setting of each run, not a fixed set.

It also serves the paper. Whether colour is one figure in the current paper (B) or a full section or second paper (C) is
undecided (Luke, 2026-12-14: "B or C, TBD"). Both start here, with the engine and a first colour figure, and the choice
is made on the results.

## Goals

1. The cell-dither step takes a **palette**: a list of paints (colour, optional name) given per run. Every cell becomes
   exactly one paint. Black and white is the palette `white, black` and must give the same result as today's step.
2. **Matching and error.** A cell's target is its area-weighted mean colour. The paint chosen is the nearest in OKLab
   (perceptual). The error passed on is target minus chosen in **linear RGB** (light mixes linearly, and neighbouring
   cells blend optically, like light, not like mixed paint). Error mass is conserved exactly as in mono (scaled by area).
   Matching takes the OKLab of the running colour (target plus error received) as it is, outside [0, 1] included, not
   clamped: a channel driven below zero means the cell owes that channel, and clamping hid that and let the error run away.
3. **Suggest a palette from the picture**, as a starting point he then edits: n paints chosen from the image (k-means in
   OKLab, deterministic given the seed). It fills the palette; it is not a separate mode of dithering.
4. **Output: one layer per paint**, each a 1-bit presence layer coloured with its paint, so the existing exports work:
   per-paint layers (stencil, screen, plotter), the composite image, and the CLI's cell list with a paint index per cell
   plus a count per paint (for a physical mosaic).
5. **CLI and measurements.** `plotlab celldither` accepts the palette (and `--cells`, as now) and reports the paint per
   cell, so the paper repo measures colour the way it measures mono.
6. **First colour figure** in the paper repo, generated from the CLI: a picture and a colour ramp under a small palette,
   on two or three cell families, next to the source.

## Non-goals

- A colour-picker widget in the app. The palette is a text setting for now (see Approaches); a proper widget is a later
  plotlab issue.
- Paint-mixing (subtractive) models, paint coverage or cost estimates. Optical mixing only.
- Ordered dithering, halftone screens, CMYK separation through cells.
- The full colour measurement programme (palette size against error, colour-space comparisons): that is paper C's work,
  planned after the first figure.

## Anti-goals (failure even if it works)

- Black-and-white results change. The mono path must stay bit-identical (the paper's numbers rest on it; the pinned
  golden tests guard it).
- A paint the artist did not list shows up, or the suggested palette silently overrides his list.
- Colour that only works on squares: every family, `--cells` imports included, must take a palette.

## Constraints

- Public text calls him **bosny**, lowercase, never his first name. No LICENSE yet: never "open source".
- The paper's figures and numbers come from plotlab (CLI), never by hand.
- Step versioning: adding settings to `cell-dither` must keep old recipes loading and giving the same picture (defaults
  reproduce today's mono).
- Help text in plotlab's usual plain style, updated with the settings.

## Approaches considered

1. **In plotlab: palette setting + colour matching inside the existing cell-dither step** (picked). The diffusion loop
   (`diffuse`) already handles several channels per cell and takes a pluggable `Quantise`; the new parts are a colour
   quantiser, colour sampling per cell, the palette setting, per-paint layers and the suggestion. Figures and bosny's
   tool run the same code.
2. Prototype in Python in the paper repo, port later. Faster to try, but breaks "figures from bosny's code" and builds
   everything twice. Dropped.
3. Palette suggestion as its own plotlab step feeding cell-dither (the original design's standalone palette step).
   Cleaner, more plumbing first. Deferred: start inside cell-dither, split out if other steps want it.

Luke handed over the how ("go with your best guess, adjust later with bosny"), so these calls are Claude's.

## Decided (Claude's calls, correctable)

- **Palette setting:** a `text` setting, `palette`, e.g. `#f4f1ea white, #1d1d1b black, #c8102e red`: a hex colour and
  an optional name per entry, comma-separated. Empty or invalid → today's mono (ink on paper). A `colours` number
  (2–16) and a "Suggest from picture" action fill it; in the CLI, `--palette` and `--suggest n`.
- **Mono stays its own path, chosen only by an empty palette.** Empty palette → today's code, unchanged (it works on
  sRGB-encoded luminance with a ½ threshold). Any palette given, a white-and-black one included, takes the colour branch,
  which works in linear RGB. So an explicit `#ffffff, #000000` palette gives slightly different tones from mono: expected,
  documented in the help text, and worth a measurement in the paper (encoded against linear error), not hidden by special-
  casing. No name or hex-based mono detection. (Builder check; Claude's call.)
- **Every paint is a layer; nothing is "paper".** For a mural, white is a real paint with its own stencil. Each paint's
  layer is drawn opaque (ink `mix: "normal"`), so the composite shows only listed paints wherever cells cover the frame;
  pixels no cell covers show the recipe's paper, as today. A "lightest paint is the paper" option can come later.
  (Builder check; Claude's call.)
- **The palette text is the source of truth for paint colours.** The paint layers' inks are derived from the palette on
  every run and are not separately editable in the ink panel (the panel shows them, read-only); otherwise the picture
  would be dithered for one set of paints and shown in another. Layer ids are `paint-1` … `paint-n` in palette order; a
  palette edit that reorders entries reorders the layers, and per-layer settings on paint layers follow the id, which the
  help text says. This changes how a step's layers get their inks (today `layerInks` only seeds recipe inks), so it gets
  an ADR next to 0008/0009. (Builder check; Claude's call.)
- **Colour target per cell:** area-weighted mean of the source over the cell, in linear RGB (sRGB decoded first).
- **Visit orders:** rows and Hilbert work unchanged. "Most certain first" ranks a cell by how clearly one paint wins:
  the gap between its nearest and second-nearest paint distance in OKLab (mono's distance from ½ is the same idea).
- **Invert** does not apply to colour (hidden when a palette is set).
- **Suggestion:** k-means in OKLab over a downsampled image, k-means++ seeding from the step's seed, fixed iteration
  cap; ties broken deterministically. Output sorted light to dark.

## Left to the builder

- **The mechanism for derived inks** (decided above that they are derived and read-only): e.g. an optional ink carried
  on each output layer, or `layerInks` as a function of the params. Record it in the ADR.
- Out-of-gamut handling in OKLab matching, and how linear-RGB targets outside [0, 1] after error are treated. (Decided:
  targets are projected onto the convex hull of the paints in linear RGB; running colours are matched unclamped, see Goal 2.)
- The exact OKLab conversion code (standard Ottosson matrices), parsing details, error messages for a bad palette.
- How the app shows "Suggest from picture" (a button that writes the palette text is enough).
- CLI JSON field names for paint per cell and counts.
- Test layout, following the repo's vitest conventions: mono bit-identity, a flat patch of an in-between colour under two
  paints reproduces the mix in linear RGB, every cell gets a listed paint, suggestion determinism.
- Which picture and palette the first figure uses: propose the Mona Lisa (the paper's image) with a suggested 4–6 paint
  palette, and one of bosny's colour motifs from `data/Non mosaics/` with a palette that does *not* contain its colours.

## Open with bosny (later; do not block)

- How he arrives at a piece's paints (from the picture, from what is available, from the wall's owner). The suggestion
  plus a hand-edited list covers both for now.
- Whether paint names and counts per paint are what he needs for buying and planning.
