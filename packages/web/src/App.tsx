import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { followLayer, hideDrawing, setMask, removeDrawing, renameDrawing, switchDrawing, budgetOnlyChange, describeEntry, enterAt, exportFormats, loadRecipe, removeStep, sourceLabel, sourceStage, type AnyStep, type ExportFormat, type Recipe, type Source, type StageKind } from "@plotlab/engine";
import { builtinMachines, exportDevice, getMachine } from "@plotlab/machines";
import { createRegistry, presets } from "@plotlab/steps";
import { defaultRecipe } from "./defaults.ts";
import { HelpPanel } from "./Help.tsx";
import { wikiLinks } from "./wikiLinks.generated.ts";
import { PagePanel } from "./PagePanel.tsx";
import { PenLibraryDialog } from "./PenLibraryDialog.tsx";
import { recentSheets, rememberSheets } from "./swatchSheets.ts";
import { compareMethods } from "./cellPens.ts";
import { addToPage } from "./penLibrary.ts";
import { PassStrip, PlotPanel, usePlayback } from "./PlotPanel.tsx";
import { useLive } from "./useLive.ts";
import { fitSolo, framePlot, passBoxes, soloPlot } from "./plotmode.ts";
import { estimateDetails, setupSummary } from "./setup.ts";
import { NoticeLine } from "./NoticeLine.tsx";
import { canvasNotices } from "./notices.ts";
import { EdgeKnob, ModeSwitch, SetupChip } from "./Shell.tsx";
import { canvasTarget, clickBox, lookingBand, compareTargetsOf, fitView, fromViewBlock, initialView, isPinned, openSetup, pin, readThumbSize, resizeThumbs, RESULT, select, selectedIndex, setCompare, setZoom, pictureSpan, presetView, afterTravel, type PresetMark, setInkMix, setMode, sidebarSteps, SOURCE, stepSelection, toggleCompare, toggleSelect, togglePin, toggleSolo, toViewBlock, writeThumbSize, type ViewState } from "./view.ts";
import { Strip } from "./Strip.tsx";
import { DrawingsBar } from "./DrawingsBar.tsx";
import { addCopy, addFresh, addFromCheckpoint } from "./drawings.ts";
import { addAt, moveToGap, swapAt } from "./gaps.ts";
import { STACK_KEY, STEP_DRAG, staleThumbKeys, stripBoxes, thumbRenderSide, toggleBypass, waitingNote, type StripBox } from "./strip.ts";
import { isSplit, linkInks, markSplit, splitIntoCmyk, undoSplit, type SplitMark } from "./split.ts";
import { laneProps } from "./laneProps.ts";
import { StackPanel } from "./StackPanel.tsx";
import { FourPanels, InkViewBar, panelsTitle } from "./InkViews.tsx";
import { useZoomGestures, ZoomBar } from "./ZoomControls.tsx";
import { CanvasTools } from "./CanvasTools.tsx";
import { IconExported, IconSource, IconTravel } from "./icons.tsx";
import { RunProgress, useAfter } from "./Progress.tsx";
import { inkCanvas } from "./inkview.ts";
import { bandView, shiftRefusal, shownBands } from "./compare.ts";
import { EMPTY_RUN, Runner, type RunState } from "./runner.ts";
import { decodeFile, loadSample, sampleSource } from "./sample.ts";
import { canRedo, canUndo, commit, createHistory, preview, redo, undo, type History } from "./history.ts";
import type { InspectTarget } from "./protocol.ts";
import { failedRunCue } from "./failedRun.ts";
import { InkTips, StageView } from "./StageView.tsx";
import { CompareBar, CompareCanvas, shiftHint, type BandOption } from "./Compare.tsx";
import { StepList, type SidebarCards } from "./StepList.tsx";
import { CheckpointSidebar } from "./CheckpointSidebar.tsx";
import { downloadBundle, openBundleFile, STILL_LOADING } from "./BundleControls.tsx";
import { download } from "./download.ts";
import type { ImportResult } from "./bundle.ts";
import { PhoneViewer, usePhoneWidth } from "./PhoneViewer.tsx";
import { keepEditor } from "./phone.ts";
import { once } from "./once.ts";
import { registerKeeper } from "./prune.ts";
import { attachThumbnail, checkpointLabel, createCheckpoint, restoreSafely } from "./checkpoints.ts";
import { GalleryCache, galleryItems, pickPreset, type GalleryItem } from "./gallery.ts";
import { labelOnlyChange, markEdited, renamed } from "./title.ts";
import { WorkTitle } from "./WorkTitle.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { focusOf, modKey, shortcut } from "./keys.ts";
import { focusLevels, type RangeFocus } from "./ranges.ts";
import { MainMenu } from "./MainMenu.tsx";
import { BatchPanel } from "./BatchPanel.tsx";
import { recentProjects } from "./menu.ts";
import { presetFromUrl } from "./presetUrl.ts";
import { PresetGallery, type GalleryThumb } from "./PresetGallery.tsx";
import { openImage, readView, SAMPLE_NAME, saveView, startSession } from "./session.ts";
import { barsOf, readBars, showBar, toggleAll, toggleBar, writeBars, type Bar, type BarsHidden } from "./bars.ts";
import { defaultLocalStorage, openLibrary, type Checkpoint, type Library, type PenEntry, type ProjectStore, type Source as StoredSource } from "./storage/index.ts";

const registry = createRegistry();
/** A checkpoint's picture, in pixels on the paper's long side (the sidebar shows it ~200 px wide). */
const CHECKPOINT_SIDE = 240;
/** A preset gallery picture: ~200 CSS px wide, sharp on high-density screens. */
const gallerySide = () => Math.min(400, Math.round(200 * (window.devicePixelRatio || 1)));

