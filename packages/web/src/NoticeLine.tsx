import { useEffect, useState } from "react";
import type { CanvasNotice } from "./notices.ts";

/** Slim notices above the canvas: one line each, a click expands the full text. */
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
          <div
            key={it.key}
            className={`notice notice-${it.kind}${open[it.key] ? " open" : ""}`}
            role={it.kind === "alert" ? "alert" : undefined}
            tabIndex={0}
            aria-expanded={!!open[it.key]}
            onClick={toggle}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                toggle();
              }
            }}
          >
            <span className="notice-text">{it.text}</span>
            {it.dismissable && (
              <button
                type="button"
                className="notice-x"
                aria-label="Dismiss"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss();
                }}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
