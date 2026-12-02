# Processes wiki: design

Date: 2026-12-02 · Status: approved by Luke 2026-12-02

## Intent

Nick compiled *Processes*, a 100-page Google Doc exported as a PDF (Luke's copy:
`Workbench/Professional/Research/Art-Science/Processes.pdf`). It collects image-making
processes: screenshots of artworks (mostly Instagram), software output, figures from
papers, links, and a few notes from Nick. Almost all of it is images; there is very little text.

We turn it into a browsable wiki: one page per process, grouped into families, with links
between pages, a plain explanation of how each process works, examples that link to the
original sources, and the software, code and papers behind each one.

**Why:** right now it's for Nick to browse and correct. Later it becomes the reference and
teaching side of plotlab, living next to the app. It is also the groundwork for a future
conversation about which processes plotlab should add. That's why each page carries a few
fixed fields the app could read later.

## Goals

- Every process in Nick's PDF gets a page (or a section of a page, if it's too thin to stand
  alone), and every link and note in the PDF ends up somewhere in the wiki.
- Each process page explains **what it is** and **how it works**, researched from the linked
  sources and papers, written in plain words for an image-maker (Nick), not a programmer.
- Pages link to each other: related processes, the family page, artists, sources.
- Nick can edit any page in his browser on GitHub, with a one-page guide that shows him how.
- It's published on the plotlab site at `/plotlab/processes/`, built on every merge to main
  the same way the manual is.

## Non-goals

- Deciding which processes plotlab should add. That's a later conversation; the wiki only
  records which plotlab step covers a process today.
