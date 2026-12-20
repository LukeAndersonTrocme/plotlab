# UI slice 1: main menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Open and the less-used actions one home, a main menu that drops down from the "plotlab" brand, with ⌘O, a Keyboard shortcuts dialog (also on `?`), a drop overlay and a sample banner (#201).

**Architecture:** The pure parts go in `keys.ts` (new shortcuts, the shortcut list) and a new `menu.ts` (recent projects, menu keyboard movement), and get unit tests. The menu itself is a new `MainMenu.tsx`. It gets its actions from `App.tsx` as callbacks, and App holds the hidden file inputs, so ⌘O and the menu share one input. Each move takes the old control away in the same task, so nothing exists twice: the sidebar Open box, the header Reset and Manual buttons, and the bundle section of the Checkpoints panel.

**Tech Stack:** React 18 + TypeScript, Vite, Vitest (pure functions, no DOM), Playwright smoke tests against a production build.

**Spec:** `docs/superpowers/specs/2026-12-20-image-first-ui-design.md` (sections "Main menu", "Polish" items 2, and Constraints). Issue #201, parent #199.

## Global Constraints

- Browser smoke tests run against a production build, never the dev server: `BASE=/plotlab/ pnpm exec vite build`, then `PORT=5299 node smoke/<name>.smoke.mjs` from `packages/web`.
- `pnpm typecheck` and `pnpm test` from the repo root pass after every task.
- Menu order and wording, verbatim from the spec:
  `Open image, SVG or recipe… ⌘O` · `Recent images ▸` · `Open the sample picture` · ── · `Save recipe (.json)` · `Download project bundle (.zip)` · `Open project bundle…` · `Export…` · ── · `Presets…` · `Start over` · ── · `Keyboard shortcuts ?` · `Manual · Processes wiki` · `About plotlab · <version>`.
- No Settings item.
- Sample banner text: `Sample picture · drop an image here, or ⌘O`. Drop overlay text: `Drop to open`.
- `?` opens the shortcuts dialog except while typing in a field.
- Every animation is off under `prefers-reduced-motion`. This slice adds none beyond an optional fade.
- Saved state (projects, checkpoints, bundles, recipe URLs) loads as before.
- Public text says "bosny", never his first name.
- The phone layout (`PhoneViewer`) is unchanged. It keeps its own `OpenBundle` button.
- Each merge needs Luke's yes.

## Review Focus

1. **⌘O inside a text field (the work title):** it still opens plotlab's picker, never the browser's Open File. Tested in Task 1 (`open` while `typing`).
2. **Typing `?` in the title or a number field:** it types a `?`, no dialog. Tested in Task 1. Smoke in Task 4.
3. **Escape in an open menu or submenu:** it closes that level only and puts focus back on what opened it. It must not also close the Checkpoints panel or the preset gallery. Smoke in Task 2.
4. **Recent images with storage off, or with only the current image:** a disabled "No other images yet" row, never an empty submenu or a crash. Tested in Task 2 (`recentProjects` with no saved recipe and with the current id excluded), smoke in Task 2.
5. **Dragging a strip box (not a file) over the window, or a drag that leaves the window:** no "Drop to open" overlay, and no overlay left stuck afterwards. Smoke in Task 5.

---

## File structure

