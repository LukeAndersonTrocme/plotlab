# Pen library, part 1: the library. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the pens you own in a library that outlives projects, and use them in Page → Pens.

**Architecture:** Pens and their swatches get two new stores in the browser database, reached through `library.pens`. Pure functions in `penLibrary.ts` turn library pens into page pens and back, compare them, and read and write the export file. A page pen is a copy that remembers its library pen by an optional `penId` on `Ink`.

**Tech Stack:** TypeScript, React 18, IndexedDB, Vitest with fake-indexeddb, Playwright smokes against a production build.

**Spec:** `docs/superpowers/specs/2026-12-29-pen-library-design.md`, sections "Library", "Data" and "Parts" item 1. Issue #221. Parts 2 (pens through Cell dither) and 3 (Suggest) get their own plans, written once this part is built.

## Global Constraints

- No existing recipe's output changes. Golden tests pass without `pnpm golden:approve`.
- "Nothing updates by itself": editing or deleting a library pen never changes a recipe.
- "The recipe keeps its own colour and width, so it works without the library."
- Pens and swatches are stored separately. Version 1 writes one swatch per pen: `solid`, `typed`, paper empty (any paper).
- `RECIPE_SCHEMA_VERSION` goes from 4 to 5 with a silent upgrader. The database goes from version 2 to 3.
- "If the browser can't store anything, the library works until reload and says so."
- Engine code has no DOM or Node-only APIs. Widths are mm.
- The UI uses GLOSSARY words and makes sense to a non-programmer. Public text says "bosny", never his first name.
- Don't hard-code "plotlab" in the export file's format or name.
- `pnpm typecheck && pnpm test && pnpm build` pass from the repo root before any "done".
- Smokes run from `packages/web` against a production build: `BASE=/plotlab/ pnpm exec vite build`, then `PORT=5299 node smoke/<name>.smoke.mjs`.
- Work on `feat/221-pen-library`. Pushing, pull requests, issue comments and merging each need Luke's yes, with the exact text shown first.

## Review Focus

1. **Typing a width goes through "0" and "0."** on the way to "0.4". The library must not save 0, and the field must not jump. Test in Task 4.
2. **Importing the wrong file** (a recipe, a damaged pen file, one from a newer version). A plain message appears and the library is unchanged. Test in Task 2.
3. **Opening someone else's recipe** whose `penId` isn't in your library. It draws the same, with no warning, and the pen offers "Save to library". Tests in Tasks 1 and 2.
4. **Adding a library pen that is already on the page,** or after removing another pen. No duplicate pen, and no reused ink id. Test in Task 2.
5. **Linking a pen to the library after a slow plot has finished.** The plot stays done, because `penId` doesn't affect the drawing. Test in Task 1.

## File structure

| File | Responsibility |
|---|---|
| `packages/engine/src/types.ts`, `recipe.ts`, `pipeline.ts` | `Ink.penId`, schema 5, cache key |
| `packages/web/src/storage/types.ts` | `LibraryPen`, `Swatch`, `PenEntry`, `PenStore` |
| `packages/web/src/storage/indexeddb.ts`, `memory.ts` | The two adapters' pen stores |
| `packages/web/src/penLibrary.ts` (new) | Pure functions; no storage, no React |
| `packages/web/src/PenLibraryDialog.tsx` (new) | The library screen |
| `packages/web/src/PagePanel.tsx`, `App.tsx`, `styles.css` | Page pens and wiring |
| `packages/web/smoke/pens.smoke.mjs` (new) | The whole flow in a browser |

---

### Task 1: A page pen can remember its library pen

**Files:**
- Modify: `packages/engine/src/types.ts` (`Ink`), `packages/engine/src/recipe.ts` (`RECIPE_SCHEMA_VERSION`, `SILENT_UPGRADES`, `UPGRADERS`, `readInks`), `packages/engine/src/pipeline.ts` (`inkKey` in `runFrom`)
- Test: `packages/engine/test/upgrade.test.ts`, `packages/engine/test/chisel.test.ts` (its cache test at about line 75 is the pattern to follow)

