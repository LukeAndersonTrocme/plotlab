---
title: Animated halftone
family: tone-as-lines
summary: A halftone whose cells or lines change over time, so the picture shimmers while it holds still.
related: [line-width-halftone, spiral-engraving, dithering, stippling]
artists: [tayviss, hardmix, digitalartform]
draft: true
---

# Animated halftone

A still picture, usually a face, is turned into a **halftone**: a pattern of shapes that
are bigger or thicker where the picture is dark. Then the pattern moves. The shapes grow,
turn or flow from frame to frame, while the face they add up to stays where it is. In
bosny's examples the shapes are fractal crosses, bracket-like cells, or the veins of a leaf.

## How it works

A digital halftone is usually made by comparing the picture with a second, grey image
called the screen (or threshold pattern). Wherever the picture is darker than the screen
at that spot, you get ink; elsewhere, paper. Ostromoukhov describes this in *Digital Facial
Engraving*: once the screen is built, "the rendering may be done using conventional
dithering software". The shape of the screen decides what the marks look like: a screen of
soft round bumps gives dots, a screen of ridges gives lines, a screen made from a leaf
gives leaf veins.

To animate it, you change the screen from frame to frame and redo the comparison. The
picture stays the same, so the overall light and dark stay put, but the marks that make
them change shape.

hardm.ix explains this version in the caption of the video in bosny's PDF: the screen was
made "using photoshop stack mode to average a bunch of moving frames together", and the
account is named after a favourite Photoshop blend mode. That is presumably **Hard Mix**. Adobe's
help says Hard Mix adds the two layers' values and turns each pixel fully on or fully off
depending on whether the sum passes the top value. Put a picture over a screen in Hard Mix
and you get, in effect, the comparison above, so it works as a one-step halftone. digitalartform
(Joseph Francis) teaches the same trick in a post called "A Whole New Way of Making
Halftones", and notes it "can be used equally well in After Effects for motion graphics".

tayviss's cross picture works differently, as far as the caption says: it "generated a
fractal using a very simple rule", and the crosses seem to grow in size with the darkness.
The caption says it was inspired by Claude Mellan's 1649 engraving made from one spiral of varying
width (see [spiral engraving](spiral-engraving.md)).

None of these posts give full code or settings, so the details above are a reading of the
captions, not a tested recipe.

## bosny's notes

bosny: "Tayviss animated halftone"

Question for bosny: why this one?

That question is about digitalartform, the leaf-vein face on the same page as hardm.ix.
digitalartform's own site has a post, "Skeleton Leaf Portraits" (15 July 2020), described as
"Another creative halftone using my 2009 technique". The face in bosny's PDF looks like one
of those, but we haven't matched the exact picture. digitalartform also teaches halftones
with the Hard Mix blend mode, and hardm.ix is named after a blend mode, which may be why the
two sit together; whether they are the same person isn't stated anywhere we read.

## Examples

- [tayviss, Jesus Christ halftoned with fractal crosses](https://www.instagram.com/p/CXh7-pNsXAz/): a video of a navy-blue face of Christ made of fractal cross-shaped cells; the caption cites Mellan's single-spiral engraving. Posted 15 December 2021.
- [hardm.ix on Instagram](https://www.instagram.com/hardm.ix/): the account behind the black-and-white skull video in bosny's PDF, a halftone of bracket-shaped cells that change over time (that post is not linked in the PDF; it was posted 9 September 2023).
- [digitalartform (Joseph Francis)](https://digitalartform.com/): his site. Under the link bosny shows a woman's face drawn in the vein network of a skeleton leaf, white on black.

## Software, code and papers

- [Wikipedia: Halftone](https://en.wikipedia.org/wiki/Halftone): what a halftone is, and digital halftoning.
- [Victor Ostromoukhov, Digital Facial Engraving (SIGGRAPH 99)](https://perso.liris.cnrs.fr/victor.ostromoukhov/publications/pdf/SIGGRAPH99_FacialEngraving_1200dpi.pdf): a halftone as a comparison between the picture and a threshold pattern.
- [Adobe, Blending mode descriptions](https://helpx.adobe.com/photoshop/desktop/repair-retouch/adjust-light-tone/blending-mode-descriptions.html): what Photoshop's Hard Mix mode does to each pixel.
- [digitalartform, A Whole New Way of Making Halftones](https://digitalartform.com/2017/01/05/a-whole-new-way-of-making-halftones/): short post pointing to a class on halftones with the Hard Mix blend mode, in Photoshop and After Effects.
- [digitalartform, Skeleton Leaf Portraits](https://digitalartform.com/2020/07/15/skeleton-leaf-portraits/): leaf-vein halftone portraits.
