---
title: Scratch holography (abrasion and specular holograms)
family: light-shadow-reflection
summary: "A shiny plate scored with fine grooves that show a floating 3D shape as you move or tilt it."
related: [moire, caustics, digital-sundial]
artists: [tristan-duke, matthew-brand]
draft: true
---

# Scratch holography (abrasion and specular holograms)

A scratch hologram is a shiny plate with many fine grooves cut into it. Light from one lamp
glints off the grooves. As you move, the glints slide across the plate, and your eye reads
them as a shape floating in front of or behind it. It is called a hologram, but it is not
made with lasers or film; it is a trick of reflection.

## How it works

Tristan Duke's abstract says people had noticed the depth illusion in light reflected from
circular scratch patterns since the 1930s, and that William Beaty, in the early 1990s,
compared the illusion to holography and formalised a way to draw 3D pictures by hand. Beaty
called it "scratchograms" or "abrasion holography". The standard explanation (our summary, not a claim from Duke's abstract; William Beaty's pages on scratchograms are the usual reference) is this: a short curved scratch
catches the lamp's light at only one spot along its length. When you move, that bright spot
slides along the scratch. A shape drawn from many such scratches seems to float, because
different scratches light up as your eye moves.

Matthew Brand's paper on **specular holography**, which HoloCraft's page presents as a remedy for scratch holograms' limits, takes a related approach. His abstract says that by
tooling a surface lit by a single spot of light, so as to control how the glints move when
you move, you can make view-dependent images. The paper gives the equation for the shape of
the reflecting surface. HoloCraft's product page puts it plainly: the software picks
points on a 3D model's surface and draws each as one sharp glint, reflected by small
groove "optics". It says the result is similar to a scratch hologram, but that classic
scratch holograms use circular-arc grooves and look distorted outside a narrow viewing
angle, or have to show a scene a long way behind the plate.

To make one, the same page says the grooves are scored mechanically with a CNC machine,
using a very fine rounded tool or one whose taper matches the lamp angle. It says laser
engravers are not able to make this kind of hologram, because they burn the material and do
not leave a smooth, mirror-like groove. It also says too many grooves blur the effect, and
the lamp should be a small bright point far from the plate.

Two other papers on bosny's list work out the optics and the computer drawing of scratch
holograms. We found the titles, authors and links (below) but have not read them in full,
so this page does not rely on them for any claim.

The site zintaglio.com, by Matt Brand (very likely the same person as the paper's author: the name matches, and Deftware ties Matthew Brand to the Light Grooves installation that zintaglio also shows, but no source says so), calls its version "specular holography" (its knots page is
headed that way) and shows many metal plates with videos of them being walked around.

## History

From the Duke abstract only: the depth effect noticed since the 1930s (Weil 1934, Lott 1963
and Walker 1989 are named there); Beaty's early-1990s formalisation; and computer-aided
versions with CNC engravers and milling machines described in publications from 2010 and
2011 (Regg et al. 2010, Augier and Sánchez 2011, Brand 2011). Brand's specular holography
paper was published in *Applied Optics* in 2011 (arXiv:1101.0301, DOI 10.1364/AO.50.005042).
We have not checked any earlier history.

## bosny's notes

- bosny, after the HoloCraft link: "(I have this)"

bosny's PDF also shows, on a later page, two clear blocks from zintaglio.com's lens page.
That page is about picture-forming lenses, so it sits with [caustics](caustics.md).

## Examples

- [Deftware, HoloCraft](https://deftware.org/products/holocraft): the product page for the specular-hologram software, with videos of holograms made with it and of Matthew Brand's Light Grooves at the Museum of Mathematics. bosny wrote "(I have this)" under it.
- [zintaglio, specular holography (knots)](https://www.zintaglio.com/knots.html): a grid of videos of Matt Brand's metal plates, each a knot shape seen from changing angles. Not in bosny's PDF; added as the clearest example of the process.

## Software, code and papers

- [Deftware: HoloCraft](https://deftware.org/products/holocraft): a Windows application that makes specular holograms from 3D models and outputs G-code and SVG paths; the CNC and lamp advice above comes from here.
- [Tristan Duke, Drawing Light-fields: Hand-drawn Approaches to Abrasion Holography](https://av.tib.eu/media/21042): talk and abstract from the 9th International Symposium on Display Holography (2012). The history above comes from this abstract.
- [Matthew Brand, Specular Holography](https://arxiv.org/abs/1101.0301): the paper (arXiv, 2010; *Applied Optics* 50(25), 2011).
- [Li, Kang, Lin, Yeo and Tan, General theories of reflection and transmission scratch holograms](https://www.sciencedirect.com/org/science/article/pii/S0008420417000368): the theory of scratch holograms (the search result gives 2017). Listed, not read.
- [Ángel G. Augier and Raúl B. Sánchez, Scratch holograms drawn by computer using a laser engraver system](https://www.semanticscholar.org/paper/Scratch-holograms-drawn-by-computer-using-a-laser-Sanchez/6859e005eb498f16c3c7507ce718dd8fc5b56c0c): computer-drawn scratch holograms with a laser engraver. Listed, not read.
- [zintaglio.com: knots](https://www.zintaglio.com/knots.html): Matt Brand's specular holography gallery.
