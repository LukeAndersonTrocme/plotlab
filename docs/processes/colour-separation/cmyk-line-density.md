---
title: CMYK line density
family: colour-separation
summary: A colour picture plotted in cyan, magenta, yellow and black lines, each ink hatched at its own angle and spaced by how much of that ink the spot needs.
related: [line-density-grid, rgb-lines, digital-engraving, flow-lines, moire]
plotlab: cmyk
presets: [cmyk-print]
artists: [spongenuity]
draft: true
---

# CMYK line density

A colour photo is split into four inks, cyan, magenta, yellow and black, and each ink is
drawn as lines: close together where the picture needs a lot of that ink, far apart where it
needs little. The four sets of lines are plotted one over the other, each in its own
direction. Up close you see a tangle of coloured hatching. From a distance the lines blend
into skin tones, greens and browns that no single pen has.

## How it works

**Four inks, taking light away.** Ink on white paper works by absorbing part of the light.
Cyan, magenta and yellow are the three inks that, mixed in different amounts, make most
colours; black is added because the three together give only a muddy dark, and black ink
gives cleaner darks and sharper detail. This is the CMYK model behind most colour printing
(Wikipedia, CMYK color model). Splitting a picture into one layer per ink is called a
**separation**.

**Each ink as tone.** Once split, each ink is just a greyscale picture: how much of that ink
each spot gets. A printing press turns each one into a **halftone**, a grid of dots that grow
where more ink is needed. Without that, four inks could only make eight flat colours
(Wikipedia, CMYK color model). A pen plotter has no dots of different sizes, so it uses
lines instead: each ink's layer is hatched, with the spacing set by how dark that layer is.
This is the same idea as the one-ink [line density grid](../tone-as-lines/line-density-grid.md),
done four times, once per pen.

**Screen angles.** When two grids of lines or dots are laid over each other at nearly the
same angle, they make a **moiré**: big wavy bands that aren't in the picture (Wikipedia, Moiré pattern; see
[moiré](../light-shadow-reflection/moire.md)). Printers avoid this by turning each ink's grid
to its own **screen angle** (Wikipedia, Halftone). Rotating the grids keeps the inks side by
side, so the eye mixes them, and the dots form small circles called rosettes instead of
wavy bands. plotlab uses what its code calls the classic set: cyan 15°, magenta 75°, yellow 0° and
black 45°. On a square dot screen, which repeats every 90°, that puts yellow only 15° from
both cyan and magenta, the closest pairs. Lines repeat only every 180°, so for hatching the
gaps are different: cyan, black and magenta sit 30° apart (15°, 45°, 75°), and yellow is
tucked in at 0°, 15° from cyan. Either way yellow gets the tightest spot. We believe the
palest ink is put there because its pattern is the hardest to see, but we haven't found a
source that says so.

**Other ways to lay the lines.** The lines don't have to be straight hatching. bosny's example
from spongenuity draws a portrait with an AxiDraw using flow-field lines, long curves that
follow a pattern across the picture (see [contour and flow lines](../tone-as-lines/flow-lines.md));
the caption counts 51,520 lines and over 14 hours of drawing, and tags it #cmyk. Victor
Ostromoukhov's *Digital Facial Engraving* does colour with curved engraving lines, one layer
per colour (see [digital engraving](../tone-as-lines/digital-engraving.md), which explains it).

## In plotlab

This is what the *CMYK print* preset (`cmyk-print`) does. **Separate CMYK** splits the
picture into four layers, one per ink, and adds the four inks to the project. Then **Levels**
reduces each layer to four greys, **Bands** turns each grey into shapes, **Fill** hatches
each band (closer lines for darker bands), and **Order** sorts the lines for the plotter.
The preset turns on print screen angles, so each ink's hatching is turned to its own angle
(15°, 75°, 0° and 45°, as above). One set of settings is shared by all four inks.

The *Black generation* slider on Separate CMYK decides how much of the shared dark goes into
the black pen instead of the three colours. At 0 the darks are built from cyan, magenta and
yellow lines crossing; at 1 every grey is black alone.

bosny's unlinked test (below) looks like this chain with **Pixelate** added before the
hatching, so each square cell gets one density per ink. The flow-field version is out of
reach today: Fill draws straight hatching or dots, not curves that follow a flow.

![Mona Lisa with the CMYK print preset in plotlab](../img/cmyk-line-density-cmyk-print.png)

*Made with plotlab: CMYK print preset. The Mona Lisa is a public-domain painting.*

## bosny's notes

bosny: "CMYK Line Density"

His PDF shows, with no link, a young man's portrait (the same photo as on the line density
grid page) cut into square cells, each filled with hatching in cyan, magenta, yellow and
black at different angles.

## Examples

- [spongenuity on Instagram](https://www.instagram.com/spongenuity/): the profile bosny links; his screenshot shows "Flow Field Portrait No.7", an AxiDraw plotting a woman's profile in coloured flow-field lines. The caption: "Made with Axidraw, Staedtler Triplus Roller & Processing. 51,520 individual lines. 14hrs 9mins of drawing." Posted 6 February 2020.

## Software, code and papers

- [Wikipedia: CMYK color model](https://en.wikipedia.org/wiki/CMYK_color_model): subtractive inks, why black is added, why halftoning is needed.
- [Wikipedia: Halftone, Multiple screens and color halftoning](https://en.wikipedia.org/wiki/Halftone#Multiple_screens_and_color_halftoning): screen angles, moiré, rosettes.
- [Wikipedia: Moiré pattern](https://en.wikipedia.org/wiki/Moir%C3%A9_pattern): the pattern made by two overlaid grids at slightly different angles; moiré in printing.
- [Victor Ostromoukhov, Digital Facial Engraving (SIGGRAPH 99)](https://perso.liris.cnrs.fr/victor.ostromoukhov/publications/pdf/SIGGRAPH99_FacialEngraving_1200dpi.pdf): colour engraving, one line layer per colour channel.
- plotlab's Separate CMYK and Fill help, the `cmyk-print` preset and the default screen angles (`packages/steps/src/cmyk/help.md`, `packages/steps/src/fill/help.md`, `packages/steps/src/presets.ts`, `packages/engine/src/project.ts`): what the steps do today.
