# 19. Layers can name their pen

Date: 2026-12-30

## Status

Accepted. Extends ADR 0016.

## Context

Cell dither can now draw with the pens on the page (#221). A cell belongs to the pen it was matched to, so that pen has to follow it into lines, Fill, the plot, thumbnails and every file.

ADR 0016 lets a raster layer carry a whole ink, for a typed palette. That ink stops at tracing: Bands, Fill and the plot look the pen up by layer id and fall back to the first pen on the page. A copied ink also goes stale when the pen changes under Page.

## Decision

- A raster or line layer may have an `inkId`: the id of one of the recipe's inks. It is looked up when the layer is drawn, `inkFor(layerId, inkId)`, and wins over `layerInks`. The app shows it read-only.
- `applyLayerStep` copies it onto whatever a layer step returns. Steps don't pass it on themselves.
- With pens, Cell dither makes `categories` layers named after the pen's id (`pen-<ink id>`), so ticking another pen doesn't move per-layer settings. Its cells are label 2 of 2: Bands takes them whole, and Fill's "Leave the lightest band as paper" doesn't touch them.
- A step says what it depends on in the inks through `inkKey(params, inks)`, which joins its cache key. Only Cell dither has one, and only with pens. Recolouring stays instant elsewhere.
- Typed palettes keep ADR 0016's path, so their output doesn't change.

## Consequences

- Changing a ticked pen's colour, or its width when cells are hatched, makes Cell dither run again.
- Cells can't go through Levels, Centerline or Stipple. Their message points to Bands and Fill.
- Paper cells make no layer: nothing is drawn there.
- Cell dither runs before Fill and can't see it, so the hatch spacing it matches for is its own setting. The app compares it with what Fill will draw (`wholeCellMark`) and offers to correct it.
