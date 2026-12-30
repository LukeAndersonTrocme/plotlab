import { useEffect, useRef, useState } from "react";

/** A colour that is handed over when the picker closes, not at every movement in it (React's onChange fires for each). */
export function ColourField(props: { id?: string; value: string; label: string; onCommit: (color: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const commit = useRef(props.onCommit);
  commit.current = props.onCommit;
  useEffect(() => {
    const el = input.current!;
    const done = () => {
      commit.current(el.value);
      setDraft(null);
    };
    el.addEventListener("change", done);
    return () => el.removeEventListener("change", done);
  }, []);
  return <input ref={input} id={props.id} type="color" value={draft ?? props.value} aria-label={props.label} onInput={(e) => setDraft(e.currentTarget.value)} onChange={() => {}} />;
}
