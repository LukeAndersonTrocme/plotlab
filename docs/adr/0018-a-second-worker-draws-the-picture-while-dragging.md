# 18. A second worker draws the picture while dragging

Date: 2026-12-24

## Status

Accepted.

## Context

While a slider moved, every update ran the whole chain at 400 px in one worker, and nothing showed until all of it was done. Adjust took 4–10 ms, but its picture waited for Centerline's 34–166 ms, so it stuttered (gaps up to 280 ms) and was blurry (#223).

Sending the picture first from the same worker isn't enough. A step can't be interrupted while it computes, so each time the lines are traced the next picture waits for them.

## Decision

While dragging, two workers share the job.

- The **view worker** (`viewWorker.ts`, `dragViews.ts`) draws only the stage being looked at, or Compare's quick strips. It uses the full working size when the step being moved, and any between it and the stage looked at, take 25 ms or less, and 400 px otherwise. The steps before the one being moved run once, for the drag's first picture, and are kept; if they'd take more than 200 ms the drag stays at 400 px. In Compare, a strip that's slow even at 400 px is left to the other worker.
- The **pipeline worker** (`worker.ts`) does what it did before: the whole chain at 400 px while dragging (the *marks*: lines, strip pictures, time), the full run on release, and exports.

The view worker never gets the photo. After a full run the pipeline worker hands it the picture as placed on the paper: always at 400 px, and at the working size up to 2 million pixels. If the recipe places the picture differently (margin, paper, pen width), it draws nothing until the next full run, and the canvas shows the marks as before.

`Runner` and `ViewChannel` decide whose picture is on the canvas. From a drag's first move until the final full result, the view worker *holds* its places, so marks that land late never replace a newer, sharper picture.

The roles must not be swapped. In a trial where the new worker ran the marks, the first release took 3.3 s instead of 0.9 s: browsers only make code fast after it has run a while, and the worker doing the full run had not been warmed up by the drags.

## Consequences

- The picture follows the slider about 35 times a second, sharp for quick steps. A drag's first picture can take up to about 200 ms longer when slower steps come before. Letting go is as fast as before.
- The full run on release redoes the step being looked at (up to about 25 ms), because the drag's result is in the other worker.
- More memory once a picture is open: up to about 24 MB for the placed picture, plus each step's result up to the one being looked at.
- The source is never redrawn while dragging, since no step changes it. When settings on the photo itself arrive (photo prep, part 2), the view worker has to draw it.
- The phone layout and SVG sources use the pipeline worker alone, as before.
