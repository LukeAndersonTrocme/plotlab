---
title: Moiré
family: light-shadow-reflection
summary: "Two similar line patterns laid over each other make big slow bands, and a designer can steer them into a picture."
related: [barrier-grid-animation, scratch-holography, line-width-halftone, cmyk-line-density, rotation-dependent-images, rgb-lines]
artists: [sipho-mabona, matthew-brand]
draft: true
---

# Moiré

Lay two sheets of fine stripes over each other and look through them. Big, slow, wavy
bands appear that are on neither sheet. Turn one sheet a little and the bands swing round.
That is moiré (said "mwah-RAY"). It can be an annoying fault, as in a printed photo, or
the whole point, when the stripes are designed so the bands make a picture.

## How it works

Wikipedia describes a moiré pattern as a large-scale interference pattern made when a
partly opaque ruled pattern with transparent gaps is laid over another similar pattern. The
two patterns must not be identical: one is shifted, turned, or has a slightly different
spacing. The name comes from *moire*, a rippled "watered" silk, made by pressing two wet
layers of cloth together.

Matt Brand's page for his Bottle Genii installation gives a plain version: moiré is a
pattern of slow beats made by laying two similar fast patterns on top of each other, as when
you look through two layers of fence or net curtain, or when two singers are slightly out
of tune. The same page describes "holographic moiré": a full 3D picture encoded into flat
patterned screens such as perforated sheet metal, cut paper or printed plastic, using
moiré interference instead of light-wave interference. His Bottle Genii holds 3D portraits
made this way in perforated steel. He also says it is "equivalently a computed dynamic
komorebi", meaning the pattern of light made by sun through leaves. He lists it as a
technique of his own, developed by Zintaglio Arts, and we have not found it described
elsewhere.

His Gnomon page separates moiré from his related "slotimation" method: moiré, he says, is
classically understood as beating between two regular patterns, while slotimation does not
need either layer to be regular. If you ask it for a beating pattern, it gives you a moiré.

**Screen angles and printing.** Wikipedia says that in printing, full-colour images use
overlaid halftone screens, often four (cyan, yellow, magenta and black), and that some
moiré is unavoidable. Part of the printer's craft is choosing **screen angles** and screen
frequencies that keep it small. See [CMYK line density](../colour-separation/cmyk-line-density.md)
for how that carries over to plots.

## In plotlab

plotlab does not make moiré on purpose. It meets it as a nuisance. The **screen angle** is
the rotation of a layer's halftone or hatch grid (GLOSSARY), and it is the control that
decides how layers clash. In the Fill step, *Angle* sets the direction of the hatch lines
and *Turn with darkness* changes it from light to dark bands. The CMYK print preset gives
each ink its own print screen angle (`packages/steps/src/presets.ts`). Our inference is that this
is so the layers sit side by side instead of making bands. If you
overlay two layers of lines at nearly the same angle in plotlab, you will see moiré. Used
deliberately, that is a way to get the effect in this page.

## bosny's notes

- bosny, p80 label: "Moiré holography" (under the zintaglio genii link).
- Question for bosny: why this one? (the dense black-and-white line field on p69, where the line direction changes by region. It has no caption or link, and we read it as moiré only by guess. Was it something else, such as line-width tone?)

## Examples

- [1milliondiamonds (repost), Sipho Mabona piece](https://www.instagram.com/p/CCZ71jXpDia/): a canvas with raised gold circles inside one another, tagged "Great siphomabona piece, minimalart", 8 Jul 2020. Whether it is moiré is our reading, not the caption's; we only say the rings may interfere visually as you move.
- [zintaglio, Bottle Genii (moiré holography)](https://www.zintaglio.com/genii.html): Matt Brand's tower of perforated-steel panels showing 3D portraits by moiré, with build notes. bosny labelled it "Moiré holography".

bosny's PDF also shows a yellow and blue 3D render of a device with a striped face image in
the middle; it has no link, and we guess it comes from the same zintaglio page.

## Software, code and papers

- [Wikipedia: Moiré pattern](https://en.wikipedia.org/wiki/Moir%C3%A9_pattern): definition, etymology, printing and screen angles.
- [zintaglio.com: Bottle Genii](https://www.zintaglio.com/genii.html): the definitions of moiré, holographic moiré and komorebi, by Matt Brand.
- [zintaglio.com: Gnomon](https://www.zintaglio.com/gnomon.html): moiré versus slotimation, in Matt Brand's words.
- [Sipho Mabona](https://www.siphomabona.com/): the artist's own site (for the Examples line; we did not confirm the piece there).
- plotlab Fill and CMYK help (`packages/steps/src/fill/help.md`, `packages/steps/src/cmyk/help.md`) and GLOSSARY.md: what screen angle does in plotlab.
