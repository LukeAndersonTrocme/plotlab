# Processes wiki: "Suggest an edit" and "checked by bosny" buttons

Status: approved by Luke 2026-12-06 (approach A; ships with the wiki in one public PR).

## Intent

bosny (GitHub user `bosny`, already a collaborator on `LukeAndersonTrocme/plotlab`) is new to
GitHub. Luke wants him to improve the wiki with as little GitHub as possible:

1. **Suggest an edit:** click a button on a page, type what should change, send it. Luke (or
   Claude, when Luke asks) folds it into the page.
2. **Sign off:** click a button to say "I've checked this page and it's correct". The page then
   shows a public stamp, and the home page shows how much of the wiki bosny has checked.

Being seen to vouch for the pages is also part of bosny's credit (see the credit design,
`2026-12-06-processes-wiki-credit-design.md`).

## Goals

- Each wiki page has a **Suggest an edit** link. It opens a GitHub issue form with the page already
  filled in and one required text box. Submitting it creates an issue labelled `wiki-suggestion`.
- Each page that is not yet checked has a **bosny: mark as checked** link. It opens a one-click
  GitHub issue form (page prefilled, optional note) labelled `wiki-checked`.
- A GitHub Actions workflow handles `wiki-checked` issues. If the author is `bosny`, it marks
  the page as checked, commits to `main`, redeploys the site, comments with a link to the page and
  closes the issue. Anyone else gets a polite comment, and the issue is closed as "not planned".
- A checked page shows **"✓ Checked by bosny on 12 December 2026."** where the draft note was.
- The home page shows **"N of M pages checked by bosny"**. Family lists put a ✓ after checked pages.
- The existing **Edit this page** link stays, for direct edits.
- The editing guide (`docs/processes/editing.md`) gets a short first section on the two buttons.

## Non-goals

- A text box inside the wiki page itself (approach C, rejected: it needs a login system or a server
  secret).
- Automatic application of suggestions. Luke integrates them by hand.
- Taking a stamp away when a checked page is edited later. A page stays checked until someone removes
  the `checked:` line.
- Stamps from anyone but bosny.

## Anti-goals

- bosny never has to edit frontmatter, YAML or Markdown to sign off.
- A stamp can never come from another account, and issue text can never run as code in the workflow.
- A failed stamp must never break the site or leave `main` half-edited.

## Constraints

- **Public issues.** The repo is public, so suggestions and stamps are public issues. Luke accepted
  a public stamp; tell bosny that suggestions are public too (in the editing guide).
- **Issue forms only work from the default branch.** The forms and workflow do nothing until this
  branch is merged to `main`, so the end-to-end test happens after the merge.
- **Robot pushes don't trigger workflows.** A push made with `GITHUB_TOKEN` does not start
  `deploy.yml`. The workflow must start the deploy itself with `gh workflow run deploy.yml --ref main`.
  `workflow_dispatch` is the documented exception. This needs `actions: write`.
- The repo's default workflow token is read-only, so the workflow declares
  `permissions: { contents: write, issues: write, actions: write }`.
- `main` has no branch protection today, so the robot can push directly. If Luke adds protection
  later, change step 4 to open a PR that Luke merges. (Builder-check call: a direct push is today's
  design.)
- The issue body is untrusted. Never put `${{ github.event.issue.body }}` or the title inside a `run:`
  script. Pass them through `env:`. Accept the page only if it matches
  `^[a-z0-9-]+(/[a-z0-9-]+)?\.md$` and the file exists under `docs/processes/`.
- No new runtime dependencies. The build script already uses `yaml`.

## Approaches considered

- **A. GitHub issue forms + a robot workflow for stamps (chosen).** It matches "type it and ship it
  off", and the account check makes the stamp unforgeable. The cost is a workflow to build and test.
- **B. bosny edits frontmatter in the web editor.** Nothing to build, but a typo breaks the stamp,
  and it asks him to learn the settings block.
- **C. Buttons and a text box inside the page.** Smoothest for him, but a static site would need
  OAuth or a server secret to write to GitHub. Too much to build and to secure.

## The design

### Frontmatter

- New field `checked: YYYY-MM-DD` (the date bosny signed off).
- A page is **checked** when `checked` is a valid date. A checked page shows no draft note, even if
  `draft: true` is still present. The robot removes the `draft` line anyway.
- Document `checked` in `docs/processes/README.md`'s field table and in `_template.md` (as a comment).

### Links on each page

The top nav line becomes:

`Home · Artists · Sources · Edit this page · Suggest an edit · bosny: mark as checked`

The last link appears only on pages that carry `draft: true` and are not checked. These are the same
pages the progress count covers, so `editing.md` and other pages without a draft flag never get it.
(Builder-check call.) URLs (encode every value):

