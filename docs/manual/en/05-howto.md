# How to…

Each section here is one task. They don't depend on each other.

## Start from a preset

1. Click **Presets** in the top bar. Each preset is previewed on your own picture. The slow
   ones (the two Turing presets and the stipples) show an **Example** on the sample instead,
   because their slowest steps are skipped when the gallery draws your picture.
2. Click one. It replaces your steps, and the comparison opens with every step side by
   side, so you can see the whole chain at once. There are at most six strips: with six
   steps or more, the source is left out first. Click **Done comparing** to leave.

To start from scratch instead, click **Build your own**, the first tile. It leaves just your
picture and **Ink density**; add the steps you want with **+**.

Your previous settings are saved as a checkpoint called *Before "…"*, so you can go back
(§5.5). **Back** also undoes a preset, and brings back the view you had. All presets are
listed in §6.2.

## Look at each step, and compare them

- Click a box in the recipe strip to see what that step makes.
- Click **Compare**, at the bottom left of the canvas, to see two steps at once. Choose how:
  - side by side or top to bottom, with a divider you drag. Near an even split (halves,
    thirds…) it snaps into place; hold Alt to place it freely. Double-click a divider to
    space them all evenly again;
  - **Lens**: a circle that shows the other step where you point;
  - **Boxes**: small boxes you place on the picture.
- **Every step** shows the whole chain at once. Shift-click a box in the strip to add it to
  the comparison.
- Click **Done comparing** to leave.
- To look closer, scroll over the picture to zoom in, and drag to move around (§2.2).

## Change the recipe

- **Add a step.** Click the **+** between two boxes. The menu offers only the steps that fit
  at that point. For example, between Threshold and Centerline it offers Levels and
  Pixelate.
- **Use one step instead of another.** The same **+** menu lists, under *Use instead of*, the
  steps that can take over from the one beside it. For example, next to Threshold it offers
  **Dither** and **Cell dither (mosaic)**. The new step starts with its default settings;
  **Back** brings the old one back.
- **Move a step.** Drag its box along the strip, or select it and press **Alt+←** or
  **Alt+→**, or use the **↑** and **↓** on its card in the sidebar. Some moves are refused,
  with a message saying why. For example, a step that works on lines can't go before the
  lines exist.
- **Switch a step off** to see the drawing without it: click the **●** on its box, or untick
  the switch on its card. Only steps that make the same kind of thing they receive can be
  switched off. For the others, pointing at the **●** says why not.
- **Remove a step:** point at its box in the strip and click the **×** in its corner, or
  use the **✕** on its card. **Back** puts it back. A step that the chain can't do without
  shows a greyed-out **×**; pointing at it says why.
- **Tune two steps together.** Click **Pin** on one step's card, then click another step.
  The pinned card stays in the sidebar.

## Undo, reset and start over

- **Back** (⌘Z) and **Forward** (⇧⌘Z) undo and redo every change, including presets,
  resets and restoring a checkpoint.
- **↺** on a step's card puts that step's settings back to their defaults.
- **Start over** in the **plotlab ▾** menu goes back to the default three-step recipe and
  keeps your image. **Back** undoes it.

## Save versions with checkpoints

1. With a drawing you like, press **⌘S** or click **＋ Save**. A message confirms it.
2. Press **S** or click **Checkpoints** to open the panel. Your checkpoint is there with a
   small picture.
3. Click its name to rename it. Click **✎** to add a note.
4. To go back to a checkpoint, click its picture. Where you were is saved first, so this
   can't lose work. **Back** undoes the restore.

Other things to know:

- **Branch from here**, on a step's card, saves the current version as a checkpoint so you
  can try a different direction from that step on.
- plotlab saves a checkpoint automatically before a preset or a restore replaces your
  settings, named like *Before "Topographic hatching"*. It keeps the newest 30 of these
  per project. The ones you name, or add a note to, are kept for good.
- Tick **Show all** to see the checkpoints of every image you have worked on, grouped by
  image.
- **×** deletes a checkpoint.

## Put several drawings on one page

A drawing is one recipe strip's worth of steps. When you like what you have but want something
over it, such as outlines over dots, add another drawing instead of changing this one:

1. Press **+ Add a drawing**, above the recipe strip.
2. Choose where it starts: **Start fresh** (just Ink density), **Copy this drawing**, or the
   steps of one of your checkpoints.
3. Build it with **+** or pick a preset. A preset changes only the drawing you're working on.

