---
title: Contour drawing
family: tone-as-lines
summary: A picture drawn as lines along the edges and across the forms, from a plain outline to dense lines that wrap round the shape.
plotlab: [centerline, bands]
presets: [centerline, contours]
related: [flow-lines, stencil, cmyk-line-density, line-density-grid]
artists: [mike-lyon, tri-shiba]
draft: true
---

# Contour drawing

The picture is drawn as lines that follow its shapes. At its simplest that is an outline,
like a colouring book: the edges of the face, the eyes, the hair, and nothing inside. At its
richest, many lines run across the forms as well, curving over a cheek or round an eyeball,
so their bend shows the shape and their crowding shows the shadow.

## How it works

Wikipedia describes contour drawing as drawing lines that make "essentially an outline",
meant to show the mass and volume of the subject rather than its detail. It also notes that
"not all contours exist along the outlines": lines inside the shape, and changes in how dark
a line is, can show depth and shadow. Wikipedia's hatching article calls lines that curve to
describe the form **contoured hatching**, and says hatching lines should "follow (i.e. wrap
around) the form". tri.shiba's step-by-step eye drawings use this, which the caption calls
"cross-contour" technique: lines drawn across the eyeball and lids, following their curve.

By machine there are two separate problems.

- **The outline.** Find the edges between light and dark and trace them as lines. The Mona
  Lisa colouring-book outline in bosny's PDF is this kind of picture.
- **Lines across the forms.** Choose paths that wrap around the shapes and space them by
  tone. Mike Lyon's *Lily* drawing (2006) is made this way, by a drawing machine. On his
  site he says he designed the drawing in half a day, then "got my drawing machine going and
  it began following the paths I'd defined, dragging another fine-point pen" over a 66 by 45
  inch sheet. How he defined the paths isn't explained on that page.

The second problem is close to [flow lines](flow-lines.md), with the difference that the
lines follow the 3D form of the subject rather than a field drawn over the picture.

## In plotlab

For the outline, the *Single-line trace* preset (`centerline`) cuts the picture into black
and white with **Threshold**, then **Centerline** draws one pen line down the middle of each
black shape. On thin dark shapes, like drawn lines, that gives a clean outline. On big dark
areas it gives a line down their middle, not round their edge. Another route is the
*Contour map* preset (`contours`): **Bands** set to *Contour lines* draws the borders between
a few levels of grey, which outlines the main shapes and also adds lines inside them. Neither
draws the lines across the forms.

On line direction: neither Centerline nor Contour lines has a direction setting, because both
simply trace what is in the picture. Hatch direction can be set in **Fill** (*Angle*, *Turn
with darkness*, per band), but those lines stay straight; they can't yet wrap around a form.

## Examples

- [Mike Lyon, Lily Drawing Complete](https://mlyon.com/2006/lily-drawing-complete/): a 54 by 23 inch pen-and-ink portrait of a girl in dense contour lines that follow the form, drawn by his drawing machine, with photos and a short video of it in progress.
- [Mike Lyon, artist's site](https://mlyon.com/): his drawings, woodblock prints and paintings. Under this link bosny shows a woman's face in many-coloured contour hatching, red, blue and yellow lines.

bosny's PDF also shows, with no link:

- The Mona Lisa as a black outline drawing, colouring-book style.
- tri.shiba: pen drawings of eyes, step by step, built with cross-contour hatching. Caption
  begins "STEP-BY-STEP: Drawing an eye. This is another demonstration for an eye drawing
  with pen and cross-contour techniques", 27 August 2023.

## Software, code and papers

- [Wikipedia: Contour drawing](https://en.wikipedia.org/wiki/Contour_drawing): what a contour drawing is, and lines inside the outline.
- [Wikipedia: Hatching](https://en.wikipedia.org/wiki/Hatching): contoured hatching, lines that wrap around the form.
- [Mike Lyon, Lily Drawing Complete](https://mlyon.com/2006/lily-drawing-complete/): his own account of how the drawing was made.
- plotlab's Centerline and Bands help (`packages/steps/src/centerline/help.md`, `packages/steps/src/bands/help.md`): what the steps do today.
