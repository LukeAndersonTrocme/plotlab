# Presets you can browse, and dithers and mosaics you can reach

Date: 2026-12-24. Status: design approved in conversation with Luke. Covers #212 and #218.

## Why

Luke asked for more presets, a gallery he can step through with ← and → at a larger size,
and a way to find the dither methods and the mosaics. The last is a reachability gap: "+"
offers only steps that can be *added*, and Dither and Cell dither do the job Threshold or Ink
density already does, so no "+" in the default recipe or any preset offered them.

## Slices, in build order

1. **"Use instead of" in the + menu.** Beside a step that turns one kind of data into another,
   "+" also lists the steps that do the same job. Picking one replaces it, with default
   settings; Back undoes it. Not offered for Separate CMYK (it has its own split and undo),
   steps switched off, or steps with settings for single inks. Cell dither is shown as "Cell
   dither (mosaic)".
2. **Large preview in the gallery.** Clicking a tile opens it large on the person's own
   picture. ← and → step through, Enter or **Use this** applies it, Esc goes back to the grid.
   Nothing changes until it is used. Presets too slow to draw show their sample picture.
3. **More presets, in tabs** (All, Lines, Mosaics, Dither, Dots, Print): one for each of the 42
   cell families and 14 dither methods, plus about eight new mixes (Penrose with solid fill,
   engraving-style hatching, the Finlay look of #190). Mosaics come ready to plot, with
   solid fill and stroke order.
4. **Picture pickers** for Tiling, Pattern and dither Method, one shared component.

## Open

- Which looks Luke most wants among the new mixes.
- Preview cost for 60-odd presets: draw only the tiles in view and the large one's neighbours.
