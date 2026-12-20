# Limits in v0.1, and what's planned

This is a first version. These are the limits we know about.

## Known limits

- **Browsers.** Most testing so far has been in Chrome on a laptop. Safari, Firefox and
  real phones have barely been tried.
- **The plotter is a stand-in.** The time estimate uses a generic A3 plotter with
  placeholder speeds, so treat the times as rough. It slows the pen for corners and for
  small curves (a 1 mm circle draws much slower than a straight line), using a guessed
  acceleration. **Send to plotter** saves a file; it
  doesn't talk to a machine. The *GCC Expert II 24* profile and its HPGL files, and the
  *NextDraw 1117* profile's speeds, are untested guesses until they have been timed on the
  machine.
- **Follow the plot is an estimate.** It replays the time estimate, so it's only as good
  as the machine profile's speeds, and it drifts while those are guesses. **It's here**
  puts it back on track. It can't see the machine: you start and pause it by hand.
- **Experimental presets are slow.** *Turing pattern*, *Turing print*, *Stipple portrait* and
  *One-line stipple (TSP)* can take a while on big images. A bar shows their progress, and
  clicking the busy button (or **Cancel**) stops them. After a cancel, the next run redoes the fast steps too, so it can
  take a moment longer. Turing patterns use all but one of the computer's cores (up to 8),
  so they finish several times faster on a computer with more cores.
- **The one line is polished for a set time.** *Single stroke* in **Stroke order** keeps
  improving the line for up to 2 s per ink (**Polish for up to**). That is plenty for 60 000
  dots on a recent laptop. If it runs out first, the card says how many crossings are left;
  give it longer and press **Run** again. A line that stopped early has no long jumps, only a
  few small tangles.
- **Very fine Turing patterns are limited.** On A4, features come out no finer than about
  1.8 mm for a plotter or digital vector, and about 0.8 mm for a digital image or print prep;
  the step's card says when this happens. A faster version that runs on the graphics card
  is planned for finer patterns.
- **Chisel tips are a preview.** Only the canvas draws a chisel tip's changing width; the
  thumbnails, **Preview as exported** and the exported files use the centre line.
- **Atkinson print can't be plotted yet.** Picking it switches the output to Print prep.
- **Work lives in one browser.** Projects are stored in the browser you made them in.
  Nothing syncs. A bundle is the only way to move a project.
- **The phone is for viewing.** It can open bundles, but not edit recipes.
- **English only.** A French version will come once the app settles.

## Planned

These are planned but not in this version:

- **Driving a plotter directly**, and real profiles for real machines.
- **Explore**: a button that tries random settings and shows a strip of variants to pick
  from.
- **Library**: a full-screen view of all your images and their checkpoints.
- **The history behind each step**: how engraving, halftone screens and process cameras did
  by hand what each step does. This is being written with Nicolas Oligny (bosny).
