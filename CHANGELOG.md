# Changelog

## Unreleased

- **Adjust: a new step that prepares the picture before it turns into ink (#223).** Brightness and Contrast up front; Gamma, Local contrast, Sharpen and Smooth under More settings. Put it before Dither, Stipple, Threshold or Separate CMYK. Colours are kept, and it changes nothing until you move a setting.
- **Centerline: smooth lines (#189).** With Simplify above 0, the pixel staircase of the traced skeleton is smoothed (each point moves at most half a working pixel), so lines run at their own angle instead of only at 0°, 45° and 90°, with fewer pen segments. Recipes saved before open with a note; Simplify 0 still gives the exact pixel trace. The *Turing pattern* preset now simplifies less (0.05 mm), so its curves stay round.
- **Fill: Mixed by tone.** Pick a texture for each range of tones; when Levels changes the number of bands, each range of tones keeps its texture (Cycle directions and the Per-band spacing and angle rows still follow band numbers). The Mixed bands preset uses it.
- **Apply to several images (#222).** In the main menu, pick several images (or a folder) and get one .zip with the current recipe applied to each, the same files as exporting each image by hand. A recipe with a slow step is flagged, and Cancel saves nothing. The panel works from the keyboard: the focus moves into it when it opens, follows its buttons, and goes back when it closes (#231). The default recipe saved inside an export is now the same from the app and from the command line.
- **Dragging a slider is smoother (#223).** The picture you're looking at now follows the slider at full detail instead of waiting for the lines, and Compare's quick strips update first. Slow steps still show a coarser picture until you let go.
- **Fixed: the picture stayed blurry after moving a slider.** Letting go now always draws it again at full detail; before, it stayed on the low-res preview until the next edit.
- **Pen library (#221).** Keep the pens you own, with their colour, width, tip and notes, and add them to any project from Page → Pens. A pen on the page is a copy: it says when it differs from your library and can be updated, and nothing changes by itself. Export and Import move the library between devices.
- **Cell dither with your pens (#221).** Draw with: Pens on the page gives each cell one of the pens you tick, or bare paper, and each pen keeps its colour and width through Bands, Fill, the plot and the files. Cells that will be hatched are matched by the colour the hatch gives, and a note says so when Fill's spacing differs. *Suggest from my pens* picks the pens from your library that suit the picture. Recipes with a typed palette draw as before, and *Turn into pens* converts them.
- **Swatch sheet (#221).** From the pen library, plot one page of test patches, scan it, click its four corners, and see each pen's real colour and line width on that paper, with a check patch that shows how well the prediction holds. Saved pens then use the scan in Cell dither and *Suggest from my pens*, marked *measured* instead of *predicted*. A new scan never changes a drawing by itself. Recipes are now version 6; older ones open as before.
- **Several drawings on one page.** *+ Add a drawing*, over the recipe strip, keeps what you have and starts another drawing of the same picture on top: from Ink density, from a copy, or from a checkpoint's steps. Each has its own steps and pens and can be changed at any time; click its tab to work on it. Hide leaves one out of the page and of exports. Presets change only the drawing you're working on. Two passes in a row with the same pen no longer count as a pen change in the time. Recipes are now version 7; older ones open as before.
- **Outlines: a new step and preset.** Draws lines along the edges of things, where the picture turns quickly from light to dark. Made to go over another drawing, such as outlines over dots.
- **Masks.** *Mask*, over the recipe strip, says where a drawing goes: a fade towards one side, the dark or light parts of the picture, or the opposite of another drawing, so two drawings can share a page without overlapping. In a fade, each line ends at its own place and dots get fewer. Slow steps don't run again when you change it.
- **Fixed: CMYK print showed two Black pens.** A split now uses the Black pen you already have (at its own width) for the black pass, instead of adding a second one.
- **Fixed: notes about steps that haven't run.** Plot no longer asks you to add Stroke order when it's there and only needs its Run, and steps such as Cell dither say *Not run yet* instead of mentioning traced order.

## 0.1.0 (2026-11-27)

First version for testers. Runs in the browser at
https://lukeandersontrocme.github.io/plotlab/. The user manual is at `/manual/` on the same
site, as a web page and a PDF.

- **Editor** with three modes: Design (recipe strip, step cards, Pin, Compare stages with
  side by side, top to bottom, Lens and Boxes), Page (paper, margin, placement, pens, output
  target) and Plot (time breakdown, Play replay, passes, downloads).
- **13 steps** from Threshold to Stroke order, and **11 presets**. Experimental:
  Reaction–diffusion and Stipple.
- **Four inks (CMYK)**: split, Linked or Independent lanes, Stacked or Four panels,
  See-through or Opaque preview, plotting order.
- **Output targets**: Plotter (SVG), Digital image (PNG, TIFF), Digital vector (SVG, PDF),
  Print prep (one TIFF per ink, halftone, film negative, mirror, registration marks).
- **Checkpoints**: saved by hand or automatically before a preset or restore; Branch from
  here; Back and Forward undo everything.
- **Bundles**: export a project as one .zip and open it on another device; a phone viewer
  for looking at projects.
- **Command line**: `plotlab run`, `steps list`, `steps describe`.

Known limits are in part 7 of the manual.
