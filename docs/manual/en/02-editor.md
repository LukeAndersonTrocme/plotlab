# The editor at a glance

![The editor in Design mode, on the sample image.](img/design.png)

The editor has four areas: a **top bar**, the **canvas** in the middle, a **sidebar** on the
right, and the **recipe strip** along the bottom.

To give the picture more room, each bar can slide out of the way. A small knob sits on the
bar's inner edge, where it meets the canvas: the top bar's at the top middle of the
canvas, the sidebar's halfway down the canvas's right edge, and the strip's at the right end of
the canvas's bottom edge. Click a knob to hide its bar; the knob stays at the edge of the window, and a
click brings the bar back. **F** hides every bar at once, and shows them all again. plotlab
remembers which bars you hid in each mode (Design, Page and Plot), so they stay hidden
after a reload, a new image or **Start over**. Hiding the bars with **F** also closes the
checkpoints.

## The top bar

From left to right:

- **The title** of your work. Picking a preset names it after the preset, and *· edited*
  appears once you change anything. Click the title to rename it. **Save checkpoint**
  uses it as the checkpoint's name.
- **The image name.** The sample is called *Sample picture*.
- **Back** (←) and **Forward** (→): undo and redo. See §5.4.
- **Presets**: ready-made looks. See §5.1.
- **The three modes**, **Design**, **Page** and **Plot** (§2.5).
- **The setup chip**: paper size, inks, machine, the time estimate and the number of
  strokes, for example *A4 landscape · Generic A3 pen plotter (placeholder numbers) ·
  ~17 min · 2,345 strokes*. Click it to go to Page mode. While the picture is being worked
  out, a small spinning ring shows at its end. For a digital target there is no time, only
  the strokes.
- **ⓘ**, next to the chip, for a plotter: the details of the time estimate. It lists the
  time, the strokes, the pen changes, the metres drawn and the metres of pen-up travel, and
  how the time sits against your time budget, if you set one. When the time is for traced
  order (no Stroke order step yet), the ⓘ is coloured and says so. Escape or a click
  elsewhere closes it.
- **Live**. When it's ticked, the picture updates while you drag a slider: the step you're
  looking at first, then the lines and the strip. A slow step shows a coarser picture until
  you let go. Untick it for slow recipes; an **Update** button then appears when there are
  changes to apply.
- **＋ Save** saves a checkpoint and **Checkpoints** shows or hides your saved versions
  (§5.5). The panel slides in from the right, over the sidebar, whether or not the
  sidebar is hidden; **S** or its own × closes it, and **F** closes it as well.
- **plotlab ▾**, the name at the left. It opens the main menu: open an image, recent
  images, save a recipe, download or open a project bundle (§5.11), **Apply to several
  images…** (§5.9), **Export…**,
  **Presets…**, **Start over** (back to the default recipe, keeping your image, §5.4),
  the sample picture, the manual and the Processes wiki. **Keyboard shortcuts** (also
  the **?** key) lists every shortcut.

In a narrower window the top bar makes room. The buttons drop their labels (their tooltips
keep them), the setup chip drops the stroke count and the machine and then the
orientation, and a long title or image name is cut short with *…*. In a window under about
960 pixels wide the chip shows only the time estimate (click it for the rest in Page mode)
and **Presets** is only in the main menu. The time estimate and the ⓘ always stay.

## The canvas

The canvas shows the picture as it will come out on paper. Its figures (time, strokes,
metres) are in the setup chip and its ⓘ, not over the canvas.

Messages (a checkpoint saved, a warning about a step, a plot over its time budget) show as
slim lines just above the canvas, one line each. Click a message to read its full text;
click its **×**, where it has one, to close it.

A row of tools floats at the bottom left of the canvas. When you look at one step or the
source, it starts with what you're viewing and **Show final**, a button back to the whole
picture. Then:

- **Compare**: look at two or more steps at once (§5.2). It is only there in Design mode.
  While comparing, the row holds the comparison's controls; **Done comparing** leaves.
- Three switches, drawn as icons. Point at one to see its name:
  - **Preview as exported** (a page with a folded corner): show the page exactly as the
    downloaded file will look.
  - **Show pen-up travel** (a dashed curve): draw the moves the pen makes while lifted.
    Only for a plotter, and not while previewing as exported.
  - **Show source underneath** (two stacked squares): put your image under the lines, to
    check how they sit.
