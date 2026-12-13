# GCC Expert II 24: test plan

bosny plots with a GCC Expert II 24 in vinyl cutter that holds a pen instead of a blade.
plotlab has a first-guess profile for it (*GCC Expert II 24 with a pen (untested guesses)*)
and exports HPGL for it. This page is the plan for trying both on the machine. Every
number in the profile is a guess or comes from GCC's
[Expert II user manual](https://www.gccworld.com/data/download/file/Expert%20II%20user%20manual%20(232003650G-03).pdf).
The profile file lists the source of each one:
`packages/machines/src/profiles/gcc-expert-ii-24.json`.

## Bring

A laptop with the five files in [`files/`](files/): each `.plt` has an `.svg` preview of
what it should look like. Also bring the USB cable, A4 paper (or wider), the pens and
markers you plot with, a steel ruler, a phone for photos and a stopwatch.

## Set up the machine

1. Put the pen in the holder. Set **force** as low as still draws (the manual's VLCD
   range is 0–350, default 35). Set the **blade offset to 0 mm**: an offset meant for a
   blade turns every corner into a small loop.
2. Leave **speed** on the machine's default (30 cm/s) for tests 1–3.
3. Load an A4 sheet in portrait, **top edge away from you**. Set the pinch rollers on
   both edges. If A4 is too narrow for the rollers, use wider paper.
4. Move the head to the sheet's **front-right corner** and press **ORIGIN SET**.
   plotlab's guess is that the machine's (0,0) is there.

## Send a file

Start with whatever already works for bosny. Otherwise try these in order and stop at
the first that plots:

1. **bosny's usual software** (GreatCut-S or another). Import or open the `.plt`. If it
   only takes drawings, open the `.svg`. Software can rescale on the way, and test 2
   shows whether it did.
2. **Mac, USB, raw print queue.** Find the cutter with `lpinfo -v | grep -i usb`, add it
   with `sudo lpadmin -p gcc -E -v 'usb://…' -m raw` (a warning about raw queues is
   fine), then `lp -d gcc -o raw 1-origin.plt`.
3. **Serial cable** (RS-232 through a USB adapter; the USB cable must be unplugged,
   because a USB connection turns the serial port off). Read the baud rate from the
   machine's menu, then `stty -f /dev/cu.usbserial-* 9600 cs8 -cstopb -parenb crtscts`
   (with that rate) and `cat 1-origin.plt > /dev/cu.usbserial-*`.
4. **Windows.** GCC's File Uploader may refuse files that its own driver didn't make. If
   it does, share the cutter's printer and run `copy /b 1-origin.plt \\localhost\<share>`.
5. **Inkscape**: open the `.svg`, then Extensions → Export → Plot, set to HPGL.

Write down which way worked. That will become the default way.

## Tests

| # | File | What to check | Record |
|---|---|---|---|
| 1 | `1-origin` | The F reads correctly, the long arrow points right, the down arrow points toward you, the circle is top-left and the frame fits the sheet | A photo with the **front edge marked**. Where the pen started. Anything cut off |
| 2 | `2-scale` | Each side of the square is 100 mm, ticks every 10 mm | Both sides, to 0.5 mm. The manual's accuracy is ±0.25 mm |
| 3 | `3-corners` | Sharp corners and triangle tips, with no loops | A photo. Force and offset used |
| 4 | `4-speed` | Row *n* has *n* ticks. Rows run at 5, 10, 20, 30 and 45 cm/s, set by the file (`VS`) | Fastest row with solid lines, per pen. **Did the speed change between rows?** If not, the machine ignores `VS`: rerun at panel speeds and note them |
| 5 | `5-drawing` | 144 circles that close and line up | Time from start to finish. Panel speed. A photo |

If test 1 is rotated or mirrored, stop and take the photo. A one-line change to the
profile's `hpgl.axes` fixes it, and the other tests can run after that. Plotting them
rotated also works: the measurements in tests 2–5 don't depend on orientation.

## What the results change

- **Test 1** sets `hpgl.axes`.
- **Test 2** decides whether `hpgl.unitsPerMm` stays at 40.
- **Tests 4 and 5** give `motion.drawMmS` and the pen up/down times. Compare test 5's time with
  plotlab's estimate for the same file.

Then the profile drops "untested" from its name.

## Open questions for the session

- How does bosny send jobs today: which computer, software and cable?
- Does the machine obey `VS` (speed) from the file, or only the panel?
- Does a pen need a force above the minimum to make a solid line? Is it different per marker?
- How long is a pen lift? Is one audible or visible?
- Does a marker need a slower speed than a fine pen?
- Can the pinch rollers hold an A4 sheet, or does it need wider paper or a carrier sheet?
- Paper and pen changes: re-zero after each one, or does the origin hold?

## Making the files again

`pnpm --filter @plotlab/machines gen:test-plots` rewrites `files/` from the profile. Run it
after changing the profile. A test fails while the files are out of date.
