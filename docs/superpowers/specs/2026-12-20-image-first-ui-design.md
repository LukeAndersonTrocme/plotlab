# Image-first UI: decluttering, main menu, motion and polish

Date: 2026-12-20. Status: design approved in conversation with Luke (2026-12-19/20). Prototype (private): https://claude.ai/artifact/AGDU3B29bUVi2AMQ6roM16, round 2.

## Intent

On the laptop Luke plots from (a MacBook Neo, window about 1200 × 750), the drawing got well under half the screen. Design mode gave it about 15%. The rest went to:

- a canvas header that wraps to three rows;
- the same numbers shown up to four times;
- tall thumbnail cards;
- sidebar buttons and help paragraphs that push the sliders below the fold.

Luke also couldn't find "Open image" even after looking for it.

The goal: **the image gets as much of the screen as possible, toolbars get out of the way easily, and no space goes to a few words of label.** Alongside that, the app should feel like a solid product: small, consistent touches, and motion that helps you follow what's happening.

Audience is unchanged from PRD #66: students and experts, laptop first, progressive disclosure.

## Goals

1. Win back screen space in all three modes (Design, Page, Plot) without losing any feature.
2. Let each of the three bars slide away (top bar, right sidebar, bottom strip), and let it come back just as easily.
3. Give Open and the other less frequent actions one easy-to-find home: a main menu.
4. Add a set of small product touches (listed under Polish below).

## Non-goals