Each drawing has a tab above the strip. Click a tab to work on that drawing: the strip and the
sidebar show its steps, and the canvas shows the whole page. While you look at one step, the
other drawings show faintly around it. Click the tab you're on to rename it. **Hide** leaves a
drawing off the page and out of exports, and **×** removes it (Back undoes it).

- Paper, margins, output and the list of pens belong to the page, so every drawing shares them.
  Which pen a drawing uses is its own: open the drawing, then choose under **Page**.
- In **Plot**, each drawing is its own pass. Change the order there.
- A pen can't cover what's under it: where drawings cross, both show.

## Keep a drawing to part of the page

**Mask**, above the recipe strip, says where the drawing you're working on goes:

- **Everywhere:** no mask.
- **Fade:** the drawing stays on one side and thins out towards the other. Pick the side with an
  arrow or an angle; **Middle of the fade** moves it, and **Softness** sets how wide it is (0 is
  a clean cut).
- **By tone:** only the dark parts of the picture, or only the light ones.
- **Opposite:** everywhere another drawing's mask leaves out. It follows when you change that mask.

To change from dots to hatching across a picture: give the dots a **Fade**, press **+ Add a
drawing**, build the hatching, then set its mask to **Opposite**.

A pen can't draw at half strength, so a fade draws fewer marks: each line ends at its own place,
and a dot is drawn whole or not at all. The mask comes after the steps, so a slow step doesn't
run again when you change it, and a step's own picture in the strip shows it without the mask.
In a digital image that ends in cells or dots instead of lines, the mask cuts half-way instead of
fading.

## Split into four inks

![Four inks, Independent: one lane per ink, Four panels on the canvas, and the Stack card.](img/cmyk-lanes.png)

**Split the picture**

1. Click **Presets**, then **CMYK print**. Four coloured dots appear in the setup chip, and
   the time goes up because there are now four pen passes. If you already have a pen called
   Black, it draws the black pass, with its own width.
2. Or split your own recipe: click the **Source** box, then **Split into CMYK** in the
   sidebar.

After the split, every box shows four small pictures, one per ink. The strip's header reads
**Linked**: one set of settings drives all four inks.

**Look at the inks**

- In the tool row at the bottom left of the canvas, on its second line, switch **Stacked**
  to **Four panels** to see each ink on its own sheet. Untick an ink's checkbox to hide it.
- Click the **Stack** box. In the sidebar, use the arrows to change the order the inks are
  printed in. Switch **See-through** to **Opaque** to see each ink cover the ones before it.
  This changes the preview only, not the files.

**Give one ink its own settings**

- On a step card, **Applies to** chooses which inks the step works on, and **Settings for**
  chooses which ink you're changing. For example, set Fill's spacing for **Cyan** only.
- For more, click **Independent** in the strip header. The strip opens into four lanes, one
  per ink. A **+** inside a lane adds a step for that ink only.
- **All lanes / C / M / Y / K** shows one lane at a time. With a step in one lane selected,
  tick **Show other inks** to see the other inks faintly underneath.

**Put it back**

- Click **Linked** to join the lanes again. plotlab asks which lane to copy to all four, and
  saves a checkpoint first.
- Click **Undo the split** to go back to the single-ink recipe from before the split.

## Set up the paper and pens

![Page mode: paper, pens and machine.](img/page.png)

Click **Page** in the top bar, or click the setup chip.

**Paper**

- **Paper size**: A5, A4, A3, Letter or Shikishi (242 × 273 mm, the large Japanese board
  size). **Portrait** or **Landscape**. For any other paper, type its **width × height** in
  millimetres under the list and press Enter; the list then says *Custom*.
- **Margin**, in millimetres.
- **Placement**: **Fit (whole image)** shows all of it; **Fill (crop to margins)** fills the
  space and crops what's left over.
- The 3×3 grid, **Where the image sits**, chooses which edge or corner the image is pushed
  to.

**Pens**

- Each pen has a colour, a name, a width in millimetres and a mix (**Multiply** or
  **Normal**, §3.5). **+ Add pen** adds one, **✕** removes one.
- For a plotter, tick **Chisel tip** if the pen is a chisel-tip marker. A chisel draws wide
  lines in one direction and thin lines in the other, so set **Tip width** (the broad edge,
  in millimetres) and **Tip angle** (how the tip is turned in the holder, 0–180°). The
  pen's width becomes the thinnest line it draws, along the tip's edge. The canvas draws
  each stroke at the width the tip would give it, and the small star beside the angle shows
  the width for each direction. Changing the tip redraws the canvas but doesn't run the
  steps again. Thumbnails and exported files still show the pen's centre line.
