---
title: Line-width modulation
family: tone-as-lines
summary: Tone made by lines that swell in the darks and thin out in the lights.
related: [flow-lines, spiral-engraving, line-relief, digital-engraving, dithering]
artists: [marcos-marin, inventorartist, studio-bunt, ray-mullin, seohyo, egor-ostrov, solas-agus-scath]
draft: true
---

# Line-width modulation

The picture is drawn with lines that run side by side, often parallel or gently wavy. Each
line gets wider where the picture is dark and thinner where it is light. In the darkest
parts neighbouring lines almost touch; in the lightest parts they fade to a hairline or
break off. From a distance you see a face. Up close you see only stripes.

## How it works

It is a **halftone** made of lines instead of dots. Wikipedia describes a halftone as
dots that vary in size or in spacing; here the line keeps its place and only its width
changes, so the ink covers more or less of each strip of paper.

Engravers did this by hand long before computers. The burin cuts a groove with a V-shaped
section: push it deeper, or turn it, and the groove, and so the printed line, gets wider.
This is called the **swelling line**. The Public Domain Review and Wikipedia's engraving
article both describe it, with Claude Mellan's single-line face of Christ (1649) as the
famous example (see [spiral engraving](spiral-engraving.md)). Wikipedia's hatching
article adds the basic rule: the thickness and spacing of the lines set how dark a patch
looks, and the lines should follow the form.

Ostromoukhov's *Digital Facial Engraving* (SIGGRAPH 99) shows how a computer does the same.
Imagine a sheet of copper with long parallel grooves, each groove shaped like a saw-tooth
in cross-section. Cut the sheet flat at some height: a high cut leaves only the thin
bottoms of the grooves, a low cut leaves wide ones. For each spot on the picture, the
darker it is, the deeper the cut and the wider the line. In computer terms this is the same
as ordinary **dithering** with a special threshold pattern, so normal halftone software can
draw it once the pattern exists. Bending the grooves first makes the lines curve around a
face. (See [digital engraving](digital-engraving.md) for the rest of that method.)

A pen plotter can't cut deeper, so it needs another way to widen a line. In bosny's examples
the stu.dio.bunt machine uses a soft brush pen and, as its caption says, varies
"z-height and line width". Presumably the lower the pen goes, the more of the brush tip
touches the paper. The inventorartist video shows a machine painting strokes of different
widths with a real brush. Other plotter pieces
(the seohyo video) seem to build the darks from extra short strokes over the long lines
instead; the caption doesn't explain the method, so that is only what the video looks like.

## History

The Public Domain Review says swelling lines in engraving were not common before the 1560s. Mellan's parallel
lines of varying width, used instead of cross-hatching, are from his Paris years after 1637
(Wikipedia). The op-art paintings among the examples (Egor Ostrov) use the same idea with a
brush and no machine at all.

## In plotlab

plotlab has no step that changes a line's width. The closest is the *Topographic
hatching* preset: **Bands** cuts the picture into six levels of grey, and **Fill** hatches
each band with straight lines, tighter in the darker bands. So tone comes from spacing, not
width, and it changes in steps, one per band, rather than smoothly along the line. With a
wide pen and the tightest spacing the darkest band can look nearly solid.

You can set the direction of those lines today: **Fill**'s *Angle* turns all the lines,
*Turn with darkness* turns them a little more in each darker band, and *Per-band settings*
give one band its own angle. What you can't do yet is make the lines bend around the shapes
in the picture, as most of the examples here do. bosny's wish for adjustable line direction
is on the [flow lines](flow-lines.md) page.

## bosny's notes

bosny: "Marcos Marin"

bosny: "InventorArtist"

bosny: "Halftone / solve sundsbo"

This last label sits on the same page as the link to the green-and-cream linocut. The
linocut is by solas_agus_scath, not Sølve Sundsbø. Perhaps bosny meant that the stripes look
like the striped light in some of Sundsbø's photographs; that is a guess, and a question
for bosny.

His PDF also shows, with no link, a black-and-white face by Marcos Marin, with an eye at the
centre, made of swirling white lines that swell and thin.

## Examples

- [inventorartist, "Brushwork"](https://www.instagram.com/p/Bx3B6uolKeu/): a video of a brush machine painting a portrait in parallel red vertical strokes of different widths. Posted 24 May 2019.
- [stu.dio.bunt, "Space body II"](https://www.instagram.com/p/DGJWzzKtMTg/): a video of a pen plotter with a Copic brush pen drawing blue concentric lines that swell and thin, made by varying the pen's height. Posted 16 February 2025.
- [Ray Mullin, "Alan Turing" (2020), via in.white.rooms_](https://www.instagram.com/p/CGYRx13HUjo/): a portrait of Alan Turing in diagonal black and white lines, bent and thickened by the tone. Posted 15 October 2020.
- [seohyo, via generative.hut](https://www.instagram.com/p/CGwvLIhHqJU/): a video of a pen plotter drawing a portrait in short directional strokes over long parallel lines. Posted 25 October 2020.
- [Egor Ostrov, "Madonna" (2016), via in.white.rooms_](https://www.instagram.com/p/CILyJl1nwyF/): an op-art Madonna whose swirling black and white bands bend around the face. Posted 29 November 2020.
- [solas_agus_scath, linocuts, via peopleofprint](https://www.instagram.com/p/CMcWomiFzq5/): two green-and-cream linocut prints of a nude torso made of wavy stripes, which look a bit like stripes of light projected on a body. Posted 15 March 2021.
- [Egor Ostrov, "Diana" (2021)](https://www.instagram.com/p/CQVSaufHv63/): an acrylic painting of a face that comes out of diagonal black lines as they thicken and break. Posted 20 June 2021.

## Software, code and papers

- [Wikipedia: Halftone](https://en.wikipedia.org/wiki/Halftone): what a halftone is, dots that vary in size or spacing.
- [Wikipedia: Hatching](https://en.wikipedia.org/wiki/Hatching): how the number, thickness and spacing of lines set the tone, and why lines follow the form.
- [Wikipedia: Engraving](https://en.wikipedia.org/wiki/Engraving): the burin, and Mellan's "swelling line".
- [Hunter Dukes, An Iconic Line: Claude Mellan's The Sudarium of Saint Veronica (Public Domain Review)](https://publicdomainreview.org/collection/mellan-sudarium-of-saint-veronica/): how the swelling line is cut, and when it became common.
- [Victor Ostromoukhov, Digital Facial Engraving (SIGGRAPH 99)](https://perso.liris.cnrs.fr/victor.ostromoukhov/publications/pdf/SIGGRAPH99_FacialEngraving_1200dpi.pdf): the "universal copperplate" idea, line width from a saw-tooth threshold pattern.
- plotlab's Fill and Bands help (`packages/steps/src/fill/help.md`, `packages/steps/src/bands/help.md`): what the steps do today.
