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

/** Preview as exported: a page with its corner folded over. */
export function IconExported(props: { size?: number }) {
  const s = props.size ?? 16;
  return (
    <svg {...base} width={s} height={s} className="icon-svg" strokeLinejoin="round">
      <path d="M3.5 1.75h6l3 3v9.5h-9z" />
      <path d="M9.5 1.75v3h3" />
    </svg>
  );
}

/** Show pen-up travel: a dashed curve, the pen's moves in the air. */
export function IconTravel(props: { size?: number }) {
  const s = props.size ?? 16;
  return (
    <svg {...base} width={s} height={s} className="icon-svg" strokeLinecap="round">
      <path d="M2 12.5C4 4 12 12 14 3.5" strokeDasharray="2 2.2" />
    </svg>
  );
}

/** Show source underneath: two squares, one stacked on the other. */
export function IconSource(props: { size?: number }) {
  const s = props.size ?? 16;
  return (
    <svg {...base} width={s} height={s} className="icon-svg" strokeLinejoin="round">
      <path d="M5.75 10.25h-4v-8.5h8.5v4" />
      <rect x="5.75" y="5.75" width="8.5" height="8.5" />
    </svg>
  );
}

/** A chevron pointing `dir`: an edge knob's glyph, pointing the way its bar will go. */
export function IconChevron(props: { dir: "up" | "down" | "left" | "right"; size?: number }) {
  const s = props.size ?? 16;
  const turn = { up: 0, right: 90, down: 180, left: 270 }[props.dir];
  return (
    <svg {...base} width={s} height={s} className="icon-svg" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10l4-4 4 4" transform={`rotate(${turn} 8 8)`} />
    </svg>
  );
}
