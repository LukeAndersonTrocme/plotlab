import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { menuStep, type RecentProject } from "./menu.ts";
import { APP_VERSION } from "./version.ts";

export interface MainMenuProps {
  /** Clicks the hidden file picker. */
  onOpen(): void;
  recent(): Promise<RecentProject[]>;
  onOpenRecent(id: string): void;
  onSample(): void;
  onSaveRecipe(): void;
  /** Downloads the project as a .zip; `leaveOut` drops the source image. */
  onDownloadBundle(leaveOut: boolean): void;
  /** Clicks the hidden .zip picker. */
  onOpenBundle(): void;
  /** False when there is no project to bundle. */
  canBundle: boolean;
  onExport(): void;
  /** Opens the panel that applies the recipe to several images. */
  onBatch(): void;
  onPresets(): void;
  onStartOver(): void;
  onShortcuts(): void;
  /** False while the last session is coming back: everything but the links is off. */
  ready: boolean;
  /** "⌘" or "Ctrl+" (`modKey`). */
  mod: string;
}

const STEP_KEYS = ["ArrowDown", "ArrowUp", "Home", "End"] as const;
type StepKey = (typeof STEP_KEYS)[number];
const isStepKey = (k: string): k is StepKey => (STEP_KEYS as readonly string[]).includes(k);

/** The enabled items of one menu, not those of a menu nested in it. */
const itemsOf = (menu: HTMLElement | null) =>
  [...(menu?.querySelectorAll<HTMLElement>("[role=menuitem], [role=menuitemcheckbox]") ?? [])].filter((el) => el.closest("[role=menu]") === menu && !(el as HTMLButtonElement).disabled);

/**
 * "plotlab ▾": the main menu, the one home for Open and the less frequent actions. It drops
 * down under the brand; ↑ / ↓ / Home / End move through it, Escape closes it (back on the
 * brand), Tab or a click outside closes it. Recent images opens a list to the right
 * (→ or Enter; ← or Escape closes just that list).
 */