/** A stored recipe, upgraded (ADR 0002); throws if it can't be read. */
const parseRecipe = (json: unknown) => {
  const { recipe, warnings } = loadRecipe(json, registry);
  return { recipe, warnings: warnings.map((w) => w.message) };
};
const decodeStored = (p: ProjectStore, s: StoredSource, warn?: (m: string) => void) => decodeFile(new File([s.bytes], p.name, { type: s.type }), warn);
/** The label and file stem for a project's image ("sample" keeps its special wording). */
const nameOf = (p: ProjectStore) => (p.name === SAMPLE_NAME ? "sample" : p.name);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Phone-sized screens get the viewer only (#74); the editor doesn't even mount there, so
 * none of its work starts. Turning the phone or resizing the window switches between them.
 */
export function App() {
  const phone = usePhoneWidth();
  // Once the editor has started it stays (hidden), so narrowing the window loses no work.
  const editor = useRef(false);
  editor.current = keepEditor(editor.current, phone);
  return (
    <>
      {editor.current && (
        <div className="editor-host" hidden={phone}>
          <Editor hidden={phone} />
        </div>
      )}
      {phone && <PhoneViewer />}
    </>
  );
}

/** `hidden`: the phone viewer is on screen; the editor keeps its state but takes no keys. */
function Editor(props: { hidden: boolean }) {
  const [history, setHistory] = useState<History<Recipe>>(() => createHistory(defaultRecipe()));
  const recipe = history.present;
  const [run, setRun] = useState<RunState>(EMPTY_RUN);
  const [live, setLive] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [help, setHelp] = useState<AnyStep | null>(null);
  const [showTravel, setShowTravel] = useState(false);
  const [sourceName, setSourceName] = useState("sample");
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  // Fallback for a missed dragleave (a child unmounted mid-drag, a drag cancelled or leaving the window).
  useEffect(() => {
    const reset = () => {
      dragDepth.current = 0;
      setDragging(false);
    };
    // Safari sets relatedTarget to null even between child elements, so also require the pointer to be outside the viewport.
    const leave = (e: DragEvent) => {
      const outside = e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
      if (e.relatedTarget == null && outside) reset();
    };
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", reset, true);
    window.addEventListener("dragend", reset, true);
    return () => {
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", reset, true);
      window.removeEventListener("dragend", reset, true);
    };
  }, []);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [asExported, setAsExported] = useState(false);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  /** The export in flight is Send to plotter, so only Send shows busy. */
  const [sending, setSending] = useState(false);
  const runner = useMemo(() => new Runner(setRun, { dragViews: true }), []);
  const recipeRef = useRef(recipe);
  recipeRef.current = recipe;
  /** The latest history, for handlers that wait on storage (Undo the split), like `recipeRef`. */
  const historyRef = useRef(history);
  historyRef.current = history;
  // What the screen shows (mode, selection): not a recipe edit, so never a Back step.
  // The thumbnail size is remembered by this browser, not the project.
  const [view, setView] = useState<ViewState>(() => resizeThumbs(initialView, readThumbSize(defaultLocalStorage() ?? null)));
  const viewRef = useRef(view);
  viewRef.current = view;
  /** The open Fill card's picked texture range and its step's id, for the canvas to ring (#216). */
  const [focusRange, setFocusRange] = useState<(RangeFocus & { step: string }) | null>(null);
  // Which bars are hidden, per mode (#203): this browser's choice, like the thumbnail size. Not
  // in the recipe or the view block, so a new image or Start over leaves them as they are.
  const [bars, setBars] = useState<BarsHidden>(() => readBars(defaultLocalStorage() ?? null));
  useEffect(() => writeBars(defaultLocalStorage() ?? null, bars), [bars]);
  /** Plot mode's strip shows only when the plot has layers. */
  const passStrip = view.mode === "plot" && !!run.plot && run.plot.layers.length > 0;
  /** The bars on screen in this mode (hidden or not): only these count for F. */
  const present = barsOf(view.mode).filter((b) => b !== "strip" || view.mode === "design" || passStrip);
  const barHidden = (b: Bar) => present.includes(b) && bars[view.mode][b];
  const knobs = { top: useRef<HTMLButtonElement>(null), side: useRef<HTMLButtonElement>(null), strip: useRef<HTMLButtonElement>(null) };
  /** F: hide every bar, or show them all; hiding them closes the Checkpoints panel too. */
  const toggleBars = () => {
    if (present.some((b) => !bars[view.mode][b])) setSidebar(false);
    setBars(toggleAll(bars, view.mode, present));
  };
  // A hidden bar takes no focus: focus inside it moves to its knob first, then it turns inert.
  useLayoutEffect(() => {
    for (const b of BAR_ORDER) {
      const el = document.getElementById(BAR_IDS[b]);
      if (!el) continue;
      const hide = barHidden(b);
      if (hide && el.contains(document.activeElement)) knobs[b].current?.focus();
      el.inert = hide;
    }
  });
  // A hidden bar slides out by its own height (styles.css), so the canvas grows in the same frames.
  const appRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = appRef.current;
    if (!root) return;
    const watched = ([[BAR_IDS.top, "--top-h"], [BAR_IDS.strip, "--strip-h"]] as const).flatMap(([id, prop]) => {
      const el = document.getElementById(id);
      return el ? [{ el, prop }] : [];
    });
    const measure = () => {
      for (const w of watched) root.style.setProperty(w.prop, `${w.el.offsetHeight}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    for (const w of watched) ro.observe(w.el);
    return () => ro.disconnect();
  }, [view.mode, passStrip]);
  const playback = usePlayback(view.mode === "plot");
  /** The live plot view (#188): Plot mode, Plotter target. */
  const liveActive = view.mode === "plot" && recipe.target.kind === "plotter";
  const follow = useLive(liveActive ? run.plot : null, builtinMachines[recipe.machine] ?? getMachine("generic"), liveActive);
  // Showing one pen (the pass strip) stops Live, which follows every pen.
  useEffect(() => {
    if (view.mode === "plot" && view.solo !== null && follow.on) follow.stop();
  }, [view.mode === "plot" ? view.solo : null]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The worker has its first source: runs can go out. */
  const started = useRef(false);
  /** Strip thumbnails only while the strip shows steps (Design mode)… */
  const thumbSide = (v: ViewState) => (v.mode === "design" ? thumbRenderSide(v.thumb, window.devicePixelRatio || 1) : null);
  /** …and one picture per pass while it shows passes (Plot mode). */
  const passSide = (v: ViewState) => (v.mode === "plot" ? thumbRenderSide(v.thumb, window.devicePixelRatio || 1) : null);
  /** Run a recipe. The selected step is found by id in that recipe, so it survives reordering. */
  const send = (r: Recipe, proxy: boolean, runOnDemand = false) => {
    runner.inspect = canvasTarget(viewRef.current, r);
    runner.compare = compareTargetsOf(viewRef.current, r);
    runner.thumbs = thumbSide(viewRef.current);
    runner.passes = passSide(viewRef.current);
    runner.request(r, proxy, runOnDemand);
  };
  // Storage (ADR 0014): the open project (its image, recipe and checkpoints) in a library.
  const [library, setLibrary] = useState<Library | null>(null);
  const [project, setProject] = useState<ProjectStore | null>(null);
  const [persistent, setPersistent] = useState(true);
  // Input waits until the last session is back, so nothing done meanwhile gets overwritten.
  const [ready, setReady] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  const [saved, setSaved] = useState(0);
  /**
   * The open project's view block (pins), as last read or saved: saves keep the fields a
   * newer build added. Null until it's read, so nothing saves over it before then.
   */
  const viewBlock = useRef<{ project: string; kept: unknown } | null>(null);
  const wantView = useRef<string | null>(null);
  // Where the current source enters the chain (an SVG enters as lines, separations as layers).
  const entry = useRef<{ stage: StageKind; label: string }>({ stage: "image", label: "the sample" });
  /** Fit a recipe to the current source's entry stage; returns it and what to tell the person. */
  const enter = (r: Recipe): { recipe: Recipe; note: string | null } => {
    const e = enterAt(r, entry.current.stage, registry);
    return { recipe: e.recipe, note: describeEntry(entry.current.label, entry.current.stage, e) };
  };
  const sourceShape = useRef<{ width: number; height: number } | null>(null);
  /**
   * The source's key, as the worker gets it (project id, or name:size:date when storage is off):
   * what the gallery's remembered pictures belong to. The bundled sample is always "sample".
   */
  const sourceKey = useRef("sample");
  /** Show a decoded source. Every way in (startup, open, restore) goes through here, then `enter`. */
  const takeSource = (src: Source, name: string, key: string) => {
    // The picture's shape, to share it out between a preset's strips (#109); an SVG has none.
    sourceShape.current = "widthMm" in src ? null : { width: src.width, height: src.height };
    entry.current = { stage: sourceStage(src), label: name === "sample" ? "the sample" : sourceLabel(name, src) };
    runner.setSource(src, key);
    sourceKey.current = name === "sample" ? "sample" : key;
    setSourceName(name);
  };

  // Start: reopen the last project with its recipe (image and settings survive a reload).
  useEffect(() => {
    let alive = true;
    runner.start();
    void (async () => {
      const ls = defaultLocalStorage();
      const sample = () => sampleSource(SAMPLE_NAME);
      const lost = () => setNotice("Storage was upgraded in another tab. Reload this page to keep saving.");
      let opened = await openLibrary({ localStorage: ls, onLost: lost });
      let session;
      try {
        session = await startSession({ ...opened, localStorage: ls, sample, parse: parseRecipe });
      } catch {
        // Storage opened but failed on use: carry on in memory (ADR 0014: never block the work).
        opened = await openLibrary({ factory: undefined, localStorage: ls });
        session = await startSession({ ...opened, localStorage: ls, sample, parse: parseRecipe });
      }
      const s = session;
      const img = await decodeStored(s.project, s.source, (m) => s.warnings.push(m)).catch(() => {
        s.warnings.push("Couldn't read the saved image; showing the sample.");
        return loadSample();
      });
      if (!alive) return;
      takeSource(img, nameOf(s.project), s.project.id);
      // Fitting the restored session to its image isn't a Back step: it's where the work starts.
      const { recipe: start, note } = enter(s.recipe ?? recipeRef.current);
      setHistory(createHistory(start));
      recipeRef.current = start;
      if (note) s.warnings.push(note);
      if (s.warnings.length) setNotice(s.warnings.join("\n"));
      setLibrary(opened.library);
      setProject(s.project);
      openProjectView(s.project, start);
      setPersistent(opened.persistent);
      setReady(true);
      started.current = true;
      send(recipeRef.current, false);
    })();
    return () => {
      alive = false;
      runner.dispose();
    };
  }, [runner]);

  // A link like /plotlab/?preset=<id> opens that preset once the project is up; the parameter is then dropped from the URL.
  const urlPresetDone = useRef(false);
  useEffect(() => {
    if (!ready || urlPresetDone.current) return;
    urlPresetDone.current = true;
    const { id, unknown, rest } = presetFromUrl(window.location.search, presets.map((p) => p.id));
    if (id) void choosePreset(id, true);
    else if (unknown !== null) setNotice((n) => (n ? `${n}\nNo preset called "${unknown}".` : `No preset called "${unknown}".`));
    if (id || unknown !== null) window.history.replaceState(null, "", window.location.pathname + rest + window.location.hash);
  }, [ready]);

  // Autosave what's committed (not every mid-drag preview) into the open project.
  useEffect(() => {
    void project?.setRecipe({ recipe: history.base, savedAt: Date.now() }).catch((e) => setNotice(`Couldn't autosave: ${errText(e)}`));
  }, [project, history.base]);

  // Save the pins and the comparison into the project's view block: not a recipe edit (no Back step, no checkpoint).
  const pinKey = `${view.pins.join("\n")}\n${JSON.stringify(view.compare)}`;
  useEffect(() => {
    const b = viewBlock.current;
    if (!project || b?.project !== project.id) return;
    if (JSON.stringify(toViewBlock(viewRef.current, b.kept)) === JSON.stringify(b.kept)) return;
    void saveView(project, viewRef.current, b.kept)
      .then((block) => {
        if (viewBlock.current?.project === project.id) viewBlock.current.kept = block;
      })
      .catch((e) => setNotice(`Couldn't save your pinned steps and comparison: ${errText(e)}`));
  }, [project, pinKey]);

  // A short confirmation that goes away by itself (saving a checkpoint).
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const confirmSaved = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  };

  /**
   * A checkpoint's picture: the end result, drawn by the strip's thumbnail renderer in the
   * worker's background (behind any run, at picture size, on-demand steps not run) and added
   * once it's ready, so saving never waits for it.
   */
  const addPicture = (p: ProjectStore, cp: Checkpoint, r: Recipe) => {
    void runner
      .thumbnail(r, CHECKPOINT_SIDE)
      .then(async (png) => {
        if (!png) return;
        await attachThumbnail(p, cp.id, new Uint8Array(await png.arrayBuffer()));
        setSaved((n) => n + 1);
      })
      .catch(() => undefined);
  };

  /** Save checkpoint, ⌘S and Branch from here: saved at once, with a confirmation. */
  const saveCheckpoint = async (name?: string, message?: string) => {
    if (!project) {
      if (ready) setNotice("Checkpoints are off for this image (it isn't in browser storage). Reload the page to turn them back on.");
      return;
    }
    const r = recipeRef.current;
    try {
      // A checkpoint is named after the work unless a name is given (#108).
      const cp = await createCheckpoint(project, { recipe: r, name: name ?? r.title });
      addPicture(project, cp, r);
      setSaved((n) => n + 1);
      confirmSaved(message ?? (sidebar ? "Checkpoint saved." : "Checkpoint saved. Press S to see your checkpoints."));
    } catch (e) {
      setNotice(`Couldn't save the checkpoint: ${errText(e)}`);
    }
  };

  // Restoring saves where you are first, then is one Back step. A checkpoint of another
  // image opens that project too (the image switch itself isn't a Back step, as when
  // opening an image).
  /**
   * What the latest split this session replaced (`SplitMark`: its place in Back's history and its
   * checkpoint), for Undo the split. Every split sets it (sidebar, "+", preset); restores and
   * loads clear it, so Undo the split then goes by checkpoints.
   */
  const preSplit = useRef<SplitMark | null>(null);
  /** Record what a split about to be committed replaces (`markSplit` on the history it lands on). */
  // The checkpoint Undo the split will use must outlive pruning.
  useEffect(() => registerKeeper(() => [preSplit.current?.checkpoint]), []);
  const markNextSplit = (checkpoint?: string) =>
    setHistory((h) => {
      preSplit.current = markSplit(h, checkpoint);
      return h;
    });
  // A second click while a restore runs does nothing (the guard outlives re-renders).
  const restoreGuard = useRef(once((run: () => Promise<void>) => run()));
  const restore = (cp: Checkpoint) => restoreGuard.current(() => restoreNow(cp));
  const restoreNow = async (cp: Checkpoint) => {
    if (!library || !project || !ready) return;
    preSplit.current = null;
    const before = history.present;
    const label = checkpointLabel(cp);
    let savedFirst = false;
    try {
      const r = await restoreSafely(library, project, cp, history, parseRecipe, { name: `Before restoring “${label}”` });
      savedFirst = true;
      if (r.saved.created) addPicture(project, r.saved.checkpoint, before);
      setSaved((n) => n + 1);
      if (r.source) takeSource(await decodeStored(r.project, r.source, (m) => r.warnings.push(m)), nameOf(r.project), r.project.id);
      const { recipe: fitted, note } = enter(r.recipe);
      if (note) r.warnings.push(note);
      setProject(r.project);
      openProjectView(r.project, fitted);
      setHistory((h) => commit(h, fitted));
      const where = r.saved.created ? "Where you were is saved as a checkpoint." : "Where you were was already a checkpoint.";
      setNotice([`Restored “${label}”. ${where}`, ...r.warnings].join("\n"));
      if (live) send(fitted, false);
      else setDirty(true);
    } catch (e) {
      // Before the save finished nothing was kept; after it, where you were stays saved (it has its picture).
      setNotice(
        savedFirst
          ? `Couldn't finish restoring “${label}”: its image couldn't be opened, so nothing was restored. Where you were is saved as a checkpoint. (${errText(e)})`
          : `Couldn't restore “${label}”, so nothing was changed and no extra checkpoint was kept. (${errText(e)})`,
      );
    }
  };

  // The preset gallery: each preset drawn on your picture, in the worker's background.
  const [gallery, setGallery] = useState<GalleryItem[] | null>(null);
  const [galleryThumbs, setGalleryThumbs] = useState<Record<string, GalleryThumb>>({});
  // Pictures from the last time it was open, shown dimmed (`galleryStale`) until redrawn.
  const galleryCache = useRef(new GalleryCache());
  const [galleryStale, setGalleryStale] = useState<Set<string>>(new Set());
  const openGallery = () => {
    if (!ready) return;
    const items = galleryItems(recipeRef.current, enter);
    // By source, not project: with storage off every image has no project.
    const image = sourceKey.current;
    const last = galleryCache.current.recall(image);
    setGallery(items);
    setGalleryThumbs(last);
    setGalleryStale(new Set(Object.keys(last)));
    runner.gallery(
      // Presets with an example picture aren't drawn on yours (their slow steps would be skipped).
      items.filter((i) => !i.example).map((i) => ({ key: i.id, recipe: i.recipe })),
      gallerySide(),
      (key, png) => {
        if (png) galleryCache.current.remember(image, key, png);
        setGalleryThumbs((t) => ({ ...t, [key]: png }));
        // Redrawn, or can't be drawn: either way it is no longer a recalled picture.
        setGalleryStale((s) => {
          if (!s.has(key)) return s;
          const n = new Set(s);
          n.delete(key);
          return n;
        });
      },
    );
  };
  const closeGallery = () => {
    setGallery(null);
    runner.closeGallery();
  };
  /** Picking a preset saves the current settings as a checkpoint first, then replaces the steps. */
  const choosePreset = async (id: string, keepNotice = false) => {
    const say = (m: string) => setNotice((n) => (keepNotice && n ? `${n}\n${m}` : m));
    const before = recipeRef.current;
    closeGallery();
    try {
      const r = await pickPreset(project, before, id, enter);
      if (isSplit(r.recipe, registry)) markNextSplit(r.saved?.checkpoint.id);
      else preSplit.current = null;
      if (r.saved) {
        if (r.saved.created && project) addPicture(project, r.saved.checkpoint, before);
        setSaved((n) => n + 1);
      }
      setDirty(false);
      // The preset opens compare with all its steps (#109). Set the view first, so the run
      // this sends already draws the strips; Back across the pick brings back the old view.
      const was = viewRef.current;
      const from = historyRef.current.base;
      const v = presetView(was, r.recipe, pictureSpan(r.recipe.paper, r.recipe.layout, sourceShape.current));
      viewRef.current = v;
      setView(v);
      const after = apply(r.recipe, false);
      presetMark.current = after ? { before: from, after, was: was.compare, now: v.compare } : null;
      say(r.message);
    } catch (e) {
      say(`Couldn't save your settings as a checkpoint first, so the preset wasn't applied: ${errText(e)}`);
    }
  };

  /** Split into CMYK (the source's sidebar, or Separate CMYK from the "+" at `gap`): saves a checkpoint first. */
  const split = async (gap?: number) => {
    const before = recipeRef.current;
    try {
      const r = await splitIntoCmyk(project, before, registry, gap);
      if ("reason" in r) return setNotice(r.reason);
      markNextSplit(r.saved?.checkpoint.id);
      if (r.saved) {
        if (r.saved.created && project) addPicture(project, r.saved.checkpoint, before);
        setSaved((n) => n + 1);
      }
      applySelecting(r.recipe, r.id);
      setNotice(r.message);
    } catch (e) {
      setNotice(`Couldn't save your settings as a checkpoint first, so the picture wasn't split: ${errText(e)}`);
    }
  };
  /** Undo the split: restores the checkpoint from before it (one Back step), saving the split version first. */
  const unsplit = async () => {
    const h = historyRef.current;
    const now = h.present;
    try {
      const r = await undoSplit(library, project, h, parseRecipe, registry, preSplit.current);
      if ("reason" in r) return setNotice(r.reason);
      if (r.saved?.created && project) addPicture(project, r.saved.checkpoint, now);
      setSaved((n) => n + 1);
      apply(enter(r.recipe).recipe, false);
      setNotice(r.message);
    } catch (e) {
      setNotice(`Couldn't undo the split: ${errText(e)}`);
    }
  };

  /** Linked again (lossy): every ink copies lane `layer`; the independent inks are saved as a checkpoint first. */
  const link = async (layer: string) => {
    const before = recipeRef.current;
    try {
      const r = await linkInks(project, before, registry, layer);
      if ("reason" in r) return setNotice(r.reason);
      if (r.saved) {
        if (r.saved.created && project) addPicture(project, r.saved.checkpoint, before);
        setSaved((n) => n + 1);
      }
      apply(r.recipe, false);
      setNotice(r.message);
    } catch (e) {
      setNotice(`Couldn't save your settings as a checkpoint first, so the inks weren't linked: ${errText(e)}`);
    }
  };

  /** The last preset pick, so Back and Forward across it bring its comparison along (#109). */
  const presetMark = useRef<PresetMark | null>(null);
  /** Records an edit (a Back step unless `proxy`) and runs it; returns the recipe as recorded. */
  const apply = (proposed: Recipe, proxy: boolean, _step?: AnyStep): Recipe | undefined => {
    if (!ready) return;
    // After a preset, the first real change shows "· edited" by the title (#108).
    const next = markEdited(recipeRef.current, proposed);
    // A drag previews; releasing commits, so one drag is one Back step.
    setHistory((h) => (proxy ? preview(h, next) : commit(h, next)));
    // The time budget only changes the readout, which is computed from the last estimate. Letting
    // go of a slider changes nothing since its last preview, but still needs the full-size run.
    if (!runner.previewing && (budgetOnlyChange(recipe, next) || labelOnlyChange(recipe, next))) return next;
    // On-demand steps' own settings wait for their Run button; the worker holds them back.
    if (!live) {
      setDirty(true);
      return next;
    }
    // A run that goes out replaces one that was cancelled (its Update button).
    if (!proxy) setDirty(false);
    send(next, proxy);
    return next;
  };

  /** The canvas shows the whole page, and the sidebar the drawing's steps: after switching or adding one. */
  const showPage = () => {
    const v = setCompare(select(viewRef.current, RESULT), null);
    viewRef.current = v;
    setView(v);
  };
  /** The layers hidden on the canvas stay the same ones when a drawing change renames them. */
  const keepHidden = (before: Recipe, after: Recipe, removed?: string) =>
    setHidden((h) => new Set([...h].map((l) => followLayer(before, after, l, removed)).filter((l): l is string => l !== null)));
  /** Work on another drawing. It changes nothing on the page, so it isn't a Back step. */
  const openDrawing = (id: string) => {
    if (!ready) return;
    const next = switchDrawing(recipeRef.current, id);
    keepHidden(recipeRef.current, next);
    showPage();
    setHistory((h) => ({ ...h, present: next, base: next }));
    send(next, false);
  };
  /** Another drawing on the page: Ink density alone, a copy of this one, or a checkpoint's steps. */
  const newDrawing = (from: "fresh" | "copy" | Checkpoint) => {
    const r = recipeRef.current;
    try {
      const next = from === "fresh" ? addFresh(r, registry) : from === "copy" ? addCopy(r) : addFromCheckpoint(r, enter(parseRecipe(from.recipe).recipe).recipe, checkpointLabel(from));
      showPage();
      keepHidden(r, next);
      apply(next, false);
      setNotice(from === "fresh" ? "New drawing, on top of what you had. Add steps with +, or pick a preset for it. Its pen is chosen under Page." : null);
    } catch (e) {
      setNotice(`Couldn't use that checkpoint: ${errText(e)}`);
    }
  };

  const travel = (move: typeof undo) => {
    const h = move(history);
    if (h === history) return;
    const across = afterTravel(presetMark.current, history.base, h.base);
    if (across) {
      const v = setCompare(viewRef.current, across.compare);
      viewRef.current = v;
      setView(v);
    }
    setHistory(h);
    setNotice(null);
    if (live) send(h.present, false);
    else setDirty(true);
  };
  const back = () => travel(undo);
  const forward = () => travel(redo);
  const startOver = () => {
    setDirty(false);
    apply(enter(defaultRecipe()).recipe, false);
    setNotice("Reset to the default recipe (your image stays). Back undoes this.");
  };

  /** The one file picker (the main menu's Open and ⌘O); hidden, it's clicked for them. */
  const openInput = useRef<HTMLInputElement>(null);
  const openPicker = () => openInput.current?.click();
  const bundleInput = useRef<HTMLInputElement>(null);

  // ⌘S saves a checkpoint, S shows the checkpoints, ⌘O opens a file, ⌘Z / ⇧⌘Z go Back / Forward (keys.ts).
  // While the preset gallery or shortcuts dialog is open only ⌘S works (Escape closes it).
  const [shortcuts, setShortcuts] = useState(false);
  // The pen library (#221). Null until it is read; read again on opening it, as another tab may have changed it.
  const [pens, setPens] = useState<PenEntry[] | null>(null);
  const [penDialog, setPenDialog] = useState(false);
  const [sheets, setSheets] = useState(() => recentSheets(defaultLocalStorage()));
  const loadPens = () => library?.pens.list().then(setPens, (e) => setNotice(errText(e))) ?? Promise.resolve();
  useEffect(() => void loadPens(), [library]);
  /** Shown at once and in place (the open dialog's rows don't move); if saving fails, back to what is stored. */
  const savePens = async (entries: PenEntry[]) => {
    if (!library) throw new Error(STILL_LOADING);
    setPens((have) => {
      const next = new Map(entries.map((e) => [e.pen.id, e]));
      const kept = (have ?? []).map((e) => next.get(e.pen.id) ?? e);
      return [...kept, ...entries.filter((e) => !kept.includes(e))];
    });
    await library.pens.put(entries).catch(async (e) => {
      await loadPens();
      throw e;
    });
  };
  const openPens = () => void loadPens().then(() => setPenDialog(true));
  const deletePen = async (id: string) => {
    if (!library) throw new Error(STILL_LOADING);
    await library.pens.delete(id);
    setPens((have) => (have ?? []).filter((e) => e.pen.id !== id));
  };
  const [batchOpen, setBatchOpen] = useState(false);
  const keys = useRef({ back, forward, open: openPicker, save: () => void saveCheckpoint(), checkpoints: () => setSidebar((o) => !o), bars: toggleBars, help: () => setShortcuts(true), modal: false, hidden: props.hidden });
  keys.current = { back, forward, open: openPicker, save: () => void saveCheckpoint(), checkpoints: () => setSidebar((o) => !o), bars: toggleBars, help: () => setShortcuts(true), modal: gallery !== null || shortcuts || penDialog, hidden: props.hidden };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (keys.current.hidden) return;
      const s = shortcut({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, repeat: e.repeat, ...focusOf(e.target) });
      if (!s || (keys.current.modal && s !== "save" && s !== "ignore")) return;
      e.preventDefault();
      if (s !== "ignore") keys.current[s]();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A slow run (#114): its progress, and Cancel. Shown once a run reports progress, or has
  // taken more than a second (a step that doesn't report still gets Cancel).
  const working = run.busy || exporting !== null;
  const slowRun = useAfter(working, 1000);
  const progressDef = run.progress ? registry.get(recipe.steps[run.progress.index]?.step ?? "") : undefined;
  const cancelRun = () => {
    if (!runner.cancel()) return;
    // A cancelled export says so itself (its promise fails with "Export cancelled.").
    if (exporting) return;
    if (progressDef?.cost === "on-demand") setNotice(`Cancelled ${progressDef.title}. What was on the canvas stays; press Run when you're ready.`);
    else {
      setDirty(true);
      setNotice("Cancelled. The canvas shows the last finished result, which may not match your settings: press Update to run again.");
    }
  };
  // Chisel-tip pens (#122): the canvas draws their lines as the tip sweeps them.
  const inkTips = useMemo(() => new Map(recipe.inks.flatMap((k) => (k.tip ? [[k.id, k.tip] as const] : []))), [recipe.inks]);

  const inspect = canvasTarget(view, recipe);
  /** Chain position of the selected step, or -1. */
  const selected = selectedIndex(view, recipe);
  const changeView = (next: ViewState) => {
    if (next === viewRef.current) return;
    setView(next);
    if (next.thumb !== viewRef.current.thumb) writeThumbSize(defaultLocalStorage() ?? null, next.thumb);
    viewRef.current = next;
    // Only ask the worker again when what it draws changes (the canvas or its strips, or thumbnail size).
    if (!started.current) return;
    const r = recipeRef.current;
    const strips = JSON.stringify(compareTargetsOf(next, r)) !== JSON.stringify(runner.compare);
    if (canvasTarget(next, r) !== runner.inspect || strips || thumbSide(next) !== runner.thumbs || passSide(next) !== runner.passes) send(r, false);
  };
  // Canvas zoom (#107): the wheel, pinch and drag on the canvas, and the bar under it.
  const zoomTo = (z: ViewState["zoom"]) => changeView(setZoom(viewRef.current, z));
  const zoomer = useZoomGestures(view.zoom, zoomTo);
  /** A chain edit from the strip that ends with a step selected (in lane `lane`, if given): the canvas shows that step. */
  const applySelecting = (next: Recipe, id: string, lane?: string) => {
    if (!ready) return;
    const picked = select(viewRef.current, stepSelection(id));
    const v = lane ? { ...picked, lane } : picked;
    // Set the view first, so the run this edit sends already draws the selected step.
    viewRef.current = v;
    setView(v);
    apply(next, false);
  };
  /**
   * Another project's pins replace these (read from its view block); the same project keeps
   * them. Until the block is read, nothing is saved, so a slow read can't be overwritten.
   */
  function openProjectView(p: ProjectStore | null, r: Recipe) {
    if (p && viewBlock.current?.project === p.id) return;
    viewBlock.current = null;
    wantView.current = p?.id ?? null;
    changeView(fromViewBlock(viewRef.current, undefined, r));
    if (!p) return;
    void readView(p).then((kept) => {
      if (wantView.current !== p.id) return;
      viewBlock.current = { project: p.id, kept };
      changeView(fromViewBlock(viewRef.current, kept, recipeRef.current));
    });
  }
  const stepName = (id: string) => {
    const rs = recipeRef.current.steps.find((s) => s.id === id);
    return registry.get(rs?.step ?? "")?.title ?? "That step";
  };
  /** The Pin button: pin or unpin, and say so. */
  const flipPin = (id: string) => {
    const was = isPinned(viewRef.current, id);
    changeView(togglePin(viewRef.current, id));
    confirmSaved(was ? `Unpinned ${stepName(id)}.` : `Pinned ${stepName(id)}. Its settings stay in the sidebar.`);
  };
  /** A strip box dropped on the sidebar: pin it (dropping a pinned one again changes nothing). */
  const pinDropped = (id: string) => {
    if (!recipeRef.current.steps.some((s) => s.id === id)) return;
    const was = isPinned(viewRef.current, id);
    changeView(pin(viewRef.current, id));
    confirmSaved(was ? `${stepName(id)} is already pinned.` : `Pinned ${stepName(id)}. Its settings stay in the sidebar.`);
  };
  const [pinOver, setPinOver] = useState(false);
  const inspectStage = (t: InspectTarget) => {
    const id = typeof t === "number" ? recipe.steps[t]?.id : undefined;
    changeView(toggleSelect(view, t === "source" ? SOURCE : id ? stepSelection(id) : RESULT));
  };
  // A removed step can't stay selected (fall back to the step before it, or the result), nor pinned.
  const stepIds = recipe.steps.map((s) => s.id).join("\n");
  const chainBefore = useRef(recipe);
  useEffect(() => {
    changeView(fitView(viewRef.current, chainBefore.current, recipe));
    chainBefore.current = recipe;
  }, [stepIds]);

  const loadFile = async (file: File) => {
    // A dropped bundle: opened, or told why not (never a silent no-op).
    if (/\.zip$/i.test(file.name)) {
      if (!ready || !library) return setNotice(STILL_LOADING);
      await openBundleFile(library, file).then((o) => bundleOpened(o.result, o.message), (e) => setNotice(errText(e)));
      return;
    }
    if (!ready) return;
    preSplit.current = null;
    if (file.name.endsWith(".json")) {
      try {
        const { recipe: loaded, warnings } = loadRecipe(JSON.parse(await file.text()), registry);
        const { recipe: r, note } = enter(loaded);
        const lines = [...warnings.map((w) => w.message), ...(note ? [note] : [])];
        setNotice(lines.length ? lines.join("\n") : `Loaded recipe ${file.name}`);
        apply(r, false);
      } catch (e) {
        setNotice(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    try {
      const warnings: string[] = [];
      const img = await decodeFile(file, (m) => warnings.push(m));
      // The image is a project (id: its content hash): new, or reopened with its last settings.
      // "sample" is only the label (`nameOf`): a sample project made again keeps its real name.
      const opened = library ? await openImage(library, { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name === "sample" ? SAMPLE_NAME : file.name, type: file.type }).catch((e) => e as Error) : null;
      let next = recipe;
      if (opened instanceof Error || !opened) {
        warnings.push(`Couldn't keep ${file.name} in browser storage (${opened ? opened.message : "storage isn't open"}). It won't survive a reload, and checkpoints are off until you reload.`);
        setProject(null);
        openProjectView(null, next);
      } else {
        if (opened.saved) {
          try {
            next = parseRecipe(opened.saved.recipe).recipe;
            warnings.push(`Reopened ${file.name} with its last settings. Back returns to the settings you had.`);
          } catch {
            warnings.push(`${file.name}'s last settings couldn't be read; keeping the current ones.`);
          }
        }
        setProject(opened.project);
        openProjectView(opened.project, next);
      }
      takeSource(img, file.name, opened && !(opened instanceof Error) ? opened.project.id : `${file.name}:${file.size}:${file.lastModified}`);
      // Reopened settings, and steps this source can't use switched off, are one Back step.
      const { recipe: fitted, note } = enter(next);
      setHistory((h) => commit(h, fitted));
      if (note) warnings.push(note);
      send(fitted, false);
      setNotice(warnings.length ? warnings.join("\n") : null);
    } catch (e) {
      setNotice(`Couldn't read ${file.name}${e instanceof Error && e.message ? `: ${e.message}` : ""}. Try PNG, JPEG, WebP, TIFF or SVG.`);
    }
  };

  /** Open a project from the library (Recent images, an opened bundle), as when opening its image. */
  const openProjectById = async (id: string) => {
    const p = await library?.openProject(id);
    const s = await p?.getSource().catch(() => undefined);
    if (!p || !s) return setNotice("That image isn't in your library any more.");
    await loadFile(new File([s.bytes], nameOf(p), { type: s.type }));
  };

  /** After a bundle is opened: show its project (as when opening its image), then say what was added. */
  const bundleOpened = async (r: ImportResult, message: string) => {
    setSaved((n) => n + 1);
    const other = r.project.id !== project?.id;
    if (other) await openProjectById(r.project.id);
    setNotice((n) => (other && n ? `${message}\n${n}` : message));
  };

  /** The bundled sample, opened like any image ("sample" is the name its wording keys on, `nameOf`). */
  const openSample = async () => {
    const { bytes, type } = await sampleSource(SAMPLE_NAME);
    await loadFile(new File([bytes], "sample", { type }));
  };

  /** Save recipe (.json): Plot's Download recipe and the main menu's. */
  const downloadRecipe = () => download(`${stem}.recipe.json`, JSON.stringify(recipe, null, 2), "application/json");

  /** The main menu's Export…: Plot mode, its Output section in view and the focus on its first button. */
  const goToExport = () => {
    changeView(setMode(viewRef.current, "plot"));
    setBars((s) => showBar(s, "plot", "side"));
    requestAnimationFrame(() => {
      const out = document.getElementById("plot-output");
      out?.scrollIntoView({ block: "nearest" });
      out?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    });
  };

  const showAsExported = (on: boolean) => {
    setAsExported(on);
    runner.proof = on;
    send(recipe, false);
  };

  const exportAs = async (format: ExportFormat) => {
    setExporting(format);
    try {
      const f = await runner.export(recipe, format, stem);
      download(f.name, f.data, f.mime);
      setNotice(f.notes.length ? f.notes.join("\n") : null);
    } catch (e) {
      setNotice(e instanceof Error && e.message === "Export cancelled." ? e.message : `Export failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setExporting(null);
    }
  };

  /**
   * Send to plotter. No plotter driver exists yet (ADR 0004: drivers come later), so sending
   * is the machine's own plotter export: HPGL for an HPGL machine, else the SVG to open in the
   * plotter's own software. `PlotPanel` keeps it off for digital targets (`sendState`).
   */
  const sendToPlotter = async () => {
    const format = exportFormats(recipe.target, exportDevice(builtinMachines[recipe.machine]))[0]!;
    setExporting(format);
    setSending(true);
    try {
      const f = await runner.export(recipe, format, stem);
      download(f.name, f.data, f.mime);
      setNotice([`Saved ${f.name} for the plotter. plotlab can't drive a plotter directly yet: send this file with your plotter's own software.`, ...f.notes].join("\n"));
    } catch (e) {
      setNotice(e instanceof Error && e.message === "Export cancelled." ? e.message : `Couldn't make the plotter file: ${errText(e)}`);
    } finally {
      setExporting(null);
      setSending(false);
    }
  };

  const plot = run.plot;
  // Plot mode: one pen on its own, and the plot-order animation (only the view, never an edit).
  const solo = view.mode === "plot" ? fitSolo(view.solo, plot) : null;
  const shown = view.mode === "plot" && plot ? soloPlot(plot, solo) : null;
  // Live follows the whole plot, every pen; showing one pen stops it (below).
  const liveOn = follow.on && solo === null && !!plot;
  const frame = liveOn ? follow.frame : shown ? framePlot(shown, playback.t) : null;
  /** Plot mode is showing part of the plot: only lines, never the leftover layers or the export proof. */
  const partPlot = !!shown && (liveOn || solo !== null || playback.t < 1);
  // What the view shows: an inspected stage, the page as it will export, or the end result
  // (lines + layers that stopped early).
  const inspected = inspect !== null && run.inspected ? run.inspected : null;
  const proof = !inspected && asExported && !partPlot ? run.proof : null;
  const viewRasters = inspected ? inspected.rasters : proof ? [proof] : partPlot ? [] : run.rasterLayers;
  const viewPlot = inspected ? inspected.plot : proof ? null : (frame?.plot ?? plot);
  // Each plot layer rings its own bands in the picked range: every ink's Levels cuts its own.
  const focusAt = focusRange ? recipe.steps.findIndex((s) => s.id === focusRange.step) : -1;
  const focusInputs = focusAt < 0 ? undefined : [...run.steps].reverse().find((s) => s.index < focusAt)?.layers;
  const focusMap = useMemo(
    () => (focusRange && focusInputs && viewPlot ? focusLevels(focusRange, viewPlot.layers.map((l) => l.id), focusInputs) : null),
    [focusRange, focusInputs, viewPlot],
  );
  const headPlot = liveOn ? plot : shown;
  const head = frame?.head
    ? { at: frame.head.at, color: headPlot?.layers.find((l) => l.id === frame.head!.layerId)?.ink.color ?? "#1a1a1a", down: "down" in frame.head ? (frame.head.down as boolean) : undefined }
    : null;
  // Compare stages (Design): the canvas shows the strips, each from the same run as everything else.
  const compare = view.mode === "design" ? view.compare : null;
  // "Compare" and "Done comparing" swap places when pressed, so the focus would fall to the page:
  // hand it to the other one, but only when one of them was pressed (a preset opening compare
  // leaves the focus alone).
  const compareBtn = useRef<HTMLButtonElement>(null);
  const doneCompareBtn = useRef<HTMLButtonElement>(null);
  const compareFocus = useRef(false);
  const comparing = !!compare;
  useEffect(() => {
    if (!compareFocus.current) return;
    compareFocus.current = false;
    (comparing ? doneCompareBtn : compareBtn).current?.focus();
  }, [comparing]);
  const failCue = failedRunCue({ error: run.error, hasPicture: !!plot || run.rasterLayers.length > 0 });
  // The canvas dims once a run has lasted 250 ms (so a quick one doesn't flicker), unless the
  // picture on it is a proxy (the last result was a drag preview); a failed run has its own dim.
  const staleCanvas = useAfter(run.busy && !run.refining && !failCue?.dim, 250);
  // The strip's pictures dim while their run (and its thumbnails, which come after it) lasts
  // 150 ms: gated here, not by a CSS delay, so it holds with reduced motion too.
  const stripWaiting = useAfter(run.busy || run.thumbsPending, 150);
  const compareTargets = compareTargetsOf(view, recipe) ?? [];
  const shownViews = compare ? shownBands(compare).flatMap((b) => bandView(run.compared, compare, compareTargets, b) ?? []) : [{ rasters: viewRasters, plot: viewPlot }];
  const viewLayers = [
    ...new Map(
      shownViews.flatMap((v) => [
        ...(v.plot?.layers.map((l) => ({ id: l.id, name: l.name, color: l.ink.color })) ?? []),
        ...v.rasters.filter((r) => r.color !== null).map((r) => ({ id: r.id, name: r.name, color: r.color! })),
      ]).map((l) => [l.id, l]),
    ).values(),
  ];
  const stepTitle = (i: number) => registry.get(recipe.steps[i]?.step ?? "")?.title ?? "step";
  // A switched-off step shows what passes through it; an on-demand step that hasn't run, what reaches it.
  const viewNote = (i: number) =>
    recipe.steps[i]?.enabled === false ? " (switched off: what passes through)" : run.steps.some((x) => x.id === recipe.steps[i]?.id) ? "" : run.staleIds.length ? ` (${waitingNote(recipe, registry, run.staleIds, i).toLowerCase()})` : "";
  const viewTitle = inspect === "source" ? "the source, as placed on the paper" : typeof inspect === "number" ? `${stepTitle(inspect)} output${viewNote(inspect)}` : null;
  const finalLayers = run.steps.at(-1)?.layers ?? [];
  const notLines = run.rasterLayers.filter((r) => r.color !== null).map((r) => r.name);
  const stem = sourceName.replace(/\.[^.]+$/, "");
  const cli = `plotlab run recipe.json -i ${sourceName === "sample" ? "photo.jpg" : JSON.stringify(sourceName)} -o out/`;

  // Looking at a step or the source: that, then the pinned steps. Looking at the result: every step.
  const side = sidebarSteps(view, recipe);
  const indexOf = (id: string) => recipe.steps.findIndex((s) => s.id === id);
  const cards: SidebarCards | undefined =
    view.selection.kind === "result" ? undefined : { looking: side.looking === null ? null : indexOf(side.looking), pinned: side.pinned.map(indexOf), lookingPinned: side.lookingPinned };
  const branch = (i: number) => {
    const name = `Before branching at ${stepTitle(i)}`;
    void saveCheckpoint(name, `Saved this version as “${name}”. Your changes from here on are a new version; the saved one stays in Checkpoints.`);
  };

  const boxes = stripBoxes(recipe, registry, run);
  // CMYK lanes: lane order is the pass order; Independent inks get one row per lane.
  const lp = laneProps({ recipe, registry, run, plot, view, currentView: () => viewRef.current, changeView, apply, applySelecting, setNotice, link: (l) => void link(l) });
  const lanes = lp.lanes;
  // The strip's box keys, joined, so the stale set below is rebuilt only when something changes.
  const stripKeys = [...boxes.map((b) => b.key), ...(lp.strip.laneRows ?? []).flatMap((r) => r.boxes.map((b) => b.key)), STACK_KEY].join("\n");
  const staleStrip = useMemo(() => staleThumbKeys(stripKeys.split("\n"), stripWaiting, run.freshThumbs), [stripKeys, stripWaiting, run.freshThumbs]);
  // CMYK views: four panels, the other inks faint under one ink's step, opaque inks in pass order (only the view).
  const inks = inkCanvas(view, recipe, registry, plot, hidden);
  // One reading of the estimate for the chip, its ⓘ and the notice line's budget.
  const summary = setupSummary(recipe, run.estimate, run.error ? null : plot);
  const details = estimateDetails(recipe, plot, run.estimate, run.steps);
  const mod = modKey(navigator.platform);
  const projectName = sourceName === "sample" ? "Sample picture" : sourceName;

  return (
    <div
      ref={appRef}
      className="app"
      data-hide-top={barHidden("top") ? "" : undefined}
      data-hide-side={barHidden("side") ? "" : undefined}
      data-hide-strip={barHidden("strip") ? "" : undefined}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={(e) => {
        // Only files count: dragging a strip box carries no "Files" type, so it never lights the overlay.
        if (!e.dataTransfer.types.includes("Files")) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragLeave={() => {
        // Enter/leave fire for every child crossed, so count them and hide only at zero.
        if (dragDepth.current === 0) return;
        dragDepth.current -= 1;
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        dragDepth.current = 0;
        setDragging(false);
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) void loadFile(f);
      }}
    >
      <input
        ref={openInput}
        type="file"
        className="open-file"
        hidden
        accept="image/*,.png,.jpg,.jpeg,.webp,.tif,.tiff,.svg,.json,.zip"
        onChange={(e) => {
          const f = e.target.files?.[0];
          // Cleared, so picking the same file again still opens it.
          e.target.value = "";
          if (f) void loadFile(f);
        }}
      />
      <input
        ref={bundleInput}
        type="file"
        className="open-bundle"
        hidden
        accept=".zip,application/zip,application/x-zip-compressed"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void loadFile(f);
        }}
      />
      <header className="top" id={BAR_IDS.top}>
        <MainMenu
          onOpen={openPicker}
          recent={() => (library ? recentProjects(library, project?.id ?? null) : Promise.resolve([]))}
          onOpenRecent={(id) => void openProjectById(id)}
          onSample={() => void openSample()}
          onSaveRecipe={downloadRecipe}
          onDownloadBundle={(leaveOut) => project && void downloadBundle(project, leaveOut).then(setNotice, (e) => setNotice(errText(e)))}
          onOpenBundle={() => bundleInput.current?.click()}
          canBundle={project !== null}
          onExport={goToExport}
          onBatch={() => setBatchOpen(true)}
          onPresets={openGallery}
          onStartOver={startOver}
          onShortcuts={() => setShortcuts(true)}
          ready={ready}
          mod={mod}
        />
        <WorkTitle recipe={recipe} onRename={(title) => apply(renamed(recipe, title), false)} />
        <span className="project-name" title={`Image: ${projectName}`}>
          {projectName}
        </span>
        <span className="history-btns">
          <button onClick={back} disabled={!canUndo(history)} title="Back: undo the last change (⌘Z)" aria-label="Back">
            ← <span className="label">Back</span>
          </button>
          <button onClick={forward} disabled={!canRedo(history)} title="Forward: redo (⇧⌘Z)" aria-label="Forward">
            <span className="label">Forward</span> →
          </button>
        </span>
        <button className="presets-btn" onClick={openGallery} disabled={!ready} title="Start from a ready-made set of steps, shown on your picture">
          Presets
        </button>
        <ModeSwitch mode={view.mode} onMode={(m) => changeView(setMode(view, m))} />
        <span className="spacer" />
        <SetupChip summary={summary} details={details} status={run.refining ? "refining" : run.busy ? "working" : null} onOpen={() => {
          changeView(openSetup(view));
          setBars((s) => showBar(s, "page", "side"));
        }} />
        <label className="toggle" title="Live: recompute while you drag. Manual: press Update.">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Live
        </label>
        {dirty && (
          <button
            className="primary"
            onClick={() => {
              setDirty(false);
              send(recipe, false);
            }}
          >
            Update
          </button>
        )}
        <span className="cp-group">
          <button className="cp-save" onClick={() => void saveCheckpoint()} disabled={!project} title="Save the current settings as a checkpoint, with a small picture (⌘S)" aria-label="Save checkpoint">
            ＋ <span className="label">
              Save<span className="long"> checkpoint</span>
            </span>
          </button>
          <button className={sidebar ? "on" : ""} onClick={() => setSidebar(!sidebar)} aria-pressed={sidebar} title="Show or hide your checkpoints (S)">
            Checkpoints
          </button>
        </span>
      </header>

      <main className="work">
        <section className="view">
          <NoticeLine
            items={canvasNotices({
              budget: details?.budget ?? null,
              warnings: run.warnings,
              notLines: recipe.target.kind === "plotter" && notLines.length ? notLinesNotice(notLines) : null,
              notice,
            })}
            onDismiss={() => setNotice(null)}
          />
          <div
            ref={zoomer.frame}
            className={`canvas-frame${failCue?.dim ? " failed" : ""}${staleCanvas ? " stale" : ""}${view.zoom.scale > 1 ? " zoomed" : ""}${zoomer.space ? " space-pan" : ""}${zoomer.panning ? " panning" : ""}`}
            {...zoomer.handlers}
          >
          {dragging && <div className="drop-overlay" aria-hidden="true">Drop to open</div>}
          {ready && sourceName === "sample" && !dragging && <div className="sample-banner">Sample picture · drop an image here, or {mod}O</div>}
          <InkTips.Provider value={inkTips}>
          {failCue && (
            <div className="failed-note" role="alert">
              {failCue.message}
            </div>
          )}
          {compare ? (
            <CompareCanvas
              paper={recipe.paper}
              compare={compare}
              targets={compareTargets}
              views={run.compared}
              labelOf={(b) => {
                const box = boxes.find((x) => x.key === b);
                return box ? bandOption(box).label : ""; // a removed step's strip, until the view catches up
              }}
              looking={lookingBand(view, recipe)}
              hidden={hidden}
              showTravel={showTravel && recipe.target.kind === "plotter"}
              busy={run.busy}
              onChange={(c) => changeView(setCompare(viewRef.current, c))}
              zoom={view.zoom}
            />
          ) : inks?.panels ? (
            <FourPanels
              paper={recipe.paper}
              panels={inks.panels}
              // The stage itself, never the export proof (one picture, not inks): the lines too with Preview as exported on.
              rasters={inspected ? inspected.rasters : run.rasterLayers}
              plot={inspected ? inspected.plot : plot}
              empty={run.busy ? "Working…" : "Nothing to show at this stage"}
              hidden={hidden}
              showTravel={showTravel && recipe.target.kind === "plotter" && (!inspected || inspected.kind === "plot")}
              underlay={showSource && inspect !== "source" ? run.underlay : null}
              zoom={view.zoom}
            />
          ) : (
          <StageView
            paper={recipe.paper}
            rasters={viewRasters}
            plot={viewPlot}
            showTravel={showTravel && recipe.target.kind === "plotter" && (!inspected || inspected.kind === "plot")}
            underlay={showSource && inspect !== "source" ? run.underlay : null}
            hidden={hidden}
            inks={inks ? { focus: inks.focus, otherInks: inks.otherInks, opaque: inks.opaque, order: inks.order } : undefined}
            empty={run.busy ? "Working…" : "Nothing to show at this stage"}
            head={head}
            around={inspected && inspected.kind !== "source" && inspected.kind !== "image" ? run.others : null}
            ghost={liveOn && !inspected ? plot : null}
            onPick={
              liveOn && follow.arming
                ? (p) => follow.hereAt(p, Math.max(2, 3 * Math.max(...plot!.layers.map((l) => l.ink.widthMm))))
                : undefined
            }
            zoom={view.zoom}
            focus={view.mode === "design" ? focusMap : null}
          />
          )}
          </InkTips.Provider>
          <CanvasTools
            second={
              !compare && ((solo !== null && shown) || inks || viewLayers.length > 1) ? (
                <>
                  {solo !== null && shown && (
                    <>
                      <span className="tools-label">
                        Showing only <strong>{shown.layers[0]!.name}</strong>
                      </span>
                      <button onClick={() => changeView(toggleSolo(view, null))} title="Show every pen again">
                        All pens
                      </button>
                    </>
                  )}
                  {inks && <InkViewBar canvas={inks} view={view} onView={changeView} />}
                  {viewLayers.length > 1 &&
                    viewLayers.map((l) => (
                      <label key={l.id} className="chip" title="Show or hide this layer">
                        <input
                          type="checkbox"
                          checked={!hidden.has(l.id)}
                          onChange={() => {
                            const h = new Set(hidden);
                            if (h.has(l.id)) h.delete(l.id);
                            else h.add(l.id);
                            setHidden(h);
                          }}
                        />
                        <span className="swatch" style={{ background: l.color }} /> {l.name}
                      </label>
                    ))}
                </>
              ) : null
            }
          >
            {compare ? (
              <>
                <span className="tools-label">{selected >= 0 ? <>Sliders for <strong>{stepTitle(selected)}</strong></> : shiftHint(compare)}</span>
                <CompareBar compare={compare} chain={recipe} selected={selected} options={boxes.map(bandOption)} looking={lookingBand(view, recipe)} aspect={recipe.paper.widthMm / recipe.paper.heightMm} onChange={(c) => changeView(setCompare(viewRef.current, c))} />
                <button
                  ref={doneCompareBtn}
                  onClick={() => {
                    compareFocus.current = true;
                    changeView(toggleCompare(view, recipe));
                  }}
                  title="Leave the comparison and show one picture again"
                >
                  Done comparing
                </button>
              </>
            ) : (
              <>
                {viewTitle ? (
                  <>
                    <span className="tools-label">
                      Viewing: <strong>{inks?.panels ? panelsTitle(inks, stepTitle(selected)) : viewTitle}</strong>
                    </span>
                    <button onClick={() => changeView(select(view, RESULT))} title="Show the end result again">
                      Show final
                    </button>
                  </>
                ) : inks?.panels ? (
                  <span className="tools-label">
                    Viewing: <strong>{panelsTitle(inks, "")}</strong>
                  </span>
                ) : null}
                {view.mode === "design" && (
                  <button
                    ref={compareBtn}
                    className="toggle-btn"
                    onClick={() => {
                      compareFocus.current = true;
                      changeView(toggleCompare(view, recipe));
                    }}
                    title="Compare several steps on the same image: side by side, top to bottom, in a lens or in boxes">
                    Compare
                  </button>
                )}
                <button
                  className="tool-toggle"
                  aria-pressed={asExported}
                  aria-label="Preview as exported"
                  title="Preview as exported: draw the page the way the exported file will look, at the target's resolution, with halftones, mirror and registration marks."
                  onClick={() => showAsExported(!asExported)}
                >
                  <IconExported />
                </button>
                {recipe.target.kind === "plotter" && !asExported && (
                  <button className="tool-toggle" aria-pressed={showTravel} aria-label="Show pen-up travel" title="Show pen-up travel: draw the moves the pen makes while lifted." onClick={() => setShowTravel(!showTravel)}>
                    <IconTravel />
                  </button>
                )}
                {inspect !== "source" && (
                  <button className="tool-toggle" aria-pressed={showSource} aria-label="Show source underneath" title="Show source underneath: put your image under the lines, to check how they sit." onClick={() => setShowSource(!showSource)}>
                    <IconSource />
                  </button>
                )}
              </>
            )}
            <ZoomBar zoom={view.zoom} onZoom={zoomTo} />
          </CanvasTools>
          {working && exporting === null && (run.progress || slowRun) && (
            <RunProgress
              className="on-canvas"
              label={progressDef ? `${exporting ? "Exporting" : "Running"}: ${progressDef.title}…` : exporting ? "Exporting…" : "Working…"}
              fraction={run.progress?.fraction ?? null}
              onCancel={cancelRun}
            />
          )}
          </div>
          {present.map((b) => (
            <EdgeKnob
              key={b}
              bar={b}
              label={b === "top" ? "Top bar" : b === "side" ? "Sidebar" : view.mode === "plot" ? "Passes" : "Recipe strip"}
              shown={!barHidden(b)}
              controls={BAR_IDS[b]}
              onToggle={() => setBars((s) => toggleBar(s, view.mode, b))}
              knobRef={knobs[b]}
            />
          ))}
        </section>

        <aside
          id={BAR_IDS.side}
          className={`side${pinOver ? " pin-over" : ""}`}
          aria-label={view.mode === "design" ? "Steps" : view.mode === "page" ? "Page setup" : "Plot"}
          onDragOver={(e) => {
            if (view.mode !== "design" || !e.dataTransfer.types.includes(STEP_DRAG)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setPinOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPinOver(false);
          }}
          onDrop={(e) => {
            const id = e.dataTransfer.getData(STEP_DRAG);
            setPinOver(false);
            if (!id) return;
            // A box from the strip, not a file: don't open anything.
            e.preventDefault();
            e.stopPropagation();
            pinDropped(id);
          }}
        >
          {view.mode === "design" && (
            <>
              {(selected >= 0 || view.selection.kind === "source") && (
                <div className="side-head">
                  <span>{selected >= 0 ? `Looking at step ${selected + 1} of ${recipe.steps.length}` : "Looking at the source"}</span>
                  <span className="side-head-tools">
                    <button className="link" onClick={() => changeView(select(view, RESULT))} title="Show the end result and every step's settings">
                      All steps
                    </button>
                  </span>
                </div>
              )}
              {view.selection.kind === "source" && <p className="hint side-note">The source, as placed on the paper. Pick a step in the strip below to change its settings.</p>}
              {view.selection.kind === "source" && recipe.input === "image" && !isSplit(recipe, registry) && (
                <div className="card split-card">
                  <button onClick={() => void split()} title="Split the picture into cyan, magenta, yellow and black inks. The steps after it apply to every ink (Linked).">
                    Split into CMYK
                  </button>
                  <p className="hint">Four inks, one set of settings for all. Your current settings are saved as a checkpoint first.</p>
                </div>
              )}
              {lanes && view.selection.kind === "result" && (
                <StackPanel
                  layers={lanes.layers}
                  names={lanes.names}
                  plot={plot}
                  estimate={run.estimate}
                  passOrder={recipe.passOrder}
                  hidden={hidden}
                  onHide={(id, hide) => {
                    const h = new Set(hidden);
                    if (hide) h.add(id);
                    else h.delete(id);
                    setHidden(h);
                  }}
                  onPassOrder={(order) => apply({ ...recipe, passOrder: order }, false)}
                  mix={view.inkMix}
                  onMix={(m) => changeView(setInkMix(viewRef.current, m))}
                />
              )}
              <StepList
                recipe={recipe}
                {...(cards && { cards })}
                pins={view.pins}
                onPin={flipPin}
                onBranch={project ? branch : null}
                registry={registry}
                steps={run.steps}
                staleIds={run.staleIds}
                error={run.error}
                inspect={inspect}
                onInspect={inspectStage}
                onChange={(r, proxy, step) => apply(r, proxy, step)}
                onRun={() => {
                  setDirty(false);
                  setNotice(null);
                  send(recipe, false, true);
                }}
                progress={run.busy ? run.progress : null}
                onCancel={cancelRun}
                onHelp={setHelp}
                onNotice={setNotice}
                onSuggest={(n, seed) => runner.suggest(n, seed)}
                onSuggestPens={(r, step, choices, paper, n) => runner.suggestPens(r, step, choices, paper, n)}
                pens={pens}
                onOpenPens={openPens}
                onFocus={setFocusRange}
                {...lp.sidebar}
              />
            </>
          )}
          {view.mode === "page" && (
            <PagePanel
              recipe={recipe}
              onChange={(r, proxy) => apply(r, proxy ?? false)}
              layers={finalLayers}
              working={run.working}
              pens={pens}
              onOpenPens={openPens}
              onSavePen={(e) => void savePens([e]).catch((err) => setNotice(errText(err)))}
            />
          )}
          {view.mode === "plot" && (
            <PlotPanel
              recipe={recipe}
              registry={registry}
              steps={run.steps}
              plot={plot}
              shown={shown}
              estimate={run.estimate}
              busy={run.busy}
              playback={playback}
              live={follow}
              soloed={solo !== null}
              onSend={() => void sendToPlotter()}
              onPassOrder={(order) => apply({ ...recipe, passOrder: order }, false)}
              canExport={recipe.target.kind !== "plotter" || plot !== null}
              exporting={exporting}
              sending={sending}
              progress={exporting !== null || run.busy ? (run.progress ?? { fraction: null }) : null}
              onCancel={cancelRun}
              onExport={(f) => void exportAs(f)}
              onDownloadRecipe={downloadRecipe}
              onCopyCli={() => void navigator.clipboard?.writeText(cli).then(() => setNotice(`Copied: ${cli}`))}
            />
          )}
        </aside>
        <CheckpointSidebar
          open={sidebar}
          onToggle={() => setSidebar((o) => !o)}
          library={library}
          project={project}
          persistent={persistent}
          version={saved}
          onSave={() => void saveCheckpoint()}
          onRestore={(cp) => void restore(cp)}
          onNotice={setNotice}
        />
      </main>
      {view.mode === "design" && (
        <Strip
          id={BAR_IDS.strip}
          progress={run.busy ? run.progress : null}
          recipe={recipe}
          registry={registry}
          boxes={boxes}
          thumbs={run.thumbs}
          stale={staleStrip}
          selected={view.selection.kind === "step" ? view.selection.id : view.selection.kind === "source" ? "source" : null}
          size={view.thumb}
          pins={view.pins}
          comparing={!!compare}
          onSelect={(key, shift) => {
            // The Stack box: all the inks together, the end result.
            if (key === STACK_KEY) return changeView(select(view, RESULT));
            const sel = key === "source" ? SOURCE : stepSelection(key);
            // While comparing a click only changes the sidebar; shift-click adds a strip, fills the lens or adds a box.
            const why = shift && compare ? shiftRefusal(compare, key) : null;
            if (why) confirmSaved(why);
            changeView(clickBox(view, sel, shift));
          }}
          onBypass={(index) => {
            const res = toggleBypass(recipe, index, registry);
            if ("reason" in res) setNotice(res.reason);
            else apply(res.recipe, false);
          }}
          onRemove={(index) => {
            const res = removeStep(recipe, index, registry);
            if ("reason" in res) setNotice(res.reason);
            else apply(res.recipe, false);
          }}
          onResize={(px) => changeView(resizeThumbs(viewRef.current, px))}
          onNotice={setNotice}
          onAdd={(gap, stepId) => {
            // On purpose: the new step ends up selected (canvas and settings), since you add a
            // step to set it up next. A split goes through `split` (checkpoint first) instead.
            const res = addAt(recipe, registry, gap, stepId);
            if ("reason" in res) setNotice(res.reason);
            else if (res.split) void split(gap);
            else applySelecting(res.recipe, res.id);
          }}
          onSwap={(index, stepId) => {
            const res = swapAt(recipe, registry, index, stepId);
            if ("reason" in res) return setNotice(res.reason);
            applySelecting(res.recipe, res.id);
            setNotice(`${registry.get(stepId)?.title ?? stepId} is in place of ${res.replaced}. Back undoes it.`);
          }}
          onMove={(from, gap) => {
            const id = recipe.steps[from]?.id;
            const res = moveToGap(recipe, registry, from, gap);
            if ("reason" in res) setNotice(res.reason);
            else if (id) applySelecting(res.recipe, id);
          }}
          drawings={
            <DrawingsBar
              recipe={recipe}
              ready={ready}
              project={project}
              onSwitch={openDrawing}
              onHide={(id, hide) => apply(hideDrawing(recipe, id, hide), false)}
              onRename={(id, name) => apply(renameDrawing(recipe, id, name), false)}
              onRemove={(id) => {
                showPage();
                setNotice(`Removed “${recipe.drawings!.find((d) => d.id === id)!.name}”. Back undoes it.`);
                const next = removeDrawing(recipe, id);
                keepHidden(recipe, next, id);
                apply(next, false);
              }}
              onAdd={newDrawing}
              onMask={(mask, drag) => {
                // A mask shows on the page, not in a step's own picture.
                if (view.compare || view.selection.kind !== "result") showPage();
                apply(setMask(recipe, mask), drag);
              }}
            />
          }
          lanes={lanes}
          onUnsplit={() => void unsplit()}
          onScreenAngles={(on) => apply({ ...recipe, screenAngles: on }, false)}
          {...lp.strip}
          hidden={hidden}
        />
      )}
      {passStrip && plot && (
        <PassStrip id={BAR_IDS.strip} boxes={passBoxes(plot, run.estimate)} thumbs={run.passThumbs} solo={solo} size={view.thumb} onSolo={(id) => changeView(toggleSolo(viewRef.current, id))} />
      )}
      {!ready && (
        <div className="starting" role="status">
          Opening your last session…
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {gallery && <PresetGallery items={gallery} thumbs={galleryThumbs} stale={galleryStale} onPick={(id) => void choosePreset(id)} onClose={closeGallery} />}
      {batchOpen && <BatchPanel recipe={recipe} onClose={() => setBatchOpen(false)} />}
      {penDialog && pens && (
        <PenLibraryDialog
          pens={pens}
          onPage={new Set(recipe.inks.flatMap((i) => i.penId ?? []))}
          persistent={persistent}
          onAdd={(e) => apply({ ...recipe, inks: addToPage(recipe.inks, e) }, false)}
          onPut={savePens}
          onDelete={deletePen}
          onClose={() => setPenDialog(false)}
          onLateError={setNotice}
          machine={recipe.machine}
          paper={recipe.paper}
          sheets={sheets}
          onSheets={(made) => {
            setSheets((have) => [...made, ...have]);
            return rememberSheets(defaultLocalStorage(), made);
          }}
          onCompare={(fits, ids) => compareMethods(recipe, pens, fits, ids, (step, asked, n) => runner.suggestPens(recipe, step, asked.pens, asked.paper, n))}
        />
      )}
      {shortcuts && <ShortcutsDialog mod={mod} onClose={() => setShortcuts(false)} />}
      {help && <HelpPanel markdown={help.help} links={wikiLinks[help.id]} onClose={() => setHelp(null)} />}
    </div>
  );
}

/** The bars' ids (each knob's aria-controls), in the order their knobs are listed. */
const BAR_IDS = { top: "top-bar", side: "side-bar", strip: "bottom-strip" } as const satisfies Record<Bar, string>;
const BAR_ORDER: readonly Bar[] = ["top", "side", "strip"];

/** A strip's chip and label: the source, or the step's place and name. */
const bandOption = (b: StripBox): BandOption => ({ key: b.key, label: b.index < 0 ? "Source" : `${b.index + 1} · ${b.title}${b.enabled ? "" : " (off)"}` });

function notLinesNotice(names: string[]): string {
  const n = names.length;
  return `${n === 1 ? "1 layer isn't" : `${n} layers aren't`} lines yet, so ${n === 1 ? "it" : "they"} won't plot: ${names.join(", ")}. Add Centerline (or another line step) for ${n === 1 ? "it" : "them"}.`;
}