- New plotting features. Follow the plot (#188, PR #198) merges before this work and is restyled, not redesigned.
- The phone layout (PhoneViewer). It stays as it is, apart from what shared CSS changes.
- A ⌘K command palette and onboarding tours (both considered and dropped).
- Hold-to-confirm. It's deferred to #195 (GCC direct Send), the first action that is really costly. Reset, removing a step and restoring a checkpoint can all be undone, and Send only saves a file.

## Anti-goals (failure even if it works)

- Bars that move on their own: hover-reveal was rejected because sidebar sliders are used constantly in Design.
- A feature that becomes hard to find: anything moved must have a visible route (menu, ⋯, ⓘ or tooltip).
- Motion that slows work down or ignores `prefers-reduced-motion`.
- Breaking saved state: projects, checkpoints, bundles and recipe URLs must load as before.

## Approaches considered

- **A. Vertical slices, one merge and deploy each (chosen).** Each slice ships on its own and Luke checks it on the Neo. For a few days the app mixes the old and new looks.
- **B. One branch behind a `?ui=new` flag.** Nothing half-finished goes live, but it means one big merge and testing everything at once.
- **C. Rewrite the shell and port the panels into it.** Most rework for the least gain. Dropped.

## Decided layout (Luke)

### Top bar: one line, never wraps

```
plotlab ▾ · <title> · ← → · Presets · [Design|Page|Plot] · ─── · <setup chip> · Live · Save · Checkpoints
```

- **"plotlab ▾" opens the main menu** (below). It replaces the plain `<strong>` brand.
- **The setup chip** is the one place for the time, with an ⓘ for the "traced order" caveat, and the stroke count. That removes the stats row over the canvas.
- **Presets stays** in the bar, and is also in the menu.
- **Live stays** in the bar and starts on, as now.
- **Moved into the menu:** Reset, the Manual link, the bundle controls and the "?" link.
- **When the window is narrow,** the title truncates before any button does.

### Main menu (drops down from "plotlab")

```
Open image, SVG or recipe…      ⌘O
Recent images                   ▸   (Library projects, most recent first)
Open the sample picture
──
Save recipe (.json)                 (same action as Plot's Download recipe, now also here)
Download project bundle (.zip)      (moved from the checkpoint sidebar)
Open project bundle…                (moved)
Export…                             (goes to Plot mode's Output)
──
Presets…
Start over                          (Reset)
──
Keyboard shortcuts              ?
Manual · Processes wiki
About plotlab · <version>
```

- **Open has one home:** this menu, plus ⌘O, plus dropping a file anywhere (that already works). The sidebar "Open image…" box (`App.tsx` ~990) is removed.
- **While the sample picture is showing,** a small banner on the canvas reads "Sample picture · drop an image here, or ⌘O".
- **No Settings item for now (Luke, 2026-12-20).** A newly opened image already carries over the current recipe, paper and plotter included, so a default-paper setting would only matter on first launch, Start over and the sample. It comes back when there's a real app-wide setting to hold.
- **Keyboard shortcuts** is a dialog listing the shortcuts in `keys.ts`, plus ⌘O, F, ? and the strip's ←/→ and Alt+←/→. Pressing ? opens it too, except while typing in a field.

### Edge knobs (layout A)

- **Each bar has a small knob on its inner edge:** top bar, right sidebar, and bottom strip (the strip only in modes that have one). Clicking a knob slides its bar away, and the canvas grows into the space. Clicking again brings the bar back.
- **F toggles all the bars** in the current mode, except while typing. If any bar is showing, F hides them all; otherwise it shows them all.
- **Which bars are hidden is remembered per mode** (Design, Page, Plot) in localStorage, and survives a reload.
- **The knobs are buttons:** keyboard-focusable, with aria-labels and aria-expanded.
- **While the top bar is hidden,** its knob stays at the very top edge. Nothing else floats over the image except the floating tool row.

### Canvas

- **No stats row and no "Result" label.** "Viewing: <name>" shows only when it says something: viewing one pen, or an earlier stage.
- **A floating tool row** sits at the canvas's bottom-left. It holds icon toggles for Preview as exported, Show pen-up travel and Show source underneath, then the zoom controls (− slider + %). In Design, the row starts with Viewing <step>, Show final and Compare. Each toggle has a tooltip giving its full name.

### Design mode

- **Sidebar:** the step's name and ? · Pin · ⋯, a one-line description, then the settings right away.
  - The ⋯ menu holds Switch off, Branch from here, Move left/right and Remove.
  - When Remove is greyed out, its reason shows as a tooltip or popover, not as a paragraph that's always showing.
  - "Step N of M · All steps" moves to the bottom.
- **Strip:** about a third of today's height.
  - Cards are smaller, and the step's category colour shows only as the card's top edge.
  - The instruction line and the colour key go behind ⓘ.
  - Thumbnails −/+ stays, so you can make the cards bigger.

### Page mode

- **Help text moves behind ⓘ:** the custom-size hint, "Working at … mm per pixel" and the machine descriptions.
- **Settings you rarely change fold under "More":** working detail, chisel tip, blend mode and screen angles. A pen's extra settings go behind its own ⋯.
- **Machine** becomes one slim segmented switch, followed by the plotter select.
- **Target:** the Page sidebar fits without scrolling at 1200 × 750, with More closed and one pen.

### Plot mode

- **Sidebar:** Time (big number, then the breakdown) · Watch it plot (including Follow the plot) · Output.
- **Output** becomes Send to plotter plus one "Download ▾" menu (SVG, PNG, recipe, Copy as CLI command). Step timings stays a fold.
- **Passes** become a slim row of chips, each with a small thumbnail, the ink, the line count and the time.
- **Target:** Output is fully visible at 1200 × 750 with Follow the plot turned off.

## Motion

Every animation here is switched off under `prefers-reduced-motion` (`styles.css` already has a block for it).

- **Pill glide:** the highlight in Design/Page/Plot slides to the chosen mode. The same goes for the other segmented switches: one lane/all lanes, Linked/Independent, Portrait/Landscape and Machine.
- **Origin-aware menus:** the main menu, the step ⋯, Download ▾, the setup chip's popover and the "+" step picker each grow out of the button that opened them.
- **Knob slide:** a bar and the canvas animate together (about 250 ms).
- **Stale-dim handoff:** while recomputing, the step-strip thumbnails, the preset gallery and the canvas keep their old image, dimmed, then crossfade to the new one. There's no grey skeleton. This extends the existing failed-run dim (`styles.css:130`).
- **Button to progress:** Export and Send turn into their own progress bar while busy, and so do the slow steps (Stroke order/TSP, Turing) on their card. This reuses `RunProgress` (`Progress.tsx`).
- **Numbers ease:** the time estimate and the stroke count count over to their new value (about 300 ms) instead of jumping.

## Polish

1. **Undo in toasts after anything big:** "Step removed · Undo", "Started over · Undo", "Restored <checkpoint> · Undo". This uses the existing toast (`App.tsx:233`) and history.
2. **Drop overlay:** when a file is dragged over the window, the canvas shows "Drop to open". This is on top of the existing drop handler (`App.tsx:740`).
3. **Tab title and icon:** the title reads "<work title> · plotlab". The tab icon shows a progress ring while a long run is going, and a dot when one finishes while the tab is in the background.
4. **Spacing and type:** one 4 px spacing grid and one small type scale across every panel, set as CSS custom properties.
5. **One icon set,** such as Lucide, replacing ad-hoc glyphs (◱ ↝ ◧ ⓘ ⋯ ▾ ↻ and so on). Icons are inline SVG with no runtime dependency, or a pinned package if the build already handles one.
6. **Tooltips show the shortcut,** for example "Checkpoints · S" and "Back · ⌘Z". One tooltip component with one delay.
7. **Cursor readout:** while the pointer is over the paper, the floating row shows the paper coordinates in mm (x, y from the top-left of the paper). This helps with #196.
8. **Quiet "saved" tick:** after a checkpoint is saved, a tick fades in next to the title, in place of a toast.
9. Easing numbers is listed under Motion above.

## Slices (approach A)

Each slice is an issue and a PR, deployed after Luke says yes.

- **0. Independent of the layout,** and can run first:
  - (a) stale-dim handoff;
  - (b) button to progress.
- **1. Main menu:** ⌘O, the drop overlay, the sample banner, the Keyboard shortcuts dialog and ?, Save recipe, Recent images. The sidebar Open box is removed, and the bundle controls and Reset move into the menu.
- **2. Top bar and canvas trims:** the one-line top bar, the stats in the chip, the floating tool row, and "Result" removed.
- **3. Edge knobs:** F, per-mode memory, and the pill glide on the mode switch.
- **4. Design sidebar and strip:** the step ⋯ menu, the Remove reason as a tooltip, the slim strip.
- **5. Page sidebar:** ⓘ hints, the More fold, the slim Machine switch.
- **6. Plot sidebar:** Download ▾ and slim passes, restyling Follow the plot.
- **7. Visual pass:** the spacing grid, the type scale and the icon set.
- **8. Small touches:** Undo toasts, shortcut tooltips, tab title and icon, the mm readout, easing numbers, the saved tick, and the origin-aware menus everywhere.

## Constraints

- **Browser smoke tests run against a production build,** never the dev server. Run `BASE=/plotlab/ pnpm exec vite build`, then the smoke script from `packages/web`. `smoke/layout.smoke.mjs` already checks top-bar clipping and is the place to add the 1200 × 750 targets above.
- **Tests:** `pnpm typecheck`, `pnpm test` from the repo root.
- **Merges to main need Luke's yes each time.** After a deploy, he hard-refreshes (⌘⇧R).
- **Public text says "bosny,"** never his first name.
- **The manual** (`docs/manual/`) describes the UI. Each slice updates the pages it makes wrong.

## Calls made after the builder check (Claude's, for Luke to check)

- **Undo in toasts is Back.** For a recipe change (removing a step, Start over), the toast's Undo calls the existing `back()`, and the toast disappears at the next edit. For "Restored <checkpoint>", Undo restores the automatic "Before restoring …" checkpoint, because a restore can switch the image and Back can't undo that.
- **Notices get a slim line, not a float.** The over-budget warning, run warnings, "N layers aren't lines yet" and `setNotice` messages show in one line at the top of the canvas area, and only when there's something to say. The line pushes the image down rather than covering it, and a long message expands on click. The over-budget alert keeps `role="alert"`. The "working…" and "low-res preview" indicators become a small spinner or mark in the setup chip.
- **Pen changes and metres** live in the chip's ⓘ popover and in Plot's Time panel.
- **The setup chip** keeps paper, pen dots, machine and time, and gains the stroke count. Clicking the chip still jumps to Page mode; only its ⓘ opens a popover (the caveat, metres, pen changes).
- **The rest of the view bar.** The layer chips, ink panels and "Showing only <pen> · All pens" appear as a second line of the floating tool row, only when they apply. While Compare is on, its controls replace the floating row's contents, with a "Done comparing" button.
- **The Checkpoints panel is not a knob bar.** S opens and closes it as now, and F closes it as well. It overlays from the right, over the sidebar, whether or not the sidebar is hidden.
- **The image's file name stays** after the title, in muted text. It's the first thing to truncate, with the full name in a tooltip.

## Left to the builder

- Exact sizes, timing curves and the icon set's package.
- The component structure: a shared Menu/Popover and Tooltip are expected.
- How the knob state is stored in localStorage (key names, schema), as long as missing or broken storage falls back to every bar shown.
- Where "Export…" lands in Plot mode: scroll to it and focus it, or open Download ▾.
- How Recent images reads the Library (`storage/`), and how many it lists (suggested: 8).
