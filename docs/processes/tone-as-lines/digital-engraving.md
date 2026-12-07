---
title: Digital engraving
family: tone-as-lines
summary: A computer imitation of copperplate engraving, with layers of curved lines that follow the face and swell with darkness.
related: [spiral-engraving, line-density-grid, cmyk-line-density, line-width-halftone, dithering, flow-lines]
artists: [ostromoukhov]
draft: true
---

# Digital engraving

A photo is turned into something that looks like an old banknote or stamp portrait: fine
lines that curve around the nose, cheeks and eyes, getting thicker in the shadows, with a
second set of lines crossing the first in the darkest parts. Victor Ostromoukhov set out
how to do this by computer in a 1999 SIGGRAPH paper, *Digital Facial Engraving*.

## How it works

Everything here comes from that paper.

**The copperplate as a threshold pattern.** An engraver's tool cuts V-shaped furrows; a
wider furrow holds more ink and prints a wider line. Ostromoukhov imagines a "universal"
copperplate covered in parallel saw-tooth furrows. Shaving it down to a given height leaves
furrows of a given width. He points out that this is just ordinary **dithering**: the
plate's heights are a threshold pattern, and comparing the picture with it, spot by spot,
gives black or white. So the whole art becomes building the right threshold pattern.

**Lines that follow the face.** The paper notes the old rule: "the directions of the
engraving lines should somehow follow facial features", loosely, with long curves crossing
several features. So the straight furrows are bent. The artist draws four border curves
around a region of the photo (around the nose, a cheek, an eye) in a drawing program such
as Illustrator, and the straight furrows are stretched to fit between them, like a grid
printed on rubber. Each region gets its own **layer** of bent lines.

**Merging the layers.** The layers are then combined. The paper's "smaller" mode gives
cross-hatching close to traditional cross-etching. Shifting a layer's values up or down
makes it show up only in a chosen range of greys, for example only in the shadows. Masks painted in Photoshop decide which layer shows
where, and whether the change from one layer to the next is sharp or gradual. Mezzotint (a
fine grain) and slightly wobbly lines can be mixed in too.

**Evening out.** Stacking layers makes some greys come out too dark or too light, so the
pattern is corrected by printing tests, modelling ink spread and the eye, and adjusting
until a flat grey prints as a flat grey.

The paper also does colour, one engraving per colour channel (red, green, blue). Giving
the green channel lines in the other direction from red and blue produces a colour
cross-hatch. bosny's PDF
shows the paper's colour example, a boy's portrait in coloured engraving lines.

## History

The paper says facial engraving was "extremely popular in seventeenth and eighteenth
centuries", then nearly died out because it was so hard to do, surviving in things like
banknotes, stamps and the engraved portraits of the *Wall Street Journal*. Ostromoukhov's
aim was to make that look available from a digital photo. For the hand-made ancestors, see
[single-line spiral engraving](spiral-engraving.md) and [line-width modulation](line-width-halftone.md).

## In plotlab

plotlab has no engraving step. **Fill** hatches each grey band with straight parallel lines,
and its *Cross-hatch (cumulative)* setting lets darker bands add the lighter bands' lines,
which is close to the paper's cross-etching. But the lines don't bend to follow the face,
and their width doesn't change, only their spacing.

On line direction today: **Fill**'s *Angle*, *Turn with darkness*, *Cycle directions* and
*Per-band settings* set the direction per grey band. There's no way yet to draw border
curves on the picture and bend the lines between them, which is the heart of this method.

## bosny's notes

bosny: "Articles:"

The PDF shows, with no link, two pages from the paper: one with Fig. 6 (a sculpture head
engraved in wavy parallel lines) and Fig. 7 (cross-hatching and mezzotint, the "bigger" and
"smaller" merge rules), and one with Fig. 9, "Examples of color engraving".

## Examples

- [Victor Ostromoukhov, publications and abstracts](https://perso.liris.cnrs.fr/victor.ostromoukhov/publications/publications_abstracts.html): his publication list, the link bosny gives; *Digital Facial Engraving* and the related papers on artistic halftoning are there, with PDFs.

## Software, code and papers

- [Victor Ostromoukhov, Digital Facial Engraving (SIGGRAPH 99)](https://perso.liris.cnrs.fr/victor.ostromoukhov/publications/pdf/SIGGRAPH99_FacialEngraving_1200dpi.pdf): the method on this page. Also in the [ACM Digital Library](https://dl.acm.org/doi/10.1145/311535.311604).
- [Victor Ostromoukhov, publications and abstracts](https://perso.liris.cnrs.fr/victor.ostromoukhov/publications/publications_abstracts.html): abstracts of this and related papers (Artistic Screening, Multi-Color and Artistic Dithering).
- plotlab's Fill help (`packages/steps/src/fill/help.md`): what the step does today.
