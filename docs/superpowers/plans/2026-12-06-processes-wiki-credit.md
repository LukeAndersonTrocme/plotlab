# Processes wiki credit for bosny: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Credit bosny visibly on the wiki and replace the old private name with "bosny" in all public text.

**Architecture:** One build-script change (draft wording, a site footer, an old-name warning) plus text edits across `docs/processes/`, the manual front page and the step `help.md` files.

**Tech Stack:** Node ESM build script, vitest, pandoc, Markdown.

**Spec:** `docs/superpowers/specs/2026-12-06-processes-wiki-credit-design.md`

## Global Constraints

- The public name is `bosny`, always lowercase, even at the start of a sentence.
- Links: name → `https://www.bosnyart.com`; Instagram → `https://www.instagram.com/bosny.jpg/`.
- Footer text: `Processes wiki · started by [bosny](https://www.bosnyart.com)`.
- No licence change.
- Never commit `.superpowers/`.

## Review Focus

- Possessive and line-start forms of the old name must become "bosny's" and "bosny", not "Bosny". Task 2's grep checks for `Bosny`.
- The old name inside a URL or a quoted artist name must not be renamed blindly. Task 2 reviews each hit, never a blind `sed`.
- The warning must not fire on look-alike words such as "nickel". Task 1 tests this.

---

### Task 1: Build script: wording, footer, name warning

**Files:**
- Modify: `packages/web/scripts/processes.mjs` (DRAFT_TEXT lines 17-18, `build` nav at line 224)
- Test: `packages/web/test/processes.test.ts` (draftNote tests at lines 156-184)

**Interfaces:**
- Produces: `export function nameWarnings(page): string[]`, which returns a one-item warning saying the page uses the old name and the public name is bosny, when the page's raw source contains the old name as a whole word, else `[]`. `build` adds the result to `warnings`. `export const FOOTER` holds the footer Markdown.

- [ ] **Step 1:** Change the expected strings in the draftNote tests to `Drafted by Claude from the sources below; bosny hasn't checked it yet.` and `Drafted by Claude; bosny hasn't checked it yet.` Add tests: `nameWarnings` returns one warning for a body using the old name and one using its possessive, and none for `"nickel plate"` or `"bosny"`. A built page contains `started by` and `bosnyart.com`.
- [ ] **Step 2:** Run `pnpm --filter @plotlab/web test -- processes`. Expected: the new tests FAIL.
- [ ] **Step 3:** Update DRAFT_TEXT and DRAFT_TEXT_PLAIN, add `nameWarnings` (check the raw file text, which `collectPages` must keep as `page.raw` if it doesn't already), and append `\n::: footer\n${FOOTER}\n:::\n` after the body in `build`. Add a `.footer` rule to `docs/processes/processes.css` (small, muted, top border).
- [ ] **Step 4:** Run the same test command. Expected: PASS.
- [ ] **Step 5:** Commit `feat(processes): credit footer, bosny wording, warn on the old name`.

### Task 2: Rename and credit in the content

**Files:**
- Modify: every file under `docs/processes/` that contains the old name (`grep -rlw` for it); `packages/steps/src/*/help.md` (13 files); `docs/manual/en/00-front.md`; `README.md` (only where it mentions the wiki).
- Regenerate: `packages/steps/src/help.generated.ts` with `pnpm --filter @plotlab/steps gen:help`.

- [ ] **Step 1:** Add the credit paragraph under the H1 of `docs/processes/index.md`: "Started by [bosny](https://www.bosnyart.com) ([Instagram](https://www.instagram.com/bosny.jpg/)). The wiki is built from his research collection and his own notes on how these processes work. Claude drafted the explanations from the sources on each page, and Luke edited them." Replace the old "This is <old name>'s collection" sentence accordingly. Add "started by bosny" to the wiki link line in `00-front.md`.
- [ ] **Step 2:** Replace every use of the old name with "bosny" (possessive to "bosny's"), reading each hit in context.
- [ ] **Step 3:** Run a whole-word grep for the old name and for `Bosny` over `docs/processes packages/steps/src docs/manual README.md packages/web/scripts`. Expected: no output, except the name-warning code and its tests in `packages/web/scripts`.
- [ ] **Step 4:** Run `pnpm -r test` and `pnpm --filter @plotlab/web processes -- --out /tmp/pw-check`. Expected: all tests pass, 46 pages, zero warnings.
- [ ] **Step 5:** Commit `docs(processes): credit bosny and use his public name`.
