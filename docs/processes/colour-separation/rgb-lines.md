---
title: RGB line printing
family: colour-separation
summary: A colour picture printed in red, green and blue on black, so the colours add up like light on a screen.
related: [cmyk-line-density, three-colour-photography, pixel-grid, moire]
artists: [maculanigra, obvious-store]
draft: true
---

# RGB line printing

Most colour printing works on white paper with cyan, magenta, yellow and black inks. RGB
line printing turns that round. The paper is black, and the picture is printed in red,
green and blue, in thin lines or fine dots, side by side. Up close you see bright stripes on
black. From a distance they blend into colours, and where all three are strong they read as
white, the way the red, green and blue dots of a phone screen do.

## How it works

**Light that adds up.** A screen makes colour by giving off light. Look at it through a
magnifier and every pixel is three tiny lights, red, green and blue. From a normal distance
they merge: red and green make yellow, all three make white, none make black. This is called
**additive** colour (Wikipedia, Additive color). Ink on white paper does the opposite. Each
ink *takes away* part of the light the paper would reflect, so more ink means darker. That is
**subtractive** colour, and it is why print uses cyan, magenta and yellow, with black ink for
the darks (Wikipedia, CMYK color model).

**The separation.** To print a photo in RGB, you split it into three layers: how much red
light each spot has, how much green, how much blue. That is a **separation**, the same first
step as CMYK, but kept in light instead of ink. On black paper, a spot that should be bright
red gets a lot of red ink and none of the others. A spot that should be black gets nothing:
the paper does it.

**Making the ink act like light.** Printing light colours on black needs special pigments.
The printer in bosny's first example names the trick. Swiss screen printer Lorenz Boegli prints
with iridescent pigments based on the mineral mica. The Swiss National Library explains that
the colour comes from light bending in these transparent pigments, which look almost
colourless on white paper; in the ink they reflect only red, green or blue light, and the
viewer's eye makes all the other colours. The Library says he started using iridescent
pigments in the late 1990s and developed this "additive four-colour RGB printing process" in
2013 with the pigment maker Merck, and that his print "Iris" is printed in red, green, blue
and white. maculanigra's caption says a white can be added to bring out the light, "the
inverted equivalent of black" in a CMYK print. Creative Review adds that the process is
patented with Merck and that Boegli calls himself "the black paper printer".

**Lines instead of dots.** Boegli's prints use fine dots. The other two pictures in bosny's
PDF use lines. In the Mona Lisa test, the picture seems to be cut into blocks, and each block
holds a run of thin vertical red, green and blue stripes; where the picture is dark the
stripes drop out and the black shows. It looks a lot like a screen seen under a magnifier.
That is our reading of the image: the PDF doesn't say how it was made. The obvious.store
print is horizontal red, green and blue lines on black; its caption calls it a "crazy
crypted process" and doesn't explain further.

As with any separation into line or dot layers, the three grids have to sit at angles or
offsets that keep them from clashing, or they make [moiré](../light-shadow-reflection/moire.md).
Side-by-side stripes in one direction, as in the Mona Lisa test, avoid overlapping grids
altogether. We haven't found a source on what angles RGB screen printers use.

## In plotlab

plotlab has no RGB split. **Separate CMYK** works out the opposite: it starts cyan as
1 − red, magenta as 1 − green and yellow as 1 − blue, so each colour layer is a negative of
one coloured light. Those layers are meant for ink on white paper. **Pixelate** can cut the
picture into blocks like the Mona Lisa test, and the *Ink density* step has an *Invert*
setting for light ink on dark paper, but it makes a single layer, not three. So an RGB
print on black paper can't be set up in plotlab today.

## bosny's notes

bosny: "Pixelated line rgb"

His PDF also shows, with no link, the colour Mona Lisa, then the same picture as vertical
red, green and blue lines on black, pixelated in blocks (probably made from it). A third
screenshot, also with no link, is from obvious.store: an abstract pattern of red, green and
blue horizontal lines on black. Its caption reads "New Teesh from Hervé B. Porn Original
crazy crypted process! 20 only! #rgb #rvb #screenprint #rougevertbleu" (9 October 2017).

## Examples

- [maculanigra, RVB test print](https://www.instagram.com/p/CBDwG33CDZg/): a hand holding a screen print on black paper of a colourful building scene, with a red-green-blue colour-wheel mark. The caption (in French) calls it an "additive" red, green and blue screen print where the colour comes from the iridescence of the pigments, and credits the process to Swiss screen printer Lorenz Boegli with the pigment maker Merck. Posted 5 June 2020.

## Software, code and papers

- [Wikipedia: Additive color](https://en.wikipedia.org/wiki/Additive_color): red, green and blue lights that add up to white; screen pixels as three coloured lights.
- [Wikipedia: CMYK color model](https://en.wikipedia.org/wiki/CMYK_color_model): subtractive colour, why print uses cyan, magenta, yellow and black.
- [Swiss National Library, Printing a rainbow](https://www.nb.admin.ch/en/rainbow): Lorenz Boegli's additive RGB screen printing with mica pigments, developed with Merck in 2013; printed in red, green, blue and white.
- [Creative Review, Elevate your designs through the beauty of screen printing (2022)](https://www.creativereview.co.uk/antalis-lorenz-boegli-screen-printing/): Boegli on printing iridescent pigments on black paper; the process patented with Merck.
- [Lorenz Boegli](https://www.lorenzboegli.ch/en/): the screen printer's website.
- plotlab's help for Separate CMYK, Pixelate and Ink density (`packages/steps/src/cmyk/help.md`, `packages/steps/src/pixelate/help.md`, `packages/steps/src/tone/help.md`): what the steps do today.
