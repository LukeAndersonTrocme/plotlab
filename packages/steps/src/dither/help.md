# Dither

**What it does:** turns the tones of the image into a field of on/off dots. Each dot is
either full ink or bare paper; dark areas get many dots and light areas few, so from a
distance the dots read as greys. The result is one layer: one ink.

For now dithering is a **digital and print** method: it shows in the preview and exports
to PNG, print plates and screens. It becomes plottable once the Stipple step lands
(issue #45), which turns the dots into pen marks.

**Analog history:** <!-- bosny: newspaper halftone screens and how dithering imitates them
without a screen; early computer graphics and 1-bit displays; Bryce Bayer's ordered
matrix (Kodak, 1973); Robert Floyd and Louis Steinberg's error diffusion (1976); Bill
Atkinson's variant on the original Macintosh (1984)… --> *To be written with bosny.*

**What the sliders do physically:**
- **Method:**
  - *Floyd–Steinberg* rounds each dot to ink or paper and passes the leftover error on to
    its neighbours. Fine, organic grain that keeps detail.
  - *Atkinson* passes on only part of the error, so highlights and shadows stay clean and
    contrast goes up. The look of early Mac pictures.
  - *Jarvis–Judice–Ninke* and *Stucki* spread the error over twelve neighbours, three rows
    deep, instead of Floyd–Steinberg's four. Smoother, softer grain and less wormy, with a
    little less bite. Stucki is a touch crisper.
  - *Burkes* is close to Stucki but looks only two rows deep, so it is a bit faster and
    crisper.
  - *Sierra*, *Two-row Sierra* and *Sierra Lite* are a family running from wide and soft
    (Sierra, three rows) to narrow and quick. Sierra Lite hands the error to just three
    neighbours and looks close to Floyd–Steinberg.
  - *Ostromoukhov* changes how the error is shared out according to the tone, which
    breaks up some of the repeating patterns Floyd–Steinberg leaves at particular greys.
    Smooth, even grain.
  - *Riemersma (Hilbert curve)* passes the error along a winding curve that fills the
    picture in small loops, remembering the last few dots. The grain is less directional,
    with no long rows or diagonals. As in Riemersma's published method, very light tones
    (below about 8%) come out as bare paper and very dark ones (above about 92%) as solid
    ink, much as Atkinson can blow out.
  - *Ordered (Bayer)* compares each dot to a fixed repeating tile of levels. A regular
    cross-hatch texture, the same everywhere, with no grain.
  - *Ordered (clustered dot)* is ordered too, but the tile grows dots outwards from centres,
    like a newspaper halftone screen set at 45°. Round dots that swell with the tone. Best at
    8 × 8 and 16 × 16.
  - *Random* gives each dot its own random threshold. Grainy like film, with clumps and
    gaps.
  - *Blue noise* is random too, but spreads the dots as evenly as it can: no clumps, no
    grid. Smooth light tones, and fine mazes in the mid-greys.
- **Pattern size (Bayer and clustered dot):** the tile is 2×2, 4×4, 8×8 or 16×16 dots.
  Bigger tiles can show more grey levels (5, 17, 65 or 257) but the pattern is coarser.
- **Serpentine scan (row-by-row error diffusion):** works along alternate rows in opposite
  directions, which breaks up the diagonal "worms" a one-way scan leaves. Not offered for
  Riemersma, which follows its own curve, or for the ordered and random methods.
- **Dot size:** the width of one dot on the paper, in mm. It stays the same whatever the
  preview resolution. Dots can't be smaller than one working pixel.
- **Invert:** put ink on the light areas instead (light ink on dark paper).
- **Seed (Random and Blue noise only):** picks one random pattern. The same seed always
  gives the same dots; the reroll button next to it tries another.
