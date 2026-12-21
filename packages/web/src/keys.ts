/**
 * The app's keyboard shortcuts, as a pure function of a key press. ⌘ is Ctrl on other systems.
 * - ⌘S / Ctrl+S: save a checkpoint (anywhere, so the browser's Save page never opens).
 * - S: show or hide the checkpoints.
 * - ⌘O: open a file (anywhere, so the browser's Open file never shows).
 * - ?: show the shortcut list.
 * - ⌘Z: Back; ⇧⌘Z or ⌘Y: Forward. Text boxes keep their own undo.
 */
export interface KeyPress {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat: boolean;
  /** Focus is in a text box (letters type, ⌘Z undoes the typing). */
  typing: boolean;
  /** Focus is in a drop-down or inside an open menu (letters pick an option, or belong to the menu). */
  menu: boolean;
}

/** "ignore": swallow the key (stop the browser's own action) and do nothing. */
export type Shortcut = "save" | "checkpoints" | "bars" | "back" | "forward" | "open" | "help" | "ignore";

export function shortcut(e: KeyPress): Shortcut | null {
  const k = e.key.toLowerCase();
  if (e.altKey) return null;
  if (e.metaKey || e.ctrlKey) {
    if (k === "s" && !e.shiftKey) return e.repeat ? "ignore" : "save";
    if (k === "o" && !e.shiftKey) return e.repeat ? "ignore" : "open";
    if (e.typing) return null;
    if (k === "z") return e.shiftKey ? "forward" : "back";
    if (k === "y") return "forward";
    return null;
  }
  if (k === "s" && !e.shiftKey && !e.repeat && !e.typing && !e.menu) return "checkpoints";
  if (k === "f" && !e.shiftKey && !e.repeat && !e.typing && !e.menu) return "bars";
  // "?" is typed with Shift, so Shift must not block it.
  if (e.key === "?" && !e.repeat && !e.typing && !e.menu) return "help";
  return null;
}

/** "⌘" on Apple platforms, "Ctrl+" elsewhere, from `navigator.platform`. */
export function modKey(platform: string): "⌘" | "Ctrl+" {
  return /Mac|iPhone|iPad/.test(platform) ? "⌘" : "Ctrl+";
}

export interface ShortcutRow {
  keys: string;
  what: string;
}

/** The shortcut list shown to people, with `mod` ("⌘" or "Ctrl+") as the modifier. */
export function shortcutList(mod: string): ShortcutRow[] {
  return [
    { keys: `${mod}O`, what: "Open an image, SVG, recipe or bundle" },
    { keys: `${mod}S`, what: "Save a checkpoint" },
    { keys: "S", what: "Show or hide the checkpoints" },
    { keys: "F", what: "Hide or show the bars around the picture" },
    { keys: `${mod}Z`, what: "Back (undo)" },
    { keys: `⇧${mod}Z / ${mod}Y`, what: "Forward (redo)" },
    { keys: "←  →", what: "In the strip: the step before / after" },
    { keys: "Alt+←  Alt+→", what: "In the strip: move the step left / right" },
    { keys: "?", what: "These shortcuts" },
  ];
}

/** Where the key press landed, for `shortcut`. */
export function focusOf(t: EventTarget | null): { typing: boolean; menu: boolean } {
  if (typeof HTMLElement === "undefined" || !(t instanceof HTMLElement)) return { typing: false, menu: false };
  const typing = t.isContentEditable || t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !["range", "checkbox", "radio", "button", "color", "file"].includes(t.type));
  return { typing, menu: t instanceof HTMLSelectElement || !!t.closest('[role="menu"]') };
}

/**
 * A modal dialog's focus trap: where Tab (Shift+Tab: `back`) should go from `active` among the
 * dialog's focusable `items`, or null to let the browser's own Tab do it. Past either end it goes
 * round; from the dialog itself or outside it (`active` not in `items`), it comes back in.
 */
export function trapTab<T>(items: readonly T[], active: T | null, back: boolean): T | null {
  if (items.length === 0) return null;
  const i = active === null ? -1 : items.indexOf(active);
  if (i < 0) return back ? items[items.length - 1]! : items[0]!;
  if (back && i === 0) return items[items.length - 1]!;
  if (!back && i === items.length - 1) return items[0]!;
  return null;
}