- **Which ink each layer uses** gives each layer its pen.
- **From library** opens your **pen library**: the pens you own, kept for every project.

**Your pen library**

1. Click **From library**, then **New pen**. Give it a name, a colour and a width, and a note if
   you like ("needs light pressure"). Or click **Save to library** under a pen that is already on
   the page.
2. Click **Add to page** to use a pen in this drawing.

A pen on the page is a copy. If you edit or delete a pen in the library, your drawings stay as
they are. When a pen on the page has another colour, width, tip or measurement than the one in your library,
the page says **Differs from your library**, and **Update from library** brings the library's
values in.

The library is kept in this browser, on this device. To move it, click **Export** in the
library, which saves `pens.json`, then click **Import** in the other browser. Importing adds the
pens you don't have; for a pen you have in both places, the one edited last wins.

**Measure your pens with a swatch sheet**

A pen rarely draws exactly the width printed on it, and ink looks different on each paper. A
swatch sheet is one page of test patches that you plot and scan, so plotlab can work from what
your pens really do.

1. In the pen library, click **Make a swatch sheet**. Type the paper's name, choose the size,
   tick the pens and download the file. One page holds 11 pens; more pens give more pages.
2. Plot it at full size, on that paper, and let it dry.
3. Scan it in colour, at 300 dpi or more, as PNG or TIFF. Switch off the scanner's automatic
   corrections. A phone photo won't do: its light is uneven.
4. Back in the library, click **Read a scan**, choose the sheet by the code printed under its
   paper name, and open the scan. Click the
   middle of the four corner crosses in the order asked, starting beside the paper's name. The
   boxes should land inside the patches; if they don't, drag a corner.
5. For each pen you see its colour, the width it drew, and a check: the patch at 1.2 mm is
   not used to measure the width, so its predicted colour shows how well this works. Click
   **Save** for each pen, or **Save all**.
6. A pen already on the page keeps its old values. Click **Update from library** to bring the
   scan in.

*Close*, *a little off* and *off* compare the predicted patch with the scanned one. If a pen is
off by line width, plotlab predicts it from the patches on either side instead, when that comes
closer. Scanning the same pen on the same paper again replaces the earlier scan, and **Forget**
removes it. A pen whose ink is missing, or far from the colour in your library, is pointed out
and left out of **Save all**. If you change a page pen's colour, width or tip, its scan no longer applies and is
dropped from the page. Scans compare pens with each other; they don't give exact colours, since
every scanner sees colour its own way. Use the same scanner and the same file type for all of
them. Chisel pens can't be on a sheet.

The sheet has to be read in the browser that made it, which remembers the last 20.

**A picture in the pens you own**

1. Add **Cell dither (mosaic)** after the image, then **Bands** and **Fill**.
2. In Cell dither, set **Draw with** to **Pens on the page**.
3. Set **Pens to use** and click **Suggest from my pens**. It picks the pens from your library
   that come closest to the picture, adds them to the page and ticks them. Or tick pens
   yourself.
4. Click **Run cell dither (mosaic)**.

A hatched area is lighter than the pen that drew it, because paper shows between the lines, so
the pens are compared at the spacing Fill will draw. If you change Fill's spacing later, Cell
dither says that the two no longer agree and offers to use Fill's. Next to each pen, the hatch
colour says **measured** when it comes from a swatch sheet and **predicted** when it is worked
out from the pen's width. Check predicted colours on paper before a long plot. After a scan,
**Use the scanned colour** under Paper colour sets the paper too.

**Machine**

- Choose the output target: **Plotter**, **Digital image**, **Digital vector** or
  **Print prep** (§3.7). Each one changes what Plot mode offers.
- For a plotter, pick the machine. The *GCC Expert II 24* (a vinyl cutter holding a pen)
  is a first guess that hasn't been tried on the machine yet; it adds **Download HPGL
  (.plt)** in Plot mode. The *Bantam Tools NextDraw 1117* takes the SVG download through
  Bantam's Inkscape extension; its speeds are guesses until timed. If the paper is bigger
  than the plotter can reach, Page says so.
- For a plotter, you can enter a **Time budget** in minutes. The time estimate warns you
  when the plot goes over it.
- Print prep adds options for plates, halftone screens, film negatives, mirroring and
  registration marks. They are described in §6.4.

## Check the time and export

![Plot mode: the time breakdown, the replay, the downloads and the passes strip.](img/plot.png)

1. Click **Plot** in the top bar. Under **Time**, the estimate is split into drawing,
   travel, pen lifts and pen changes.
