import { useState } from "react";
import type { Recipe } from "@plotlab/engine";
import { titleLine } from "./title.ts";

/** The work's title in the top bar: click to rename; "· edited" once it differs from its preset (#108). */
export function WorkTitle(props: { recipe: Recipe; onRename: (title: string) => void }) {
  const { title, edited } = titleLine(props.recipe);
  const [draft, setDraft] = useState<string | null>(null);
  const done = (text: string | null) => {
    if (text !== null) props.onRename(text);
    setDraft(null);
  };
  if (draft !== null) {
    return (
      <input
        className="work-title-edit"
        aria-label="Title"
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => done(draft)}
        onKeyDown={(e) => {
          if (e.key === "Enter") done(draft);
          if (e.key === "Escape") done(null);
        }}
      />
    );
  }
  return (
    <button className="work-title" title="Click to rename. Save checkpoint uses this name." onClick={() => setDraft(props.recipe.title ?? "")}>
      <span className="name">{title}</span>
      {edited && <span className="edited"> · edited</span>}
    </button>
  );
}
