# Wiki "Suggest an edit" and "checked by bosny" buttons: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two links to every wiki page: "Suggest an edit", and "bosny: mark as checked", which is handled by a robot. Add a public stamp and a progress count.

**Architecture:** GitHub issue forms take the input. A workflow on `issues: opened` runs a small Node script that edits a page's frontmatter, commits, and starts the deploy. The build script reads the new `checked:` field to show the stamp, the links, the count and ✓ marks.

**Tech Stack:** Node ESM, `yaml`, vitest, pandoc, GitHub Actions, issue forms.

**Spec:** `docs/superpowers/specs/2026-12-06-processes-wiki-buttons-design.md` (read it: it fixes the URLs, the form fields, the workflow steps and the comment wording).

## Global Constraints

- Public name `bosny`, lowercase. Allowed stamp account: `bosny`.
- Repo: `LukeAndersonTrocme/plotlab`. Labels: `wiki-suggestion`, `wiki-checked`.
- Stamp text: `✓ Checked by [bosny](https://www.bosnyart.com) on 12 December 2026.`, with an English long date and no leading zero.
- Progress text: `N of M pages checked by bosny.`
- The issue body and title never appear inside `${{ }}` in a `run:` script. Pass them through `env:`.
- `checked:` can parse as a string (YAML 1.2) or a `Date`. Accept both. Reject anything that isn't a real `YYYY-MM-DD` date.
- Never commit `.superpowers/`. Don't push anything. Merging is a later step that Luke approves.

## Review Focus

- **`checked:` with a bad value** (`checked: yes`, `checked: 2026-13-40`): the build warns, the page stays a draft and the link still shows. Task 2 test.
- **A page already checked gets stamped again:** `markChecked` returns the text unchanged, and the workflow commits nothing but still comments and closes. Task 1 test (idempotent). Task 3 step logic.
- **A page title with `&`, `#` or spaces:** the link URLs stay valid (`encodeURIComponent`). Task 2 test.
- **A stamp issue for a path outside `docs/processes`** (`../../README.md`): rejected by the regex before any file read. Task 3 inline validation, and Task 1's CLI refuses paths not under `docs/processes/`.
- **Frontmatter with `#` comment lines or a `draft: true  # note` line:** comments are kept, and the draft line is removed. Task 1 test.

---

### Task 1: `mark-checked.mjs`

**Files:**
- Create: `packages/web/scripts/mark-checked.mjs`
- Test: `packages/web/test/mark-checked.test.ts`

**Interfaces:**
- Produces: `export function markChecked(text: string, date: string): string` and a CLI, `node mark-checked.mjs <file> <YYYY-MM-DD>`. The CLI exits 1 with a message if the file is not under `docs/processes/`, the date is invalid, or there is no frontmatter. It prints `changed` or `unchanged`.

- [ ] **Step 1:** Write tests. `markChecked("---\ntitle: A\ndraft: true\n---\nBody", "2026-12-12")` returns `"---\ntitle: A\nchecked: 2026-12-12\n---\nBody"`. An existing `checked: 2026-01-01` is replaced. `draft: true  # note` is removed. `# comment` lines are kept. Applied twice, the output equals the output of one call. Text with no frontmatter throws. The body is never touched, even if it contains `draft: true`.
- [ ] **Step 2:** Run `pnpm vitest run packages/web/test/mark-checked.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement. Edit line by line inside the first `---` block only. Insert `checked:` right after the `title:` line, or at the end of the block when there is no title.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat(processes): mark-checked script for bosny's stamp`.

### Task 2: Build: stamp, links, progress, ✓, guide

**Files:**
- Modify: `packages/web/scripts/processes.mjs`, `docs/processes/processes.css`, `docs/processes/index.md` (add `<!-- GENERATED:progress -->` under the credit paragraph), `docs/processes/README.md` (field table), `docs/processes/_template.md`, `docs/processes/editing.md` (new first section "The two buttons", with 2 `<!-- SCREENSHOT -->` markers, and a note that suggestions are public)
- Test: `packages/web/test/processes.test.ts`

