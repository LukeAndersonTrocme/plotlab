---
title: Contour and flow lines
family: tone-as-lines
summary: Long lines that bend with the picture, packed tight in the darks and spread out in the lights.
presets: [contours, topo-hatch]
related: [line-width-halftone, contour-drawing, line-relief, cmyk-line-density, stippling, digital-engraving]
artists: [algorigraph, francois-morvillier, n-evernow]
draft: true
---

# Contour and flow lines

The picture is drawn with long lines that never cross. They curve together, like water
round a stone or the lines on a map, and where the picture is dark they crowd closer (or
get thicker). Some pieces use many parallel lines bent by the picture; others use one
single line that meanders across the whole sheet, tighter in the shadows.

## How it works

There are at least three ways to get there in bosny's examples.

**Bent parallel lines.** Start with straight, evenly spaced lines across the picture and
push them sideways or thicken them where the picture is dark. The François Morvillier
*Girl with a Pearl Earring* is horizontal lines bent and thickened like this; the repost credits
the image to glitch_lab_app, which sounds like an image app, but we couldn't reach its site
to check what it is or which effect was used.

**Flow fields.** Tyler Hobbs's essay explains the usual method. Lay a grid over the page
and store an angle at every point. To draw a line, start somewhere, look up the angle at
that spot, take a small step that way, look up the angle again, and repeat. Hobbs fills
the grid from noise or other smooth patterns; nothing stops the angles coming from the
picture instead, but that is our suggestion, not his. Because neighbouring angles are similar, the lines run alongside each other and
don't cross. To keep them evenly spaced, each new line stops when it gets too close to
another; Hobbs points to Jobard and Lefer's paper on evenly spaced streamlines for a
careful way to do this. Its title says "of arbitrary density": the spacing can change
across the page, which is how such lines could carry tone, tighter in the darks.

**One line, or offset contours.** The algorigraph pieces use a single line. The white-on-
black portrait is one line meandering, denser in the darks; the caption says the density
had to go up "quite a bit" for white on black. The two Robert Hood and "CODE" plots look
like concentric outlines, each one offset inside the last, plotted on a Roland DPX-1200.
How algorigraph computes the line isn't stated; one reply under the loop video says "It's
not reaction-diffusion".

The **contour lines** of a map are a cousin. On a picture, a contour line is the border
between two levels of grey (see the glossary), so more lines crowd where the grey changes
fast. That is what plotlab's contour map does (below).

## In plotlab

There is no flow-field or single-line meander step yet. Two presets get part of the way:

- *Contour map* (`contours`): **Levels** splits the picture into eight greys, and **Bands**
  set to *Contour lines* draws only the borders between them. You get lines that follow
  the shapes of the picture, but they are spaced by the grey steps, not packed by darkness.
- *Topographic hatching* (`topo-hatch`): **Bands** plus **Fill** hatch each grey band with
  straight lines, tighter in the darker bands.

On line direction: in **Fill** you can set the hatch *Angle* today, let it *Turn with
darkness* from band to band, give one band its own angle in *Per-band settings*, or *Cycle
directions* band by band. But the lines are always straight and parallel inside a band. They
can't yet curve to follow the picture or a flow, which is what this page is about. The
contour lines from **Bands** do follow the picture, but they have no direction setting
because they simply trace the grey borders.

## bosny's notes

bosny: "Would be great to be able to adjust line direction, for this and other processes"

bosny: "(these are density + halftone)"

bosny: "Algorigraph"

bosny: "Algorigraoph"

His PDF also shows, with no link, an algorigraph video of a face drawn by a single closed
elastic loop. The caption calls it a setup for a live performance: "a single elastic loop
morphs into the shapes of a moving image. No start, no end, no interceptions."

## Examples

- [algorigraph, white on black single line](https://www.instagram.com/p/Dfj4NaSv8_t/): a video of a portrait made of one white line meandering on black, tighter in the darks. Posted around 10 November 2026.
- [François Morvillier, "Girl with the Pearl Earring" (2020), via in.white.rooms_](https://www.instagram.com/p/CKhf_PaHVAZ/): the Vermeer in horizontal white lines on black, bent and thickened by the tone. Posted 26 January 2021.
- [n.evernow, running man (AI content)](https://www.instagram.com/p/C-K27ddooK9/): a black-and-white, woodcut-looking running figure made of contour lines. Made with Midjourney, an AI image generator, going by its hashtags. Posted 2 August 2024.
- [algorigraph, "CODE"](https://www.instagram.com/p/CoPQo6sj-tD/): two heads or letters drawn in concentric offset contour lines; pen plot on a Roland DPX-1200, ink on A5 bristol. Posted 4 February 2023.
- [algorigraph, Tribute to Robert Hood](https://www.instagram.com/p/CoIqzTOjnhz/): a man in a hat drawn in concentric offset contour lines. Posted 1 February 2023.

## Software, code and papers

- [Tyler Hobbs, Flow Fields](https://www.tylerxhobbs.com/words/flow-fields): essay on drawing curves through a grid of angles, line length, and keeping lines apart.
- [Bruno Jobard and Wilfrid Lefer, Creating Evenly-Spaced Streamlines of Arbitrary Density (1997)](https://link.springer.com/chapter/10.1007/978-3-7091-6876-9_5): the paper Hobbs points to for evenly spaced flow lines.
- plotlab's glossary (`GLOSSARY.md`): contour line, band, fill.
- plotlab's Fill and Bands help (`packages/steps/src/fill/help.md`, `packages/steps/src/bands/help.md`): what the steps do today, including the angle settings.
