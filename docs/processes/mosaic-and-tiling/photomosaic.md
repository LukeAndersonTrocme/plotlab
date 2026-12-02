---
title: Photomosaic
family: mosaic-and-tiling
summary: A picture rebuilt from hundreds or thousands of small photographs, each chosen to match one patch of it.
related: [material-mosaics, dithering, cell-portraits, pixel-grid]
artists: []
draft: true
---

# Photomosaic

A photomosaic is a picture made of many smaller pictures. From a distance you see one image,
say a bird on a branch. Come close and every "pixel" turns out to be a tiny photograph of
something else. It works because each small photo has a dominant colour, and the colours
together draw the big picture.

## How it works

Wikipedia describes a photomosaic as a picture "divided into tiled sections, usually equal
sized, each of which is replaced with another photograph that matches the target photo". It
names two ways of doing the matching.

In the simple kind, each tile-sized patch of the target is averaged down to one colour, and
every photo in your library is averaged to one colour too. Each patch gets the library photo
whose colour is closest. In effect the target is shrunk to a small pixel grid (see
[Bitmap / pixel grid](../tone-as-marks/pixel-grid.md)) and each pixel is swapped for a photo of the same
average colour. In the more advanced kind the patch is not averaged. Its pixels are compared
one by one with each library photo, and the closest overall match wins. That takes much more
computing, but keeps more of the target's detail.

Two things limit the result. The library: with few photos, or photos of one colour, many tiles
repeat and some colours can't be matched. And the tile size: smaller tiles give a sharper
big picture but make the small photos harder to see.

I have not found a source describing how AndreaMosaic itself matches or places tiles, so I
can't say which kind it uses, or what it does about dithering. Its home page says only that
you can "create your own photographic mosaics made with your own pictures".

## History

All of this is from Wikipedia's account, which I haven't checked against the original sources.
In 1973 Leon Harmon published *The Recognition of Faces*, illustrated with a very pixelated
portrait of Lincoln. Salvador Dalí painted versions in 1974 to 1976 in which the grey blocks
of Harmon's portrait were replaced by small pictures, and printed a lithograph, *Lincoln in
Dalivision*, in 1977. Wikipedia says Joseph Francis (1993, *Live from Bell Labs* poster) is
"believed to be the inventor" of the modern computer-made colour version, and that his
interest was partly sparked by Chuck Close (see [Painted cells and dabs](cell-portraits.md)).

Robert Silvers wrote an algorithm for making them in 1995, trademarked the word "Photomosaic"
(registered 2003) and was granted a US patent in 2000. Wikipedia says the European patents
expired on 31 December 2017. That is one reason many programs say "photographic mosaic"
instead.

## Nick's notes

Nick: "Software: AndreaMosaic"

Nick: "This software is relatively black-box, would love better control and the ability to control dithering"

This is an early feature request for plotlab. Reading it, the wish seems to be to steer how
tiles are chosen and how colour error is spread, as in [Dithering](../tone-as-marks/dithering.md). That reading
is mine, not Nick's.

The page also shows a blue jay on a branch with red berries, rebuilt from small coloured
tiles. The picture has no link.

## Examples

- [AndreaMosaic download page](https://www.andreaplanet.com/andreamosaic/download/): where to get the free photomosaic program Nick used.

## Software, code and papers

- [AndreaMosaic](https://www.andreaplanet.com/andreamosaic/download/): free photomosaic software by A. Denzler (andreaplanet.com); its home page says it makes mosaics from your own pictures.
- [Wikipedia: Photographic mosaic](https://en.wikipedia.org/wiki/Photographic_mosaic): the two matching methods, the 1973 to 1995 history, and Silvers' trademark and patent.
