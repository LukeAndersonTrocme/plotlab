import type { KeyValue, Mode } from "./view.ts";

export type Bar = "top" | "side" | "strip";
/** `true` = hidden. Page has no strip, so its `strip` stays `false`. */
export type BarsHidden = Record<Mode, Record<Bar, boolean>>;

export const BARS_KEY = "plotlab:bars";

const MODES: readonly Mode[] = ["design", "page", "plot"];
const BARS: readonly Bar[] = ["top", "side", "strip"];

/** The bars a mode can have on screen. */
export const barsOf = (mode: Mode): Bar[] => (mode === "page" ? ["top", "side"] : ["top", "side", "strip"]);

export const noneHidden: BarsHidden = {
  design: { top: false, side: false, strip: false },
  page: { top: false, side: false, strip: false },
  plot: { top: false, side: false, strip: false },
};

export function toggleBar(s: BarsHidden, mode: Mode, bar: Bar): BarsHidden {
  return { ...s, [mode]: { ...s[mode], [bar]: !s[mode][bar] } };
}

/** Make sure one bar of one mode is shown (Export… and the setup chip land in a mode whose bar may be hidden). */
export function showBar(s: BarsHidden, mode: Mode, bar: Bar): BarsHidden {
  return s[mode][bar] ? toggleBar(s, mode, bar) : s;
}

/** Any bar showing: hide them all. None showing: show them all. Bars not in `present` stay as they are. */
export function toggleAll(s: BarsHidden, mode: Mode, present: readonly Bar[]): BarsHidden {
  if (present.length === 0) return s;
  const hide = present.some((b) => !s[mode][b]);
  const next = { ...s[mode] };
  for (const b of present) next[b] = hide;
  return { ...s, [mode]: next };
}

/** What this device remembered; anything missing or malformed reads as shown. */
export function readBars(storage: KeyValue | null): BarsHidden {
  const out: BarsHidden = { design: { ...noneHidden.design }, page: { ...noneHidden.page }, plot: { ...noneHidden.plot } };
  try {
    const raw = storage?.getItem(BARS_KEY);
    if (!raw) return out;
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) return out;
    for (const m of MODES) {
      const entry = (data as Record<string, unknown>)[m];
      if (typeof entry !== "object" || entry === null) continue;
      for (const b of BARS) {
        const v = (entry as Record<string, unknown>)[b];
        if (typeof v === "boolean") out[m][b] = v;
      }
    }
  } catch {
    // Unreadable or blocked storage: every bar shows.
  }
  return out;
}

export function writeBars(storage: KeyValue | null, s: BarsHidden): void {
  try {
    storage?.setItem(BARS_KEY, JSON.stringify(s));
  } catch {
    // Private windows and blocked storage: the choice just isn't remembered.
  }
}
