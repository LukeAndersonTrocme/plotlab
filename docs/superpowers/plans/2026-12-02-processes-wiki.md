# Processes wiki Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Nick's 100-page *Processes* PDF into a linked, explained wiki at `docs/processes/`, built to HTML next to the manual.

**Architecture:** Markdown pages with a small YAML frontmatter, one folder per family. A Node script (`packages/web/scripts/processes.mjs`, modelled on `manual.mjs`) reads them, adds the generated parts (Related box, draft note, family lists, artist backlinks, sources page), warns about broken links, and renders each page with pandoc into `packages/web/dist/processes/`. Content is written by researching the sources linked in the PDF.

**Tech Stack:** Node 20 ESM, pandoc 3, `yaml` (npm), vitest, the plotlab CLI (`pnpm plotlab run`) for renders.

**Spec:** `docs/superpowers/specs/2026-12-02-processes-wiki-design.md`. Read it before any task.

## Global Constraints

- **Nothing is pushed.** Work and commit on local branch `docs/processes-wiki` in worktree `/Users/luke/Documents/GitHub/plotlab-wt/processes-wiki`. No `git push`, no PR, until Luke says Nick has agreed.
- No screenshots of Instagram posts, paper figures or artworks are committed. Examples are links with a one-line caption. `docs/processes/img/` only holds images we made.
- Don't commit Nick's PDF. Don't add a LICENSE.
- Use `GLOSSARY.md` terms where one exists (tone, layer, band, dither, halftone, screen angle, colour mosaic, fill, centerline…).
- Plain words, short sentences, for an image-maker who doesn't code (same rules as `docs/manual/README.md`). English only.
- Every page Claude wrote has `draft: true` and shows: *"Drafted by Claude from the sources below; Nick hasn't checked it yet."*
- Nick's notes are quoted verbatim and attributed to him.
- No invented history, dates or attributions. Unsure claims say so. Every "How it works" cites its sources in that page's sources list.
- Broken internal links are warnings, never build failures.
- Source PDF: `/Users/luke/Documents/Workbench/Professional/Research/Art-Science/Processes.pdf`. Read it, never copy it into the repo.

## Review Focus

1. **Nick edits a page and breaks the frontmatter** (missing `---`, bad indentation, a tab): the build warns naming the file and still renders that page with its body (no Related box), and the deploy continues.
2. **A `related:` slug or relative link points to no page**, e.g. after Nick renames a file: warning in the log naming file and target, the link rendered as plain text with "(missing page)".
3. **A new page Nick adds with no `family`, or a family folder with no `index.md`**: it still gets built and is listed under "Other" on the home page, not lost.
4. **Non-ASCII text** (Sølve Sundsbø, Ángel G. Augier, moiré): survives into HTML unmangled, and slugs stay ASCII.
5. **Relative links written GitHub-style** (`../tone-as-marks/stippling.md`): work on github.com *and* point at the `.html` page on the built site.

---

## File map

| File | Responsibility |
|---|---|
| `packages/web/scripts/processes.mjs` | Build: read pages, generated parts, link warnings, pandoc render |
| `packages/web/test/processes.test.ts` | Tests for the build script's pure functions |
| `docs/processes/README.md` | Maintainer notes: layout, frontmatter fields, how to build |
| `docs/processes/processes.css` | Stylesheet |
| `docs/processes/_template.md` | Page to copy for a new process (excluded from the build) |
| `docs/processes/index.md` | Home: what it is, families (generated list), how to contribute |
| `docs/processes/editing.md` | Nick's how-to-edit guide |
| `docs/processes/artists.md` | One `##` section per artist; process backlinks generated |
| `docs/processes/<family>/index.md` | Family intro; process list generated |
| `docs/processes/<family>/<slug>.md` | One process page |
| `docs/processes/img/` | Our renders and diagrams only |
| `.github/workflows/deploy.yml` | One more build step |
| `packages/web/package.json` | `processes` script, `yaml` devDependency |
| `docs/manual/en/00-front.md`, `README.md` | One-line links to the wiki |

Working notes that aren't committed go in `.superpowers/processes-wiki/` (`.superpowers/` is untracked in this repo; never `git add` it).

---

### Task 1: Build script and skeleton site