**Interfaces:**
- Produces:
  - `export function checkedDate(page): string | null`: returns `YYYY-MM-DD` or null.
  - `export function isChecked(page): boolean`.
  - `export function longDate(iso: string): string`: `"2026-12-12"` returns `"12 December 2026"`.
  - `export function navLinks(page): string`: the nav Markdown that `build` uses.
  - `draftNote(page)` now returns the `::: checked` block for checked pages.

- [ ] **Step 1:** Write tests:
  - A checked page's `draftNote` contains `✓ Checked by [bosny](https://www.bosnyart.com) on 12 December 2026.` and no `::: draft`, even with `draft: true`.
  - `checked: "2026-12-12"` and `checked: Date` both count as checked.
  - `checked: yes` does not, and `build` warns `checked is not a date`.
  - `navLinks` for an unchecked draft page includes `Suggest an edit` and `bosny: mark as checked` with `template=wiki-checked.yml` and `page=tone%2Fa.md`.
  - A checked page, and a page without a draft flag, have no checked link but still have Suggest.
  - A title `A & B #1` is encoded in the URL.
  - `GENERATED:progress` shows `1 of 2 pages checked by bosny.` for one checked page and one draft page.
  - `family-list` puts ` ✓` after checked pages only.
- [ ] **Step 2:** Run `pnpm vitest run packages/web/test/processes.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement. Add a `.checked` CSS rule (green, the same shape as `.draft`). Then edit the docs files listed above.
- [ ] **Step 4:** Run `pnpm test`. Expected: all pass. Run `node packages/web/scripts/processes.mjs --out /tmp/pw`. Expected: 46 pages, zero warnings, and the home page shows `0 of M pages checked by bosny.`
- [ ] **Step 5:** Commit `feat(processes): checked stamp, suggest/check links, progress count`.

### Task 3: Issue forms and the stamp workflow

**Files:**
- Create: `.github/ISSUE_TEMPLATE/wiki-suggestion.yml`, `.github/ISSUE_TEMPLATE/wiki-checked.yml`, `.github/workflows/wiki-checked.yml`
- Modify: `docs/processes/README.md` (a short "How the buttons work" note for Luke: labels, the robot, how to test, `CHECKERS`)

**Interfaces:**
- Consumes: the CLI from Task 1. Field id `page` in both forms, as the URLs from Task 2 expect.

- [ ] **Step 1:** Write both forms exactly as the spec's "Issue forms" section describes. Field ids: `page`, `change`, `source`, `note`.
- [ ] **Step 2:** Write the workflow as the spec's "The stamp workflow" section describes:
  - permissions `contents: write, issues: write, actions: write`
  - concurrency `wiki-checked` with `cancel-in-progress: false`
  - `if: contains(github.event.issue.labels.*.name, 'wiki-checked')`
  - `CHECKERS: bosny`
  - Parse the body from `env` in a Node or bash step. Take the line after `### Page`, trimmed. Validate it with `^[a-z0-9-]+(/[a-z0-9-]+)?\.md$` and an existence check.
  - Get the date from `github.event.issue.created_at`, as the first 10 characters.
  - Use `gh issue comment`, `gh issue close`, `gh issue close --reason "not planned"`, `gh workflow run deploy.yml --ref main`, with `GH_TOKEN: ${{ github.token }}`.
  - Run a failure step `if: failure()` that comments with the run URL.
- [ ] **Step 3:** Run `actionlint` if it is installed (`brew install actionlint` is fine). Expected: no errors. Otherwise parse each YAML file with `node -e "require('yaml').parse(...)"`.
- [ ] **Step 4:** Simulate locally. Run the parse-and-validate logic on a sample issue-form body, for example `### Page\n\ntone-as-marks/stippling.md\n\n### Note\n\n_No response_`, and on `../../README.md`. Expected: the first passes, the second is rejected.
- [ ] **Step 5:** Commit `feat(processes): issue forms and stamp workflow for the wiki buttons`.

## After the merge (Luke, with Claude)

1. Run `gh label create wiki-suggestion` and `gh label create wiki-checked` before the first test.
2. Luke submits one suggestion and checks that it arrives labelled and assigned.
3. A stamp from Luke's account is refused, which tests the refusal.
4. bosny stamps one page. Check the commit, the redeploy, the stamp on the page and the count.
