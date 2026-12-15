# Stroke order

**What it does:** puts the strokes of each pass in an order that keeps pen-up travel
short. It doesn't change what gets drawn, only the order the plotter draws it in. Each ink is
one pass; passes run light → dark unless you change the pass order in the project settings.

**Why it's a separate step:** for big drawings this can take a few seconds, so it runs when
you press **Run** instead of on every slider move. Until it runs, the preview and the time
estimate use the order the strokes were traced in, and say so.

**What the settings do physically:**
- **Order:** "Nearest first" makes the pen hop to the closest unfinished stroke, which can cut
  plot time a lot. "As traced" keeps the order the strokes were made, which can be part of
  the work. "Single stroke" joins every stroke in each pass into one continuous line, so
  the pen goes down once and never lifts. On stippled dots this is the "TSP art" look: a
  single winding line that passes through every dot. For dots, the line starts by following
  a space-filling curve (so it never jumps far), then is polished until no two parts of it
  cross; it starts near the pen's home corner. For strokes, it uses nearest-first and the
  polish below, always allowing strokes to be reversed. The joins are drawn, so expect extra
  lines between strokes that were apart.
- **Polish for up to:** (single stroke) how long to keep improving the line, per ink. 2 s is
  enough for 60 000 dots on a recent laptop. If it runs out first, the card says how many
  crossings are left and how long the line is; give it longer and run again.
- **Allow reversing strokes:** (nearest first) lets the pen start a stroke from whichever end is closer.
- **Polish the order:** after nearest-first, looks across the whole page for pen-up moves it
  can shorten, by reordering strokes and drawing some of them the other way round. On the
  example pictures it trims another 5-20% of travel. Needs *Allow reversing strokes*.

**Time estimate:** based on the machine profile's speeds, acceleration and pen up/down time,
plus a pause for each pen change. Treat it as a rough guide until the profile is calibrated
against a real plotter.
