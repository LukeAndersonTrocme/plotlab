import type { Recipe } from "@plotlab/engine";

/** Everything but the labels, to tell a real change from a rename. A pen's library link is a label too (#221). */
const look = ({ title: _t, preset: _p, edited: _e, ...rest }: Recipe) => JSON.stringify({ ...rest, inks: rest.inks.map(({ penId: _id, ...ink }) => ink) });

/** Only the title, preset, edited mark or a pen's library link changed: nothing to run again. */
export const labelOnlyChange = (prev: Recipe, next: Recipe) => look(prev) === look(next);

/**
 * The next recipe, marked edited when it changes anything but the title after a preset.
 * Picking a preset (a new `preset`) starts clean. The flag lives in the recipe, so Back to
 * the preset's own state clears it again.
 */
export function markEdited(prev: Recipe, next: Recipe): Recipe {
  // Edits never clear "edited", so a clean recipe after an edited one is the preset picked again.
  if (!next.preset || next.edited || next.preset !== prev.preset || (prev.edited && next.edited === false)) return next;
  return look(prev) === look(next) ? next : { ...next, edited: true };
}

/** What the top bar shows: the title (Untitled without one) and whether it has been edited. */
export function titleLine(r: Recipe): { title: string; edited: boolean } {
  return { title: r.title?.trim() || "Untitled", edited: !!r.edited };
}

/** The recipe with a new title; an empty one removes it. */
export function renamed(r: Recipe, title: string): Recipe {
  const t = title.trim();
  if (t === (r.title ?? "")) return r;
  const { title: _old, ...rest } = r;
  return t ? { ...rest, title: t } : rest;
}
