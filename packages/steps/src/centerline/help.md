# Centerline

**What it does:** shrinks each inked shape down to a one-pixel "skeleton", then follows it to
make strokes. A thick letter becomes a single line down its middle, the way you'd write it
with a pen instead of filling it in.

**Analog history:** *To be written with bosny* (single-line fonts for engraving, Hershey fonts,
technical-pen lettering…).

**What the sliders do physically:**
- **Minimum length:** strokes shorter than this are dropped. Raise it if the plot is full of
  tiny ticks from dust or noise.
- **Simplify:** how much small wiggles are straightened. More simplify means fewer pen
  segments, so faster and smoother plots, but less detail. Above 0 the line is also
  smoothed first: a skeleton followed pixel by pixel can only step sideways, up or
  diagonally, so a gentle curve comes out as a little staircase. The steps are averaged out
  (no point moves more than half a working pixel), so lines run at their own angle and
  curves stay round. Set it to 0 for the exact pixel trace.
- **Spur length:** shrinking a shape to its skeleton leaves little side twigs, where a bump
  or a corner of the shape gets its own short branch. Twigs shorter than this that end in a
  loose tip are trimmed, so the main line runs through in one stroke instead of being broken
  at every twig. Lines that end at both ends and closed loops are never shortened. Set it to
  0 to keep every twig. Older recipes open with it at 0 so they plot exactly as before.

Note: the line has the pen's width, not the shape's width. Thick shapes get thinner.
Use a fill step (coming later) to cover areas.
