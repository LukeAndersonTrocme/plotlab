# Pen library and "Suggest from my pens"

Date: 2026-12-29. Issue: #221. Status: approved by Luke, 2026-12-29.

Items marked **(call)** are Claude's decisions that Luke has not discussed. Everything else was agreed in conversation or is written in the issue.

## Intent

For a plotter, the palette that matters is the pens you own, not the colours in the image. Luke wants to keep those pens in one place across projects, and have plotlab choose which of them reproduce a picture best.

A pen's solid colour is not the colour of its hatch, because paper shows between the lines (RonenTanchum on #221). So pens are compared by the colour they give **at the spacing that will be drawn**.

Every screen must make sense to a non-programmer.

## Goals

1. A pen library that outlives projects and can move between machines as a file.
2. Page → Pens is the one place a drawing's pens live. Cell dither ticks which of them to use.
3. Changing a pen's colour or width there updates the dither, the hatch and the plot.
4. "Suggest from my pens" picks N library pens for colour Cell dither, for solid or hatched cells.

## Non-goals

- Suggest for plain Fill or for CMYK.
- Printing or scanning a swatch sheet. It is the next piece, and the data model leaves room for it.
- Predicting dots, stipple, dither, cross-hatching or chisel tips. The app says there is no prediction.
- Accounts or sync.
- #169 (choosing only among the paints a mix needs).

## Anti-goals (failure even if it works)

- Any change to the output of a recipe that exists today, typed palettes included.
- Editing or deleting a library pen silently changing an old drawing.
- A shared recipe that needs the sender's library.
- A guessed hatch colour presented as if it had been measured.

## Approaches

- **1. Cell dither uses the pens on the page (Luke picked this).** One place for pens, so a change reaches everything. The most work: the palette becomes a pen list, and typed palettes must keep working.
- **2. Typed palette with widths added.** Less to change, but pens live in two places and the text is harder to read.
- **3. Suggest fills in today's settings.** Smallest, but the links between layers and pens break when the palette is edited by hand.

Luke also chose typed or picked colours first, with scanning later.

**How dithered cells reach Fill** (Luke picked A):

- **A. Whole cells go straight to Bands (chosen).** One clean shape per cell area and one spacing, so the hatch colour can be predicted.
- **B. Keep today's chain and use an average spacing.** Rough predictions, and lines spill between cells.
- **C. Suggest sets Levels to one cut and no blur.** Works until someone changes Levels.

Measured on a synthetic colour picture, 2 mm square cells, black layer (5,504 mm² of cells), default settings: today's Levels → Bands → Fill hatches about 8,000 mm² at four spacings, 0.61 to 2.52 mm. Whole cells straight to Bands hatch 5,509 mm² at one spacing, 0.60 mm.

## What the person sees

```
Page → Pens                                Pen library
■ Sharpie black  [0.40] mm  Multiply ✕     ■ Sharpie black  0.40 mm  "light pressure"
■ Stabilo red    [0.40] mm  Multiply ✕     ■ Stabilo red    0.40 mm
[+ From library] [+ Add pen]               [+ New pen]  [Import] [Export]

Cell dither
Paints     ☑ □ paper   ☑ ■ Sharpie black   ☑ ■ Stabilo red   ☐ ■ Blue
Paper colour  [□]
Cells will be   ( ) solid   (•) hatched, lines every [0.80] mm
Pens to use  [4]   [Suggest from my pens]
```

### Library

- A pen has a name, solid colour, width and notes, and optionally a chisel tip.
- "+ From library" lists the pens and adds the chosen ones to the page. "Save to library" on a page pen does the reverse. **(call)**
- A page pen is a copy. When its colour, width or tip differs from its library pen, whichever side changed, the row says so and offers "Update from library", showing the values it would bring in. Nothing updates by itself. **(call)**
- Deleting a library pen leaves pages alone.
- Import merges: new pens are added, and for a pen in both places the most recently edited one wins. **(call)**
- If the browser can't store anything, the library works until reload and says so, as projects do.

### Cell dither

