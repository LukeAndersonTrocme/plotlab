---
title: Dithering
family: tone-as-marks
summary: Greys faked with a scatter or pattern of single ink-or-paper dots.
related: [pixel-grid, stippling, photomosaic, animated-halftone, ascii-art, reaction-diffusion, stencil, line-width-halftone, digital-engraving]
plotlab: dither
presets: [atkinson-print]
artists: []
draft: true
---

# Dithering

A dithered picture has only two values, ink and paper, yet it shows greys. Every dot is
either fully black or bare. In a dark area most dots are black; in a light area most are
paper; in a mid-grey about half and half. Seen from a distance the dots blend into tone. Up
close you see the grain or the pattern, and that texture is the look people now use on
purpose.

## How it works

Turning a grey picture into black and white means rounding every dot to one or the other.
Rounding alone gives flat blocks and hard steps (see [Bitmap / pixel grid](pixel-grid.md)).
**Dither** breaks this up, so that the share of black dots in an area matches how grey it
was. Wikipedia sums it up as converting a greyscale image so that "the density of black
dots in the new image approximates the average gray level in the original". There are two
main families.

**Ordered dithering** lays a small repeating tile of thresholds over the picture, the
commonest being the Bayer matrix. Each dot is compared with the threshold in its position
of the tile: darker than it, ink; lighter, paper. Because the tile repeats, a given grey
always makes the same little pattern, which shows as a regular cross-hatch texture. A
bigger tile can show more grey levels but its pattern is coarser. A *clustered dot* tile
is the halftone-like version: it grows round dots outwards from centres, as a printer's
screen does, instead of scattering them.

**Error diffusion** goes through the picture dot by dot. Each dot is rounded to ink or
paper, and the amount it was rounded by (the error) is handed on to neighbours not yet
visited, which makes them more likely to round the other way. Floyd–Steinberg, one of the
earliest and still among the most used, passes the error to four neighbours and gives a
fine, organic grain. Atkinson's version, from Apple, passes on only three quarters of the
error. It keeps detail and contrast, but very light and very dark areas can blow out to
pure white or black. Other variants spread the error wider (Jarvis, Judice and Ninke;
Stucki; Burkes; Sierra), which gives a smoother, softer grain. Ostromoukhov's version
changes how the error is shared according to the tone. Riemersma's passes the error along
a winding space-filling curve instead of along rows.

Dithering is a close cousin of the printer's **halftone**, which also fakes grey with ink
and paper. The difference is that a halftone grows and shrinks dots on a regular grid,
while dithering keeps every dot the same size and changes how many there are. Wikipedia
notes the two words are sometimes used interchangeably in digital printing. A pen-plotter
version of the scatter-of-dots idea is [Stippling](stippling.md).

## History

Wikipedia gives the following outline. The idea of adding noise to hide the steps of
rounding was in use before it had a name. Lawrence G. Roberts applied it to pictures in his
1961 MIT master's thesis, and "dither" was used in the modern sense by 1964. Random
dithering, comparing each dot with a random threshold, was tried at least as early as 1951;
it gives a staticky look that Wikipedia likens to mezzotint. Floyd and Steinberg's error
diffusion dates from the mid-1970s. (The date of Bayer's matrix isn't in these sources;
the plotlab notes give 1973, to be checked.) Bill Atkinson's variant was made at Apple.

Error diffusion also has an older, mechanical ancestor. Richard H. Ranger's facsimile
patent, issued in 1931, sent pictures to a distant pen. The pen made greys by lifting and
lowering itself more or less often.

## In plotlab

The **Dither** step does both families. For error diffusion it offers *Floyd–Steinberg*,
*Atkinson*, the wider ways of sharing the error above (Jarvis–Judice–Ninke, Stucki, Burkes
and three Sierras), *Ostromoukhov* and *Riemersma* (along a Hilbert curve, a winding
space-filling curve). It also has *Ordered (Bayer)* and *Ordered (clustered dot)* with a
tile from 2×2 to 16×16, plus random and blue noise. You set the dot size in millimetres on
the paper, and can run error diffusion in alternating directions (serpentine scan) to
break up the diagonal "worms" a one-way pass leaves. The *Atkinson print* preset
(`atkinson-print`) is a ready-made one-ink, early-Macintosh look.

For now it is for print and screen only: it shows in the preview and exports to PNG and
print plates, but is not plottable yet. For pen dots, use **Stipple** instead.

![Mona Lisa with the Atkinson print preset in plotlab](../img/dithering-atkinson-print.png)

*Made with plotlab: Atkinson print preset. The Mona Lisa is a public-domain painting.*

## bosny's notes

bosny: "Software: DitherBoy"

bosny: "Dithered Bitmap"

The second note heads a page with two pictures and no link: the Mona Lisa dithered to black
and white dots, and a close-up of a dithered pattern showing the single pixels. On the
[photomosaic](../mosaic-and-tiling/photomosaic.md) page bosny also asks for control of
dithering inside photomosaic software.

## Examples

- [Studio AAA, DitherBoy](https://studioaaa.com/product/dither-boy/): the shop page of a paid desktop app (Mac and Windows) with many dithering methods, colour palettes, animation and vector export.

## Software, code and papers

- [DitherBoy (Studio AAA)](https://studioaaa.com/product/dither-boy/): commercial dithering software bosny lists; its page lists error-diffusion, ordered, pattern and halftone effects.
- [Wikipedia: Dither](https://en.wikipedia.org/wiki/Dither): definition, history (Roberts, 1961), the main algorithms and their look, and the link to halftoning.
- [Wikipedia: Ordered dithering](https://en.wikipedia.org/wiki/Ordered_dithering): the threshold tile and the Bayer matrix's cross-hatch.
- [Wikipedia: Error diffusion](https://en.wikipedia.org/wiki/Error_diffusion): how the error is passed on, and Ranger's 1931 facsimile patent.
- Ostromoukhov, V. (2001), "A Simple and Efficient Error-Diffusion Algorithm", SIGGRAPH 2001: the tone-dependent way of sharing the error.
- Riemersma, T. (1998), "A balanced dithering technique", C/C++ Users Journal: error diffusion along a Hilbert curve.
- Jarvis, J. F., Judice, C. N. and Ninke, W. H. (1976), "A survey of techniques for the display of continuous tone pictures on bilevel displays", Computer Graphics and Image Processing 5: the wider twelve-neighbour spread.
- Stucki, P. (1981), "MECCA – a multiple-error correcting computation algorithm for bilevel image hardcopy reproduction", IBM Research Report RZ1060: a variant of the wider spread.
- plotlab's Dither help (`packages/steps/src/dither/help.md`): what the step does today.
