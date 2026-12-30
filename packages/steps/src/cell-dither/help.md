# Cell dither

**What it does:** dithers the image over cells of any shape instead of square pixels. The
picture is cut into squares, hexagons, triangles, irregular Voronoi tiles, a named
tiling, a line pattern, moiré rings or random dots; each cell
becomes either full ink or bare paper, and the rounding error is passed on to the cells
that touch it. Dark areas get many inked cells and light areas few. With one ink the
result is one layer. With the pens on your page, each cell becomes one of the pens you
tick, or bare paper, and the result is one layer per pen.

This step is **experimental**, and each cell family in it is too: its look and settings may
still change. The idea came from
bosny, who asked why every dither starts from a square pixel.

Cell size means the side of a square with the same area, so at one size every shape gives
about the same number of cells and you can compare shapes fairly.

**Analog history:** *To be written with bosny.* (Mosaic tesserae, hexagonal halftone
screens…)

**What the sliders do physically:**
- **Draw with:** *One ink*, or the *Pens on the page*. Each cell gets the pen that, together
  with its neighbours, comes closest to the picture's colours.
- **Pens (pens only):** which of the page's pens the cells may use. *From library* adds more.
  To change a pen's colour or width, go to Page.
- **Bare paper (pens only):** lets cells stay empty. Nothing is drawn there.
- **Paper colour (pens only):** the colour of your paper. It counts as a paint when Bare paper
  is ticked, and it shows between the lines of a hatch. After a scan, a button offers the
  scanned paper's colour.
- **Cells will be (pens only):** *Solid* matches the picture to each pen's own colour.
  *Hatched* matches it to the colour a hatch gives, which is lighter because paper shows
  between the lines. A 0.4 mm black pen with a line every 0.8 mm covers half the paper, so
  it looks mid grey. Each ticked pen shows this colour. *Predicted* means it is worked out from the
  pen's width, for ink that covers and doesn't spread. *Measured* means it comes from a swatch
  sheet you scanned (Page → Pens → From library), and then solid cells use the scanned colour
  too. A chisel tip has no
  prediction, so it is matched by its own colour.
- **Lines every (hatched only):** the distance between those lines. It should be the spacing
  Fill draws. When it isn't, a note says so, with a button to use Fill's.
- **Pens to use (pens only):** at most how many pens the two suggest buttons pick, not
  counting paper. *Suggest from my pens* tries the pens in your library on the picture as it
  reaches this step, drawn as set above, adds the best ones to the page and ticks them. It
  prefers pens that make less visible grain, and leaves out a pen that doesn't help.
  *Suggest from picture* takes colours from the source picture instead, and adds them to the
  page as pens. You may not own pens in those colours.
- **Cell shape:** squares, hexagons, triangles, irregular (Voronoi) tiles of uneven
  size, like stones in a mosaic, or one of the experimental families: a named tiling, a
  pattern, moiré or random dots.
- **Tiling (tilings only):** which tiling cuts the picture, such as the pentagons of
  Cairo, the rhombs of the rhombille or the offset bricks of herringbone. Each gives the
  picture a different grain: the same tones, built from different cell shapes. Penrose
  rhombs, Penrose kites and darts, Ammann–Beenker and the hat never repeat themselves, so
  their grain has no regular rows or columns to catch the eye. The last four are jigsaw
  pieces, L-trominoes (L shapes of three squares), plus pentominoes (plus shapes of five
  squares) and a quadtree: squares split into quarters at random, so big and small
  squares mix. The jigsaw, L-trominoes and quadtree are laid out at random, so the seed
  changes them. The tiling
  family is **experimental**, so which tilings are offered, and how they look, may change.
  Cell size still sets about how many cells there are.
- **Pattern (patterns only):** which pattern of lines cuts the picture. bosny's own
  patterns come first and are marked "bosny:": nested diamonds, two diamonds, stained
  glass, hexagons and overlapping rings. Then come ours, drawn in his manner: Truchet
  tiles, overlapping circles, a spiral, waves, stacked shapes and ripples. Cells in one
  pattern can differ a lot in size, so a pattern shows its lines as well as the tones.
  Cell size still sets about how many cells there are. **Experimental.**
