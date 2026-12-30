# Swatch sheet: measuring what your pens do on paper

Date: 2026-12-30. Issue: #221. Status: approved by Luke 2026-12-30, built. Follows `2026-12-29-pen-library-design.md`.

Items marked **(call)** are Claude's decisions that Luke has not discussed.

## Intent

"Suggest from my pens" predicts a hatch's colour from the pen's nominal width. Real ink spreads, skips and shows paper texture. A swatch sheet measures it: plot one page, scan it, click four corners, and plotlab knows what each pen gives on that paper.

RonenTanchum proposed the patches, the held-back check and the interpolation test on #221. Their numbers were checked and are in the pen library design.

## Goals

1. One plotted page measures up to 11 pens on one paper.
2. The person sees, for each pen, how well plotlab predicted a patch it was not told about.
3. Measured pens make Suggest and Cell dither use measured hatch colours, labelled as measured.
4. Rescanning a pen never changes an old drawing.

## Non-goals

- Phone photos. Uneven light would need its own correction. The sheet is designed for a flatbed scanner (Luke, 2026-12-30), and photos can come later.
- Dots, stipple, cross-hatching and chisel tips.
- Absolute colour accuracy. Scanners differ, so results compare pens scanned together, on one scanner.

## The sheet

```
+                                                        +
  Paper: Bristol 250 g          2026-12-30
  Sharpie black  [solid] [0.6] [0.8] [1.2] [ 3 ]   bare
  Stabilo red    [solid] [0.6] [0.8] [1.2] [ 3 ]   bare
  ...
+                                                        +
```

- Each patch is 16 × 16 mm, and only the middle 12 × 12 mm is measured. That keeps clear of the line ends, where the pen turns and ink pools. 12 mm holds exactly 20, 15, 10 and 4 lines at 0.6, 0.8, 1.2 and 3 mm, so the average doesn't depend on where the crop starts.
- Solid is drawn with lines half a pen width apart. **(call)**
- Every row has its own bare paper, next to its patches, so slow changes in the scanner's light across the page cancel out. **(call)**
- Rows are 20 mm apart: 11 pens on A4, with room for the title and marks. More pens give more sheets. **(call)**
- The four corner marks are crosses, drawn with the first pen on the sheet. **(call)**
- Pens draw one after another, as in any plot, and the file comes out in the same formats as any other drawing.

## What the person does

1. In the pen library, tick pens and click **Make a swatch sheet**. Type the paper's name. Plot the file.
2. Scan it as PNG or TIFF at 300 dpi or more, in colour, with the scanner's automatic corrections off. JPEG is allowed, with a note that it blurs fine lines. **(call)**
3. Click **Read a scan**, open the file, and click the four corner marks. Boxes appear over the patches. If they don't sit on the patches, drag a corner.
4. Read the results:

```
Sharpie black on Bristol 250 g
Solid ■   Drawn width 0.46 mm (the pen says 0.40)
Check at 1.2 mm:   scanned ■   predicted ■   close
[Save]  [Skip]
```

5. Save each pen, or all of them. Nothing is stored before that.

plotlab remembers the layout of the last sheets it made, so the scan only needs matching to one of them by date and paper. **(call)**

## Measuring

- Undo the image's sRGB curve first, then average the 12 × 12 mm crop, per channel.
- Four clicks fix position, rotation, scale and skew. If the clicked corners don't make the sheet's shape to within 1%, say so and ask for them again. **(call)**
- **Fit the line width at 0.8 mm.** Coverage is `(paper − hatch) / (paper − solid)`, combined over the three channels with the most weight where paper and ink differ most. Drawn width is coverage × 0.8.
- **Skip filled patches.** At 97% coverage or more the lines touch, which only says the width is at least the spacing. Wide pens are then fitted at 3 mm. **(call: 97%)**
- **1.2 mm is never used in a fit.** It is the check.
- If paper and ink differ too little to measure (a pale yellow, say), keep the colours and say the width couldn't be fitted.

## Predicting other spacings

Two methods, both compared with the 1.2 mm scan on screen:

- **Width:** `coverage = drawn width / spacing`.
- **Between swatches:** interpolate the 0.6, 0.8 and 3 mm swatches by lines per mm (`1 / spacing`), leaving out filled ones.

Width is used unless it misses the 1.2 mm patch by more than 0.03 in linear light and interpolation misses by less. **(call)** Choosing this way means 1.2 mm is no longer a blind check of the method that was picked, so the screen shows both errors, not just the winner's. It also says whether the choice would change which pen Suggest picks for the picture that is open.

## Data

- The library already stores swatches by paper, mark and spacing. A scan writes `measured` ones and replaces those for the same pen and paper. Typed colours stay.
- Page pens get an optional `measured` value: paper name and colour, solid colour, drawn width, and the swatches used. It is copied when a pen is added or updated from the library, like its colour and width. Cell dither and Suggest use it when present, so an old recipe keeps the values it was made with, and opens the same in a browser without the library.
- "Differs from your library" also appears when the measured values differ.
- Cell dither's **Paper colour** is offered from the scan, not changed by itself. **(call)**
- Recipe schema version 6, with a silent upgrader. The pen file gains nothing: it already holds swatches.

## Checks

- A synthetic scan of a sheet (known widths, rotated 2°, a brightness slope across the page) gives back each width to within 0.02 mm.
- An ideal 0.4 mm black line: interpolating 0.6 and 3 mm by lines per mm gives 0.667 at 1.2 mm.
- A 0.7 mm pen's filled 0.6 mm patch is left out, and its 1.2 mm prediction is 0.417, not 0.479.
- Rescanning a pen leaves a saved recipe's output identical.
- One real sheet, plotted and scanned by Luke, before any of this is called measured in public.

## Decided

- One paper per sheet, its name typed (Luke, 2026-12-30).
- Suggest treats measured and predicted pens equally and labels them (Luke, 2026-12-30).

## Settled while building

- Everything sits inside both A4 and Letter, and the size is a choice.
- The pen that writes the labels and marks is the darkest one up to 1 mm wide, and it goes first on the sheet.
- A measured solid swatch also stores the scan's bare paper colour (`paperColor`), which the fit needs. Older versions ignore it when they import the file.
- When Cell dither's paper colour differs from the scan's, the share of bare paper takes the page's colour, so pens measured on different papers compare fairly.
- Changing a page pen's colour, width or tip drops its measurement. *Update from library* brings it back.
- With scans on several papers, the latest is used. Choosing a paper can come later.
- A sheet can only be read in the browser that made it (the last 20 are kept).
- Every sheet has a short code, printed on it and shown in the list, because sheets otherwise look alike.
- A scan marked upside down is refused by comparing both ways up. A pen with no ink can't be saved, and one far from its typed colour is left out of *Save all*.
- Hatch lines may reach 1.5 mm past a patch, so the measured middle keeps its share of ink when the boxes are a little off.
- Importing an edited pen keeps scans on papers the file lacks.
