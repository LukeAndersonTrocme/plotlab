/**
 * The few icons the editor draws itself: small inline SVGs in the text colour, sized to the
 * text (1em). Slice 7 swaps the set; until then they all live here.
 */
const base = { width: "1em", height: "1em", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, "aria-hidden": true } as const;

/** ⓘ: a circle with an i, for "more about this". */
export function IconInfo() {
  return (
    <svg {...base} className="icon-svg">
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 7.2v4.3" strokeLinecap="round" />
      <circle cx="8" cy="4.9" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}
