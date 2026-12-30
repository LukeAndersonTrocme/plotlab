import { isVisible, type ParamDecl, type ParamDecls } from "@plotlab/engine";

/**
 * Settings that fold under "More settings" in a step card: random seeds, per-band
 * tables and params marked `advanced`. Everything else is a main setting, shown first. Order follows the declaration.
 */
const isMore = (d: ParamDecl) => d.advanced === true || d.type === "table" || (d.type === "number" && d.seed === true);

export function splitSettings(decls: ParamDecls): { main: string[]; more: string[] } {
  const names = Object.keys(decls);
  return { main: names.filter((n) => !isMore(decls[n]!)), more: names.filter((n) => isMore(decls[n]!)) };
}

/** Whether a card shows a setting: visible, and not one kept only for older recipes that this recipe doesn't use. */
export function isShown(decls: ParamDecls, name: string, values: Record<string, unknown>): boolean {
  const old = decls[name]?.shownWith;
  return isVisible(decls, name, values) && (old === undefined || (values[old] ?? "") !== "");
}
