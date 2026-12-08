---
title: Painted cells and dabs
family: mosaic-and-tiling
summary: A portrait broken into a grid, with a small hand-made mark of colour standing in for each pixel.
presets: [vector-mosaic, pixel-bands]
related: [pixel-grid, photomosaic, material-mosaics, mechanical-mirrors]
artists: [rachelle-kearns, chuck-close, yosoyletali]
draft: true
---

# Painted cells and dabs

Take a photograph, lay a grid over it, and fill every square with one small mark: a ring, a
blob, a loop of paint. Up close you see a field of separate dabs. Step back and they merge into a
face. It is like a pixelated image, except that every pixel is made by hand and no two match.
bosny's examples are Chuck Close's grid portraits, a peony printed as soft round dabs, and a
painting of rounded pebble-like dots.

## How it works

Wikipedia's article on Chuck Close says he put a grid on the photograph and on the canvas and
copied it "cell by cell". Each square was filled "with roughly executed regions of color
(usually consisting of painted rings on a contrasting background)", which give each cell an
average hue that makes sense from a distance. It says his later work used non-rectangular
grids, CMYK colour grids, and larger cells so that the cell-by-cell nature shows even in small
reproductions.

So it is the same idea as [Bitmap / pixel grid](../tone-as-marks/pixel-grid.md): reduce a region to one value,
repeat on a grid. The difference is that the "value" is a painted mark with its own texture,
not a flat square. The mark's colour and brightness carry the tone, and the mark's shape is
where the hand shows.

We could only see one still of each of the other two examples, and we haven't found sources on
how they were made. The peony print looks like soft round dabs, as if from a blurred pixel
image. The third painting seems to use rounded pebble-shaped dots in warm browns and pinks.
Both are our readings of the screenshots.

## Chuck Close and the "Chuck Close filter"

bosny's page 92 has a Chuck Close self-portrait print made of grid cells, each a small coloured
loop, and a link to a Wired article, which bosny marks "(Very litigious)". What the article
reports, in 2012:

- Digital artist Scott Blake, of Omaha, Nebraska, made a website he called the "Chuck Close
  Filter", which turns uploaded photos into mosaics in the style of Close's paintings.
- He began the idea in 2001. To build it he scanned portraits by Close, cut them into tiles in
  Photoshop (about 1,500 per portrait, he says), and worked with a programmer on a script to
  rearrange the tiles.
- Close and Blake exchanged a tense e-mail, which Blake published on Hyperallergic. Blake had
  taken the filter down two years earlier, "fearful of legal action".
- As we read it, Wired reports no lawsuit, only the e-mail exchange and Blake's fear of legal
  action.
- A professor of communication studies, Kembrew McLeod, told Wired that he thought Blake's
  use would fall under fair use because it is transformative. That is one expert's opinion.
- The article says Close is emphatic that he does not use computers to make his work.

We haven't read the Hyperallergic piece or the e-mails, so we don't say more than Wired does.

## In plotlab

No single step does this. The nearest are:

- **Pixelate** turns each layer into big square cells with the average darkness of each cell.
  That is the "grid with one value per cell" part, without the hand-made mark.
- **Grid cells** draws one square per cell as pen lines, either an outline in every inked cell
  or a square that grows with darkness. Today the squares are outlines, not filled.
- The **Vector mosaic** preset runs Levels (five steps) into Grid cells for squares sized by
  darkness. The **Pixel hatching** preset pixelates, reduces to five tones and hatches each
  tone in its own direction.

What plotlab can't do yet is replace each cell with an irregular ring or dab. It also doesn't
colour cells, so it makes tone, not a colour mosaic like Close's. Its help pages leave the
analog history of both steps "to be written with bosny".

## bosny's notes

bosny: "(Very litigious)" (on the Wired article about the Chuck Close filter).

## Examples

- [rachelle_kearns on Instagram, pink peony print](https://www.instagram.com/p/C8pQx9apSAR/): a print of a peony painted as soft round dabs of colour on a staged table; a shop announcement (posted 25 June 2024).
- [Wired, "How the Artist Who Built the 'Chuck Close Filter' Got Slammed by Chuck Close"](https://www.wired.com/2012/07/artist-who-builds-chuck-close-filter-gets-slammed-by-chuck-close/): the 2012 article about Scott Blake's filter and Close's objection.
- [yosoyletali on Instagram, profile](https://www.instagram.com/yosoyletali/?hl=en): the profile bosny links; the screenshot under it is a video of a painting made of rounded dots in warm browns and pinks (posted 12 December 2025).

## Software, code and papers

- [Wikipedia: Chuck Close](https://en.wikipedia.org/wiki/Chuck_Close): his grid method, cell-by-cell copying, the painted rings in each cell, and the later grid variants.
- [Wired: the Chuck Close filter article](https://www.wired.com/2012/07/artist-who-builds-chuck-close-filter-gets-slammed-by-chuck-close/): the facts about Scott Blake's filter, quoted above.
- plotlab's Pixelate and Grid cells help (`packages/steps/src/pixelate/help.md`, `packages/steps/src/cells/help.md`) and the Vector mosaic and Pixel hatching presets (`packages/steps/src/presets.ts`): what the steps do today.
