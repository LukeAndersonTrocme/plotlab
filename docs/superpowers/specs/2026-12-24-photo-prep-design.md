# Photo prep and snappier dragging

Date: 2026-12-24. Issue: #223 (this replaces its "slice 2"). Status: approved by Luke, 2026-12-24.

Prototype: branch `prototype/photo-prep`, `prototype/photo-prep/page.html` (private live copy: https://claude.ai/artifact/7mYy3uQ23hKJDrGyJvhEBg). **Its layout, controls and drag behaviour are the target**, except where this document says otherwise. Its code is throwaway; its formulas may be copied.

## Intent

Luke wants a raw photo to be easy to get ready before it turns into lines or dots: crop it, fix its light with a histogram and a curve, adjust its colours. He also wants plotlab in general to feel interactive and quick: "this is what really makes an app more usable and more intuitive".

What he had in hand didn't do that:

- The Adjust step has sliders only, no histogram or curve, and picking a preset deletes it along with every other step.
- There is no crop. Fill crops to the margins from nine fixed anchors.
- While a slider moves, the canvas waits for the whole chain. Measured on main (production build, headless Chrome): Adjust itself takes 4–10 ms per drag update, and the canvas then waits 35–170 ms for Centerline, even while showing only Adjust.

Audience, as before: students and experts, laptop first. Every screen must make sense to a non-programmer.

## Goals

1. One place to prepare a photo: click **Source**.
2. Prep outlives changes to the steps after it: presets, adding, removing or reordering steps, splitting into inks and undoing the split.
3. While you drag, the picture you're looking at follows your hand, on every step and not just in prep.
4. You see what prep does to the final marks while you do it.
5. The app, exports, batch and the command line give the same result from the same recipe.

## Non-goals

- Retouching (healing, brushes, masks, layers), lens or perspective correction, filters and looks.
- RAW camera files.
- Separate curves for red, green and blue.
- Prep for sources that aren't photos: an SVG enters as lines, and a multi-page TIFF as layers.
- Prep controls on the phone viewer, which only shows projects. It must still draw prepped projects correctly.
- New command-line flags for prep. The command line applies what the recipe says.
- A GPU path (ADR 0006 still holds: the CPU is the reference).

## Anti-goals (failure even if it works)

- Dragging that stutters, or a picture that turns blurry during a drag when there was time to draw it sharp.
- A second drawing path whose result can differ from the export.
- Changing the output of any recipe that exists today.
- Prep that silently carries over to a photo it wasn't made for.

## Approaches

**Where prep lives** (Luke picked A):

- **A. On the photo itself (chosen).** Click Source for crop, light and colour. Survives presets. Needs a new part of the recipe.
- **B. In the Adjust step.** Least work, but crop would sit in Page, and presets would still delete it.
- **C. A new Photo mode before Design.** Most room, but you'd switch modes to see what a curve does to the lines.

**How it keeps up with the hand** (Luke picked A):

- **A. Show the viewed picture first, marks right after (chosen).** All drawing stays in the background worker. Every step gets snappier, and there is one set of maths for screen, export, batch and command line.
- **B. Draw the photo in the page itself, as the prototype does.** Most instant for the photo, but only prep gains, a second drawing path has to match the export, and heavy settings can make the page stutter. It can still be added on top of A later.

**Order** (Luke agreed): four parts, each merged and deployed on his yes. They are listed under Parts.

## What the person sees

### Selecting Source

The sidebar shows the prep panel. The canvas shows two pictures side by side:

```
┌ Photo ─────────────┐ ┌ Marks ─────────────┐ ┌ Source ──────────────┐
│                    │ │ ┌ paper ─────────┐ │ │ Crop   [Crop] [↻ 90°]│
│   the photo, as    │ │ │  the end       │ │ │ Light  [Auto] [Reset]│
│   prepared         │ │ │  result, on    │ │ │  histogram + curve   │
│                    │ │ │  its paper     │ │ │  Brightness ──●──    │
│                    │ │ └────────────────┘ │ │  Contrast, Shadows,  │
└────────────────────┘ └────────────────────┘ │  Highlights          │
  Colour | What the pen sees                  │ ▸ Lightness by colour│
                                              │ ▸ Detail             │
                                              │ ▸ Colour             │
                                              │ [Split into CMYK]    │
                                              └──────────────────────┘
```

- **Photo** fills its pane without the paper around it. **Marks** is the usual canvas showing the end result, with plotlab's real steps.
- **A "Photo + marks / Photo only" switch** sits in the floating tool row. It starts on Photo + marks, and the browser remembers it.
- **Colour / What the pen sees** switches the photo between its colours and the grey that one-pen steps read.
- **Slow steps redraw by themselves when you let go** (Luke's choice). Stipple, Cell dither, Turing and Stroke order wait for Run everywhere else. In the Marks pane, when you pause, the old marks dim and a quick preview-size version replaces them, labelled "Quick preview". If that takes longer than about 2 seconds, the marks stay dimmed with a Run button on the pane, and the pane doesn't try again by itself until that step's settings change.
  - The full-quality result still waits for Run, as today. A quick preview never changes the time estimate, the export or the step's "Not run yet" note.
  - Starting a new drag drops an unfinished quick preview at once. It never holds up the photo.
- **When the canvas is narrower than about 700 px** the two panes stack.
- **Zoom** acts on the Marks pane. The Photo pane always fits (my call; zooming the photo can follow later).
- **Hold for original** (a button, and the `\` key) shows the photo without its light, detail and colour changes, but still cropped.
- **Compare steps aside for Source.** Picking a preset turns Compare on, so without this the panel would open beside strips with nothing to drag on. Selecting Source shows Photo + marks; selecting anything else brings the comparison back as it was. Shift-click on Source still puts it in the comparison.
- Selecting any other step gives the canvas used today. Split into CMYK stays on Source, under the panel.

### Light

- **The histogram** has dark on the left and light on the right. The grey shape is the tones entering the curve, after the four sliders. The orange line is the result.
- **The curve** is drawn over it. Grabbing the line anywhere adds a point there and moves it relative to where you grabbed, so it never jumps. Dragging near a point moves that point. Double-clicking a point removes it. The two ends set the darkest and lightest tone. At most 9 points.
- **Points also work from the keyboard:** Tab reaches each point, arrow keys move it, Delete removes it. The prototype doesn't have this.
- **Under the histogram:** a grey ramp showing what each tone becomes, and "3% solid black · 0% bare paper".
- **Dragging up or down on the photo** lightens or darkens the tone under the pointer: it moves the curve point for that tone. Hovering the photo marks its tone on the histogram.
- **Auto** writes a curve you can see and edit: ends at the 0.5% and 99% tones, and the middle tone moved halfway to mid-grey.
- **Brightness, Contrast, Shadows, Highlights** (−100…100) use the prototype's formulas. They bend tones and never clip by themselves, unlike the Adjust step's Brightness, which stays as it is.

### Crop

- **Crop** opens crop mode: the whole photo, the part outside the box dimmed, eight handles, thirds lines, and the box itself draggable. The box can't leave the photo, straightened or not.
- **Shapes:** Free, Original, Paper (landscape and portrait), Square. "Paper" is the current paper inside its margins, not always A4 as in the prototype.
- **Straighten** goes from −20° to 20° in 0.1° steps. The box shrinks only as much as it must, and grows back when you return.
- **↻ 90°** turns the photo a quarter turn clockwise, taking the box with it.
- **Done**, Enter, Escape or a double-click leaves crop mode. **Whole photo** clears the crop and the straightening.
- The Marks pane follows the crop live. The histogram counts only what's inside the crop, and may wait for Done to update.
- Crop comes first, then Page's Fit/Fill places the cropped photo on the paper. With Fill, the Photo pane, the histogram and Auto count only what Fill keeps, because that's what gets inked. Crop mode shows the whole photo either way. The Paper shapes match the margins, so Fill then trims nothing.

### Folded sections

- **Lightness by colour** (the prototype's "Black-and-white mix"): Reds, Yellows, Greens, Aquas, Blues, Pinks, −100…100. It makes each colour lighter or darker, and greys never change. **It differs from the prototype:** it changes the photo itself, so CMYK and colour dithers follow it too, instead of being a separate grey that only one-pen steps see. There is then one picture everywhere, and nothing to switch or explain. It runs last, as in the prototype.
- **Detail:** Sharpen (0–300%), Local contrast (0–100%), Smooth (0–2 mm on the paper). These use Adjust's filters, with Sharpen's radius fixed at 0.5 mm. When a size is too fine for the working detail, the panel says so, as Adjust does.
- **Colour:** Warmth, Saturation, −100…100. When no switched-on step uses colour, the section says "Almost no effect with one pen: it only sees light and dark." The sliders still work.
- A section with changed settings shows the usual "changed" dot when folded.

### Everything prep touches

| Situation | What happens |
|---|---|
| Pick a preset, or Build your own | Prep stays |
| Back / Forward | Every prep change is one Back step (one drag = one step). Going Back past the moment a different photo was opened restores the older steps and settings but keeps this photo's own prep, so one photo's crop never lands on another |
| Split into CMYK, then Undo the split | Prep stays as it is now, including changes made after the split |
| Checkpoint, reload, bundle, reopen the photo later | Prep is saved and comes back |
| Start over | Prep is cleared too; Back undoes it |
| Open a new photo | Prep starts clean; the rest of the recipe carries over, as today |
| Reopen a photo you've worked on | Its own saved prep |
| Open a recipe `.json` | Its prep is applied, crop included, because a recipe replays exactly. The notice says that it brought photo prep, and names the crop if there is one |
| Apply to several images | Light, detail and colour go to every photo. Crop, straighten and turn don't. The panel says so, and the zip's `recipe.json` has them removed, so it replays what was made |
| SVG or TIFF separations | The panel says photo prep is for photos. Prep in the recipe is ignored |
| Photo with no colour (one channel, or every pixel grey) | Lightness by colour is hidden. Colour stays, since Warmth can tint it for colour inks |
| Compare, Show source underneath, the Source thumbnail | Show the prepped photo |
| Suggest (a palette from the picture) | Reads the prepped photo, so its paints match what gets dithered |
| Bundle README | One line saying what prep was done |

## Building it

### The recipe

A new `prep` block in the recipe envelope, next to `layout`:

```ts
interface Prep {
  /** Quarter turns clockwise. */
  turn: 0 | 1 | 2 | 3;
  /** Degrees clockwise, -20..20. */
  straighten: number;
  /** Centre and size, as fractions of the turned photo's width and height; null = the whole photo. */
  crop: { cx: number; cy: number; w: number; h: number } | null;
  /** Tone in → tone out, 0 (dark)..1 (light); 2 to 9 points, x rising by at least 0.03. */
  curve: Array<[number, number]>;
  brightness: number; contrast: number; shadows: number; highlights: number;
  colours: { reds: number; yellows: number; greens: number; aquas: number; blues: number; pinks: number };
  sharpen: number; localContrast: number; smoothMm: number;
  warmth: number; saturation: number;
}
```

- **Schema version 5,** with a silent upgrade that adds neutral prep. `loadRecipe` always writes the block, clamps numbers into range, and replaces an invalid curve or crop with the neutral one plus a warning.
- **Neutral prep changes nothing, to the last bit.** Every golden output stays the same apart from the recipe copy inside it.
- **ADR 0018** records it: prep belongs to the photo's placing (ADR 0005), before step 1, not to the chain.
- **Which photo shape the crop box keeps** (Free, Paper…) is screen state, not recipe.

### The engine

- Prep runs in the engine, inside the pipeline's placing: turn, straighten and crop (source pixels) → resample to the working size → smooth → warmth and saturation → the four sliders → the curve → local contrast → sharpen → lightness by colour. `Placed` is the finished picture, so every step, the export, batch and the command line get it with no further work.
- **Two cached stages:** the cropped, resampled picture, and the toned one. Moving a slider must not resample the photo again.
- The working size is still never finer than the source, now counted from the cropped part. A tight crop of a small photo therefore works at fewer pixels, and Page's "Working at…" line shows it.
- **Lightness by colour** sets each pixel's luminance to the prototype's target grey while keeping its hue. Where a colour can't be that light, it mixes towards white until it is, so the grey that one-pen steps read is exact.
- The engine also returns what the panel draws: both histograms (128 bins) and the solid-black and bare-paper shares.
- **The command line starts honouring a photo's EXIF rotation,** as the app already does. Without it, a crop made in the app would land on a sideways picture for many phone photos. This is the one deliberate change to existing output: command-line runs on rotated phone photos only. It goes in the changelog.
- Adjust's filters move to the engine, shared by both. Adjust's output must not change.

### Dragging

This is Part 1, and it applies to every step's sliders.

Built with a second worker that draws only the viewed stage; [ADR 0018](../../adr/0018-a-second-worker-draws-the-picture-while-dragging.md) says why, and which worker does what.

- **The viewed stage shows as soon as it's ready**, without waiting for the steps after it.
- It's drawn **at full working size when its own work takes under about 25 ms**, otherwise at the 400 px preview size. The steps after it stay at preview size during a drag.
- **A newer drag position beats unfinished work after the viewed stage.** The marks still update at least about 3 times a second during a long drag, and once more as soon as the pointer rests.
- **On release** the full run happens, as now. It redoes the viewed step (up to about 25 ms), because the drag's result is in the other worker.
- **Two traps found in the code**, which the second worker avoids: a worker can't receive a message while a step is computing, and the PNG encoding used for every picture can't finish before the next step starts.
- **Quick previews of slow steps** run in their own background worker, because a step can't be interrupted while it computes: a new drag stops that worker instead. It starts from the picture entering the first slow step, at preview size, not from the photo, so stopping and restarting it is cheap. Measured on the Mona Lisa at preview size: Stipple 0.2–0.3 s, Cell dither 0.4–0.8 s for squares, hexagons, triangles, Voronoi and a tiling, 1.1–1.8 s for a pattern and moiré, 3.4 s for random dots, Turing 1.3 s.
- The second worker doesn't hold a second full copy of a large photo: it gets the picture as placed on the paper, up to 2 million pixels. **Part 2 has to extend this:** the view worker never redraws Source, because no step changes it, but prep will.

**Targets,** measured by a browser check in a production build, on the sample picture with the default recipe, on Luke's kind of laptop:

| While dragging | Today | Target |
|---|---|---|
| Viewed picture updates, median gap | 26–77 ms | 40 ms or less |
| Slowest 5% of gaps | up to about 280 ms | 100 ms or less |
| Picture stays sharp (full working size) in the default setup | no, 400 px | yes, for tone sliders |
| Marks update | with every picture | at least 3 per second |
| Sharp full result after release, default recipe | 150–270 ms after a short drag | no slower |

The targets are for looking at Source or at one step. The end result and Compare need the whole chain, so they can only be as fast as its slowest step: they must get no slower than today, and Compare shows each strip as its stage is ready.

Timing checks are noisy on shared machines, so CI checks the order of events (viewed picture before later steps, newest position wins, sharp after release). The timings are run by hand and written in the pull request.

### The side-by-side canvas

- Compare shows strips of one shared picture, so it can't do this. This is a new canvas layout used only for Source.
- To mark and drag tones on the photo, the page needs the tone entering the curve at a point. The worker sends it with the photo, at reduced size.
- Crop mode draws the whole prepped photo once and turns it on screen, so dragging the box or the angle doesn't wait for the worker.

## Parts

Each part is its own branch and plan, merged and deployed on Luke's yes, with the manual, help text, glossary and changelog updated.

1. **Snappier dragging** on every step. No new controls.
2. **Light.** The `prep` block (complete, so there's one schema change), the panel on Source, the histogram and curve, Auto, the four sliders, dragging on the photo, Hold for original, the side-by-side canvas with quick previews of slow steps, batch leaving out any crop, and every row of the "Everything prep touches" table that applies.
3. **Crop.** Crop mode, shapes, straighten, turn, and the command line's EXIF rotation.
4. **Lightness by colour, Detail, Colour.**

Until parts 3 and 4 land, their settings load, save and apply correctly if a recipe has them. Only their controls are missing.

## Testing

- **Unit:** prep maths (neutral is bit-identical; the curve never doubles back; the crop box stays inside at any angle; lightness by colour hits its target grey and leaves greys alone), loading and clamping, the v4 → v5 upgrade.
- **Golden:** existing cases unchanged; new cases for a curve, a straightened crop, and lightness by colour.
- **Same result everywhere:** app export, batch (without crop) and command line, byte for byte on PNG sources, extending the batch parity check. JPEGs already differ slightly, because the browser and the command line decode them differently.
- **Browser checks** against a production build: prep survives a preset; Back undoes one drag at once; a new photo starts clean; dragging on the photo changes the curve; crop handles; the drag order of events; a Stipple recipe's marks catch up after a pause with no Run, and a new drag cancels them.
- By hand, by Luke, after each deploy: does it feel right on the laptop he plots from?

## Constraints

- `AGENTS.md` rules hold: mm on the paper, no DOM in the engine, glossary terms, a slider and a number field for every number, no hard-coded product name.
- New glossary terms: **Prep** (what's done to the photo before step 1), **Tone curve**, **Histogram**.
- Every control works with the keyboard and in dark mode. Motion respects `prefers-reduced-motion`.
- Public text says "bosny", never his first name.
- A preset gallery change is in progress in another branch (`feat/gallery-preview`). Presets keeping prep must be checked against whichever lands second.
- Merges to main need Luke's yes each time.

## Left to the builder

- Module boundaries, message shapes, how the first picture is encoded, and the exact time thresholds, as long as the targets hold.
- How the straightened crop is resampled, as long as an unstraightened, uncropped photo gives exactly today's pixels.
- Spacing, sizes, icons, and how the pane switch looks in the floating row.
- The wording of notes and tooltips.

## Calls made by Claude, for Luke to check

- **A new photo starts clean; batch leaves the crop out; Start over clears prep.** The first two were proposed in conversation and not objected to.
- **Opening a recipe file brings its crop too,** since a recipe replays exactly.
- **"Black-and-white mix" becomes "Lightness by colour"** and affects CMYK too, so there's only ever one picture.
- **"Paper" crop shape** follows the current paper and margins.
- **Zoom acts on the marks,** and the photo always fits its pane.
- **The Adjust step stays** as an optional extra, unchanged.
- **Compare steps aside** while Source is selected, and comes back after.
- **Back never moves one photo's prep onto another.**
- **The command line starts following phone photos' rotation,** so crops match the app.
- **With Fill, prep looks only at the part that will be inked.**
