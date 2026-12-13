# plotlab ↔ processes wiki links (design)

Status: Luke handed the how to Claude on 2026-12-08 ("do your best, we can tweak later"). Every
choice below is Claude's call.

## Intent

plotlab is meant to be a tool, a teaching resource and a reference at once. bosny and Luke want
the app and the processes wiki to point at each other:
- someone reading about a process can try it in the app with one click;
- someone using a step in the app can find where it comes from.

## Goals

1. **Wiki → app.** A wiki page can name presets in frontmatter (`presets: [stipple, tsp-line]`).
   The page then shows a "Try it in plotlab" box, linking each preset by its title to
   `/plotlab/?preset=<id>`.
2. **The app opens a preset from the URL.** On startup, `?preset=<id>` applies that preset
   through the normal preset path: the current work is saved as a checkpoint first, so nothing
   is lost. Then the parameter is removed from the address bar, so a reload doesn't apply it
   again. An unknown id shows a notice: `No preset called "<id>".`
3. **App → wiki.** A step's help panel ends with "In the processes wiki:" followed by links to
   every wiki page whose `plotlab:` field names that step. The links open in a new tab. A step
   with no wiki page shows nothing.
4. **Content.** Add `presets:` (and `plotlab:` where a step clearly covers the page) to the wiki
   pages whose "In plotlab" section names a preset or step.

## Non-goals

- Writing the "Analog history" paragraphs. They stay "To be written with bosny".
- Links from the wiki to individual settings, or into a recipe mid-way.
- Showing wiki pages inside the app.

## Decisions

- `plotlab:` may be a single step id or a list. `presets:` is a list of preset ids.
- **Preset titles.** The wiki build reads the id/title pairs from
  `packages/steps/src/presets.ts` with a regex, so the build stays plain Node with no TypeScript.
  A vitest test checks that the regex finds exactly the ids and titles of the real `presets`
  export, so drift fails CI. An unknown preset id in the wiki gives a build warning and no link.
  An unknown `plotlab:` step id also warns, checked against the folders in
  `packages/steps/src/`.
- **Link from the wiki to the app** is relative, so it works on any deploy base: from
  `processes/a/b.html` it is `../../?preset=<id>`.
- **App → wiki map.** `packages/web/scripts/wiki-links.mjs` generates
  `packages/web/src/wikiLinks.generated.ts` (`Record<stepId, {title, path}[]>`) from the docs
  frontmatter, reusing `collectPages` from `processes.mjs`. The file is committed, and a vitest
  test fails when it is out of date, the same pattern as `help.generated.ts`. Help links are
  `processes/<path>.html`, resolved against the app's base URL.
- The help panel renders the links as React elements below the Markdown. The Markdown renderer
  is unchanged.

## Testing

Unit tests cover:
- the URL helper (`presetFromUrl`);
- the Try box Markdown, unknown-id warnings and the relative link;
- the drift guard for the preset regex;
- the freshness of the generated map;
- the help panel showing the links, or none.