export function MainMenu(props: MainMenuProps) {
  const [open, setOpen] = useState(false);
  /** "Leave out the source image" for the next bundle download; kept while the page lives. */
  const [leaveOut, setLeaveOut] = useState(false);
  const [at, setAt] = useState({ left: 0, top: 0 });
  /** Recent images: closed (null), waiting for the library, or its list. */
  const [recent, setRecent] = useState<RecentProject[] | "loading" | null>(null);
  const brand = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const sub = useRef<HTMLDivElement>(null);
  const recentItem = useRef<HTMLButtonElement>(null);
  /** Counts Recent images openings, so a slow answer to an earlier one is dropped. */
  const asked = useRef(0);

  /** Closes Recent images; an answer still on its way is then dropped, so it can't reopen it. */
  const dropRecent = () => {
    asked.current++;
    setRecent(null);
  };
  const close = (refocus: boolean) => {
    if (refocus) brand.current?.focus();
    setOpen(false);
    dropRecent();
  };
  const toggle = () => {
    if (open) return close(false);
    // Fixed under the brand: the top bar clips anything that sticks out of it.
    const r = brand.current!.getBoundingClientRect();
    setAt({ left: r.left, top: r.bottom + 4 });
    setOpen(true);
  };

  // On opening, the focus comes in; a press anywhere else closes the menu.
  useEffect(() => {
    if (!open) return;
    itemsOf(menu.current)[0]?.focus();
    const away = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (!menu.current?.contains(t) && !brand.current?.contains(t)) close(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // Recent images, once loaded: the focus goes into it (unless it has only "No other images yet").
  useEffect(() => {
    if (Array.isArray(recent)) itemsOf(sub.current)[0]?.focus();
  }, [recent]);

  const openRecent = () => {
    const n = ++asked.current;
    setRecent("loading");
    props.recent().then(
      (list) => asked.current === n && setRecent(list),
      () => asked.current === n && setRecent([]),
    );
  };
  const closeRecent = () => {
    dropRecent();
    recentItem.current?.focus();
  };
  /** An item was chosen: the menu closes (the focus back on the brand), then the action runs and may move the focus. */
  const choose = (action: () => void) => () => {
    close(true);
    action();
  };

  const onKey = (e: KeyboardEvent) => {
    const inSub = !!sub.current?.contains(document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (recent !== null) closeRecent();
      else close(true);
      return;
    }
    // Tab leaves the menu: back on the brand, and the browser's own Tab goes on from there.
    if (e.key === "Tab") return close(true);
    if (e.key === "ArrowLeft" && recent !== null) {
      e.preventDefault();
      return closeRecent();
    }
    if (e.key === "ArrowRight" && !inSub && document.activeElement === recentItem.current) {
      e.preventDefault();
      if (recent === null) openRecent();
      return;
    }
    if (!isStepKey(e.key)) return;
    e.preventDefault();
    const items = itemsOf(inSub ? sub.current : menu.current);
    if (items.length === 0) return;
    // Moving on in the main list closes Recent images.
    if (!inSub && recent !== null) dropRecent();
    items[menuStep(items.length, items.indexOf(document.activeElement as HTMLElement), e.key)]?.focus();
  };

  const off = !props.ready;
  const base = import.meta.env.BASE_URL;
  return (
    <>
      <button ref={brand} className="brand" aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        plotlab <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={menu} className="main-menu" role="menu" aria-label="plotlab" style={at} onKeyDown={onKey}>
          <button role="menuitem" disabled={off} onClick={choose(props.onOpen)}>
            Open image, SVG or recipe… <kbd>{props.mod}O</kbd>
          </button>
          <div className="menu-sub-wrap" role="none">
            <button
              ref={recentItem}
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={recent !== null}
              disabled={off}
              onClick={() => (recent === null ? openRecent() : closeRecent())}
            >
              Recent images <span className="menu-arrow" aria-hidden="true">▸</span>
            </button>
            {recent !== null && (
              <div ref={sub} className="main-menu menu-sub" role="menu" aria-label="Recent images">
                {recent === "loading" ? (
                  <div className="menu-wait">Loading…</div>
                ) : recent.length === 0 ? (
                  <button role="menuitem" disabled>
                    No other images yet
                  </button>
                ) : (
                  recent.map((p) => (
                    <button key={p.id} role="menuitem" title={p.name} onClick={choose(() => props.onOpenRecent(p.id))}>
                      <span className="menu-name">{p.name}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <button role="menuitem" disabled={off} onClick={choose(props.onSample)}>
            Open the sample picture
          </button>
          <div role="separator" />
          <button role="menuitem" disabled={off} onClick={choose(props.onSaveRecipe)}>
            Save recipe (.json)
          </button>
          <button role="menuitem" disabled={off || !props.canBundle} onClick={choose(() => props.onDownloadBundle(leaveOut))}>
            Download project bundle (.zip)
          </button>
          {/* A tick, not an action: choosing it keeps the menu open. */}
          <button
            role="menuitemcheckbox"
            aria-checked={leaveOut}
            disabled={off || !props.canBundle}
            title="Leave the image out, for when it isn't yours to share. Whoever opens the bundle needs their own copy of it."
            onClick={() => setLeaveOut((v) => !v)}
          >
            <span className="menu-tick" aria-hidden="true">{leaveOut ? "✓" : ""}</span>
            Leave out the source image
          </button>
          <button role="menuitem" disabled={off} onClick={choose(props.onOpenBundle)} title="Open a project saved as a .zip (an exported bundle). Its checkpoints are added to what's here; nothing is overwritten.">
            Open project bundle…
          </button>
          <button role="menuitem" disabled={off} onClick={choose(props.onExport)}>
            Export…
          </button>
          <button role="menuitem" disabled={off} onClick={choose(props.onBatch)}>
            Apply to several images…
          </button>
          <div role="separator" />
          <button role="menuitem" disabled={off} onClick={choose(props.onPresets)}>
            Presets…
          </button>
          <button role="menuitem" disabled={off} onClick={choose(props.onStartOver)}>
            Start over
          </button>
          <div role="separator" />
          <button role="menuitem" disabled={off} onClick={choose(props.onShortcuts)}>
            Keyboard shortcuts <kbd>?</kbd>
          </button>
          <div className="menu-links" role="group" aria-label="Help pages">
            <a role="menuitem" href={`${base}manual/`} target="_blank" rel="noopener" onClick={() => close(false)}>
              Manual
            </a>
            <span aria-hidden="true">·</span>
            <a role="menuitem" href={`${base}processes/`} target="_blank" rel="noopener" onClick={() => close(false)}>
              Processes wiki
            </a>
          </div>
          <div className="menu-about" role="none">About plotlab · {APP_VERSION}</div>
        </div>
      )}
    </>
  );
}
