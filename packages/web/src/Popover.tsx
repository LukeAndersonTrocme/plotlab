import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

/**
 * A small panel of details under a button (its anchor). It sits `position: fixed` under the
 * anchor, since the top bar clips anything that sticks out of it, and lines up with the
 * anchor's right edge when it would run off the window, or over the anchor when there is no room
 * under it. Escape or a press anywhere outside
 * closes it; Escape goes no further (the editor's own keys don't see it) and puts the focus
 * back on the anchor. Nothing is rendered while it's closed.
 */
export function Popover(props: { anchor: RefObject<HTMLElement>; open: boolean; onClose(): void; label: string; /** At the window's left edge instead, clear of the page on the canvas. */ atLeft?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const close = useRef(props.onClose);
  close.current = props.onClose;

  // Placed before it's painted: under the anchor, its left edge on the anchor's, or its
  // right edge on the anchor's when that would run off the window.
  useLayoutEffect(() => {
    if (!props.open) return setAt(null);
    const place = () => {
      const r = props.anchor.current?.getBoundingClientRect();
      const w = box.current?.offsetWidth ?? 0, h = box.current?.offsetHeight ?? 0;
      if (!r) return;
      const left = props.atLeft ? 16 : r.left + w > window.innerWidth - 8 ? Math.max(8, r.right - w) : r.left;
      setAt({ left, top: r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - 6 - h) : r.bottom + 6 });
    };
    place();
    // Again when what's in it grows or shrinks.
    const grown = new ResizeObserver(place);
    if (box.current) grown.observe(box.current);
    return () => grown.disconnect();
  }, [props.open, props.anchor, props.atLeft]);

  useEffect(() => {
    if (!props.open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!box.current?.contains(t) && !props.anchor.current?.contains(t)) close.current();
    };
    // Captured on the document, so it's handled before the editor's own keys (on window).
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      close.current();
      props.anchor.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key, true);
    };
  }, [props.open, props.anchor]);

  if (!props.open) return null;
  return (
    <div ref={box} className="popover" role="dialog" aria-label={props.label} style={at ?? { left: 0, top: 0, visibility: "hidden" }}>
      {props.children}
    </div>
  );
}