**Interfaces:**
- Produces: `Ink.penId?: string`; `RECIPE_SCHEMA_VERSION === 5`.

- [ ] **Step 1: Write the failing tests**

In `upgrade.test.ts`, reusing the `v3` recipe there. Also change the existing `toBe(4)` to `toBe(RECIPE_SCHEMA_VERSION)`.

```ts
describe("schema v4 → v5: a pen's link to the library", () => {
  const v4 = { ...v3, schemaVersion: 4 };
  it("older recipes upgrade silently, with no link", () => {
    const { recipe, warnings } = loadRecipe(v4, createRegistry());
    expect(recipe.schemaVersion).toBe(5);
    expect(recipe.inks[0]).not.toHaveProperty("penId");
    expect(warnings).toEqual([]);
  });
  it("keeps a link to a pen this library may not have, without a warning", () => {
    const raw = { ...v4, schemaVersion: 5, inks: [{ id: "a", color: "#111111", penId: "pen-x" }, { id: "b", color: "#222222", penId: 7 }] };
    const { recipe, warnings } = loadRecipe(raw, createRegistry());
    expect(recipe.inks[0]!.penId).toBe("pen-x");
    expect(recipe.inks[1]).not.toHaveProperty("penId");
    expect(warnings).toEqual([]);
  });
});
```

(Move `v3` to file scope so both blocks can use it.)

In `chisel.test.ts`, beside the test that a tip change keeps the plot step cached: `it("linking a pen to the library keeps the plot step done")`. Run the recipe, run it again with `penId: "pen-x"` on the ink, and assert that the plot step's result has `cached === true`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/engine/test/upgrade.test.ts packages/engine/test/chisel.test.ts`
Expected: FAIL (schema is 4, `penId` is dropped, `cached` is false).

- [ ] **Step 3: Implement**

- `Ink`: `/** The library pen this one was copied from. A link only: output never depends on it. */ penId?: string;`
- Upgrader 4 only sets `schemaVersion: 5`. Add 4 to `SILENT_UPGRADES` and extend its comment.
- `readInks` keeps `penId` when it is a non-empty string.
- `inkKey` leaves out `penId` as it does `tip`.

- [ ] **Step 4: Run every test**

Run: `pnpm typecheck && pnpm test`
Expected: PASS, golden files untouched (`git status` shows no golden changes).

- [ ] **Step 5: Commit** `feat(engine): a pen can remember its library pen; recipe schema 5 (#221)`

---

### Task 2: Library pens as plain data

**Files:**
- Modify: `packages/web/src/storage/types.ts`
- Create: `packages/web/src/penLibrary.ts`
- Test: `packages/web/test/penLibrary.test.ts`

**Interfaces:**
- Consumes: `Ink.penId` (Task 1); `withTip` from `ChiselTip.tsx`; `newInkId` moved here from `PagePanel.tsx`.
- Produces, in `storage/types.ts` (exported through `storage/index.ts`):

```ts
/** A pen you own (GLOSSARY: Library pen). Its colour lives in its swatches. */
export interface LibraryPen {
  id: string;
  name: string;
  /** Nominal width; for a chisel tip, the thinnest line. */
  widthMm: number;
  notes: string;
  tip?: ChiselTip;
  /** When it or its swatches were last edited (ms). Import keeps the newest. */
  updatedAt: number;
}
/** What a pen looks like on paper: solid, or as parallel lines at one spacing. */
export interface Swatch {
  id: string;
  penId: string;
  /** Empty = any paper. */
  paper: string;
  mark: "solid" | "lines";
  /** Only for lines. */
  spacingMm?: number;
  /** Lower-case #rrggbb. */
  color: string;
  source: "typed" | "measured";
}
export interface PenEntry { pen: LibraryPen; swatches: Swatch[] }
```

- Produces, in `penLibrary.ts`:

