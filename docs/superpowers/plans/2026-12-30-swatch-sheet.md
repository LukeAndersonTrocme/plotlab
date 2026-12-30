# Swatch sheet: build plan

Spec: `docs/superpowers/specs/2026-12-30-swatch-sheet-design.md`. Built in-session, test-first, one fresh review at the end.

1. **Engine, pen measurements** (`cellmap/measured.ts`): coverage, width fit, interpolation, the 1.2 mm check, method choice; `Ink.measured`; `penPaint` uses it. Recipe schema 6, silent.
2. **Engine, the sheet** (`swatches/`): a single-stroke font, the layout, the plot.
3. **Engine, the scan** (`swatches/scan.ts`): corners to millimetres, crop averages, per-row paper. Tested on a synthetic scan.
4. **Web, library**: measured swatches in and out of pens, `differs`, page edits drop a measurement, recent sheets remembered.
5. **Web, screens**: make a sheet, read a scan, results, Cell dither labels and paper colour, Suggest wording.
6. Smoke test, manual, glossary, ADR, changelog. Full checks. Review. Fixes.
