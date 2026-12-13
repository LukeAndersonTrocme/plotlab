---
title: Stippling
family: tone-as-marks
summary: Tone drawn with many dots, packed close in the darks and spread out in the lights.
related: [dithering, reaction-diffusion, low-poly, material-mosaics, flow-lines]
plotlab: stipple
presets: [stipple, tsp-line]
artists: [dvdp]
draft: true
---

# Stippling

Stippling draws a picture with dots of one ink. Dark areas get many dots close together,
light areas a few scattered ones, white areas none. The dots are all about the same size; it
is how crowded they are that makes the tone. Good stippling looks even, with no clumps and
no gaps, so the eye reads smooth shading instead of grain.

## How it works

By hand, the artist taps a pen or brush again and again, building up the darks. In
printmaking, stipple engraving builds the image from short flicks and dots cut with the
burin. Wikipedia separates stippling from **pointillism**: stippling uses dots of one colour
to make shades, pointillism uses dots of different colours that blend.

By computer, the first idea is to scatter dots at random, with more chance of a dot where
the picture is darker. Simon Barthelmé's imager page shows why that isn't enough: random
dots land on top of each other and leave holes, and the result looks grainy. The fix most
software uses is Adrian Secord's **weighted Voronoi stippling** (2002), which StippleGen and
plotlab both follow:

1. Scatter the dots at random, more in the darks.
2. Give every dot its own patch: all the paper that is closer to it than to any other dot.
   These patches are **Voronoi** cells.
3. Move each dot to the balance point of its patch, where the darker parts of the patch
   pull harder.
4. Repeat a few times.

Each round, the dots push apart where they were crowded and fill in where there was a hole,
but the pull of the dark areas keeps more of them there. Without that pull the dots would
spread out almost evenly and ignore the picture (this plain version is Lloyd's algorithm). With it, they settle into an
even spacing that still follows the picture.

**TSP art** is a variant: all the dots are joined by one continuous line, in a short order
found by solving a "travelling salesman" route through them. The pen never lifts, and the
line wanders more tightly where the dots are dense. The imager page ends with this, and
StippleGen makes both the dots and the path.

## In plotlab

The **Stipple** step does weighted Voronoi stippling as described above. *Darkest spacing*
sets the distance between dots in the full blacks; *Even out* sets how many rounds of
relaxation (0 gives the raw random scatter, about 10 is smooth). Each dot is drawn as one
pen tap, or as a small circle for dots bigger than the pen. Two presets start from it:
*Stipple portrait* (`stipple`) and *One-line stipple (TSP)* (`tsp-line`), which joins the
dots into one line with **Stroke order**'s single-stroke mode. The step is experimental.

It makes still pictures only. bosny's "animated fixed stippling" (below), where the dots stay
put while the picture moves, is not something plotlab does.

![Mona Lisa with the Stipple portrait preset in plotlab](../img/stippling-stipple.png)

*Made with plotlab: Stipple portrait preset, with Darkest spacing 0.9 mm, Contrast 2 and a 0.5 mm pen so the dots show at this size. The Mona Lisa is a public-domain painting.*

## bosny's notes

bosny: "Software: StippleGen"

bosny: "Animated fixed stippling"

bosny: "Code:"

His PDF also shows, with no link, the Mona Lisa's face as a field of black dots, denser in
the shadows. Next to the imager link there is a Mona Lisa drawn as a dense maze of one
wandering line, darker where the line is tighter. That looks like the TSP-art method from the
imager page, but the page itself uses other pictures, so the Mona Lisa version may be
bosny's own run of the code or come from somewhere else.

## Examples

- [Evil Mad Scientist, StippleGen 2](https://www.evilmadscientist.com/2012/stipplegen2/): announcement of the free stippling program, with portraits in white dots on black, including a Rembrandt recognisable from 2000 dots.
- [dvdp, "211127"](https://www.instagram.com/p/CWxQs6aod3n/): a video of white dots on black; the dots seem to stay fixed while a figure and an animal on a draped surface move through them. Posted 27 November 2021.
- [Simon Barthelmé, Stippling and TSP art with imager](https://dahtah.github.io/imager/stippling.html): step-by-step R code, from random dots to weighted Voronoi stippling to a one-line TSP drawing.

## Software, code and papers

- [Evil Mad Scientist, StippleGen 2](https://www.evilmadscientist.com/2012/stipplegen2/): free, open-source stippling and TSP-path program written in Processing; says it uses Secord's algorithm.
- [Simon Barthelmé, Stippling and TSP art (imager docs)](https://dahtah.github.io/imager/stippling.html): R code and explanation of random sampling, Voronoi cells, Lloyd's algorithm, Secord's weighting and TSP art.
- [Adrian Secord, Weighted Voronoi Stippling (NPAR 2002)](https://www.cs.ubc.ca/labs/imager/tr/2002/secord2002b/secord.2002b.pdf): the paper behind the method.
- [Wikipedia: Stippling](https://en.wikipedia.org/wiki/Stippling): stippling by hand, stipple engraving, and how it differs from pointillism.
- plotlab's Stipple help (`packages/steps/src/stipple/help.md`): what the step does today.