- A saved choice, "One ink" or "Pens on the page", says which way the step works. "One ink" is the default and behaves as today. **(call)**
- With "Pens on the page", each cell becomes one ticked pen or bare paper. Paper cells make no layer, so nothing is drawn there. Paper is ticked by default and can be unticked. **(call)**
- Paper colour is a setting on this step, white by default, because the page has no paper colour today. **(call)**
- "Hatched" matches the picture against each pen's predicted hatch colour. The drawing still uses the pen's own colour. A ticked pen shows both colours. **(call)**
- At the Cell dither step, the canvas shows cells in the pens' solid colours. **(call)**
- Removing a pen from the page unticks it. If fewer than two paints remain (paper counts), the step asks for another pen. It never falls back to one ink or to an old typed palette. **(call)**
- A chisel pen can be ticked with hatched cells. It is matched by its solid colour, and its row says there is no hatch prediction. **(call)**
- Recipes with a typed palette still show the text field and draw exactly as now. "Turn into pens" adds those colours to the page, ticks them and clears the typed palette; the drawing may change, and Undo reverses it. A near-white, near-neutral colour becomes the paper colour instead of a pen, and the app says so. New recipes don't show the text field. **(call)**

### From cells to lines

With "Pens on the page", the chain is Cell dither → Bands → Fill, and Fill draws every cell at one spacing: its darkest, or its lightest with Cycle directions (one band to cycle through).

- Levels, Centerline and Stipple can't take whole cells. Switching to pens turns off a Levels step that sits between Cell dither and Bands, says so, and is undone with the same Undo. Switching back to one ink doesn't turn it on again by itself. **(call)**
- If Centerline or Stipple follows, the switch isn't blocked, but that step's message says what to use instead: Bands, then Fill. **(call)**
- Fill's "Leave the lightest band as paper", on by default, must not blank these cells.

### Matching the hatch to Fill

Cell dither runs before Fill and can't see it, so the spacing is a visible setting on Cell dither.

- Suggest fills it in from the Fill step that follows.
- If the two disagree, Cell dither shows a warning with a button to use Fill's spacing. The warning also appears if Fill draws different spacings for different pens, which its per-layer settings allow. In that case Suggest leaves the setting alone. **(call)**
- If Fill is set to a texture with no prediction, a note says so, and the person's setting is used as it is.
- Fill on Solid, or no Fill step, means "solid". **(call)**

### Suggest from my pens

- It takes the picture as it reaches Cell dither, after any Adjust step. **(call)**
- It chooses up to N pens from the library, not counting paper. N is 1 to 8, 4 by default. **(call)**
- It adds the chosen pens to the page if they aren't there, ticks them and paper, and unticks the rest. It removes nothing from the page. One Undo reverses it all. **(call)**
- When the picture has tones darker than the chosen pens can reach, it says roughly how much and that closer lines would help. **(call)**
- With an empty library, it says so and links to the library. Today's "Suggest from picture" stays beside it and adds its colours to the page as pens, with the same rule for near-white. **(call)**

## Colour model

Per channel in linear RGB, for parallel lines of width `w` at spacing `s`:

- coverage `a = min(1, w / s)`
- hatch colour `= a × ink + (1 − a) × paper`

In version 1, `w` is the pen's width. Once swatches are scanned, a fitted effective width replaces it. The model assumes opaque ink, no spread and no overlap, and hatch colours are labelled "predicted".

A pen with a chisel tip has no prediction, because its line width depends on direction. Suggest leaves it out when cells are hatched and says so. **(call)**

## How Suggest ranks pens

**(call, whole section)** Each candidate set is the chosen pens' colours (solid or predicted hatch) plus paper.

1. **Reach:** the mean squared distance, in linear RGB, from the picture's pixels to the nearest colour the set can mix. `paletteProjector` already finds that colour.
2. **Smoothness:** the mean squared distance from the pixels to the nearest single paint. It carries a small weight, starting at 0.1.

Smoothness is needed because paper is always in the set. Black cells and bare cells can mix any grey, so on reach alone black and grey pens tie for a mid grey, and the result would ignore spacing. Smoothness prefers the pen whose cells already look like the target, which means less visible grain.

Use at most 20,000 pixels, as `suggestPalette` does. Try every combination when that is fast enough. Otherwise add the best pen one at a time, then try swaps. The same input always gives the same answer. Prefer fewer pens when an extra one doesn't improve the score.

## Data

**Library pen:** id, name, nominal width, notes, optional tip, time last edited.

**Swatch,** stored separately: id, pen id, paper, mark type (`solid` or `lines`), spacing for lines, colour, and whether it was typed or measured. Version 1 writes one typed solid swatch per pen, and that is the colour the library shows. Its paper is left empty, meaning any paper. Scanned swatches later add rows without changing the format.

**Storage:** two new stores in the browser database, version 3, behind an interface beside `Library` (ADR 0014), with IndexedDB and memory adapters. The export is one versioned JSON file holding pens and swatches.

**Recipe:** `Ink` gains an optional `penId`. The recipe keeps its own colour and width, so it works without the library. Schema version goes to 5 with a silent upgrader.

