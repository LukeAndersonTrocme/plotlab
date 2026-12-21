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
  - *Mixed by tone*: a different texture for each range of tones, set in **Texture by tone**
    (below).
  - *Lines* (hatching).
  - *Dots* on a grid (good for screen printing and letterpress).
  - *Single dot* (experimental): one filled dot in each shape, its area growing with darkness.
    On Grid cells this is a halftone.
  - *Solid* (experimental): each shape filled with ink, its outline and then lines close
    enough to overlap. The pen runs half its width inside the shape's edge, so the ink stops
    at the edge instead of spreading past it; a shape thinner than the pen gets one tap. The
    pen width comes from the layer's ink (Inks panel), so set it to your real pen.
- **Texture by tone** (with *Mixed by tone*): a strip from **Light** (bare paper, left) to
  **Dark** (full ink, right), cut into ranges, each with its own texture: for example Paper in
  the lightest tones, Stipple, then Lines, then Solid in the darkest. Each shape takes the
  texture of the range its own tone falls in (a band's tone is the middle of its range of
  tones; a Grid cell has its own tone). So the textures follow tone, not band numbers: change
  the number of bands in **Levels** and each range of tones keeps its texture. Settings that go
  by band number still do: *Cycle directions* and the spacing and angle rows in **Per-band
  settings** follow the bands, not the ranges. Click a range to pick
  its texture; **Split range** cuts it in two and **Merge with next** joins it to the darker
  one. Drag the edge between two ranges to move it: it snaps to the nearest band edge; hold
  **Alt (⌥)** while dragging to place it freely. With an edge focused, the arrow keys move it in
  small steps without snapping. A range is at least 2% wide, and the strip holds up to 12
  ranges. Each texture's own settings (e.g. **Stipple settings ↓**) show below while a range
  uses it. With Mixed by tone, *Cross-hatch* and *Leave the lightest band as paper* are hidden
  and do nothing: a Paper range leaves the lightest tones blank.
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
  **Texture** (experimental) also lets bands mix: for example the darkest band *Solid*, the
  lightest inked band *Dots* and the rest *Lines*. *Mixed by tone* is the main way to mix
  textures, since it keeps them when the number of bands changes; with Mixed by tone a band's
  Texture here is not used (its spacing and angle still are). *Paper* leaves a band blank (its
  outline still draws if you ask for outlines). A band with its own texture is drawn even when
  *Leave the lightest band as paper* is on. In cross-hatch, only Lines and Dots bands stack
  into darker bands, each in its own texture; the other textures stay in their own band. A
  band's spacing and angle apply to Lines, Dots and Solid (its zigzag); Dither and Stipple use
  their own settings.
- **Cross-hatch (cumulative):** darker bands also get the lighter bands' lines, so the
  hatching builds up in layers.
- **Leave the lightest band as paper / Draw band outlines.** Grid cells have no bands of their
  own, so Fill splits them into five even steps of darkness for these settings.
- **Line up with each shape:** off, one grid runs across the whole page. On, each shape's
  lines or dots are centred in it, which looks tidier in squares; a dither grid starts at
  each shape's corner, and each shape gets its own stipple scatter.
- **Dither and Stipple** (experimental): the Dither and Stipple steps' patterns, made from each
  shape's darkness instead of the picture, so a shape of one darkness gets an even texture.
  With *Line up with each shape* off they are worked out once over the whole page and cut to
  each shape, so the pattern runs on across shape edges. **Dither method** and **Dither cell**
  (the width of one dot) set the dither; *Ordered* gives the same tidy pattern in every shape of
  one darkness. **Stipple spacing** (between dots in the darkest shapes) and **Even out** set the
  stipple. When shapes are narrower than about one and a half cells, Fill warns: they only get a
  dot or two, so use a smaller cell or spacing, or bigger shapes.
