# 20. Pens on the page carry their measurement

Date: 2026-12-30

## Status

Accepted. Extends ADR 0019.

## Context

A scanned swatch sheet (#221) says what a pen really does on a paper: its solid colour, the width it draws, and the colour of its lines at four spacings. The scan belongs to the pen library, but Cell dither has to use it, and output must stay a function of source and recipe (ADR 0002).

## Decision

- `Ink.measured` holds what the scan said: paper name and colour, solid colour, the patches, the drawn width, and how other spacings are predicted (`width`, or `between` the patches). It is copied from the library with the pen, like its colour and width. Recipe schema 6; older recipes have none.
- The library stores only swatches, marked `measured`. The width and method are worked out from them by `fitPen`, so there is one source of truth and the pen file keeps its version.
- The page's copy stores the width and method as well, so a later change to the fit can't change an old drawing.
- The 1.2 mm patch is never used in a fit or an interpolation. It only checks them, and picks between them.
- Only `penPaint` reads a measurement. Previews and exports keep the pen's own colour and width.
- Changing a page pen's colour, width or tip drops the measurement: it is another pen then.

## Consequences

- Rescanning never changes a saved drawing. The page says the pen differs from the library and offers the update.
- Swatches can't be compared across scanners, and nothing here claims absolute colour.
- Chisel tips have no measurement.