- Changing the app. No in-app links to the wiki yet.
- A French version (same as the manual: English first).
- A search box, comments, or any other wiki engine features.
- Keeping the wiki in sync with Nick's Google Doc. The PDF is a one-time import; from now on
  new material goes straight into the wiki. *(Claude's call; Luke to confirm.)*

## Anti-goals (it fails if…)

- **It republishes other people's work.** The repo and site are public. No screenshots of
  Instagram posts, paper figures or artworks get committed. Examples are links with a
  one-line caption saying what you'll see. The only images in the wiki are ones we make
  ourselves (plotlab renders, diagrams). Nick's note on Chuck Close ("very litigious") is a
  reminder of why.
- **Nick can't or won't edit it.** If the editing path needs a terminal, a build, or
  knowledge of the repo layout, it has failed.
- **Explanations are wrong and look authoritative.** Claude's "how it works" text is
  drafted, not checked by Nick. It's marked as a draft until Nick has read it.
- **Nick's voice disappears.** His notes and wishes ("would be great to be able to adjust
  line direction…", "would love better control and the ability to control dithering") stay
  visible and attributed to him; they are early feature requests.

## Constraints

- Lives in the public plotlab repo (`github.com/LukeAndersonTrocme/plotlab`). No LICENSE yet
  (pending the IP agreement with Nick), so don't add one.
- Built in GitHub Actions in `deploy.yml`, next to the manual (pandoc is already installed
  there). Output goes in `packages/web/dist/processes/`.
- Must use the terms in `GLOSSARY.md` where a term exists (tone, layer, band, dither,
  halftone, screen angle, colour mosaic…).
- Markdown that renders readably on github.com too, because that's where Nick edits it and
  previews his change.
- Don't commit Nick's PDF (63 MB, and it's full of other people's images).

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | Markdown pages in the plotlab repo (`docs/processes/`), built to HTML by a script like the manual's, published on the plotlab site | Nick needs a GitHub account and has to learn the web editor; the structured fields make it reusable by the app later | **Picked** by Luke |
| B | GitHub's built-in wiki on the plotlab repo | Easy in-browser editing, but weak for images and sits apart from the app's files, so it's a migration later | Rejected |
| C | Shared Google Doc / Claude Doc | Easiest for Nick to edit, but poor for many linked pages and hardest to bring into plotlab | Rejected (fallback if GitHub put Nick off; Luke judged he can learn it) |

Content depth: Luke chose **reorganize and explain** (a researched "how it works" section
for each process) over "reorganize only".

## What Luke decided

1. Approach A.
2. Reorganize **and** explain.
3. Nick will get a GitHub account and edit it; we show him a simple way to do it.
4. Publishing: Luke asks Nick for his blessing first, then everything is published (drafts
   bannered). The work is built on a local branch and **nothing is pushed** until Luke says
   Nick has agreed. (Option 2, a private repo first, and option 3, publishing straight away,
   were rejected.)

## Design

### Layout

```
docs/processes/
  README.md              ← for maintainers: how it's built, writing rules (like docs/manual/README.md)
  index.md               ← home: what this is, the families (one line each), how to contribute
  editing.md             ← Nick's how-to-edit guide, with screenshots
  artists.md             ← one entry per artist/studio, linking to the processes they use
  sources.md             ← all software, code and papers in one place, linking back to processes
  img/                   ← only images we made (plotlab renders, diagrams, guide screenshots)
  <family>/
    index.md             ← what the family shares, a list of its processes
    <process>.md         ← one page per process
```

Family folders and page slugs are kebab-case.

### Families (draft)

Seven families, a refinement of the six Luke saw: colour got its own family because the RGB /
CMYK / colour-separation pages don't sit well under "lines".

1. **Tone as marks**: tone becomes dots, cells or characters.
2. **Tone as lines**: tone becomes the width, spacing or direction of lines.
3. **Colour separation**: an image split into inks or channels and rebuilt.
4. **Mosaic and tiling**: an image rebuilt from many small objects or tiles.
5. **Images that change with viewing angle**: different pictures from different
   positions.
6. **Light, shadow and reflection**: the image only appears through light.
7. **Motion devices**: pictures that move.

### Process inventory (draft, from a first pass through the PDF)

Page numbers refer to Nick's PDF. The builder must go through every page at full resolution
to confirm, split, merge or rename these, and catch anything this pass missed (Instagram
handles are often only visible inside the screenshots).

| Family | Process (working title) | PDF pages | plotlab step today |
|---|---|---|---|
| Tone as marks | ASCII art | 2 | none |
| Tone as marks | Bitmap / pixel grid | 3 | Pixelate, Grid cells |
| Tone as marks | Dithering | 3–4 (DitherBoy) | Dither |
| Tone as marks | Low-poly / Delaunay–Voronoi | 5 | none |
| Tone as marks | Stippling (incl. animated fixed stippling) | 38–40 | Stipple |
| Tone as marks | Reaction–diffusion / Turing patterns | 41 (TexTuring, Orion Lawlor) | Reaction–diffusion |
| Tone as marks | Single-layer stencil | 37 | Threshold |
| Tone as lines | Line-width modulation / wavy-line halftone | 6–12 (Marcos Marin, InventorArtist, Sølve Sundsbø, Tayviss) | Bands + Fill (partly) |
| Tone as lines | Animated halftone | 12–13, 95 | none |
| Tone as lines | Contour / flow lines (density + halftone) | 15–17, 20–21, 29–30 (Algorigraph) | Bands (partly) |
| Tone as lines | Single-line spiral engraving (Mellan) | 18–19 | none |
| Tone as lines | Line density grid / directional patches | 22–28 | Fill (partly) |
| Tone as lines | Digital engraving (Ostromoukhov) | 34, 52–53 | Fill (partly) |
| Tone as lines | Line relief and projected lines | 31–32 | none |
| Tone as lines | Contour drawing | 33, 35–36 (Mark Lyon) | Centerline (partly) |
| Colour separation | Pixelated RGB lines | 49–50 | Separate CMYK + Pixelate (partly) |
| Colour separation | CMYK line density | 51 | Separate CMYK + Fill |
| Colour separation | Three-colour photography (Prokudin-Gorsky) | 100 | Separate CMYK (partly) |
| Mosaic and tiling | Photomosaic | 44 (AndreaMosaic) | none |
| Mosaic and tiling | Object and material mosaics | 45–47, 98 | none |
| Mosaic and tiling | Cell portraits (Chuck Close style) | 92 | Pixelate (partly) |
| Mosaic and tiling | Hyperuniform tilings | 45 (Quanta) | none |
| Viewing angle | Lenticular printing | 57–59 | none |
| Viewing angle | Tabula scalata / turning pictures | 61–64 | none |
| Viewing angle | Barrier-grid animation (scanimation) | 77–78 | none |
| Viewing angle | Rotation-dependent images (Hufstedler) | 93 | none |
| Light, shadow, reflection | Scratch / abrasion holography | 60, 72 (HoloCraft, zintaglio) | none |
| Light, shadow, reflection | Moiré | 69, 80 | none |
| Light, shadow, reflection | Mechanical mirrors (Daniel Rozin) | 66 | none |
| Light, shadow, reflection | Shadow art and relief | 67, 70–71, 73 | none |
| Light, shadow, reflection | Light through objects (Aperture Lucida, caustics) | 68, 83–84 | none |
| Light, shadow, reflection | Digital sundial | 79 | none |
| Motion devices | Zoetrope | 87–88 | none |
| Motion devices | Praxinoscope | 85 | none |
| Motion devices | Mutoscope, kinesigraph and flip books | 75–76, 89–90 | none |
| Motion devices | 3D-printed reveal toys | 81–82 | none |

Pages 86 (Ulf Nilsson, Philippe Blanchard), 94 (hardm.ix, digitalartform), 96–98 (Mark Lyon,
spongenuity, yosoyletali) are artist pointers: they go in `artists.md` and on whichever
process pages fit. Blank pages (1, 42–43, 54–56, 65, 74, 91, 99) carry nothing.

### A process page

```markdown
---
title: Stippling
family: tone-as-marks
related: [dithering, reaction-diffusion]
plotlab: stipple              # step id, or omitted if none
artists: []
draft: true                   # true until Nick has read the explanation
---

# Stippling

One-paragraph plain summary: what you see, and why it works.

## How it works
Researched explanation, a few paragraphs. Plain words; glossary terms in bold the first
time. Says where the explanation comes from (cites the sources below).

## In plotlab
What the plotlab step does today and how close it gets (only if `plotlab:` is set).

## Nick's notes
His notes from the PDF, quoted, and anything he adds. Omitted if he has none yet.

## Examples
- [Artist or account, short title](link): one line on what you'll see.

## Software, code and papers
- [Name](link): one line on what it is.
```

The frontmatter fields are the part the app may read later. Keep them few and stable.
`related` and `family` drive the links, so a reader can move sideways between processes.
The build script turns them into a "Related" box; nobody hand-writes those links twice.

Each page with `draft: true` shows a visible note at the top: *"Drafted by Claude from the
sources below; Nick hasn't checked it yet."* Nick removes `draft: true` when he's happy.

### Examples and images

- Instagram posts, YouTube videos, papers and artist sites are **links** with a one-line
  caption. Nothing from them is committed.
- Where plotlab already does the process, the page shows a render of the Mona Lisa fixture
  made with the closest preset or step chain, saved to `img/` (small PNG or SVG).
- A simple diagram is welcome where it explains better than words (e.g. how a barrier grid
  hides frames). Optional, not one per page.

### Explanations: research rules

- Research from the sources Nick linked first (Ostromoukhov's papers, StippleGen notes,
  the imager stippling page, zintaglio, Wikipedia entries he cited, Tristan Duke and Matthew
  Brand on scratch holography…), then primary or well-established sources.
- Every "How it works" section cites what it relied on in the page's sources list.
- Unsure claims say so. No invented history, dates or attributions.
- Where Instagram posts are login-walled and can't be read, use what the screenshot in
  the PDF shows (handle, caption) to write the link caption.

### Build and publish

- A script `packages/web/scripts/processes.mjs`, modelled on `manual.mjs`: reads
  `docs/processes/**/*.md`, renders each page with pandoc into
  `packages/web/dist/processes/` (same folder structure, `.html`), adds the "Related" box and
  the draft note from the frontmatter, generates the family index lists and the "processes"
  backlinks on `artists.md` and `sources.md`, and copies `img/`.
- No PDF: this is a site, not a document.
- A `pnpm --filter @plotlab/web processes` script, and one more step in `deploy.yml` after
  the manual's.
- Broken internal links (a `related:` slug or a relative link that points to no page) are
  **warnings, not failures**: the build lists them in the job log and renders the link as
  plain text marked "(missing page)", and the deploy goes ahead. One bad edit from Nick must
  never block the app or manual deploy, and he wouldn't see a failed run anyway (GitHub emails
  the failure to Luke, not to him). *(Claude's call, from the builder check.)*
- Links to github.com's edit page on each page ("Edit this page"), so Nick goes straight from
  reading to editing.
- A stylesheet in the spirit of `docs/manual/manual.css`.
- Link to the wiki from the manual's front page and the repo README, one line each. No link
  from inside the app (that's an app change, out of scope). *(Claude's call.)*

### Nick's editing path

- Luke creates the invite: Nick makes a GitHub account, Luke adds him as a collaborator.
- Nick edits on github.com: open the page → pencil icon → edit → "Commit changes" straight to
  `main`. No pull request, no review: Luke chose direct editing; git history is the undo.
- `editing.md` walks him through it with screenshots: making the account, accepting the
  invite, editing a page, adding an example link, adding a new process page by copying a
  template, uploading an image he made himself, and what the frontmatter fields mean.
- A `_template.md` page in `docs/processes/` to copy for new processes.
- Nick sees his change live a few minutes after committing (the deploy runs on every push to
  main). The guide says so.

### Tie-in with plotlab today

Each step's `help.md` has an "Analog history" paragraph marked *"To be written with Nick"*.
When a process page maps to a step, its "How it works" and history material is the source
for that paragraph. Filling those in is **out of scope** here, but the wiki page should
contain the history material a later pass would need.

## Left to the builder

- Final family and process list, page slugs, and which thin processes merge into one page.
- Exact wording of every page, within the rules above.
- Script internals, stylesheet, and the HTML template.
- Which renders to make for plotlab-covered processes, and with what settings.
- Whether a process needs a diagram.
- Screenshots for `editing.md` (GitHub's own UI; fine to commit).
