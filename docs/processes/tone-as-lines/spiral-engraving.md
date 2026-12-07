---
title: Single-line spiral engraving
family: tone-as-lines
summary: A whole face drawn as one spiral line that swells in the darks and thins in the lights.
related: [line-width-halftone, animated-halftone, digital-engraving, flow-lines]
artists: [claude-mellan]
draft: true
---

# Single-line spiral engraving

One line starts at a point in the middle of the picture and winds outwards in a spiral
until it fills the sheet. It never stops and never crosses itself. Where the picture is
dark the line is thick, where it is light the line is thin. Seen from a little way off,
the spiral disappears and a face appears.

## How it works

The best-known example is Claude Mellan's engraving *The Sudarium of Saint Veronica*, also
called *The Face of Christ* (1649). Wikipedia says it is made from "a single spiralling
line that starts at the tip of Jesus' nose". The tone comes only from the width of that
line, the **swelling line** described on [line-width modulation](line-width-halftone.md).

The Public Domain Review explains how Mellan did it. The burin, the engraver's cutting tool,
has an uneven profile. Like a fountain pen whose stroke changes as the nib turns, the groove
gets wider when the tool is rotated, or when an existing groove is cut wider. Mellan cut the
spiral straight into the metal plate, widening it in the shadows. The inscription under the
face, "FORMATVR VNICVS VNA NON ALTER", is read there as "the unique one made by one, [like]
no other": a pun on Christ, the relic, and the single line.

A computer can do the same in two steps. First, lay down a spiral with evenly spaced turns
over the picture. Second, at each point along the spiral, set the line's width from how
dark the picture is there. This is the same rule as any line-width halftone, with the
parallel lines replaced by one spiral. We haven't found a write-up of a specific program
for this, so take this as an outline, not a recipe. tayviss's animated piece (on
[animated halftone](animated-halftone.md)) names Mellan's spiral as its inspiration.

## History

Mellan (1598–1688) was a French engraver and painter. After returning to Paris in 1637 he
gave up cross-hatching and shaded with parallel lines of varying breadth and spacing instead
(Wikipedia, after Joseph Strutt, 1786). The *Sudarium* of 1649 takes that to the limit: one
line for the whole picture.

The idea was copied. bosny's PDF shows an oval Christ with a crown of thorns, also in one
spiral line, with the printed words "ALL DONE WITH A SINGLE STROKE OF THE PEN" and
"Copyrighted 1884, by the Publishers, Knowles & Maxim". Knowles & Maxim of Pittsfield,
Massachusetts published penmanship books in the 1880s; which book this page comes from, and
who drew it, we haven't found.

## Examples

bosny's PDF shows two pictures here with no link: Mellan's *Sudarium* with its inscription,
and the 1884 "single stroke of the pen" Christ. For a large copy of Mellan's engraving:

- [Public Domain Review, An Iconic Line](https://publicdomainreview.org/collection/mellan-sudarium-of-saint-veronica/): Mellan's *Sudarium of Saint Veronica* with a close-up of the spiral, and the story of the swelling line.

## Software, code and papers

- [Wikipedia: Claude Mellan](https://en.wikipedia.org/wiki/Claude_Mellan): his life, his parallel-line technique and the single-spiral *Face of Christ*.
- [Hunter Dukes, An Iconic Line: Claude Mellan's The Sudarium of Saint Veronica (Public Domain Review)](https://publicdomainreview.org/collection/mellan-sudarium-of-saint-veronica/): how the swelling line is cut, and the inscription.
- [Wikipedia: Engraving](https://en.wikipedia.org/wiki/Engraving): the burin and the "swelling line".
- [Luc Devroye, Penmanship](https://luc.devroye.org/penman.html): a list of old penmanship books, including Knowles & Maxim titles from 1884.
- [Winterthur Library finding aid COL0838](http://findingaid.winterthur.org/html/HTML_Finding_Aids/COL0838.htm): lists a Knowles & Maxim publication (Pittsfield, Mass., 1884).
