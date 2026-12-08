---
title: Line density grid
family: tone-as-lines
summary: The picture cut into square patches, each filled with short lines whose spacing and direction set its tone.
presets: [pixel-bands]
related: [digital-engraving, cmyk-line-density, pixel-grid, flow-lines]
artists: [timo-lenton, andrewjamesart, ulisseslocks, loackme]
draft: true
---

# Line density grid

The picture is divided into a grid of small squares. Each square is filled with straight,
parallel lines: many close lines for a dark square, a few far-apart lines for a light one.
The lines in each square can also point their own way, so the grid looks like a patchwork
of tiny hatched tiles. From a distance it becomes a face; up close it looks like a woven
textile or a wall of stamps.

## How it works

It is **hatching**, done one tile at a time. Wikipedia's hatching article sets out the
rules: the number, thickness and spacing of the lines decide how dark a patch looks, and
"an area of shading next to another area which has lines going in another direction is often
used to create contrast". A line density grid makes both rules mechanical.

1. Lay a square grid over the picture, like the cells of a [pixel grid](../tone-as-marks/pixel-grid.md).
2. Measure how dark the picture is in each cell.
3. Fill the cell with parallel lines, spaced closer the darker the cell.
4. Choose each cell's direction: all the same, at random, by tone, or along some flow.

Step 4 is where the examples differ. timo_lenton_3d's rubber-stamp self-portrait keeps every
square in one direction; the caption says the stamps were
made to order, and they seem to be hatched squares in a few densities, pressed one per cell. The sphere uses short lines in each cell whose direction follows "a
topological flow" (its caption), so the grid also shows the shape. loackme's grid varies
both angle and line width from square to square. andrewjamesart's card sets white line
patches so they all point towards a central block, which reads as a tunnel in perspective.
ulisseslocks's woodcuts are not on a grid, but the same idea, patches of fine lines each
cut in its own direction, gives them their texture.

## In plotlab

The *Pixel hatching* preset (`pixel-bands`) comes closest. **Pixelate** turns the picture
into big square cells, **Levels** reduces them to five greys, **Bands** turns each grey into
shapes, and **Fill** hatches each band with *Cycle directions*, so each grey gets its own line
direction. **Grid cells** is another start: it draws one square per cell, but its squares
can't be hatched by darkness yet (its help says a Fill after Grid cells doesn't do that yet).

What plotlab can't do yet is give each cell its own angle independently of its grey, or
point the lines along a flow. On line direction today: in **Fill** you can set the *Angle*,
make it *Turn with darkness*, give one band its own angle, or cycle directions band by band.
All cells of the same grey get the same direction.

## bosny's notes

bosny: "Line density grid"

bosny: "same direction"

His PDF also shows, with no link, a young man's portrait as a grid of square cells, each
filled with hatching of a different density and angle. The same photo is used again later
in the PDF, so it may be bosny's own test.

## Examples

- [timo_lenton_3d, Cross Hatch Sphere with topological flow](https://www.instagram.com/p/B3KUoIGHUVz/): a sphere built from grid cells of short lines whose direction follows a flow; tagged as made in Processing. Posted 3 October 2019.
- [andrewjamesart, birthday card](https://www.instagram.com/p/CDrt-EJn69V/): a black card with white line segments in patches that point to a central block, like a tunnel; tagged #plotterart and #axidraw. Posted 9 August 2020.
- [ulisseslocks, woodcuts](https://www.instagram.com/p/DBqfHtFI2PF/): a wall of woodcut and relief prints (eyes, a palm tree, clouds, red roots) carved in fine directional lines. Posted 28 October 2024.
- [timo_lenton_3d, rubber-stamp self-portrait](https://www.instagram.com/p/CAB7XtfHnC7/): a self-portrait stamped in red with custom rubber stamps, a grid of hatched squares all in one direction. Posted 10 May 2020.
- [loackme, stripes](https://www.instagram.com/p/CMKh0GCBMuR/): a black-and-white grid of square patches of stripes at different angles and widths; tagged as made in Processing. Posted 8 March 2021.

## Software, code and papers

- [Wikipedia: Hatching](https://en.wikipedia.org/wiki/Hatching): how line spacing sets tone, and patches of different direction for contrast.
- plotlab's presets and help (`packages/steps/src/presets.ts`, `packages/steps/src/fill/help.md`, `packages/steps/src/cells/help.md`): the Pixel hatching chain, Fill's angle settings, and what Grid cells can't do yet.
