import { useEffect, useState } from "react";
import type { CanvasNotice } from "./notices.ts";

/** Slim notices above the canvas: one line each; a click on the text expands it in full, × dismisses. */
export function NoticeLine({ items, onDismiss }: { items: CanvasNotice[]; onDismiss(): void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const sig = items.map((i) => `${i.key}\u0000${i.text}`).join("\u0001");
  // A changed text starts closed again.
  useEffect(() => setOpen({}), [sig]);
  if (items.length === 0) return null;
  return (
    <div className="notice-line">
      {items.map((it) => {
        const toggle = () => setOpen((o) => ({ ...o, [it.key]: !o[it.key] }));
        return (
          <div key={it.key} className={`notice notice-${it.kind}${open[it.key] ? " open" : ""}`} role={it.kind === "alert" ? "alert" : undefined}>
            <button type="button" className="notice-text" aria-expanded={!!open[it.key]} onClick={toggle}>
              {it.text}
            </button>
            {it.dismissable && (
              <button type="button" className="notice-x" aria-label="Dismiss" onClick={() => onDismiss()}>
                ×
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
