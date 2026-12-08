---
title: Reaction–diffusion / Turing patterns
family: tone-as-marks
summary: Spots, mazes and holes grown like an animal's coat, following the picture's tones.
related: [stippling, dithering, flow-lines]
plotlab: reaction
presets: [turing]
artists: []
draft: true
---

# Reaction–diffusion / Turing patterns

Here the marks are not placed, they are grown. A pattern of spots and winding stripes,
like a leopard's or a fish's skin, spreads over the picture. Where the picture is light it
grows small separate spots; in the mid-tones a maze of stripes; in the darks a solid field
with small holes. The pattern is organic and never repeats, but from a distance it still
reads as the picture.

## How it works

The method imitates two chemicals spread over a surface. Each one spreads out (diffuses) and
they react with each other: in Turing's model one makes more of itself and of the other, and
the other holds the first back. If they spread at different speeds, a smooth even mixture
is unstable. Tiny random differences grow into a regular pattern of high and low patches,
with a typical spacing. This is the **Turing pattern** (Wikipedia; Turing's 1952 paper "The
Chemical Basis of Morphogenesis").

On a computer, the surface is a grid of cells, each holding an amount of both chemicals.
Over many small time steps, each cell reacts its two amounts and swaps a little with its
neighbours. Orion Lawlor's project page writes out a version of these rules (from Greg
Turk's 1991 paper) and shows that the kind of pattern depends strongly on the balance
between how fast one chemical is made and how fast the other decays. Change that balance
and spots turn into stripes, or into nothing at all.

To follow a picture, that balance is not the same everywhere: it is set from the picture's
tone at each cell. Lawlor's lecture shows "a photograph toned using reaction-diffusion equations"; his project page
explains that the growth rate is varied according to the photograph. TexTuring does the same as a finished program. Its
author describes it as "a customizable dithering software that applies Turing patterns to
images": four settings tie the picture's greys to the pattern's parameters, and a "growing
time" sets how many rounds it runs. The longer it grows, the more ordered the pattern and
the closer it gets to the picture's greys.

TexTuring's page puts the look well: the shapes are "not entirely even (e.g. halftone), but
not entirely random either (e.g. stochastic dithering)". The marks organise themselves
around the picture and around each other.

## In plotlab

The **Reaction–diffusion** step grows a Turing pattern over the picture using the
Gray–Scott model (Pearson, 1993), a well-studied two-chemical system in which one chemical
is fed in and the other eats it and is slowly removed. You choose the pattern for the
**Light areas** and the **Dark areas** (spots, maze or holes); the tones in between blend
the two. *Feature size* sets the spacing of the spots or stripes in millimetres, *Growth
steps* how long it grows, and the *Seed* a different random start. This is close to
TexTuring's grey-to-parameter idea, with fewer controls.

The result is still a grey picture. To plot it, the *Turing pattern* preset (`turing`)
follows it with **Threshold** and **Centerline**, so each spot or stripe becomes one pen
line. The step is experimental and slow (it runs when you press **Run**).

![Mona Lisa with the Turing pattern preset in plotlab](../img/reaction-diffusion-turing.png)

*Made with plotlab: Turing pattern preset, with Feature size 2 mm and a 0.4 mm pen so more of the face shows. The Mona Lisa is a public-domain painting.*

## bosny's notes

bosny: "Softwares: TexTuring / Orion Lawlor Code"

His PDF also shows, with no link, the Mona Lisa as a black-and-white Turing pattern: spots
in the lights and maze-like stripes in the mid-tones.

## Examples

- [Ivan Murit, TexTuring](https://ivan-murit.fr/project.php?w=texturing): the program's page, with pictures dithered into organic spots and stripes, version notes and a download (free, GNU GPL, Mac, Windows and Linux).
- [Orion Lawlor, CS 480 lecture notes](https://www.cs.uaf.edu/2009/spring/cs480/lecture/01_22_intro.html): a page of simulation pictures from a university course, including a photograph toned with reaction–diffusion, linked to his project page.

## Software, code and papers

- [Ivan Murit, TexTuring](https://ivan-murit.fr/project.php?w=texturing): free reaction–diffusion dithering program; explains its settings and growing time. Source on [GitHub](https://github.com/ivangrozny/TexTuring).
- [Orion Lawlor, CS 480 lecture (2009)](https://www.cs.uaf.edu/2009/spring/cs480/lecture/01_22_intro.html): the page bosny links, with the photograph toned by reaction–diffusion.
- [Orion Lawlor, Reaction-Diffusion Textures (2003)](https://www.cs.uaf.edu/~olawlor/projects/2003/rd/): the equations, the parameter map, and growth varied by a photograph. Cites Turk (1991) and Turing (1952).
- [Wikipedia: Turing pattern](https://en.wikipedia.org/wiki/Turing_pattern): how two reacting, spreading substances make spots and stripes from a nearly even start.
- [John E. Pearson, Complex Patterns in a Simple System (Science, 1993)](https://www.science.org/doi/10.1126/science.261.5118.189): the Gray–Scott patterns plotlab uses.
- plotlab's Reaction–diffusion help (`packages/steps/src/reaction/help.md`): what the step does today.