- `packages/web/src/keys.ts` (modify): adds the `open` and `help` shortcuts, `modKey`, and `SHORTCUT_LIST`.
- `packages/web/src/menu.ts` (create): `recentProjects` and `menuStep`, both pure or storage-only.
- `packages/web/src/MainMenu.tsx` (create): the brand button and the drop-down menu, with the Recent images submenu.
- `packages/web/src/ShortcutsDialog.tsx` (create): a modal listing `SHORTCUT_LIST`.
- `packages/web/src/version.ts` (create): `APP_VERSION`, from a Vite `define`.
- `packages/web/vite.config.ts` and `packages/web/src/vite-env.d.ts` (modify, or create the d.ts if it's missing): `__PLOTLAB_VERSION__`.
- `packages/web/src/BundleControls.tsx` (modify): `ExportBundle` becomes `downloadBundle()`, and `OpenBundle` stays for the phone.
- `packages/web/src/CheckpointSidebar.tsx` (modify): the bundle section and `onBundleOpened` prop are removed.
- `packages/web/src/App.tsx` (modify): wires everything up, and removes the Open box, header Reset and Manual link.
- `packages/web/src/PlotPanel.tsx` (modify): adds `id="plot-output"` on the Output section.
- `packages/web/src/styles.css` (modify): menu, dialog, banner and overlay styles; removes the dead `.reset` and `.manual-link` rules.
- `packages/web/test/keys.test.ts`, `packages/web/test/menu.test.ts`: unit tests.
- `packages/web/smoke/main-menu.smoke.mjs` (create). `smoke/layout.smoke.mjs` and `smoke/bundle.smoke.mjs` (modify selectors).
- `docs/manual/en/02-editor.md`, `04-first.md`, `05-howto.md`, `06-reference.md` (modify).

---

### Task 1: Shortcuts in keys.ts (⌘O, ?, the list)

**Files:**
- Modify: `packages/web/src/keys.ts`
- Test: `packages/web/test/keys.test.ts`

**Interfaces:**
- Produces:
  - `type Shortcut = "save" | "checkpoints" | "back" | "forward" | "open" | "help" | "ignore"`
  - `shortcut(e: KeyPress): Shortcut | null`, extended
  - `modKey(platform: string): "⌘" | "Ctrl+"`: "⌘" when `/Mac|iPhone|iPad/` matches the platform string
  - `interface ShortcutRow { keys: string; what: string }`
  - `shortcutList(mod: string): ShortcutRow[]`

- [ ] **Step 1: Write the failing tests** (add to `keys.test.ts`, using its existing `press` helper or one built the same way)

```ts
it("⌘O / Ctrl+O opens, even while typing, and not on key repeat", () => {
  expect(shortcut(press({ key: "o", metaKey: true }))).toBe("open");
  expect(shortcut(press({ key: "o", ctrlKey: true, typing: true }))).toBe("open");
  expect(shortcut(press({ key: "o", metaKey: true, repeat: true }))).toBe("ignore");
  expect(shortcut(press({ key: "O", metaKey: true, shiftKey: true }))).toBeNull();
});
it("? opens the shortcuts, except while typing or in a drop-down", () => {
  expect(shortcut(press({ key: "?", shiftKey: true }))).toBe("help");
  expect(shortcut(press({ key: "?", shiftKey: true, typing: true }))).toBeNull();
  expect(shortcut(press({ key: "?", shiftKey: true, menu: true }))).toBeNull();
  expect(shortcut(press({ key: "?", shiftKey: true, metaKey: true }))).toBeNull();
});
it("modKey: ⌘ on Apple platforms, Ctrl+ elsewhere", () => {
  expect(modKey("MacIntel")).toBe("⌘");
  expect(modKey("iPad")).toBe("⌘");
  expect(modKey("Win32")).toBe("Ctrl+");
  expect(modKey("")).toBe("Ctrl+");
});
it("shortcutList names every shortcut keys.ts and the strip handle", () => {
  const keys = shortcutList("⌘").map((r) => r.keys);
  expect(keys).toEqual(["⌘O", "⌘S", "S", "⌘Z", "⇧⌘Z / ⌘Y", "←  →", "Alt+←  Alt+→", "?"]);
});
```

`what` for each row, in order: "Open an image, SVG, recipe or bundle", "Save a checkpoint", "Show or hide the checkpoints", "Back (undo)", "Forward (redo)", "In the strip: the step before / after", "In the strip: move the step left / right", "These shortcuts". F is not listed: it arrives in slice 3, which adds its row.

- [ ] **Step 2:** Run `pnpm --filter @plotlab/web exec vitest run test/keys.test.ts` (or `pnpm test` from the root). Expected: FAIL, `modKey`/`shortcutList` not exported, and `open`/`help` not returned.

- [ ] **Step 3: Implement.** In `shortcut`, inside the meta/ctrl branch and before the `typing` early return: `if (k === "o" && !e.shiftKey) return e.repeat ? "ignore" : "open";`. Outside it, next to the `s` rule: `if (e.key === "?" && !e.repeat && !e.typing && !e.menu) return "help";`. Shift is implied by "?" and must not block it. Update the file's doc comment to list ⌘O and ?.

- [ ] **Step 4:** Run the same command. Expected: PASS, with the existing keys tests still passing.

- [ ] **Step 5: Commit** `feat(web): ⌘O and ? shortcuts, shortcut list (slice 1)`

---

### Task 2: Main menu, Open in one place

**Files:**
- Create: `packages/web/src/menu.ts`, `packages/web/src/MainMenu.tsx`, `packages/web/src/version.ts`, `packages/web/test/menu.test.ts`, `packages/web/smoke/main-menu.smoke.mjs`
- Modify: `packages/web/vite.config.ts`, `packages/web/src/vite-env.d.ts`, `packages/web/src/App.tsx` (header ~797-845, Design sidebar Open box ~990-995, keydown ~500-515), `packages/web/src/PlotPanel.tsx:196`, `packages/web/src/styles.css`, `packages/web/smoke/layout.smoke.mjs:478,1157`

**Interfaces:**
- Consumes: `shortcut` returning `"open"`, and `modKey` (Task 1).
- Produces:
  - `interface RecentProject { id: ProjectId; name: string; savedAt: number }`
  - `recentProjects(library: Library, currentId: ProjectId | null, limit = 8): Promise<RecentProject[]>`: every project except `currentId`, newest saved recipe first (`getRecipe()?.savedAt`, 0 when none, ties keep `listProjects` order), cut to `limit`. `name` is mapped through the `SAMPLE_NAME` → "Sample picture" rule.
  - `menuStep(count: number, at: number, key: "ArrowDown" | "ArrowUp" | "Home" | "End"): number`: wraps round at either end; `at = -1` (nothing focused) gives 0 for Down/Home and `count-1` for Up/End.
  - `APP_VERSION: string` in `version.ts`: `"<docs/manual/VERSION> · <short sha>"`, for example "0.1 · 5e4301e".
  - `MainMenu` props (Task 3 adds the two bundle props):
    ```ts
    interface MainMenuProps {
      onOpen(): void;                   // clicks the hidden picker
      recent(): Promise<RecentProject[]>;
      onOpenRecent(id: string): void;
      onSample(): void;
      onSaveRecipe(): void;
      onExport(): void;
      onPresets(): void;
      onStartOver(): void;
      onShortcuts(): void;              // Task 4 fills it in; until then, a no-op
      ready: boolean;                   // false: everything except the links is disabled
      mod: string;                      // from modKey(navigator.platform)
    }
    ```
  - In App: `openInput: RefObject<HTMLInputElement>` (`className="open-file"`, the same `accept` as the old sidebar box, plus `.zip`), `openProjectById(id: string): Promise<void>`, `downloadRecipe(): void`.

- [ ] **Step 1: Write the failing unit tests** in `test/menu.test.ts`. Use `memoryLibrary()` from `src/storage/index.ts`: create three projects, set recipes with `savedAt` 100, 300 and none.

```ts
it("recentProjects: newest saved first, current left out, no recipe last", async () => {
  // a: savedAt 100, b: 300, c: no recipe; current = a
  expect((await recentProjects(lib, a.id)).map((p) => p.id)).toEqual([b.id, c.id]);
});
it("recentProjects: limit, and an empty library", async () => {
  expect(await recentProjects(lib, null, 1)).toHaveLength(1);
  expect(await recentProjects(memoryLibrary(), null)).toEqual([]);
});
it("recentProjects names the sample 'Sample picture'", async () => { /* project created with name SAMPLE_NAME */ });
it("menuStep wraps and starts at the ends", () => {
  expect(menuStep(5, 4, "ArrowDown")).toBe(0);
  expect(menuStep(5, 0, "ArrowUp")).toBe(4);
  expect(menuStep(5, -1, "ArrowDown")).toBe(0);
  expect(menuStep(5, -1, "ArrowUp")).toBe(4);
  expect(menuStep(5, 2, "Home")).toBe(0);
  expect(menuStep(5, 2, "End")).toBe(4);
});
```

- [ ] **Step 2:** `pnpm test`. Expected: FAIL, `menu.ts` missing.

- [ ] **Step 3: Implement `menu.ts`.** Make the tests pass, then commit (`feat(web): recent projects and menu keyboard steps`).

- [ ] **Step 4: Version.** In `vite.config.ts`, add `define: { __PLOTLAB_VERSION__: JSON.stringify(version) }`. `version` is the trimmed `docs/manual/VERSION` (read with `readFileSync`, relative to the config file), then ` · `, then the short sha: `process.env.GITHUB_SHA?.slice(0, 7)`, else `git rev-parse --short HEAD` via `execSync` in try/catch, else `"dev"`. Declare `declare const __PLOTLAB_VERSION__: string;` in `vite-env.d.ts`. `version.ts`: `export const APP_VERSION = __PLOTLAB_VERSION__;`.

- [ ] **Step 5: `MainMenu.tsx`.**
  - The button is `<button className="brand" aria-haspopup="menu" aria-expanded={open}>plotlab <span aria-hidden>▾</span></button>`. It replaces `<strong className="brand">`.
  - The panel is `role="menu"`, anchored under the button. Items are `role="menuitem"` buttons, groups are separated by `role="separator"`, and Manual and Processes wiki are two `<a role="menuitem">` (`${BASE_URL}manual/` and `${BASE_URL}processes/`, `target="_blank" rel="noopener"`) on one row.
  - The shortcut hints sit in a right-aligned `<kbd>`: `{mod}O` and `?`.
  - About is a non-interactive `<div className="menu-about">` reading `About plotlab · {APP_VERSION}`.
  - Behaviour:
    - When the menu opens, focus goes to the first enabled item.
    - Arrow, Home and End keys move with `menuStep`, over enabled items only.
    - Escape closes and refocuses the brand button, with `stopPropagation` so nothing else sees it.
    - A click outside or Tab closes it. Choosing an item closes it, then calls the prop.
  - Recent images:
    - It's a `menuitem` with `aria-haspopup="menu"`. Click, Enter or ArrowRight opens a nested `role="menu"` to the right. It calls `props.recent()` when opened, and shows "Loading…" until that resolves.
    - Items are the project names (`title` = the full name), or a disabled "No other images yet".
    - ArrowLeft or Escape closes only the submenu and refocuses its parent item.
  - Styles: a `.main-menu` panel (the existing card background, border and shadow), and `.main-menu [role=menuitem]` rows of about 28 px, full width and left-aligned. When reduced motion is off, the panel fades in over 120 ms (`opacity`, plus a `transform-origin: top left` scale from .98).

- [ ] **Step 6: Wire it into App.**
  - `openInput`: a hidden `<input type="file" className="open-file" hidden>` at the top of `.app`. Its onChange runs `loadFile` and then clears its value. `loadFile` already handles `.json`, images and `.zip`.
  - The keydown handler gets `open: () => openInput.current?.click()`. In modal mode, `open` stays blocked like every key except `save`.
  - `openProjectById(id)`: lift the body of `bundleOpened`'s open step (`library.openProject` → `getSource` → `loadFile(new File([s.bytes], nameOf(p), { type: s.type }))`). `bundleOpened` uses it too. If the id no longer opens, `setNotice("That image isn't in your library any more.")`.
  - `onSample`: `sampleSource(SAMPLE_NAME)`, then `loadFile(new File([bytes], "sample", { type }))`. `"sample"` is the name the app's sample wording keys on (`nameOf`).
  - `downloadRecipe`: the existing `onDownloadRecipe` body, so PlotPanel and the menu share it.
  - `onExport`: `changeView(setMode(viewRef.current, "plot"))`. Then, after the next paint (`requestAnimationFrame`), `document.getElementById("plot-output")` gets `scrollIntoView({ block: "nearest" })`, and its first enabled button is focused. Add `id="plot-output"` to the Output `<section>` in `PlotPanel.tsx`.
  - `onPresets`: `openGallery`. `onStartOver`: `startOver`.
  - `recent`: `library ? recentProjects(library, project?.id ?? null) : Promise.resolve([])`.
- [ ] **Step 7: Remove the old routes.** These are:
  - the sidebar `.card` holding `label.file` (App.tsx ~990-995) and its CSS, if unused elsewhere;
  - the header `button.reset`, and `a.manual-link` with its CSS (styles.css ~222-227, 285, 288).
  The PlotPanel "Download recipe" button stays.

- [ ] **Step 8: Update the smoke selectors.** `layout.smoke.mjs:478` and `:1157`: `aside.side input[type=file]` → `input.open-file`.

- [ ] **Step 9: Write `smoke/main-menu.smoke.mjs`.** Copy the server and `check` scaffolding from `bundle.smoke.mjs`. Use a 1200 × 750 viewport and `acceptDownloads: true`. Checks:
  - The brand button opens a `role=menu` whose item texts, in order, start with "Open image, SVG or recipe…" and contain "Save recipe (.json)", "Export…", "Presets…", "Start over" and "Keyboard shortcuts". The menu has no item matching /Settings/.
  - The header has no `.reset`, and `aside.side` has no `input[type=file]`.
  - Escape closes the menu, and `document.activeElement` is the brand button.
  - Pressing ArrowDown twice from the open menu focuses the second enabled item.
  - Recent images in a fresh browser shows "No other images yet".
  - After `setInputFiles("input.open-file", <a small PNG buffer>)`, Recent images lists "Sample picture".
  - Choosing "Save recipe (.json)" fires a download ending in `.recipe.json`.
  - Choosing "Export…" makes Plot mode pressed, and the focus lands inside `#plot-output`.
  - Pressing Meta+O while focus is in the work title field fires the file chooser (`page.waitForEvent("filechooser")`).
  - "Start over" shows the "Reset to the default recipe" notice.
  - Manual and Processes wiki links have `href`s ending `/plotlab/manual/` and `/plotlab/processes/`.

- [ ] **Step 10: Verify.** Run `pnpm typecheck && pnpm test`. Then, from `packages/web`, run `BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/main-menu.smoke.mjs && PORT=5299 node smoke/layout.smoke.mjs`. Expected: no `FAIL` lines, exit 0.

- [ ] **Step 11: Commit** `feat(web): main menu from the brand; Open, Reset and Manual move into it (slice 1)`

---

### Task 3: Bundles move into the menu

**Files:**
- Modify: `packages/web/src/BundleControls.tsx`, `packages/web/src/CheckpointSidebar.tsx:96-111,190-196`, `packages/web/src/MainMenu.tsx`, `packages/web/src/App.tsx`, `packages/web/smoke/bundle.smoke.mjs`, `packages/web/smoke/main-menu.smoke.mjs`, `packages/web/src/styles.css`

**Interfaces:**
- Consumes: `MainMenu`, `openProjectById` and `openInput` (Task 2).
- Produces:
  - `downloadBundle(project: ProjectStore, leaveOutSource: boolean): Promise<string>`: exports, downloads, and resolves to the existing success notice. Errors reject with the existing "Couldn't export this project: …" text as an `Error` message. It replaces the `ExportBundle` component, which is deleted.
  - New `MainMenu` props: `onDownloadBundle(leaveOut: boolean): void`, `onOpenBundle(): void`, `canBundle: boolean` (false when there's no project).
  - App: `bundleInput` ref, a second hidden `<input type="file" className="open-bundle" accept=".zip,application/zip,application/x-zip-compressed" hidden>`, whose onChange runs `loadFile` (it already opens `.zip` through `openBundleFile` → `bundleOpened`).

- [ ] **Step 1:** In `smoke/bundle.smoke.mjs`, replace the Checkpoints-panel export with the menu:
  - open the brand menu and click "Download project bundle (.zip)", waiting for the download;
  - for the bare bundle, tick the menu's "Leave out the source image" `menuitemcheckbox` first.
  Add to `main-menu.smoke.mjs`: `.ckpt-sidebar .bundle-btn` count is 0 after opening Checkpoints, and `input.open-bundle` exists. Build and run both. Expected: FAIL.
- [ ] **Step 2: Implement.**
  - The menu's bundle group: "Download project bundle (.zip)", then directly under it a `role="menuitemcheckbox"` "Leave out the source image" with `aria-checked`. Choosing the checkbox toggles it and keeps the menu open. Its state lives in `MainMenu`, and its title is the old checkbox's title.
  - "Open project bundle…" calls `onOpenBundle` (`bundleInput.current?.click()`). Without a library, `loadFile` already says `STILL_LOADING`.
  - Delete the `<section className="bundle">` from `CheckpointSidebar`, with its imports and the `onBundleOpened` prop and its doc lines. Delete the now-dead `.bundle-export` and `.bundle-leave` CSS, but keep `.bundle-btn` and `.bundle-file`, which `PhoneViewer`'s `OpenBundle` uses.
- [ ] **Step 3: Verify.** `pnpm typecheck && pnpm test`, then build and run `bundle.smoke.mjs` and `main-menu.smoke.mjs`. Expected: no FAIL.
- [ ] **Step 4: Commit** `feat(web): project bundles move from Checkpoints into the main menu (slice 1)`

---

### Task 4: Keyboard shortcuts dialog and ?

**Files:**
- Create: `packages/web/src/ShortcutsDialog.tsx`
- Modify: `packages/web/src/App.tsx`, `packages/web/src/styles.css`, `packages/web/smoke/main-menu.smoke.mjs`

**Interfaces:**
- Consumes: `shortcutList`, `modKey` and `trapTab` (keys.ts), and the `"help"` shortcut (Task 1). Fills in `MainMenu.onShortcuts`.
- Produces: `ShortcutsDialog(props: { mod: string; onClose(): void })`.

- [ ] **Step 1: Smoke first.** Add these checks to `main-menu.smoke.mjs`, then build, run and see them FAIL:
  - Pressing `?` on the body opens `[role=dialog][aria-label="Keyboard shortcuts"]`, with 8 rows whose first `kbd` reads "⌘O" or "Ctrl+O".
  - Escape closes it.
  - Typing `?` in the work title field leaves no dialog, and the title's input value ends with "?". Restore the title afterwards with Escape or the field's own cancel.
  - The menu item "Keyboard shortcuts" opens the dialog too.
- [ ] **Step 2: Implement.**
  - The dialog is a modal like `PresetGallery`:
    - `role="dialog" aria-modal="true" aria-label="Keyboard shortcuts"`, over a backdrop that closes it on click;
    - focus moves in when it opens, and Tab is trapped with `trapTab`;
    - Escape closes it, and focus goes back to the element that had it before.
  - Its body is a `<table>` of `<kbd>{keys}</kbd>` and `what`, then a close button "Done".
  - App: a `shortcuts` boolean state. The keydown map gets `help: () => setShortcuts(true)`, and `modal` becomes `gallery !== null || shortcuts`, so the other keys sleep while the dialog is open.
- [ ] **Step 3: Verify.** `pnpm typecheck && pnpm test`, then build and run `main-menu.smoke.mjs`. Expected: no FAIL.
- [ ] **Step 4: Commit** `feat(web): Keyboard shortcuts dialog, from the menu or ? (slice 1)`

---

### Task 5: Drop overlay and sample banner

**Files:**
- Modify: `packages/web/src/App.tsx` (the `.app` drag handlers at ~787-795; `.canvas-frame` children), `packages/web/src/styles.css`, `packages/web/smoke/main-menu.smoke.mjs`

**Interfaces:**
- Consumes: `modKey` (Task 1), `sourceName` and `ready` (App).
- Produces: nothing new for other tasks.

- [ ] **Step 1: Smoke first** (build, run, see FAIL):
  - In a fresh browser on the sample, `.sample-banner` reads `Sample picture · drop an image here, or ⌘O` (or `Ctrl+O`), and is gone after `setInputFiles("input.open-file", png)`.
  - Dispatch `dragenter` on `.app` with a `DataTransfer` carrying a `File` (built in `page.evaluate`): `.drop-overlay` is visible with the text "Drop to open". A `dragleave` back to depth 0 hides it. A `drop` hides it too.
  - Dispatch `dragenter` with a `DataTransfer` holding only the strip's drag type (`STEP_DRAG`'s value, from `strip.ts`): no overlay.
- [ ] **Step 2: Implement.**
  - A `dragDepth` ref and a `dragging` state in App. `onDragEnter`: if `e.dataTransfer.types.includes("Files")`, increment, then set true. `onDragLeave`: decrement, and at 0 set false. `onDrop`: reset to 0 and false. Do this before the existing handling.
  - The overlay `<div className="drop-overlay" aria-hidden="true">Drop to open</div>` sits inside `.canvas-frame` while `dragging`. It has `pointer-events: none`, a dashed accent outline and a translucent paper background.
  - The banner `<div className="sample-banner">Sample picture · drop an image here, or {mod}O</div>` shows inside `.canvas-frame` when `ready && sourceName === "sample" && !dragging`. It's pinned top-centre, small, muted, with `pointer-events: none`.
- [ ] **Step 3: Verify.** `pnpm typecheck && pnpm test`, then build and run `main-menu.smoke.mjs` and `layout.smoke.mjs`. Expected: no FAIL.
- [ ] **Step 4: Commit** `feat(web): drop overlay and sample banner (slice 1)`

---

### Task 6: Manual pages

**Files:**
- Modify: `docs/manual/en/02-editor.md:25,63`, `docs/manual/en/04-first.md:11`, `docs/manual/en/05-howto.md:56,209-215`, `docs/manual/en/06-reference.md:57`

- [ ] **Step 1:** Run `grep -n "Open image\|Reset\|Export project\|Open a bundle\|Manual\|Checkpoints panel" docs/manual/en/*.md`, and confirm the list above is complete.
- [ ] **Step 2: Rewrite each mention.**
  - Opening is now through the **plotlab ▾** menu: **Open image, SVG or recipe…** (⌘O), or by dropping a file.
  - Reset is now **Start over** in that menu.
  - Bundles are **Download project bundle (.zip)** and **Open project bundle…** in that menu. On a phone, **Open a bundle…** stays where it was.
  - In 02-editor's top-bar list, add one line on the menu and the **?** Keyboard shortcuts.
  - Keep each section number (§) reference valid.
- [ ] **Step 3: Verify.** Run `pnpm --filter @plotlab/web manual` (or `node scripts/manual.mjs` from `packages/web`). Expected: it builds without errors. Then grep again: no "Open a bundle…" outside the phone line, and no "↺ Reset".
- [ ] **Step 4: Commit** `docs(manual): main menu replaces Open box, Reset and bundle buttons (slice 1)`