- **Moiré (moiré only):** two sets of rings, each round its own centre, cross and cut the
  picture into cells. The cells are smallest where the rings cross at right angles and
  swell where they cross at a shallow angle, so moving the centres moves the fine detail.
  There is no cell size here: the ring spacing sets it. **Experimental**, like every
  moiré setting:
  - **Centre A, Centre B (across and down):** where each set of rings is centred, as a
    share of the picture's width and height. 0% is the left or top edge, 100% the right or
    bottom.
  - **Third centre:** adds a third set of rings, with A's spacing, at **Centre C**. More
    crossings give smaller cells where all three meet.
  - **Cross with:** *Rings* crosses A's rings with B's. *Straight lines* crosses them with
    horizontal lines instead, and Centre B is not used. A third centre still adds its
    rings.
  - **Ring spacing:** the distance between neighbouring rings round A (and C), in mm.
    Smaller spacing gives smaller, more numerous cells. Very fine spacing on a big picture
    is refused (the same 250 000-cell limit).
  - **Spacing for B:** the distance between B's rings. With *Straight lines* it sets the
    spacing between the lines. 0 uses the ring spacing.
  - **Number of rings:** at most this many rings round each centre, counting out from it.
    Past the last ring the cells get big. 0 draws enough rings to cover the picture.
- **Random dots:** equal discs dropped one by one at random, each new centre outside every
  disc already placed, until no more fit; later discs lie on top of earlier ones. Each
  piece of a disc you can see is one cell, slivers included, so the cells range from
  round to thin crescents. bosny's pattern. Cell size still sets about how many cells
  there are. **Experimental.**
- **Cell size:** the side of a square of the same area as one cell, in mm. Very small cells
  on a big picture are refused (the limit is 250 000 cells). Not used for moiré.
- **Evenness (irregular only):** how far the tiles are smoothed towards equal sizes. 0 is
  wild; higher is more regular.
- **Seed:** for irregular tiles, the random tilings (jigsaw, L-trominoes and quadtree),
  random dots and the random patterns (the Truchet tiles, overlapping rings, the stacked
  shapes and ripples), a different seed gives a different arrangement. For
  "Most certain first", it breaks ties. The same seed always gives the same result.
- **How error is passed on (squares only):** Floyd–Steinberg gives fine organic grain;
  Atkinson passes on only part of the error for cleaner highlights and shadows;
  Jarvis–Judice–Ninke, Stucki, Burkes, Sierra, Two-row Sierra and Sierra Lite are the same
  idea as in Dither, from wide and soft to narrow and quick (see Dither's help for each);
  "By shape" works from the cells' shared edges, like the other shapes. Dither's
  Ostromoukhov and Riemersma are not offered here. Ostromoukhov changes its weights with
  the tone of each pixel, and a cell recipe is a fixed set of weights that cannot see the
  tone. Riemersma walks a Hilbert curve and keeps a short queue of errors. For the nearest
  thing on cells, choose Visit order, Hilbert curve (below).
- **Error passed on (every shape but squares):** how much of each cell's rounding error goes to its
  neighbours. 100% is the most faithful to the tones; less gives more contrast.
- **Scan direction (every shape but squares):** the way the dither sweeps across the
  picture. It changes the grain, not the tones. Squares always scan along rows, left to
  right, so they have no scan direction.
- **Visit order:** the order the cells are dithered in. "Rows" sweeps across the picture,
  as above. "Hilbert curve" visits the cells along a space-filling curve that wanders
  through the picture in small loops. This is only a visit order; it is not Riemersma's
  error queue. "Most certain first" dithers the clearest light and dark cells first and
  leaves the in-between ones to absorb the error, following Li and Mould, who process the
  pixels closest to black or white first. In this order a cell often comes up after all the
  cells around it; it then passes its error to the nearest cells not yet done. (Li and
  Mould instead carry it to the next pixel processed, wherever that is; ours keeps it
  local.) Both of these pass error on by shape, even for squares, so Scan direction,
  Serpentine scan and the square recipes do not apply to them. Measurements comparing the
  orders are still in progress, so treat them as experiments. The seed breaks ties in "Most
  certain first". "Fewest open neighbours first" (experimental, after Alexa and
  Kyprianidis 2015) always takes next the cell with the fewest neighbours still to do; it
  passes error on by shape and ignores Scan direction and Serpentine scan too.
