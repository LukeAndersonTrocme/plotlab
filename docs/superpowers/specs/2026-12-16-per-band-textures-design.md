# Per-band textures (#119): design

Approved by Luke 2026-12-16. Parent: #104. Follows General Fill (#117, PR #172).

## Why

bosny wants a general Fill: shapes with a texture inside each. The default is the same texture
everywhere, with darkness setting density. He also wants to choose a texture per band, for example
solid in the darkest band and lines in the lightest. Test prints on the GCC Expert II are on
2026-12-18, and experimental features go on the public site.

## Goals

- Each tone band in one Fill step can use its own texture: lines, dots, single dot, solid, or paper (blank).
- Old recipes load and draw exactly as before.
- A preset shows it off.

## Non-goals and anti-goals

- No chain of steps inside each shape (decided in #104).
- No new textures: dither, Turing and stipple come in #120 and use the same dropdown.
- Not ink-layer settings. The issue text points at ADR 0009's per-layer settings, but bands are
  features inside one layer, so those settings can't tell bands apart.

## Approaches

1. **Texture column in Fill's "Per-band settings" table (picked).** Table columns get a type, number
   or choice. One row holds everything about a band. This touches the engine, the web table and the CLI help.
2. Separate per-band texture param. The engine stays unchanged, but a band's settings end up in two
   places. With no list-type table, it would be a clumsy text box like `5:solid`.
3. Split bands into ink layers upstream and use per-layer settings. This breaks band numbering and
   cross-hatching, and each band becomes a separate pen pass. Rejected.

## Design

**Engine: choice columns.** `TableColumn` becomes number (as today) or choice
(`{ type: "choice", label, options: [{ value, label }] }`). A column with no `type` is a number
column, so existing declarations still work. Table values become `Record<string, Record<string, number | string>>`.
`resolveParams` checks choice cells against their options: an unknown value is dropped and reported as an
issue. The CLI help lists a choice column's values.

**Engine: show/hide.** `visibleWhen` gains an optional `orColumn: { param, column }`. A setting is
visible if `values[visibleWhen.param]` is in `equals` *or* any row of that table has a value in
`equals` for that column. Fill's kind-keyed params use `orColumn: { param: "overrides", column: "texture" }`.

**Web.** The table cell for a choice column is a `<select>` with a blank "–" option. "+ Override a band"
still seeds the first column.

**Fill v5.**
- Add a `texture` column to `overrides`, with options Lines, Dots, Single dot, Solid and Paper. A blank
  cell means the band uses `kind`.
- The table is visible for every `kind`.
- A band's spacing and angle overrides apply to whichever texture it uses, including Solid's zigzag angle.
- Band 1 with an explicit texture row is drawn even when "Leave the lightest band as paper" is on
  (Claude's call: you added the row on purpose). Paper draws nothing, but "Draw band outlines" still draws.
- Cross-hatch (cumulative): a lines or dots band also draws every lighter lines or dots band, each in its
  own texture. Solid, Single dot and Paper bands draw only themselves and add nothing to darker bands.
- Migrate from v4: params unchanged, note "Fill can now use a different texture per band; nothing changes
  for this recipe."

**Preset "Mixed bands".** Built on Topographic hatching. Darkest band Solid, lightest inked band Dots,
the rest Lines. It gets a golden case on A6, and `gallery.test.ts` is updated.

**Help.** `help.md` gets a paragraph on per-band textures, then `gen:help` is run.

## Left to the builder

- Where the per-band texture lookup lives (a small `bandTexture(level, p)` next to `bandPattern` is the obvious place).
- The exact band numbers in the preset, picked after seeing the render.
- Every existing Fill golden's embedded recipe changes (version 5). The drawn paths must stay identical, and the commit must say so.