```ts
export function newPenEntry(v: { name: string; color: string; widthMm: number; notes?: string; tip?: ChiselTip; id?: string }, now: number): PenEntry;
export function solidColor(e: PenEntry): string;
/** With a new solid colour, name, width, notes or tip (null = round), stamped `now`. */
export function editPen(e: PenEntry, v: Partial<{ name: string; color: string; widthMm: number; notes: string; tip: ChiselTip | null }>, now: number): PenEntry;
export function newInkId(inks: Ink[]): string;
/** The page's pens with this library pen added; the same array when it is already there. */
export function addToPage(inks: Ink[], e: PenEntry): Ink[];
/** Uses the ink's own `penId` when it has one, so a shared recipe's link starts working. */
export function entryFromInk(ink: Ink, now: number): PenEntry;
/** Colour, width or tip differ (the name and mix don't count). */
export function differs(ink: Ink, e: PenEntry): boolean;
/** The ink with the library's colour, width and tip. */
export function updateFromLibrary(ink: Ink, e: PenEntry): Ink;
/** A usable width in mm from typed text, or undefined. */
export function parseWidthMm(text: string): number | undefined;
export function penFile(entries: PenEntry[]): string;
/** Throws an Error with a plain message; never returns part of a file. */
export function parsePenFile(text: string): PenEntry[];
export function mergePens(ours: PenEntry[], theirs: PenEntry[]): { put: PenEntry[]; added: number; updated: number; kept: number };
```

- [ ] **Step 1: Write the failing tests**

