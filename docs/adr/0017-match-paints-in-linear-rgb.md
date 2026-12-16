# 17. Cell dither matches paints in linear RGB

Date: 2026-12-16

## Status

Accepted. Replaces the OKLab matching in the colour cell-dither spec (`docs/superpowers/specs/2026-12-14-cell-dither-colour-design.md`, point 2).

## Context

Colour cell dither gives each cell the paint nearest its running colour (its target plus the error it has received), then passes the difference on in linear RGB. The first version measured "nearest" in OKLab, which is perceptual, while the error is measured in linear RGB. The two spaces disagree. Under white, black and red, a mid grey is nearer red in OKLab, so red kept being chosen, and the error pushed back against it. In Hilbert and priority order the error ran away: red took 6–44% of a flat grey.

## Decision

Match in linear RGB, the same space the error is measured and passed on in. Paints keep their OKLab values for suggesting a palette from the picture (k-means), where perceptual distance is the right measure.

## Consequences

- Flat grey under white, black and red keeps its mean in every cell family and visit order, with no red.
- Perceived closeness of a single cell's paint is a little worse. Error diffusion corrects it over neighbouring cells, which is what the eye sees.
- Still open: with a warm white (the help palette), red lies nearer than white or black to some midtones, so Hilbert and priority order give 3–4.5% red on flat grey. The fix is to choose only among the paints the cell's target mix needs (the minimum brightness variation criterion, Shaked et al. 1996).