2. If it says *Traced order*, the lines are still in the order they were traced, and the
   time is too high. The note says what to do in Design: add **Stroke order**, or click it
   and press **Run stroke order**, for a shorter, more accurate time.
3. Under **Watch it plot**, press **Play** to watch the plot draw in order, or drag the
   slider.
4. In the **Passes** strip, click a pen to see only its lines.
5. Turn on **Show pen-up travel** to see the moves the pen makes while lifted.
6. Turn on **Preview as exported** to see the page exactly as the file will look.
7. Under **Output**, download what you need. The buttons depend on the target (§6.5).

**Send to plotter** saves the machine's own file (an SVG, or HPGL for an HPGL machine) to
send with your plotter's own software. It doesn't drive a plotter directly yet (§7).

## Apply a recipe to several images

You have a recipe you like and a folder of pictures. This makes all of them in one go and
gives you one .zip file.

1. Set the recipe up on one image first, the way you want it, including the paper, the pens
   and the output target.
2. Open the main menu (**plotlab ▾**) and choose **Apply to several images…**. A panel opens.
3. Click **Choose images…** and pick the pictures. In a browser that allows it, **Choose a
   folder…** takes every picture in a folder and in the folders inside it. Other kinds of
   file are left out, and the panel says how many. Choosing again replaces your first
   choice.
4. Under **Format**, pick the file type. The choices come from the output target
   (§6.5), and the first one is already selected.
5. If a step in your recipe is slow, such as **Stroke order**, a note says so. Many big
   images can take a long time.
6. Press **Start**. The panel shows which image it is on. The time left appears once the
   first picture is finished.

You can keep working in the editor while it runs. The batch keeps the recipe as it was when
you pressed **Start**, so changes you make afterwards don't touch these images.
**Cancel** stops it and saves nothing.

When it is done, the .zip downloads by itself. If it didn't arrive, press **Save again**
before you close the panel. In the .zip:

- one file per image, named after the picture (two pictures with the same name get *-2*,
  *-3* and so on). When one image needs several files, such as plates or one file per pen,
  they go in a folder named after it;
- **recipe.json**, the recipe that was used;
- **notes.txt**, only when there is something to say: a picture that was skipped, for
  example a damaged file, and why, or a warning about a picture that was made, for example
  text in an SVG that was left out.

The files are the same as the ones you would get by opening each picture, using this recipe
and downloading it yourself in Plot mode (§5.8).

## Follow a plot while it runs

With the Plotter target, plotlab can draw the plot on screen at the machine's own speed,
so you can see how far the real plot has got. It follows plotlab's time estimate, not the
machine itself.

1. In **Plot** mode, under **Watch it plot**, press **Follow the plot**. The whole plot
   turns light grey.
2. Start the plot on the machine and press **Start** at the same moment. The lines turn
   dark as the pen should reach them, and the bar shows the time left. A hollow ring is
   the pen moving while lifted.
3. If you pause the machine, press **Pause** too, then **Resume** with it.
4. If the screen drifts from the paper, press **It's here** and tap the line the pen is
   drawing now. The clock jumps to the start of that line.
5. With several pens, the clock stops at each pen change: swap the pen, then press
   **Pen swapped** when the machine carries on.

The machine has to draw the lines in plotlab's order. In Bantam's NextDraw software, turn
off path reordering (plotlab already sorts the lines in **Stroke order**). HPGL machines
always draw the file in order.

## Move a project, or look at it on your phone

![The phone viewer.](img/phone.png){width=40%}

**Export the project**

1. Open the **plotlab ▾** menu.
2. To leave the picture out, tick **Leave out the source image** (under the next item)
   first. Whoever opens the bundle then needs the same image.
3. Click **Download project bundle (.zip)**. You get one file with the image, the recipe, every
   checkpoint with its picture, and a README that describes the steps in plain words.

**Open it somewhere else**

1. Send the .zip to the other computer or your phone (AirDrop, email, a shared drive).
2. Open plotlab there. On a computer, open the **plotlab ▾** menu and click **Open project
   bundle…**. On a phone, click **Open a bundle…** on the first screen. Choose the .zip. A message says what was added.

Opening the same bundle twice doesn't duplicate anything. If you export again after saving
a new checkpoint, only the new checkpoint is added.

**On the phone**

The phone shows your projects for viewing only. Open a project to:

- drag the **Before and after** slider, or tap **Full screen**;
- swipe through the **Steps** to see what each one makes;
- tap a checkpoint to see that version.

To change a recipe, use a laptop or another wide screen.