**Files:**
- Create: `packages/web/scripts/processes.mjs`, `packages/web/test/processes.test.ts`, `docs/processes/{README.md,processes.css,_template.md,index.md}`, one placeholder family folder `docs/processes/tone-as-marks/{index.md,stippling.md}` (minimal content, rewritten in Task 4)
- Modify: `packages/web/package.json` (script `"processes": "node scripts/processes.mjs"`, devDependency `yaml`), `.github/workflows/deploy.yml`

**Interfaces (all exported from `processes.mjs`):**
- `parseFrontmatter(md: string): { data: object, body: string, error?: string }`: YAML between leading `---` lines via `yaml`. On a parse error: `data = {}`, `body` = text after the frontmatter block (or the whole text if no closing `---`), `error` set.
- `collectPages(root: string): Page[]`: walks `docs/processes/**/*.md`, skips `README.md` and files starting `_`. `Page = { path: string /* relative to root, e.g. "tone-as-marks/stippling.md" */, slug: string /* file name without .md */, family: string | null /* data.family ?? parent folder, null at top level */, data, body, error? }`.
- `rewriteLinks(body: string, page: Page, pages: Page[]): { body: string, warnings: string[] }`: relative `.md` links → `.html`; a target that isn't a known page → link text + ` (missing page)` and a warning `"<page.path>: link to <target> points to no page"`. External links untouched.
- `relatedBox(page: Page, pages: Page[]): { md: string, warnings: string[] }`: from `data.related` (slugs, any family): a `::: related` div listing the family page and each related page by title. Unknown slug → warning, skipped.
- `draftNote(page: Page): string`: the fixed draft sentence in a `::: draft` div if `data.draft === true`, else `""`.
- `generated(page: Page, pages: Page[]): string`: replaces `<!-- GENERATED:families -->` (home: one bullet per family index with its title and `data.summary`, then "Other" for pages with no family index), `<!-- GENERATED:family-list -->` (family index: its processes, title + `data.summary`), `<!-- GENERATED:artist-backlinks -->` (appears once, anywhere in artists.md; the marker is removed and at the end of each `## Name {#id}` section a "Processes:" line is inserted listing pages whose `data.artists` contains `id`), `<!-- GENERATED:sources -->` (sources page: for each page, the bullets under its `## Software, code and papers` heading, grouped under a link to the page).
- `build({ root, out }): { warnings: string[] }`: for each page, assembles draft note + body + related box, runs pandoc (`--standalone --css processes.css --metadata title=<data.title>`, a header with links Home · Artists · Sources · Edit this page → `https://github.com/LukeAndersonTrocme/plotlab/edit/main/docs/processes/<path>`), writes `<out>/<path with .html>`, copies `img/` and `processes.css`, prints warnings with `console.warn`, never throws on content problems. Throws only if pandoc is missing.
- CLI: `node packages/web/scripts/processes.mjs [--out <dir>]`, default `packages/web/dist/processes/`.