- Suggest: `https://github.com/LukeAndersonTrocme/plotlab/issues/new?template=wiki-suggestion.yml&title=Suggestion: <title>&page=<path>`
- Checked: `https://github.com/LukeAndersonTrocme/plotlab/issues/new?template=wiki-checked.yml&title=Checked: <title>&page=<path>`

`<path>` is the page path relative to `docs/processes/`, for example `tone-as-marks/stippling.md`.
Issue forms prefill a field from a query parameter with the field's `id`.

### Issue forms (`.github/ISSUE_TEMPLATE/`)

- `wiki-suggestion.yml`: name "Suggest a wiki edit", label `wiki-suggestion`, assignee
  `LukeAndersonTrocme`. Fields: `page` (input, required), `change` (textarea, required, "What should
  change? Paste the new wording, a link, or describe the problem."), `source` (textarea, optional,
  "Where is this from? (optional)").
- `wiki-checked.yml`: name "Mark a wiki page as checked", label `wiki-checked`. Fields: `page`
  (input, required), `note` (textarea, optional). The form's description says "Only bosny's account
  can do this."
- Create both labels in the repo before the first test, with `gh label create`. A form silently
  drops a label that doesn't exist, and then the workflow never fires.

### The stamp workflow (`.github/workflows/wiki-checked.yml`)

- Trigger: `issues: [opened]`. Run only when the issue has the `wiki-checked` label.
- Concurrency group `wiki-checked`, not cancelled, so two stamps queue rather than collide.
- Allowed accounts: an env list, `CHECKERS: bosny`.
- Steps:
  1. If the author is not in `CHECKERS`: comment "Only bosny can mark wiki pages as checked. To suggest
     a change, use *Suggest an edit* on the page." Close as not planned. Stop.
  2. Read the `page` value from the issue body. The issue-form body has `### Page` followed by the
     value. Validate it as above. If it's invalid: comment saying which page could not be found, leave
     the issue open, and stop.
  3. Run `node packages/web/scripts/mark-checked.mjs docs/processes/<page> <YYYY-MM-DD>`. Use the date
     the issue was opened, in UTC.
  4. If the file changed: commit as `github-actions[bot]` with the message
     `docs(processes): bosny checked <page> (#<n>)`. Use no `Closes` trailer, because it would close
     the issue before the deploy step and break the failure rule below. Then `git pull --rebase`
     and push to `main`. If the file did not change (already checked), skip the commit.
  5. Run `gh workflow run deploy.yml --ref main`.
  6. Comment "Thanks! <page title> is marked as checked. The site updates in a few minutes: <page
     URL>" and close the issue.
  - On any failure after step 2, comment "Something went wrong; Luke will look at it" with a link to
    the run, and leave the issue open.

### `mark-checked.mjs`

`markChecked(text: string, date: string): string` (exported), plus a CLI wrapper.

- It edits only the frontmatter block, line by line, so comments and order are kept. It removes the
  `draft:` line and sets `checked: <date>`, replacing an existing `checked:` line or adding it after
  `title:`.
- It throws (exit 1) if the file has no frontmatter block. The workflow then reports a failure.
- It must be idempotent.

### Build script (`processes.mjs`)

- `draftNote(page)` returns the stamp for checked pages:
  `::: checked\n✓ Checked by [bosny](https://www.bosnyart.com) on 12 December 2026.\n:::`
  Use the English long date. Add a `.checked` style in `processes.css`: green, the same shape as
  `.draft`.
- The nav gains the two new links, as above.
- New generated marker `<!-- GENERATED:progress -->` on `index.md` gives "N of M pages checked by
  bosny." M counts pages with `draft: true` or a `checked` date. N counts checked pages.
- `family-list` lines get a ` ✓` after checked pages.
- A `checked:` value that isn't a valid date gives a warning, and the page counts as not checked.

### Editing guide

Add a new first section, "The two buttons", to `editing.md`:

- **Suggest an edit:** what happens, that it's public, and that Luke folds it in.
- **bosny: mark as checked:** press it once you've read a page and are happy with it. The stamp
  appears in a few minutes.

Add two `<!-- SCREENSHOT -->` markers. Keep the existing "edit directly" sections below.

## Testing

- Unit tests (vitest): `markChecked` (removes draft, adds or replaces checked, keeps comments,
  idempotent, throws without frontmatter); `draftNote` stamp text and date format; nav links present or
  absent, with encoded URLs; progress count; family-list ✓; invalid-date warning.
- Workflow: lint with `actionlint` if available. The end-to-end test happens after the merge to
  `main`: Luke submits one suggestion, then bosny stamps one page (or Luke temporarily adds himself to
  `CHECKERS`, and a non-bosny attempt confirms the refusal).

## Left to the builder

The exact comment wording beyond what is quoted here, the CSS colours, how the workflow parses the
issue body (a small inline script that reads env vars), and whether `actionlint` runs in CI.