- The zoom (below).

A second line appears when there is more to show. When you look at one pen in Plot mode
it says **Showing only** that pen, with **All pens** to show every pen again. After a CMYK
split it holds **Stacked** / **Four panels**. Whenever the drawing has more than one layer
(one per pen or ink), it has a chip per layer to show or hide it.

**Zoom in** to check fine detail, for example whether hatching lines cross. Lines are drawn
at the pen's real width, so what you see close up is what the pen will draw.

- Scroll, or pinch on a trackpad, over the picture. It zooms around the pointer.
- Drag to move around while zoomed in. Where a drag already does something (moving the
  lens, drawing a box), hold Space while you drag, or drag with the middle mouse button.
- The end of the tool row has **−**, a slider and **+**. The percentage shows how close
  you are; click it to see the whole page again (100%).
- When comparing stages, all the strips zoom together. Over the lens, scrolling still
  resizes the lens; hold ⌘ (Ctrl on Windows and Linux) or pinch to zoom there instead.

The zoom is only how you look at the work: it isn't saved with the recipe.

## The sidebar

What the sidebar shows depends on the mode:

- **Design**: a card for each step, with its settings. On each card, **?** opens the step's
  help, **Pin** keeps the card in view while you look at another step, **↑** and **↓**
  move the step, and **✕** removes it. To open something else, use **Open image, SVG or recipe…** in the **plotlab ▾** menu.
  Each number has a slider and a box to type in. A typed number is kept as typed, and
  pulled back into range when you leave the box. Sizes that matter most when small (Dither
  dot size, Stipple spacing and dot size, Turing feature size) have sliders that give the
  small values more room. Turing's feature size gives most of its slider to 2–4 mm.
  When a step can't give you quite what you asked for (too many dots, features too fine
  for the page), its card says so in an amber note, with what to change.
  Slow steps (Reaction–diffusion, Stipple, Stroke order) wait for their **Run** button.
  While one runs, its **Run** button fills from the left to show how far it has got, and
  so does its box in the recipe strip. Click the busy button to stop it; the canvas stays
  as it was. Any other run that takes more than a second shows a bar over the canvas with
  a **Cancel**. The same goes for **Download** and **Send to plotter** in Plot mode: the
  button shows the progress, and clicking it cancels.
- **Page**: paper, pens and machine (§5.7).
- **Plot**: the time breakdown, the replay and the downloads (§5.8).

## The recipe strip

One box per step, left to right, each with a small picture of what that step makes. The
colour band on each box tells you what kind of thing the step makes: **Image**, **Layers**,
**Lines** or **Plot** (§3.2).

- Click a box to see its output on the canvas and its settings in the sidebar.
- A **+** between boxes adds a step there (§5.3).
- Drag a box to move it.
- **− / +** (Thumbnails, at the right end) makes the boxes smaller or bigger. You can also
  drag the strip's top edge to make it taller.

In Plot mode the strip lists the pen passes instead (§5.8).

## The three modes

| Mode | What it's for | Where to look |
|---|---|---|
| **Design** | Building the look: which steps, in what order, with what settings | Recipe strip, and the step's settings in the sidebar |
| **Page** | Paper size and orientation, margin, where the image sits, pens and inks, and the output target | Sidebar |
| **Plot** | The time estimate broken down, a replay of the plot, and the downloads | Sidebar, and the passes strip |

## Keyboard shortcuts

On Windows and Linux, use Ctrl where this says ⌘.

| Keys | What they do |
|---|---|
| **⌘O** | Open an image, SVG, recipe or bundle |
| **⌘Z** | Back (undo) |
| **⇧⌘Z** | Forward (redo) |
| **⌘S** | Save a checkpoint |
| **S** | Show or hide the checkpoints |
| **F** | Hide or show the top bar, the sidebar and the strip (not while typing) |
| **?** | Show the keyboard shortcuts list (not while typing) |
| **Alt+←** / **Alt+→** | Move the selected step left or right in the strip |
| **Space** + drag | Move around the zoomed-in canvas |
| **⌘** + scroll | Zoom over the lens, instead of resizing it |
