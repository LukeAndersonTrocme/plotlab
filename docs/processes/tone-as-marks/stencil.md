---
title: Single-layer stencil
family: tone-as-marks
summary: The whole picture as one cut-out shape, solid ink or bare paper, with no greys.
related: [dithering, contour-drawing]
plotlab: threshold
artists: []
draft: true
---

# Single-layer stencil

A single-layer stencil has one tone: ink. Everything darker than some level becomes a solid
shape; everything lighter stays paper. A head and shoulders become a black silhouette, or,
with a well-chosen level, a hard-edged face of black shadows and white lights. It is the
simplest case of tone as marks: one big mark.

## How it works

A stencil is a sheet (paper, card, plastic, metal) with holes cut in it. Ink or paint is
pushed through the holes, so it lands only where the sheet is cut away. The stencil is both
the cut sheet and the image it leaves (Wikipedia: Stencil).

To make one from a photograph, you first decide which parts become ink. With one layer, that
is a single cut: every area darker than a chosen level is ink, every lighter area paper. In
digital terms this is a **threshold**. Moving the level changes the picture a lot. Set low,
only the deepest shadows print and the face almost vanishes. Set high, the shadows merge into
one silhouette.

A cut stencil has a practical limit that a print doesn't. A paper "island" inside a hole (the
middle of an O, or a light patch inside a dark area) would fall out. Stencil makers keep
islands attached with **bridges**, narrow strips of material left uncut. These gaps are part
of the stencil look. Screen printing, which also uses a stencil, avoids them because the
stencil is held by the mesh.

More tones need more layers. Wikipedia mentions multi-layer stencils in street art, with a
different shade of grey for each layer, building up a more detailed image. That is the step
from this page towards splitting a picture into bands of tone.

## History

According to Wikipedia, hand stencils (pigment blown around a hand held to a rock wall) are
found from over 35,000 years ago in Asia and Europe. In French book illustration the stencil
technique, called *pochoir*, was at its height in the 1920s. Spray-paint stencils later became
popular in street art and political graffiti, because they are quick, cheap and repeatable;
Wikipedia's example is the band Crass stencilling messages around London from 1977.

## In plotlab

**Threshold** is the single cut: every pixel darker than the *Level* becomes ink, the rest
paper. *Automatic (Otsu)* picks a level that splits the picture's tones into two groups,
and *Invert* swaps ink and paper. The result is one layer, one pen. For one line down the
middle of each shape, follow it with **Centerline** (the *Single-line trace* preset). To fill
the shape with hatching, or draw only its outline, **Bands** then **Fill**, or **Bands** set
to *Contour lines*, should work; We haven't checked those chains after Threshold.

plotlab doesn't add bridges. If the result is going to be cut as a real stencil, the islands
still need bridging by hand.

![Mona Lisa with the Threshold step in plotlab](../img/stencil-threshold.png)

*Made with plotlab: Threshold step alone, at its default level of 50 (no preset; one ink, one cut). The Mona Lisa is a public-domain painting.*

## bosny's notes

bosny: "Single-layer stencil"

The picture on this page of his PDF is a solid black silhouette of a head and shoulders (the
Mona Lisa's outline). There is no link.

## Software, code and papers

- [Wikipedia: Stencil](https://en.wikipedia.org/wiki/Stencil): what a stencil is, islands and bridges, screen printing, pochoir, multi-layer street stencils, and the history.
- plotlab's Threshold help (`packages/steps/src/threshold/help.md`): what the step does today.