- [ ] **Step 1: Write failing tests** in `packages/web/test/processes.test.ts`, building fixture trees in a temp dir:
  - `parseFrontmatter` reads `title`, `related: [a, b]`, `draft: true`; a body with no frontmatter returns `data = {}`; malformed YAML (`related: [a,`) returns `error` and still returns the body (**Review Focus 1**).
  - `collectPages` skips `README.md` and `_template.md`; a page with no `family` in a family folder gets the folder name; a top-level page has `family: null`.
  - `rewriteLinks`: `[x](../tone-as-marks/stippling.md)` → `../tone-as-marks/stippling.html`; `[x](nope.md)` → `x (missing page)` plus one warning naming the file (**Review Focus 2, 5**); `https://…` unchanged.
  - `relatedBox` with an unknown slug warns and lists the rest.
  - `generated`: a page with no family index appears under "Other" on the home page (**Review Focus 3**); artist backlinks list exactly the pages naming that artist id; the sources section collects bullets from two pages.
  - `build` on a fixture tree containing `Sølve Sundsbø` and `moiré`: output HTML contains those strings unchanged (**Review Focus 4**); a broken page still produces HTML and `warnings.length > 0` (skip this test if `pandoc` isn't on PATH, same as the manual).
- [ ] **Step 2: Run** `pnpm vitest run packages/web/test/processes.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the interfaces above. Add `yaml` with `pnpm --filter @plotlab/web add -D yaml`.
- [ ] **Step 4: Run** the tests again. Expected: PASS. Run `pnpm test` (whole suite): PASS.
- [ ] **Step 5: Skeleton content**: `README.md` (layout, the frontmatter fields `title`, `family`, `summary`, `related`, `plotlab`, `artists`, `draft`, and how to build), `_template.md` (the page shape from the spec, with comments saying what goes where), `index.md` (with `<!-- GENERATED:families -->`), `processes.css` (readable column, related/draft boxes styled, in the spirit of `docs/manual/manual.css`).
- [ ] **Step 6: deploy.yml**: after the manual step add `- name: Build the processes wiki into dist/processes` / `run: pnpm --filter @plotlab/web processes` (pandoc is already installed by the manual step).
- [ ] **Step 7: Verify**: `pnpm --filter @plotlab/web processes -- --out /tmp/processes` writes `index.html` and `tone-as-marks/stippling.html`; open them, links work.
- [ ] **Step 8: Commit** `feat(processes): build script and skeleton for the processes wiki`.

---

### Task 2: Inventory of Nick's PDF (working notes, not committed)

**Files:** Create `.superpowers/processes-wiki/inventory.md` (untracked).

**Produces:** the final list later tasks write from, one row per process: family, slug, title, PDF pages, every link (from the PDF's link annotations, extract with PyMuPDF in a scratch venv), the Instagram handle and caption gist visible in each screenshot, Nick's notes verbatim, artists (with an `id` slug for `artists.md`), plotlab step if any. Plus a list of artists with their links.

- [ ] **Step 1:** Extract every page's text and link annotations (`page.get_links()`), and render each page at ≥100 dpi to the scratchpad.
- [ ] **Step 2:** Look at every page (all 100, including ones that look blank at low resolution). Start from the draft table in the spec; confirm, split, merge or rename processes. Record each screenshot's handle and what it shows.
- [ ] **Step 3: Verify:** every link annotation in the PDF appears in the inventory exactly once; every non-blank page number appears at least once. Write the counts at the top of the file.
- [ ] **Step 4:** Show the family/process list (titles + slugs) to Luke before Task 3 starts. This is the only check-in.

---

### Tasks 3–9: One family each

One task per family, from the inventory: 3 tone-as-marks, 4 tone-as-lines, 5 colour-separation, 6 mosaic-and-tiling, 7 viewing-angle, 8 light-shadow-reflection, 9 motion-devices. They're independent and can run in parallel, but each touches only its own folder plus adding entries to `artists.md` (merge conflicts there are expected and easy; Task 10 tidies).

**Files:** `docs/processes/<family>/index.md` and one `.md` per process in that family; `## Name {#id}` sections appended to `docs/processes/artists.md` for artists first seen in this family.

**Each process page:** the spec's page shape (`_template.md`): frontmatter (`title`, `family`, `summary` one line, `related`, `plotlab` if a step covers it, `artists`, `draft: true`), summary paragraph, **How it works** (researched, a few paragraphs, citing its sources), **In plotlab** (only if `plotlab` is set: which step or preset, how close it gets; read `packages/steps/src/<id>/help.md`), **Nick's notes** (verbatim, only if any), **Examples** (every link from the inventory for this process, `[handle or artist, short title](url): what you'll see`), **Software, code and papers**. Also, where it fits, a short **History** paragraph (the material the step's "Analog history: To be written with Nick" will later draw on).

**Family index:** what the processes share (a paragraph or two), then `<!-- GENERATED:family-list -->`. Frontmatter `title`, `summary`, `draft: true`.

- [ ] **Step 1: Research.** Read the sources linked for each process first (papers, software pages, Wikipedia entries Nick cited, zintaglio, artist sites), using Firecrawl (`firecrawl_scrape`, `firecrawl_search`). Instagram is login-walled: use the screenshot in the PDF for the caption. Keep notes of what each claim rests on.
- [ ] **Step 2: Write** the family index and process pages.
- [ ] **Step 3: Verify:** `pnpm --filter @plotlab/web processes -- --out /tmp/processes` prints no warnings for this family's pages; every inventory link for the family appears on a page (`grep -c` each URL); no `![` image reference in the family except to `img/`.
- [ ] **Step 4: Commit** `docs(processes): <family> pages`.

---

### Task 10: Artists, sources, home and cross-links

**Files:** `docs/processes/artists.md`, `docs/processes/sources.md`, `docs/processes/index.md`.

- [ ] **Step 1:** Tidy `artists.md`: one section per artist, alphabetical, `## Name {#id}`, a line on what they make, their link(s), and the single `<!-- GENERATED:artist-backlinks -->` marker at the top of the file. Include the pointer-only pages (86, 94, 96–98). Chuck Close goes in with Nick's note ("very litigious") and the Wired link.
- [ ] **Step 2:** `sources.md`: a short intro and `<!-- GENERATED:sources -->`.
- [ ] **Step 3:** `index.md`: what this is (Nick's collection, reorganized; drafts by Claude), how to read it, how to contribute (→ `editing.md`), the families list.
- [ ] **Step 4:** Cross-family `related` links: read all summaries and add the links a reader would want across families (e.g. moiré ↔ screen angles in CMYK; barrier-grid ↔ lenticular; stippling ↔ mosaics).
- [ ] **Step 5: Verify:** build prints **zero** warnings; every artist id used in any page exists in `artists.md`.
- [ ] **Step 6: Commit** `docs(processes): artists, sources, home and cross-links`.

---

### Task 11: plotlab renders

**Files:** `docs/processes/img/<slug>.png` (or `.svg`), the `## In plotlab` sections that show them; recipes used kept in `.superpowers/processes-wiki/recipes/` (untracked).

- [ ] **Step 1:** For each page with `plotlab` set, render `golden/fixtures/mona-lisa-600.jpg` with the closest preset (`atkinson-print`, `stipple`, `tsp-line`, `turing`, `pixel-bands`, `vector-mosaic`, `cmyk-print`, `topo-hatch`, `topo-dots`, `contours`, `centerline`): `pnpm plotlab run <recipe.json> -i golden/fixtures/mona-lisa-600.jpg -o <dir> -f png`. Build recipe files from `presetSteps(id)` in `packages/steps/src/presets.ts`.
- [ ] **Step 2:** Downscale to ≤ 800 px wide; each file ≤ 300 KB.
- [ ] **Step 3:** Embed in the page's In plotlab section with a caption naming the preset.
- [ ] **Step 4: Verify:** `du -sh docs/processes/img` ≤ 5 MB; build has no warnings; images show in the built HTML.
- [ ] **Step 5: Commit** `docs(processes): plotlab renders`.

---

### Task 12: Nick's editing guide and links in

**Files:** `docs/processes/editing.md`, `docs/manual/en/00-front.md` (one line), `README.md` (one line).

- [ ] **Step 1: Write `editing.md`**, step by step with GitHub's exact button labels: make an account; accept Luke's collaborator invite; open a page on the site → "Edit this page" (or on github.com, the pencil icon); edit; "Commit changes…" → commit directly to `main`; the site updates a few minutes later; add an example link (show the line format); add a new process (copy `_template.md` with "Add file → Create new file", name it, put it in the right folder); upload an image you made ("Add file → Upload files" into `img/`; never other people's images); what each frontmatter field means; remove `draft: true` once he's checked a page; undo a mistake (tell Luke; history keeps everything). Check button labels against GitHub's current docs (`docs.github.com` "Editing files") via Firecrawl.
- [ ] **Step 2: Screenshots** are left to Luke: put `<!-- SCREENSHOT: … -->` markers where one would help, and list them in the final report. (Capturing GitHub's logged-in editor needs Luke's browser.)
- [ ] **Step 3:** Add the one-line links in the manual front page and the repo README.
- [ ] **Step 4: Verify:** full build has zero warnings; `pnpm --filter @plotlab/web manual -- --out /tmp/manual --no-pdf` still builds.
- [ ] **Step 5: Commit** `docs(processes): editing guide, links from manual and README`.

---

### Task 13: Final check (no push)

- [ ] **Step 1:** `pnpm test` passes; full processes build: zero warnings.
- [ ] **Step 2:** Coverage: every link annotation from the PDF (inventory count) appears somewhere in `docs/processes` (script it); every Nick note from the inventory appears verbatim.
- [ ] **Step 3:** Images: `git diff --stat origin/main -- docs/processes/img` shows only renders/diagrams we made; `grep -rn "!\[" docs/processes | grep -v "img/"` is empty.
- [ ] **Step 4:** Every Claude-written page has `draft: true`.
- [ ] **Step 5:** Open the built site locally (`/tmp/processes/index.html`) and click through: home → each family → a page → related → artist → back.
- [ ] **Step 6:** `git log --oneline origin/main..` and `git status`: everything committed on `docs/processes-wiki`, **nothing pushed**. Report to Luke: the branch, page count, the screenshot markers, and anything left uncertain.
