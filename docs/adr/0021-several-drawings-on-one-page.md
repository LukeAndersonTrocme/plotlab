# 21. Several drawings on one page

Date: 2026-12-31

## Status

Accepted (provisional). Narrows ADR 0009's "branching recipes wait for a node view" (#37).

## Context

A recipe is one chain, so a finished look can only be changed, not added to. Artists want to keep it and draw something else over it: outlines over dots. CMYK lanes give one row per ink of a split picture, not two treatments of the same picture.

## Decision

- A page may hold several **drawings** of its one source. Each has its own `steps`, `layerInks` and `screenAngles`; paper, layout, inks, target, machine and `passOrder` are the page's.
- They stay live recipes. Nothing is frozen into strokes, so a drawing can still be changed after another is added.
- `Recipe.drawings` lists them all when there is more than one. The one being worked on has `chain: null`: its steps are the recipe's own `steps`. Everything that reads or edits a recipe (strip, presets, lanes, compare) keeps working on it unchanged.
- Switching drawings swaps the chains. It changes nothing on the page, so it is not a Back step.
- The pipeline runs each visible drawing from the same placed source, with a cache per drawing, and merges the results into one plot. The other drawings' layers get the id `<drawing>/<layer>` and carry their pen (`inkId`, ADR 0019).
- Passes are merged in the order of `drawings`, whichever one is being worked on, and two passes in a row with the same pen need no pen change.
- `layerInks["*"]` is the pen of every layer that isn't listed, for a drawing whose usual pen isn't the page's first.
- While a slider moves, the other drawings' lines come from the last full-size run.
- The word is "drawing", because a layer is already one ink pass.

## Consequences

- Schema version 7. Older builds refuse these recipes rather than drop drawings.
- A thinner pen anywhere on the page makes the working resolution finer for every drawing.
- An error in one drawing stops the page, and says which drawing it is.
- Drawings don't see each other: lines don't stop at another drawing's dots.
- A drawing has the page's source. A different picture per drawing would need more than one source per project (ADR 0014).
