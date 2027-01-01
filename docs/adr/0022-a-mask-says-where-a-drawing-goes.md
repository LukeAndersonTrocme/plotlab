# 22. A mask says where a drawing goes

Date: 2027-01-01

## Status

Accepted (provisional). Builds on ADR 0021.

## Context

Drawings on one page overlap everywhere. Artists want another texture in one part of the picture, or one drawing that fades into another.

## Decision

- A mask belongs to a drawing (`Recipe.mask`, and `mask` in a waiting drawing's chain). It is not a layer or a step.
- Kinds: a **fade** across the picture, **by tone** of the picture, and the **opposite** of another drawing's mask. Opposites are worked out when the page runs, so they follow the other mask. Removing that drawing leaves the other one with the mask it had.
- A mask is a weight from 0 to 1 over the paper, applied after all of a drawing's steps. A weight is the share of marks drawn there: every stroke gets a cut-off of its own and is drawn where the weight is above it. Dots of any size and small marks that turn back on themselves are drawn whole or not at all, by their centre. A long stroke that winds about gets a new cut-off every so often, so a page drawn in one line fades too.
- Cut-offs don't come from a seed: consecutive strokes get golden-ratio steps, and small marks a hash of their place.

## Considered

Lightening the picture before the steps. It needs no cutting, but tone levels start along one visible line, a clean cut makes a false edge for Outlines and Centerline, and slow steps run again at every change.

## Consequences

- Schema version 8.
- Changing a mask reruns no step. A step's own result shows without the mask.
- Stroke order is worked out before the cut, so travel can be a little longer than the best.
- Layers that stay pixels fade in tone. Whole cells can't, so they are cut where the weight is a half.
- An opposite of a drawing with no mask is drawn everywhere, with a warning.
