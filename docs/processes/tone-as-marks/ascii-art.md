---
title: ASCII art
family: tone-as-marks
summary: A picture typed out of letters and symbols, heavy characters for darks.
related: [pixel-grid, dithering, material-mosaics]
artists: []
draft: true
---

# ASCII art

ASCII art builds a picture out of typed characters. Each character fills one box of a
grid. A heavy character like `@`, `W` or `#` puts a lot of ink in its box and reads as a
dark patch. A light one like `.` or `:` reads as a pale patch. A space is bare paper.

## How it works

The picture is cut into a grid of boxes, one box per character. Each box gets the average
darkness of the picture under it. That darkness is then swapped for a character with about
the same amount of ink: the darkest boxes get the blackest characters, the lightest get a
dot or a space. Wikipedia describes the automatic version the same way: reduce the image to
a few grey levels, then "assign a character for each value". Converters usually let you
change the brightness and contrast before the swap.

It only works if every character takes up the same width, so the grid stays square. That
is why ASCII art needs a fixed-width font, like a typewriter's or Courier.

Two refinements are common. Artists working by hand often pick characters for their shape
as well as their weight (`/` and `\` for slopes, `|` for edges), which gives sharper outlines
than weight alone. And on printers and typewriters a box can be struck more than once:
overprinting two or three characters in the same place gives more steps of darkness than
any single character can.

## History

According to Wikipedia, typists were already making pictures on typewriters in the late
nineteenth century, from guides printed in books and magazines. Among the oldest known
computer examples is the work of Kenneth Knowlton at Bell Labs from around 1966, including
*Studies in Perception I* with Leon Harmon. Knowlton also made pictures on line printers,
overprinting several characters in one place to get more tones. Text pictures then spread with computer
bulletin boards in the late 1970s and 1980s, and in email, where images could not be sent.
The name comes from ASCII, the standard set of 95 printable characters, though people use
"ASCII art" loosely for any picture made of text.

## bosny's notes

There is no text on this page of bosny's PDF. It shows a portrait typed in a fixed-width
font, with dense `#`, `W` and `@` in the darks. It is probably the Mona Lisa, bosny's test
image, but it is hard to be sure at that size. There is no link.

## Software, code and papers

- [Wikipedia: ASCII art](https://en.wikipedia.org/wiki/ASCII_art): overview, history (typewriter art, Knowlton and Harmon, bulletin boards), and how image-to-text converters work.