- **Share error by cell area:** gives bigger neighbours a bigger share of each cell's
  error, so small cells stop collecting most of the dots in light areas. It helps when cells
  differ a little in size, as irregular tiles do; with very mixed sizes it can make the grain
  coarser. Squares, hexagons and triangles are all the same size except where the picture's
  edge cuts them, so it mainly matters for irregular tiles (Voronoi, custom cells) and the
  experimental families, whose cells can differ a lot (patterns, moiré, random dots).
- **Serpentine scan:** sweeps alternate rows in opposite directions, which breaks up the
  diagonal "worms" a one-way scan leaves. Only for the "Rows" visit order.
- **Invert:** put ink on the light areas instead (light ink on dark paper). It is not used
  with pens or a palette.
- **Palette (older recipes):** paints typed as a hex colour and a name, separated by commas,
  for example `#f4f1ea white, #1d1d1b black, #c8102e red`. It shows only in a recipe that has
  one. Every cell gets exactly one of these paints, white included, and each paint becomes a
  layer named after it, in the palette's order. *Turn into pens* puts these colours on the
  page as pens you can edit; a near-white one becomes the paper colour.
- **Error shares (experimental):** how each cell's error is split among its neighbours.
  "By shared edge" is the default because it was the most even choice across pictures. It
  weights by the length of edge two cells share (Alliez et al. 2003); cells touching only
  at a corner get nothing. "By shape" is the earlier default. On squares, any of the
  square recipes (Floyd–Steinberg, Atkinson and the others) keeps its classic weights
  under both. "Distance falloff" weights by distance between cell centres (Alexa and
  Kyprianidis 2015). "None" passes no error on at all: every cell is rounded on its own,
  which is a plain threshold and shows what the error passing buys you.
- **Error carried as (experimental):** whether the error handed on is the cell's ink mass
  (the default, so a big cell passes on more) or its tone (the same whatever the cell's
  size).
- **Error kept back (experimental):** the share of each cell's error held in the cell
  instead of passed on, the zeta of Alexa and Kyprianidis 2015. 0 passes it all on.
- **Linear tone (experimental):** measures the picture's brightness in linear light rather
  than as stored, which makes midtones lighter. Off by default. Hidden with pens or a palette, which
  already reads the picture's colours in linear light.
- **Colours to suggest (older recipes):** how many paints *Suggest from picture* writes into
  the Palette.

**From cells to lines:** with pens, put Bands and then Fill after this step. Cells go to
Bands whole, so Levels isn't needed; choosing pens switches off a Levels step in between.
Fill draws every cell alike: at its Darkest spacing, or with Cycle directions at its
Lightest spacing, since there is only one band to cycle through. Centerline and Stipple can't take whole cells.

**Limits:** some things cells cannot do, whatever the settings.
- Cells too big for the distance you view from can't show a grey: they no longer
  blur together, so you see separate black and white cells instead of a tone.
- A big cell surrounded only by much smaller ones prints as a block: it is all ink or all
  paper, a solid patch among fine grain.
- With "Rows", cells in the same row that don't touch can make bands across the picture.
  "Hilbert curve" or "Most certain first" avoid it.
- Small cells tend to take the dots in light areas and the gaps in dark ones. "Share error
  by cell area" softens this.
- A cell that touches nothing passes its error to the nearest cells instead, so the tone
  around it stays right. The cell itself doesn't hold a grey: it prints as plain paper in
  light areas and solid ink in dark ones, and the cells around it make up the tone.