```ts
const black = newPenEntry({ name: "Sharpie", color: "#1A1A1A", widthMm: 0.4, notes: "light pressure" }, 100);

it("a new pen has one typed solid swatch, for any paper", () => {
  expect(black.swatches).toEqual([{ id: expect.any(String), penId: black.pen.id, paper: "", mark: "solid", color: "#1a1a1a", source: "typed" }]);
  expect(solidColor(black)).toBe("#1a1a1a");
});
it("adding to the page copies the pen, once", () => {
  const page: Ink[] = [{ id: "ink-2", name: "B", color: "#000000", mix: "multiply", widthMm: 0.5 }];
  const added = addToPage(page, black);
  expect(added[1]).toEqual({ id: expect.any(String), name: "Sharpie", color: "#1a1a1a", mix: "multiply", widthMm: 0.4, penId: black.pen.id });
  expect(new Set(added.map((i) => i.id)).size).toBe(2);
  expect(addToPage(added, black)).toBe(added);
});
it("notices a different colour, width or tip, not a different name or mix", () => {
  const ink = addToPage([], black)[0]!;
  expect(differs({ ...ink, name: "x", mix: "normal", color: "#1A1A1A" }, black)).toBe(false);
  expect(differs({ ...ink, widthMm: 0.5 }, black)).toBe(true);
  expect(differs({ ...ink, color: "#222222" }, black)).toBe(true);
  expect(differs({ ...ink, tip: { widthMm: 3, angleDeg: 45 } }, black)).toBe(true);
});
it("updating from the library keeps the page pen's id, name and mix, and drops a tip the library pen lacks", () => {
  const ink: Ink = { ...addToPage([], black)[0]!, id: "ink-9", name: "mine", mix: "normal", widthMm: 1, tip: { widthMm: 3, angleDeg: 45 } };
  expect(updateFromLibrary(ink, black)).toEqual({ id: "ink-9", name: "mine", mix: "normal", color: "#1a1a1a", widthMm: 0.4, penId: black.pen.id });
});
it("saving a page pen keeps a link it came with", () => {
  const ink: Ink = { id: "ink-1", name: "Red", color: "#c8102e", mix: "multiply", widthMm: 0.3, penId: "theirs" };
  expect(entryFromInk(ink, 5).pen).toMatchObject({ id: "theirs", name: "Red", widthMm: 0.3, updatedAt: 5 });
});
it("reads only usable widths", () => {
  expect(["0.4", "0,4", "", "0", "0.", "-1", "abc", "11"].map(parseWidthMm)).toEqual([0.4, 0.4, undefined, undefined, undefined, undefined, undefined, undefined]);
});
it("editing the colour changes the solid swatch and leaves measured lines alone", () => {
  const lines: Swatch = { id: "s2", penId: black.pen.id, paper: "Bristol", mark: "lines", spacingMm: 0.8, color: "#808080", source: "measured" };
  const e = editPen({ ...black, swatches: [...black.swatches, lines] }, { color: "#333333" }, 200);
  expect(solidColor(e)).toBe("#333333");
  expect(e.swatches[1]).toEqual(lines);
  expect(e.pen.updatedAt).toBe(200);
});
it("the export file round-trips", () => expect(parsePenFile(penFile([black]))).toEqual([black]));
it.each([
  ["not json", "{", /isn't a pen library file/],
  ["a recipe", JSON.stringify({ schemaVersion: 5, steps: [] }), /isn't a pen library file/],
  ["a newer file", JSON.stringify({ kind: "pens", version: 2, pens: [] }), /newer version/],
  ["a pen without a width", JSON.stringify({ kind: "pens", version: 1, pens: [{ ...black, pen: { ...black.pen, widthMm: 0 } }] }), /Sharpie/],
  ["a pen without a solid colour", JSON.stringify({ kind: "pens", version: 1, pens: [{ ...black, swatches: [] }] }), /Sharpie/],
  ["the same pen twice", JSON.stringify({ kind: "pens", version: 1, pens: [black, black] }), /twice/],
])("refuses %s", (_n, text, message) => expect(() => parsePenFile(text)).toThrow(message));
it("merging adds new pens and takes the newer copy; a tie keeps ours", () => {
  const newer = editPen(black, { name: "newer" }, 200), older = editPen(black, { name: "older" }, 50), tie = editPen(black, { name: "tie" }, 100);
  const other = newPenEntry({ name: "Red", color: "#c8102e", widthMm: 0.3 }, 1);
  expect(mergePens([black], [newer, other])).toEqual({ put: [newer, other], added: 1, updated: 1, kept: 0 });
  expect(mergePens([black], [older])).toEqual({ put: [], added: 0, updated: 0, kept: 1 });
  expect(mergePens([black], [tie]).put).toEqual([]);
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/web/test/penLibrary.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the signatures above**

- Ids come from `crypto.randomUUID()`. A blank name becomes "Pen". Widths are above 0 and at most 10 mm, the Page field's maximum.
- The file is `{ "kind": "pens", "version": 1, "pens": PenEntry[] }`, indented. `parsePenFile` checks every pen before returning any and reads tips with the engine's `readTip` (export it from the engine index if it isn't). It ignores unknown keys, and it rejects a swatch whose `penId` isn't its pen's or a `lines` swatch without a positive spacing. The messages name the pen.

- [ ] **Step 4: Run and pass**, same command, then `pnpm typecheck`.

- [ ] **Step 5: Commit** `feat(web): library pens and swatches as plain data (#221)`

---

### Task 3: Keep pens in the browser

**Files:**
- Modify: `packages/web/src/storage/types.ts`, `indexeddb.ts`, `memory.ts`
- Test: `packages/web/test/storage.test.ts`

**Interfaces:**
- Consumes: `PenEntry` (Task 2).
- Produces: `readonly pens: PenStore` on `Library`:

```ts
/** The pens you own, shared by all projects. Not part of the project folder (ADR 0014). */
export interface PenStore {
  /** By name, ignoring case. */
  list(): Promise<PenEntry[]>;
  /** Adds or replaces these pens, each with all its swatches, all or nothing. */
  put(entries: PenEntry[]): Promise<void>;
  delete(id: string): Promise<void>;
}
```

- [ ] **Step 1: Write the failing tests**

In the contract block, so both adapters run them:

```ts
const pen = (id: string, name: string, ...colors: string[]): PenEntry => ({
  pen: { id, name, widthMm: 0.4, notes: "", updatedAt: 1 },
  swatches: colors.map((color, i) => ({ id: `${id}-${i}`, penId: id, paper: "", mark: "solid", color, source: "typed" })),
});
it("keeps pens with their swatches, apart from projects", async () => {
  const lib = await open();
  expect(await lib.pens.list()).toEqual([]);
  await lib.pens.put([pen("2", "red", "#ff0000"), pen("1", "Black", "#000000", "#111111")]);
  expect((await lib.pens.list()).map((e) => e.pen.name)).toEqual(["Black", "red"]);
  // Replacing a pen replaces its swatches, and only its own.
  await lib.pens.put([pen("1", "Black", "#222222")]);
  expect(await lib.pens.list()).toEqual([pen("1", "Black", "#222222"), pen("2", "red", "#ff0000")]);
  const { id } = await lib.createProject(src("a.png", 1));
  await lib.deleteProject(id);
  await lib.pens.delete("1");
  expect(await lib.pens.list()).toEqual([pen("2", "red", "#ff0000")]);
});
it("returns copies of pens", async () => {
  const lib = await open();
  const e = pen("1", "Black", "#000000");
  await lib.pens.put([e]);
  e.pen.name = "changed";
  (await lib.pens.list())[0]!.swatches[0]!.color = "#ffffff";
  expect(await lib.pens.list()).toEqual([pen("1", "Black", "#000000")]);
});
```

In the IndexedDB block:
- `it("upgrades a version 2 database, keeping its projects")`: copy the version 1 upgrade test with `views` added and version 2. Assert that the recipe and view survive, `pens.list()` is `[]`, and a put then works.
- `it("pens survive a reload")`: put with one connection, list with a second.
- `it("saves none of the pens when one can't be saved")`: put a good entry and one whose `notes` is a function (cast). Expect a rejection and an empty list.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run packages/web/test/storage.test.ts`
Expected: FAIL, `lib.pens` is undefined.

- [ ] **Step 3: Implement**

Database `VERSION = 3`. Under `if (e.oldVersion < 3)`, create `pens` (keyPath `id`) and `swatches` (keyPath `id`, index `byPen` on `penId`). Add both to `ALL`. `put` and `delete` clear the pen's swatches through the index, in the same transaction as the pen. Keep a pen's swatches in the order given: store each with its position in a private `order` field and remove it on reading. The memory adapter uses a `Map` and `structuredClone`, cloning every entry before storing any.

- [ ] **Step 4: Run and pass**, same command, then `pnpm typecheck`.

- [ ] **Step 5: Commit** `feat(web): keep library pens in the browser, database version 3 (#221)`

---

### Task 4: The library screen, and pens on the page

**Files:**
- Create: `packages/web/src/PenLibraryDialog.tsx`, `packages/web/smoke/pens.smoke.mjs`
- Modify: `packages/web/src/PagePanel.tsx`, `packages/web/src/App.tsx`, `packages/web/src/styles.css`, `packages/web/package.json` (`"smoke:pens"`, like `smoke:adjust`)

**Interfaces:**
- Consumes: everything from Tasks 2 and 3, `download` from `download.ts`.
- Produces:

```ts
export function PenLibraryDialog(props: {
  pens: PenEntry[];
  /** Library ids of the pens already on the page. */
  onPage: ReadonlySet<string>;
  persistent: boolean;
  onAdd: (e: PenEntry) => void;
  /** Reject with an Error to show its message in the dialog. */
  onPut: (entries: PenEntry[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onClose: () => void;
}): JSX.Element;
// PagePanel gains:
//   pens: PenEntry[]; onOpenPens: () => void; onSavePen: (e: PenEntry) => Promise<void>
```

- [ ] **Step 1: Write the failing smoke**

`pens.smoke.mjs`, with the server and `check` set-up of `adjust.smoke.mjs`. In one browser context it checks, in order:

1. Page → Pens has **From library**. Clicking it opens a dialog named "Pen library", which says there are no pens yet.
2. **New pen** adds a row. Set the name to "Sharpie black" and the colour to `#1a1a1a`. In the width field, type `0`, then `0.`, then `0.4`: the field shows exactly what was typed each time. Press Enter.
3. **Add to page** puts it in Page → Pens at 0.4 mm. The dialog's button then reads "On the page" and is disabled.
4. After a page reload, the library still has the pen and the page pen is still there.
5. Changing the page pen's width to 0.6 shows "Differs from your library" and **Update from library (0.4 mm, #1a1a1a)**. Clicking it restores 0.4 and removes the message. **Back** brings back 0.6.
6. **+ Add pen**, then **Save to library** on that pen: the library lists two pens and the button goes away.
7. **Export** downloads `pens.json`. Delete both pens in the library (the first click on **Delete** changes it to "Delete for good?"). The page's pens are unchanged and draw as before. **Import** the file: "Added 2 pens".
8. Importing a file containing `{}` shows "This isn't a pen library file", and the library still has 2 pens.
9. Escape closes the dialog and focus returns to **From library**.

- [ ] **Step 2: Run it and see it fail**

Run, from `packages/web`: `BASE=/plotlab/ pnpm exec vite build && PORT=5299 node smoke/pens.smoke.mjs`
Expected: FAIL at check 1.

- [ ] **Step 3: Build the dialog**

- Follow `ShortcutsDialog.tsx` for the backdrop, focus, `trapTab` and Escape. Include inputs in the Tab trap.
- Each row has colour, name, width, notes, a chisel tip switch with its two fields as on the page, **Add to page** and **Delete**.
- Fields keep their own draft and save on blur or Enter, as `BudgetField` does. An unusable width returns to the saved one on blur. Save the colour on blur, not on every movement of the picker.
- After an import, say "Added 2 pens, updated 1, kept 3 of yours", leaving out zeros. If all are zero, say "The file has no pens."
- When `persistent` is false: "This browser isn't saving anything, so your pens last until you reload. Export them to keep them."

- [ ] **Step 4: Wire up App and the page**

- `App` holds `pens: PenEntry[]`. It loads them once the library is open, reloads them each time the dialog opens (another tab may have changed them) and after every change. Storage errors go to the dialog's message or `setNotice`.
- Adding, updating and saving a link go through PagePanel's existing `onChange`, so each is one Back step. Adding uses `addToPage`.
- Under each pen on the page:
  - linked, found and `differs`: "Differs from your library", with the Update button showing the library's width and colour, plus "chisel tip" or "round tip" when the tip differs;
  - no link, or a link to a pen not in the library: **Save to library**, which stores `entryFromInk` and then sets `penId`;
  - linked and the same: nothing.
- The library controls show for every output target, because Cell dither will use these pens for digital targets too.

- [ ] **Step 5: Run the smokes and tests**

Run: `pnpm typecheck && pnpm test && pnpm build` from the root. Then, from `packages/web`, the build command above with `pens.smoke.mjs` and `layout.smoke.mjs`.
Expected: all pass. If `layout.smoke.mjs` fails, run it on `origin/main` too before deciding the cause.

- [ ] **Step 6: Commit** `feat(web): a pen library, and picking its pens on the page (#221)`

---

### Task 5: Manual, glossary and decision record

**Files:**
- Modify: `docs/manual/en/05-howto.md` ("Set up the paper and pens" → **Pens**), `docs/manual/en/06-reference.md` (the **Pens** row, and pen files under downloads and file types), `GLOSSARY.md`, `docs/adr/0014-project-folder-format-and-storage.md`, `CHANGELOG.md` (Unreleased)

- [ ] **Step 1: Write the text**

- Manual: what the library is for; adding, saving, updating; that page pens are copies; moving the library with Export and Import; that the library stays in this browser.
- Glossary: **Library pen** (a pen you own, kept across projects), **Swatch** (the colour a pen gives on a paper, solid or as lines at one spacing), **Pen library**. Note on **Pen** that a page pen can be a copy of a library pen.
- ADR 0014: a dated paragraph like "The view block", saying that pens and swatches are stored per browser in database version 3, outside the project folder and bundle, and move by their own JSON file.
- Changelog: one entry in the style of the others, ending `(#221)`.

- [ ] **Step 2: Check everything**

Run: `pnpm typecheck && pnpm test && pnpm build`, and build the manual as `docs/manual/README.md` says.
Expected: PASS, and the new text appears in the built manual.

- [ ] **Step 3: Commit** `docs: the pen library in the manual, glossary and ADR 0014 (#221)`

---

Then stop. Show Luke the library in the running app before proposing a pull request.