**Cell dither settings:** one ink or page pens, ticked pens (page ink ids), paper on or off, paper colour, solid or hatched, spacing, and number of pens. Bump the step version; `migrate` leaves old recipes unchanged.

## Engine changes

Today only raster layers carry an ink (ADR 0016). Once cells are traced, Fill and the plot look the pen up by layer id and fall back to the first pen on the page. Cell dither's typed paints also have a hard-coded width of 0.3 mm.

- In pen mode, a layer carries the **id** of its page pen instead of a copied ink. Tracing passes that id on to line layers, ideally in `applyLayerStep`, so each tracing step needn't do it.
- Every place that resolves a layer's ink honours the id: Fill's pen width, the plot, previews, exports, thumbnails and the pen list on the Page panel.
- Typed palettes keep today's path, so their output stays identical.
- Layer ids in pen mode come from the pen's id, so ticking another pen doesn't move per-layer settings to the wrong one.
- Cell dither now depends on pen colours and widths, so its cache key must include them in pen mode. Recolouring stays instant for other recipes.
- In pen mode, Cell dither outputs `categories` layers instead of `tone`: a cell of this pen is full ink, and everything else is empty. Bands accepts these directly. Bands' first level is what Fill leaves as paper, so inked cells must not be level 1, or Fill must recognise them another way.
- A step that can't take these layers already stops with a message when it runs (`LayerKindError` in `layers.ts`). In pen mode that message must point to Bands and Fill.
- The spacing comes from the pattern Fill actually uses for these shapes (`bandPattern`), including overrides, not from its default settings.
- A new ADR records the pen id on layers and extends ADR 0016.

## Parts

Each is merged only on Luke's yes.

1. **Library.** Storage, library screen, import and export, picking and saving pens on the page, `penId`.
2. **Pens through Cell dither.** Ticked pens, paper, solid or hatched matching, the pen following its cells through tracing, Fill, plot and export, and the spacing warning.
3. **Suggest from my pens.**

Next, as its own design: the swatch sheet and scan. Notes for it, from RonenTanchum's comments on #221 and checked here:

- The sheet has bare paper, solid ink, and hatches at 0.6, 0.8, 1.2 and 3 mm. The ends match Fill's default range. A 12 mm crop holds 20, 15, 10 and 4 whole periods.
- Fit the line width at 0.8 mm. Keep 1.2 mm out of every fit, as the check.
- If the fitted width predicts badly, interpolate between measured swatches by lines per mm (`1 / spacing`), not by spacing. For an ideal 0.4 mm black line, the 0.6 and 3 mm swatches then give 0.667 at 1.2 mm, which is right; by spacing they give 0.467. Compare both with the scan, and check whether the difference changes which pen wins.
- Leave out any patch the pen fills completely. A line as wide as the spacing gives solid ink, which only says the width is at least that. For a 0.7 mm line, interpolating from a filled 0.6 mm patch gives 0.479 at 1.2 mm instead of 0.417. Wide pens may need the 3 mm patch for the fit.
- A recipe must also keep the measured values it was made with (line width or hatch colour, and paper), so rescanning a pen doesn't change an old piece.

## Checks

- Coverage, paper 1.00, width 0.4 mm: black gives 0.50 at 0.8 mm and 0.667 at 1.2 mm; grey (0.50 solid) gives 0.75 and 0.833.
- Suggest, one pen, flat 0.50 target, library of that black and grey: grey for solid cells, black for hatched at 0.8 mm.
- Two pens of different widths, dithered, traced, and filled or hatched: each plot layer has its own pen's colour and width, on screen and in the exported files.
- Pens, Bands and Fill lines at default settings: every inked cell area is hatched at one spacing, no cell is left blank, and the hatched area is close to the cells' area on the 2 mm test picture. As built: with Bands' Simplify at 0 it is within 0.1%. At its default (0.2 mm) Bands nips the corners of square cells, which took 1 to 3% off 2 mm squares on two pictures, and under 1% off hexagons.
- Every existing recipe and preset gives the same output, including a typed palette that is traced and hatched.
- A recipe with library pens opens and draws the same in a browser with an empty library.
- Export then import into an empty library gives the same pens and swatches.
- An existing version 2 database opens with its projects intact.
- The usual `pnpm typecheck && pnpm test && pnpm build`, with the manual, help and glossary updated.

## Left to the builder

Component layout and wording within `GLOSSARY.md`, file placement, the exact form of the pen-list setting, the search's cut-off for trying every combination, and tuning the smoothness weight within the checks above.
