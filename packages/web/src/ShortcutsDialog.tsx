import { useEffect, useRef, type KeyboardEvent } from "react";
import { shortcutList, trapTab } from "./keys.ts";

/**
 * The keyboard shortcuts, as a modal like the preset gallery: the focus comes in on open, Tab
 * stays inside (`trapTab`), Escape or a click on the backdrop closes it, and the focus goes back
 * to whatever had it before (the menu's brand button, or the page).
 */
export function ShortcutsDialog(props: { mod: string; onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const close = useRef(props.onClose);
  close.current = props.onClose;
  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    done.current?.focus();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close.current();
      return;
    }
    if (e.key !== "Tab") return;
    const items = [...(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
    const active = document.activeElement instanceof HTMLElement && items.includes(document.activeElement) ? document.activeElement : null;
    const next = trapTab(items, active, e.shiftKey);
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal shortcuts-dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" ref={dialog} tabIndex={-1} onKeyDown={onKey}>
        <h2>Keyboard shortcuts</h2>
        <table>
          <tbody>
            {shortcutList(props.mod).map((r) => (
              <tr key={r.keys}>
                <td>
                  <kbd>{r.keys}</kbd>
                </td>
                <td>{r.what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="shortcuts-foot">
          <button ref={done} onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
