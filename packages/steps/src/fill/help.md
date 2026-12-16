# Fill

**What it does:** fills shapes with a texture. The shapes come from **Bands** (tone bands) or
**Grid cells** (mosaic squares; set Squares to *Outline every inked cell* for a halftone).
Darker shapes get denser lines, bigger dots or bigger squares, so the picture comes back as
hatching, a halftone or a mosaic. By default all shapes share one grid across the page, so
lines in neighbouring shapes line up.

**Analog history:** *To be written with bosny* (engraving and cross-hatching, halftone
screens, Ben Day dots, the old R prototype's banded hatches…).

**What the settings do physically:**
- **Fill with:**
  - *Lines* (hatching).
  - *Dots* on a grid (good for screen printing and letterpress).
  - *Single dot* (experimental): one filled dot in each shape, its area growing with darkness.
    On Grid cells this is a halftone.
  - *Solid* (experimental): each shape filled with ink, its outline and then lines close
    enough to overlap. The pen runs half its width inside the shape's edge, so the ink stops
    at the edge instead of spreading past it; a shape thinner than the pen gets one tap. The
    pen width comes from the layer's ink (Inks panel), so set it to your real pen.
- **Pattern:** *Smooth with darkness* changes spacing (and optionally angle) gradually.
  *Cycle directions* switches each band between horizontal, vertical and the diagonals.
- **Darkest / lightest spacing:** how tight the lines are in the darkest and lightest bands.
  Tighter = darker, and a longer plot.
- **Angle / Turn with darkness:** the direction of the lines, and how much it turns from
  light to dark bands. In *Cycle directions* the turn adds to each band's direction.
- **Turn mostly in the dark:** 0 turns the lines evenly from band to band. Higher keeps
  the light bands close to the Angle and saves most of the turn for the darkest bands.
- **Dot size:** the largest dot; lighter bands get smaller dots.
- **Largest dot** (Single dot): the darkest shape's dot, as a share of the room in the shape.
  100% touches the edge of a square; lower leaves paper between dots.
- **Per-band settings:** give one band its own texture, spacing or angle (band 1 is the
  lightest). It sits right under the angle settings, so one band can point its own way.
  **Texture** (experimental) lets bands mix: for example the darkest band *Solid*, the lightest
  inked band *Dots* and the rest *Lines*. *Paper* leaves a band blank (its outline still draws
  if you ask for outlines). A band with its own texture is drawn even when *Leave the lightest
  band as paper* is on. In cross-hatch, only Lines and Dots bands stack into darker bands, each
  in its own texture; Solid and Single dot bands stay in their own band. A band's spacing and
  angle apply to whichever texture it uses, including Solid's zigzag.
- **Cross-hatch (cumulative):** darker bands also get the lighter bands' lines, so the
  hatching builds up in layers.
- **Leave the lightest band as paper / Draw band outlines.** Grid cells have no bands of their
  own, so Fill splits them into five even steps of darkness for these settings.
- **Line up with each shape:** off, one grid runs across the whole page. On, each shape's
  lines or dots are centred in it, which looks tidier in squares.
