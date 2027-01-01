# Outlines

**What it does:** finds the places where the picture turns quickly from light to dark and draws
a line along them, the way you might sketch the edge of a thing before shading it.

**What the sliders do physically:**
- **Ignore detail under:** the picture is softened by about this much first, so smaller texture
  doesn't get lines of its own. Raise it to keep only the big shapes.
- **Minimum contrast:** how different the two sides of an edge must be. Once a line has started,
  it is followed a little way into fainter parts, so it doesn't break up.
- **Minimum length:** lines shorter than this are dropped.
- **Simplify:** how much small wiggles are straightened.

Note: it sees light and dark, not objects. Where two things have the same tone there is no edge,
so an outline can have gaps. To draw outlines over shading, add a second drawing to the page.
