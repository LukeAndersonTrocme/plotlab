# Pen library, Parts 2 and 3: pens through Cell dither, and Suggest from my pens

Spec: `docs/superpowers/specs/2026-12-29-pen-library-design.md`. Luke agreed to both parts being built straight through (2026-12-30). Built test-first in one session, with one fresh review of the whole at the end.

## Shape

- **The pen id on layers.** `Layer.inkId` and `GeometryLayer.inkId`. `inkFor(recipe, layerId, inkId?)` and every `inkFor` callback take it. `applyLayerStep` copies it onto whatever a layer step returns, so no step has to.
- **Cache.** `StepDefinition.inkKey(params, inks)`: what a step's output depends on in the inks, or undefined for nothing. Only Cell dither has one, and only for "Pens on the page".
- **Setting type `inks`:** a list of page ink ids.
- **Cell dither v8.** `use` (one ink / pens), `pens`, `paper`, `paperColour`, `cells` (solid / hatched), `hatchMm`, `penCount`. `shownWith` hides Palette and Colours to suggest while the palette is empty. Pen mode makes `categories` layers `pen-<ink id>`: label 2 of 2, so Bands calls them band 2 and Fill's "leave the lightest band as paper" doesn't touch them.
- **Colour model** in `engine/src/cellmap/pens.ts`: `hatchColour`, `suggestPens`, `darkerShare`.
- **What Fill will draw** in `steps/src/fill/predict.ts`: `cellMark(params)`, next to `bandPattern`, which it calls.
- **Recipe edits** in `web/src/cellPens.ts`, pure: `usePens`, `turnIntoPens`, `dropInk`, `fillMark`, `applySuggested`, `addPictureColours`.
- **Worker message** `suggest-pens`: runs the chain up to Cell dither, then ranks.

## Tasks

1. Engine: `inkId`, `inkKey`, `inks` setting, `LayerKindError` wording. Tests in `layers`, `project`, `params`, `recipe-pipeline`.
2. Engine: colour model and ranking. The spec's numbers are the tests.
3. Cell dither v8, `cellMark`. Tests: typed palettes and one ink unchanged; two pens of different widths through Bands and Fill to plot, SVG, PDF and plates; one spacing and area within 1%.
4. Web: recipe edits, controls, Page panel, worker. Tests for the pure parts.
5. Smoke, manual, help, glossary, ADR 0019, changelog.
6. Full check, review, fixes.
7. Swatch sheet design, for Luke's yes. Not built here.
