# 14. One project-folder format; storage behind one interface; progressive enhancement

Status: accepted (provisional, 2026-11-13)

## Context
Luke wants to save checkpoints on his phone and look at them on his desktop, to keep
sessions in a folder on disk, and to share "the documentation" so Nick can recreate an
effect. Hosting stays static (no accounts or backend for now), and nobody is sure yet where
the project will go.

## Decision
**One format.** A project is a folder:
```
<project>/
  source.<ext>          the source image (optional in a share; see below)
  recipe.json           current state
  view.json             the view block: pinned steps (later the comparison); not the recipe
  checkpoints/
    <timestamp>-<slug>.json   recipe + name + note + source hash
    <timestamp>-<slug>.png    thumbnail (~160 px capture of the main view)
  README.md             generated: steps and settings in plain words, the CLI command,
                        the plotlab version
```
The **bundle** (`.zip`) is that folder, zipped. The same format serves the desktop
workspace, phone→desktop transfer (export, AirDrop or iCloud Drive, open), and sharing.
The CLI reads the same folder. Opening a bundle **merges** its checkpoints into what's
already there (by id, no overwrite, no duplicates). The bundle includes the source by
default, with a "leave out source image" option (consent, issue #1). Smaller export sizes
(recipe only, outputs only) are export-dialog options over this format.

**One storage interface.** Checkpoints, sources and the current recipe are saved through a
single interface with swappable adapters: IndexedDB (every browser), connected folder
(File System Access API), and later a desktop file system (ADR 0013) or a third-party
store. Sources are stored once, keyed by content hash, and shared by their checkpoints.

**Progressive enhancement.** Every browser, phones included, gets the full editing
workflow: checkpoints, Library, bundle import/export. Chrome-family browsers add the
connected folder and WebSerial plotter control. Capabilities are feature-checked; where
one is missing the UI shows a short note ("Connect a folder: available in Chrome"),
never a broken button. Chrome is the assumed desktop browser for now.

**The view block** (2026-11-26, #71): `view.json` holds what the screen keeps per project:
pinned steps now, the comparison next. It's `{ "version": 1, "pins": [<step id>…] }`, has its
own version, and isn't in `recipe.json` or in checkpoints, so changing it is not a recipe
edit (no Back step, no checkpoint), and a recipe shared alone doesn't carry anyone's
workspace. A reader ignores what it can't read and keeps fields it doesn't know. Device
preferences (the thumbnail size) stay in the browser. The IndexedDB adapter keeps it in a
`views` store (database version 2).

**The pen library** (2026-12-29, #221): the pens someone owns belong to them, not to a project, so
they are kept per browser, outside the project folder and the bundle. `Library.pens` reaches them.
Pens and their swatches are separate records (IndexedDB stores `pens` and `swatches`, database
version 3), so a pen can later hold measured swatches for several papers and line spacings. They move
between devices as their own JSON file, `{ "kind": "pens", "version": 1, "pens": […] }`. A recipe
keeps a full copy of each pen it uses, plus an optional `penId` (recipe schema 5), so it never needs
anyone's library.

## Consequences
- The source image now survives a reload (IndexedDB), fixing the recipe-only autosave.
- A backend or Drive sync can be added as an adapter without changing the format.
- README.md is generated from the recipe, so it can't drift from it.
