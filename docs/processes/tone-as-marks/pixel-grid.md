---
title: Bitmap / pixel grid
family: tone-as-marks
summary: The picture as a grid of big square cells, each one flat ink or flat paper.
related: [dithering, ascii-art, cell-portraits, line-density-grid, rgb-lines, photomosaic]
plotlab: [pixelate, cells]
presets: [pixel-bands, vector-mosaic]
artists: []
draft: true
---

# Bitmap / pixel grid

The picture is laid on a coarse grid and every square cell is filled with one flat colour.
In the simplest case there are only two: ink or paper. Up close you see a chequerboard of
blocks. From across the room the blocks merge and the face comes back. This is the same
picture a cross-stitch chart, a bead pattern or an early computer screen makes.

## How it works

First the picture is cut into squares, and each square gets the average darkness of the
picture inside it. Then each square is rounded to the nearest colour you are allowed. With
black and white only, every square darker than middle grey becomes black and every lighter
one becomes white.

bosny calls this an "undithered" **bitmap**. The word matters: when each square is simply
rounded, the small error made in each square (a light grey square that became white, say)
is thrown away. Large areas of similar grey all round the same way, so they come out as
one flat block, and soft gradients turn into hard steps. **Dithering** is the fix for that:
it keeps track of those errors and spreads them around, so a mid-grey area becomes a mix of
black and white squares instead of all one or the other (see the Dither page on Wikipedia
below).

Bigger squares make a blockier, more abstract picture. More colours (several greys, or a
palette) keep more of the picture at the same square size. Wikipedia's pixel-art article
points out how close this is to older crafts built from small units of colour: mosaics,
cross-stitch and other counted-thread embroidery, and fuse beads.

## In plotlab

**Pixelate** does the first half: it turns each layer into a grid of big square cells and
gives each cell the average darkness (or, on a Levels layer, the most common level). Its
cell size is set in millimetres or as a number of cells across. To get bosny's two-colour
version, follow it with **Threshold**; for a few greys, with **Levels**. We have not checked
this chain on bosny's picture, so treat it as a suggestion.

For plotting, the cells have to become pen lines. The *Pixel hatching* preset
(`pixel-bands`) hatches each cell by tone. **Grid cells** draws each cell as a square
outline, either every inked cell or a square sized by darkness (the *Vector mosaic*
preset). Solid filled squares are not available yet.

![Mona Lisa with the Pixel hatching preset in plotlab](../img/pixel-grid-pixel-bands.png)

*Made with plotlab: Pixel hatching preset. The Mona Lisa is a public-domain painting.*

![Mona Lisa with the Vector mosaic preset in plotlab](../img/pixel-grid-vector-mosaic.png)

*Made with plotlab: Vector mosaic preset. The Mona Lisa is a public-domain painting.*

## bosny's notes

bosny: "Undithered bitmap"

The picture on this page of his PDF is the Mona Lisa as a coarse black-and-white square
grid. It carries the watermark "FRIENDSHIP-BRACELETS.NET", so it seems to come from a
friendship-bracelet pattern site. There is no link.

## Software, code and papers

- [Wikipedia: Pixel art](https://en.wikipedia.org/wiki/Pixel_art): pictures built from individual pixels, and their likeness to mosaics, cross-stitch and fuse beads.
- [Wikipedia: Dither](https://en.wikipedia.org/wiki/Dither): why plain rounding to black and white loses tone, and how dithering spreads the error instead.
- plotlab's Pixelate and Grid cells help (`packages/steps/src/pixelate/help.md`, `packages/steps/src/cells/help.md`): what the steps do today.
