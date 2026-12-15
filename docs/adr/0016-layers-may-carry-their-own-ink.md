# 16. Layers may carry their own ink

Status: accepted (2026-12-14)

## Context
Until now a layer's ink came only from the recipe: `layerInks[layerId]`, else the first ink
(ADR 0008, ADR 0009). Cell dither in colour picks its paints per run, from the palette the
artist types into the step, so the layers it makes (one per paint) must be drawn in those
paints' colours. The recipe's ink list cannot know them in advance.

## Decision
- `Layer` has an optional `ink`. Wherever a raster layer's ink is resolved (plates, SVG and
  PDF export), `layer.ink ?? inkFor(layer.id)`: the layer's own ink wins over `layerInks`.
- A layer's own ink is read-only in the app. The artist changes it by changing the palette.
- Plates are grouped by ink id, and `inkIndex` falls back as before when the ink is not in
  `recipe.inks`. Paint inks therefore get stable ids, `paint-1` to `paint-n`, in palette order.
- Per-layer settings (pass order, lane edits) stay keyed on layer ids, not ink ids.

## Consequences
- Layers without an ink behave exactly as before; old recipes and the mono output are unchanged.
- Two layers with the same ink id share one plate, so a step that emits paints must give
  distinct paints distinct ids.
- Line (geometry) layers still take their ink from the recipe; only raster layers carry their own.
