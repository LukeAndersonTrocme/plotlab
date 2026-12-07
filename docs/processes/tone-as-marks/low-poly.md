---
title: Low-poly / Delaunay–Voronoi
family: tone-as-marks
summary: The picture rebuilt from a mesh of flat triangles (or cells) joining scattered points.
related: [stippling, material-mosaics, photomosaic, dithering]
artists: []
draft: true
---

# Low-poly / Delaunay–Voronoi

A low-poly picture is made of triangles. Points are scattered over the picture, joined into
a mesh of triangles, and each triangle is filled with one flat colour or tone, or just
drawn as an outline. With few triangles the result is faceted, like cut paper or a gem.
With many small triangles packed into the detailed or dark parts, the mesh starts to work
like shading.

## How it works

There are three steps: place points, join them into triangles, colour the triangles.

**Placing the points.** Points can be scattered at random, or more of them can be put
where the picture has detail. Pixlane's generator, for example, has an edge-aware option;
its notes say "Edge-aware mode places more points near strong image edges", so a face keeps
its outline while flat background gets a few
big triangles. Putting more points in the dark areas instead makes the mesh itself carry
the tone, as in the portrait in bosny's PDF. The same weighted scatter is the starting point
of [Stippling](stippling.md).

**Joining them.** There are many ways to join a set of points into triangles. The usual
choice is the **Delaunay triangulation**. The ImageJ page defines it like this: for each
triangle, no other point lies inside the circle through its three corners. An equivalent
rule is that, of all possible triangulations, it has the largest smallest angle, so it
avoids long thin slivers. That is why it is, in Pixlane's words, "the standard for
low-poly image art".

**Its twin, the Voronoi diagram.** Give every point the patch of the plane that is closer to
it than to any other point. Those patches are the **Voronoi** cells. The ImageJ page calls
Voronoi the "dual" of Delaunay. Wikipedia spells out what that means: two points are joined
by a Delaunay edge exactly when their Voronoi cells touch. Filling Voronoi cells instead of triangles gives a crazy-paving or
stained-glass look instead of facets.

**Colouring.** Each triangle (or cell) is filled with one flat colour taken from the picture
under it. Pixlane describes this as "color averaging", with "optional triangle strokes" for
drawn edges.

## In plotlab

plotlab has no step for this yet. The **Stipple** step already places weighted points and
works with Voronoi cells inside, so a triangle or cell outline step could grow from it; for
now that is only an idea.

## bosny's notes

This page of bosny's PDF has the two links below and no notes. It also shows, with no link,
a man's portrait built from a fine mesh of red and pink triangles, denser in the darks.

## Examples

- [Pixlane, Low Poly Generator](https://pixlane.media/low-poly-generator/): a free web tool that turns a photo into flat-coloured triangles, with settings named "Triangle density", "Edge-aware weight", "Pre-blur radius", "Color sampling" (Centroid sample, Mean over triangle or Solid (palette)) and "Draw triangle edges".
- [ImageJ, Delaunay Voronoi plugin](https://imagej.net/plugins/delaunay-voronoi): the plugin page, with a picture of the same points joined as Delaunay triangles (red) and Voronoi cells (black).

## Software, code and papers

- [Pixlane, Low Poly Generator](https://pixlane.media/low-poly-generator/): web tool; its notes explain edge-aware point placement, colour sampling and why Delaunay is used.
- [ImageJ, Delaunay Voronoi plugin](https://imagej.net/plugins/delaunay-voronoi): plugin for the scientific image program ImageJ; gives the definitions of Delaunay triangulation and Voronoi diagram used above.
- [Wikipedia: Delaunay triangulation](https://en.wikipedia.org/wiki/Delaunay_triangulation): background on the triangulation, and how it is the dual of the Voronoi diagram (edges where cells touch).
- [Wikipedia: Low poly](https://en.wikipedia.org/wiki/Low_poly): the 3D-graphics origin of the term and "low poly art" as a style.
