# The processes wiki

This folder is a small website about analog and digital image-making processes: how they
work, who uses them, and how close plotlab gets. Each page is a plain Markdown file. The
build turns every file into a web page and adds the links between them.

If you only want to fix a sentence or add a link, open the page on GitHub, click the pencil,
change it and press "Commit changes". The site updates a few minutes later.

## Layout

```
docs/processes/
  README.md          this file (not published)
  _template.md       copy this to start a new process page (not published)
  processes.css      the look of the site
  index.md           the home page
  artists.md         one section per artist
  sources.md         every source, collected from the pages
  editing.md         how to edit, for bosny
  img/               pictures used by the pages
  <family>/          one folder per family of processes
    index.md         the family page: a short intro plus an automatic list
    <process>.md     one page per process
```

Files whose names start with `_`, and every `README.md`, are not published.

## The top of every page

Every page starts with a block between two lines of three dashes. It is called frontmatter.

```
---
title: Stippling
family: tone-as-marks
summary: Tone made from many small dots.
related: [dithering, reaction-diffusion]
plotlab: stipple
artists: [dvdp]
draft: true
---
```

| Field | What it is |
|---|---|
| `title` | The page name, shown in lists and the tab. Required. |
| `family` | The folder name of the family. Optional: leave it empty or delete the line and it defaults to the folder the file is in. If you write a name, it wins over the folder, so don't copy another page's family by mistake. |
| `summary` | One short sentence. It shows next to the title in the automatic lists. |
| `related` | Other processes worth reading next. A list of slugs, in square brackets. |
| `plotlab` | The id of the plotlab step that does this process, or a list of ids in square brackets. Leave it out if there is none. An id that is not a step gives a build warning. |
| `presets` | Ids of plotlab presets, as a list. The build adds a "Try it in plotlab" box above "Related", linking each preset by its title; the link opens the app with that preset applied. An unknown id gives a build warning and no link. |
| `artists` | Artist ids (the `{#id}` on `artists.md`). The page is then listed under that artist. |
| `draft` | `true` until bosny has read the explanation. A note shows at the top while it is `true`. |
| `checked` | The date bosny signed the page off, as `YYYY-MM-DD`. The page then shows "Checked by bosny" instead of the draft note, and the home page counts it. The "bosny: mark as checked" button writes it (and removes `draft`); you rarely type it by hand. A value that is not a date gives a build warning. |

A slug is the file name without `.md`. `tone-as-marks/stippling.md` has the slug
`stippling`. Slugs must be unique across the whole wiki, so two pages can never share a
file name, even in different folders. You can name a page in `related` from any family.

Do not write the "Related" box yourself. The build makes it from `family` and `related`.
The same goes for the draft note and the checked stamp.

## Links

Link to another page with a relative path and the `.md` ending, for example
`[dithering](../halftone/dithering.md)`. The build changes it to `.html`. A link to a page
that doesn't exist shows as plain text marked "(missing page)" and the build lists it in
its warnings. It never stops the deploy.

Links to other websites are written normally and are left alone.

## Generated parts

Some lines in a page are placeholders. Leave them exactly as they are. The build fills them in.

| Marker | Where | What it becomes |
|---|---|---|
| `<!-- GENERATED:families -->` | `index.md` | One bullet per family, then an "Other" list. |
| `<!-- GENERATED:family-list -->` | a family's `index.md` | The processes in that family, with their summaries. |
| `<!-- GENERATED:artist-backlinks -->` | `artists.md`, once | A "Processes:" line at the end of each artist section. |
| `<!-- GENERATED:sources -->` | `sources.md` | Every page's list under "Software, code and papers". |

Each artist on `artists.md` has a heading like `## dvdp {#dvdp}`. The part in
braces is the id you put in `artists:`.

## A process page

Copy `_template.md`, rename it, and fill it in. The headings are fixed so the build can find
them. `## In plotlab` is for processes with a `plotlab:` field, but it may also appear
without one, to describe a partial fit or to say plainly that plotlab can't do it.
`## Software, code and papers` in particular feeds `sources.md`. Every "How it works"
section must say what it relied on, and list it there. If you are unsure of a claim, say so.

## Pictures

Put small PNG or SVG files in `img/` and use them like this: `![A caption](../img/name.png)`
(use `img/name.png` from a top-level page). Examples from Instagram, YouTube or papers are
links, never copies.

## Building it

You need pandoc. Then, from the repo root:

```
pnpm --filter @plotlab/web processes
```

The result is in `packages/web/dist/processes/`. To write somewhere else, add
`-- --out /some/folder`. Open `index.html` in a browser. The build prints a list of warnings:
bad frontmatter, links to missing pages, unknown `related` slugs. Fix what it lists. The
site is rebuilt and published on every push to `main`.

## How the buttons work

Each page has a "Suggest an edit" link and, while it is a draft, a "bosny: mark as checked"
link. Both open a GitHub issue form (`.github/ISSUE_TEMPLATE/wiki-suggestion.yml` and
`wiki-checked.yml`) with the page filled in.

- **Labels.** The forms only work from `main`, and a form silently drops a label that does not
  exist. Before the first test, run `gh label create wiki-suggestion` and
  `gh label create wiki-checked`.
- **Suggestions** arrive as public issues, assigned to Luke. Luke (or Claude) folds them in by hand.
- **Stamps** are done by a robot (`.github/workflows/wiki-checked.yml`). When a `wiki-checked`
  issue is opened by an account in `CHECKERS` (set at the top of the workflow, currently `bosny`),
  it runs `mark-checked.mjs` on the page, commits to `main` as `github-actions[bot]`, starts the
  deploy (`gh workflow run deploy.yml --ref main`, because a robot push does not start it), then
  comments with the page link and closes the issue. Anyone else gets a polite refusal and the issue
  is closed as not planned. If the page name is not valid, it comments and leaves the issue open. If
  anything fails after that, it comments with a link to the run and leaves the issue open.
- **If `main` gets branch protection**, the robot can no longer push; change the commit step to open
  a PR instead.
- **Testing after the merge.** (1) Create the labels. (2) Submit one suggestion and check it arrives
  labelled and assigned. (3) Submit a "mark as checked" from your own account and check it is
  refused. (4) bosny stamps one page: check the commit, the redeploy, the stamp on the page and the
  count on the home page.
