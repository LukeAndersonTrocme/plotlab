---
title: Three-colour photography
family: colour-separation
summary: Colour photos from before colour film, made of three black-and-white pictures taken through red, green and blue filters.
related: [rgb-lines, cmyk-line-density]
artists: [prokudin-gorsky]
draft: true
---

# Three-colour photography

A hundred years ago there was no colour film, but there were colour photos. The trick was to
take three black-and-white photos of the same scene, one through a red filter, one through a
green, one through a blue. Each one records how much of that colour of light came from each
spot. Shine the three back through the same filters, on top of each other, and the colours
come back. Where something moved between the three shots, it leaves a ghost with coloured
edges, which is the tell-tale look of these pictures.

## How it works

**Three filters, three plates.** The method follows the way the eye senses colour, as three
channels. The scene is photographed three times in black and white, through a red, a green
and a blue filter (Wikipedia, Sergey Prokudin-Gorsky). This is a **separation**, the same split
used today when a picture is broken into layers, only made with glass, filters and light.

**Putting them back together.** There were three ways to get the colour back (Wikipedia,
Sergey Prokudin-Gorsky):

1. Project the three through red, green and blue filters, exactly on top of each other on a
   screen. The coloured lights add up into the full picture. This is **additive** colour, the
   same as [RGB line printing](rgb-lines.md) on black.
2. Look through a viewer that holds the three behind coloured filters and mirrors, and
   combines them for one person at a time.
3. Print them in the opposite inks, cyan, magenta and yellow, on top of each other. This is
   **subtractive** colour, the way [CMYK line density](cmyk-line-density.md) works.

**Lining up.** The three pictures have to match exactly, so they were made on glass plates,
which don't stretch like film. Prokudin-Gorsky's camera took all three on one narrow glass
plate, in quick sequence, one above the other (Library of Congress). Anything that moved
during the sequence is in a different place on each plate. Put
together, it gets coloured "fringes", or three separate coloured ghosts if it moved across
the scene (Wikipedia). The Emir of Bukhara portrait in bosny's PDF shows these fringes.

**Today.** The Library of Congress scans the glass plates, cuts each plate into its three
pictures as grey layers, labels them red, green and blue, and lines them up into one colour
picture. It calls this registration "the most difficult step" (Library of Congress).

## History

The method was first suggested by James Clerk Maxwell in 1855 and demonstrated in 1861, but
good results had to wait for better photographic materials (Wikipedia, Sergey
Prokudin-Gorsky). The Additive color article describes that demonstration: the photographer
Thomas Sutton photographed a tartan ribbon three times, through red, green and blue filters,
and the three pictures were projected onto a screen with three projectors, each behind its
matching filter (Wikipedia, Additive color).

Sergey Prokudin-Gorsky (1863–1944) was a Russian chemist and photographer. With a darkroom
in a railway car provided by Tsar Nicholas II, he travelled the Russian Empire from around
1909 to 1915 photographing it in colour this way. He showed the pictures in slide lectures
with a three-filter projector. The Library of Congress bought his surviving glass negatives
from his heirs in 1948, and from 2000 scanned them and combined the triples into colour
pictures. Its portrait of Alim Khan, the last Emir of Bukhara, is dated 1911 (all from
Wikipedia, Sergey Prokudin-Gorsky, and the Library of Congress exhibit).

## In plotlab

plotlab has no three-filter split. **Separate CMYK** starts from the same idea turned round:
its cyan layer is 1 − red, magenta is 1 − green and yellow is 1 − blue, so each colour layer
is the negative of one of the three filtered photos. Printed in cyan, magenta and yellow,
they rebuild the colour subtractively, which is the third way above. plotlab keeps its layers
lined up exactly, so it doesn't make the fringes of a moving subject unless the picture already
has them.

## bosny's notes

His PDF shows, with no link, a post from alternativeprocesses on Instagram: Prokudin-Gorsky's
colour portrait of the Emir of Bukhara, with coloured fringes where the three pictures don't
quite line up, and the words "COLOURS BEFORE COLOUR PHOTOGRAPHY". The caption begins "Born in
Russia, in 1863, Prokudin-Gorsky was a visionary in the truest sense, pioneering the field of
color photography in the early 20th century …" Posted 25 January 2024.

## Examples

- [Library of Congress, The Empire That Was Russia](https://www.loc.gov/exhibits/empire/): the Library's exhibit of Prokudin-Gorsky's photographs, with a page on how he made them and how they are rebuilt digitally.

## Software, code and papers

- [Wikipedia: Sergey Prokudin-Gorsky](https://en.wikipedia.org/wiki/Sergey_Prokudin-Gorsky): his life, the three-filter method, the three ways to view it, colour fringes, the Library of Congress collection.
- [Library of Congress, The Empire That Was Russia: making the colour pictures](https://www.loc.gov/exhibits/empire/making.html): the camera, the single glass plate, the projector, and the digital registration.
- [Wikipedia: Additive color](https://en.wikipedia.org/wiki/Additive_color): Maxwell and Sutton's tartan ribbon, three projectors.
- plotlab's Separate CMYK help (`packages/steps/src/cmyk/help.md`): how the colour layers are worked out.
