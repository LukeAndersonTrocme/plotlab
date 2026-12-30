import { useRef, useState } from "react";
import {
  isChanged,
  isVisible,
  moveStep,
  removeStep,
  resetParam,
  resetAllInks,
  resetLaneStep,
  resetStep,
  setLaneParam,
  validated,
  type AnyStep,
  type LayerInfo,
  type Paint,
  type ParamDecl,
  type PenChoice,
  type Recipe,
  type RecipeStep,
  type StageKind,
  type StepRegistry,
} from "@plotlab/engine";
import { LayerScope } from "./LayerScope.tsx";
import { applySuggested, drawWithOneInk, drawWithPens, penRequest, pictureColours, turnIntoPens, type Edited } from "./cellPens.ts";
import { FillNote, PenTicks, ScannedPaper, SuggestPens } from "./CellPenControls.tsx";
import { ParamControl, ParamLabel } from "./ParamControl.tsx";
import type { PenEntry } from "./storage/index.ts";
import { isShown, splitSettings } from "./settings.ts";
import { bandsForCard, type RangeFocus } from "./ranges.ts";
import { suggestTarget } from "./suggest.ts";
import type { InspectTarget, StepInfo } from "./protocol.ts";
import { bypassRule, removeCheck, STAGE_NAMES, toggleBypass } from "./strip.ts";
import { allInks, laneNudge, stripHidden, unlinkedNotice } from "./lanes.ts";
import { movedText, nudge, shownPlace } from "./gaps.ts";
import { ProgressButton, RunProgress } from "./Progress.tsx";

/** Which cards the sidebar shows, by chain position (from `sidebarSteps` in view.ts). */
export interface SidebarCards {
  /** The step being looked at, on top with its actions; null for the source. */
  looking: number | null;
  /** The other pinned steps, in recipe order. */
  pinned: number[];
  lookingPinned: boolean;
}

/**
 * The chain as one ordered list (ADR 0009): stage dividers where the data type changes,
 * drag (or ↑/↓) to reorder within the type rules, remove, disable. Steps are added with the
 * strip's "+" (Strip.tsx), which offers only the steps that fit at that point.
 * With `cards`, the sidebar's working view instead: the step being looked at (with Switch
 * off, Branch from here and Remove), then the pinned steps and a place to drop more.
 */
export function StepList(props: {
  recipe: Recipe;
  /** Show these cards instead of every step. */
  cards?: SidebarCards;
  /** Ids of the pinned steps. */
  pins: readonly string[];
  onPin: (id: string) => void;
  /** Save a checkpoint before trying something else from this step on; null when checkpoints are off. */
  onBranch: ((index: number) => void) | null;
  registry: StepRegistry;
  steps: StepInfo[];
  /** On-demand steps that need a Run, by step id (`RunState.staleIds`): follows the step through a reorder. */
  staleIds: string[];
  error: { message: string; index?: number } | null;
  inspect: InspectTarget;
  onInspect: (t: InspectTarget) => void;
  onChange: (r: Recipe, proxy: boolean, step?: AnyStep) => void;
  onRun: () => void;
  /** A slow step's progress in the run in flight (#114), by chain position; null when none. */
  progress?: { index: number; fraction: number } | null;
  onCancel?: () => void;
  onHelp: (def: AnyStep) => void;
  onNotice: (msg: string) => void;
  /** Palette text picked from the source picture (cell dither's Suggest from picture). */
  onSuggest?: (n: number, seed: number) => Promise<string>;
  /** Library pens ranked for the picture as it reaches step `step` (cell dither's Suggest from my pens). */
  onSuggestPens?: (recipe: Recipe, step: string, pens: Array<{ id: string; paint: Paint }>, paper: Paint, n: number) => Promise<PenChoice>;
  /** The pen library; null until it is read. */
  pens?: PenEntry[] | null;
  onOpenPens?: () => void;
  /**
   * Independent inks: the step being looked at was picked in this ink's lane, so its card
   * shows and edits that ink's settings (`setLaneParam`) and can take the step out of the lane.
   */
  lane?: { layer: string; name: string } | null;
  onRemoveFromLane?: (index: number, layer: string) => void;
  /** A Fill card's picked texture range and its step's id, to ring on the canvas (#216); null for none. */
  onFocus?: (focus: (RangeFocus & { step: string }) | null) => void;
}) {
  const { recipe, registry } = props;
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [editing, setEditing] = useState<Record<number, string | null>>({});
  /** What the last Move left / Move right did, for screen readers. */
  const [said, setSaid] = useState("");
  /** Ids of the steps waiting for a suggested palette. */
  const [suggesting, setSuggesting] = useState<ReadonlySet<string>>(new Set());

  /** Apply an edit; when it turns linked inks independent, say so (as Independent does). */
  const change = (next: Recipe, proxy: boolean, step?: AnyStep) => {
    props.onChange(next, proxy, step);
    // Said at the first change that unlinks them (a drag's preview already does).
    const note = unlinkedNotice(recipe, next, registry);
    if (note) props.onNotice(note);
  };
  const commit = (res: { recipe: Recipe } | { reason: string }) => {
    if ("reason" in res) props.onNotice(res.reason);
    else change(res.recipe, false);
  };
  const patchStep = (index: number, patch: Partial<RecipeStep>, proxy: boolean) => {
    const steps = recipe.steps.map((s, i) => (i === index ? { ...s, ...patch } : s));
    const def = registry.get(recipe.steps[index]!.step);
    // Which inks a step applies to goes through the chain rules, like moving it: the chain and
    // every ink's lane must still work.
    if ("layers" in patch) {
      const res = validated(recipe, steps, registry, `${def?.title ?? "This step"} can't apply to just those: `);
      if ("reason" in res) return props.onNotice(res.reason);
    }
    change({ ...recipe, steps }, proxy, def);
  };
  /** An edit to a cell dither's pens, with what there is to say about it. */
  const editCells = (index: number, edit: () => Edited) => {
    try {
      const { recipe: next, notice } = edit();
      latest.current.change(next, false, registry.get(recipe.steps[index]!.step));
      if (notice) props.onNotice(notice);
    } catch (e) {
      props.onNotice(e instanceof Error ? e.message : String(e));
    }
  };
  /** Ask the worker, then write the answer into the latest recipe, at the step wherever it is by then. */
  const askForCells = <T,>(index: number, ask: () => Promise<T>, apply: (r: Recipe, at: number, answer: T) => Edited) => {
    const id = recipe.steps[index]!.id;
    setSuggesting((s) => new Set(s).add(id));
    ask()
      .then(
        (answer) => {
          const now = latest.current.recipe, at = suggestTarget(now, id);
          // Gone back to one ink meanwhile: the answer has nowhere to go.
          if (at !== null && now.steps[at]!.params.use === "pens") latest.current.editCells(at, () => apply(now, at, answer));
        },
        (e: Error) => props.onNotice(e.message),
      )
      .finally(() => setSuggesting((s) => { const next = new Set(s); next.delete(id); return next; }));
  };
  const suggestFromPens = (index: number) => {
    const { id, params } = recipe.steps[index]!, library = props.pens!, asked = penRequest(recipe, index, library);
    if (asked.pens.length === 0) return props.onNotice("Every pen in your library has a chisel tip, and a chisel's hatch can't be predicted. Match the cells as solid, or add a round pen.");
    askForCells(index, () => props.onSuggestPens!(recipe, id, asked.pens, asked.paper, Number(params.penCount)), (r, at, choice) => applySuggested(r, at, library, choice, asked, registry));
  };
  const suggestColours = (index: number) => {
    const { params } = recipe.steps[index]!;
    askForCells(index, () => props.onSuggest!(Math.max(2, Number(params.penCount)), Number(params.seed)), (r, at, text) => pictureColours(r, at, text, registry));
  };
  /**
   * Suggest from picture for the step at `index`: the answer comes back after a worker round trip, so it is written
   * through the latest render's recipe and `setParam`, to the step found by id (it may have moved or gone meanwhile).
   */
  const suggest = (index: number, n: number, seed: number) => {
    const id = recipe.steps[index]!.id;
    setSuggesting((s) => new Set(s).add(id));
    props.onSuggest!(n, seed)
      .then(
        (text) => {
          const at = suggestTarget(latest.current.recipe, id);
          if (at !== null) latest.current.setParam(at, "palette", text, false);
        },
        (e: Error) => props.onNotice(e.message),
      )
      .finally(() => setSuggesting((s) => { const next = new Set(s); next.delete(id); return next; }));
  };
  /** The lane the card at `index` edits: only the card being looked at, picked in a lane. */
  const laneAt = (index: number) => (props.lane && props.cards?.looking === index ? props.lane : null);
  const setParam = (index: number, name: string, value: unknown, proxy: boolean) => {
    const rs = recipe.steps[index]!;
    const layer = editing[index] ?? null;
    if (layer === null) {
      // From a lane: that ink's settings when it's independent. Else a linked edit: the shared
      // settings, written once for every ink (lanes, #66).
      // With no lane, on independent inks: every ink (their own copies too).
      const res = setLaneParam(recipe, registry, rs.id, name, value, laneAt(index)?.layer ?? null);
      if ("reason" in res) props.onNotice(res.reason);
      else change(res.recipe, proxy, registry.get(rs.step));
    } else patchStep(index, { layerParams: { ...rs.layerParams, [layer]: { ...rs.layerParams?.[layer], [name]: value } } }, proxy);
  };
  const latest = useRef({ recipe, setParam, change, editCells });
  latest.current = { recipe, setParam, change, editCells };
  /**
   * Move left / Move right on the focused card (for touch, and anyone not dragging): the strip's
   * keyboard move, by the same rule (in a lane, along that lane through the lane guard).
   */
  const moveBy = (index: number, dir: -1 | 1) => {
    const rs = recipe.steps[index]!;
    const title = registry.get(rs.step)?.title ?? rs.step;
    const lane = laneAt(index);
    if (lane) {
      const res = laneNudge(recipe, registry, rs.id, lane.layer, dir);
      if ("reason" in res) return props.onNotice(res.reason);
      change(res.recipe, false);
      return setSaid(movedText(title, res.to, lane.name));
    }
    // As in the strip's row: not across the Independent lanes, and counting the boxes it shows.
    const hidden = stripHidden(recipe, registry);
    const res = nudge(recipe, registry, index, dir, hidden);
    if ("reason" in res) return props.onNotice(res.reason);
    change(res.recipe, false);
    setSaid(movedText(title, shownPlace(res.to, hidden)));
  };
  /**
   * A texture's "settings ↓" link (Texture by tone): bring the first shown setting of that texture
   * (other than Fill with) into view in the step's card, opening More settings if it's there, and flash it.
   */
  const showSettings = (id: string, decls: Record<string, ParamDecl>, values: Record<string, unknown>, texture: string) => {
    const name = Object.keys(decls).find((n) => n !== "kind" && decls[n]!.visibleWhen?.equals.includes(texture) && isVisible(decls, n, values));
    const card = document.querySelector(`.card.step[data-step="${CSS.escape(id)}"]`);
    const el = name ? card?.querySelector<HTMLElement>(`[data-param="${CSS.escape(name)}"]`) : null;
    if (!el) return;
    const more = el.closest("details");
    if (more) more.open = true;
    el.scrollIntoView({ block: "nearest" });
    el.classList.remove("flash");
    void el.offsetWidth; // restart the fade when the link is pressed again
    el.classList.add("flash");
    window.setTimeout(() => el.classList.remove("flash"), 1000);
  };
  /** What step `index` warned about on its last run, and the layers it made (to name them). */
  const warningsFor = (index: number) => props.steps.find((s) => s.index === index)?.warnings ?? [];
  const layersFor = (index: number) => props.steps.find((s) => s.index === index)?.layers ?? [];
  /** Layers arriving at step `index`: the output of the last step before it that ran. */
  const inputLayers = (index: number): LayerInfo[] => [...props.steps].reverse().find((s) => s.index < index)?.layers ?? [];

  let kind: StageKind = recipe.input;
  const items: JSX.Element[] = [
    <div key="src" className={`divider${props.inspect === "source" ? " on" : ""}`} onClick={() => props.onInspect("source")}>
      Source{recipe.input !== "image" ? ` · enters as ${STAGE_NAMES[recipe.input].toLowerCase()}` : ""}
    </div>,
  ];
  recipe.steps.forEach((rs, index) => {
    const def = registry.get(rs.step);
    if (!def) return;
    const enabled = rs.enabled !== false;
    if (enabled && def.output !== kind) {
      kind = def.output as StageKind;
      items.push(
        <div key={`d${index}`} className="divider">
          {STAGE_NAMES[kind]}
        </div>,
      );
    }
    const layerStep = Boolean(def.runLayer);
    const lane = editing[index] == null ? laneAt(index) : null;
    const layer = editing[index] ?? lane?.layer ?? null;
    const values = layer === null ? rs.params : { ...rs.params, ...rs.layerParams?.[layer] };
    // In a lane every setting is the ink's own: changed means not the default.
    const changedHere = (name: string, decl: ParamDecl) =>
      lane ? isChanged(decl, values[name]) : layer === null ? isChanged(decl, rs.params[name]) : rs.layerParams?.[layer]?.[name] !== undefined;
    // No lane and no "Settings for" ink, on independent inks: the card edits every ink.
    const everyInk = !lane && editing[index] == null && allInks(recipe, registry, rs.id);
    const resetHere = (name: string) =>
      lane || everyInk
        ? setParam(index, name, (def.params[name] as ParamDecl).default, false)
        : props.onChange(resetParam(recipe, index, name, registry, layer ?? undefined), false);
    const stepChanged =
      Object.keys(rs.layerParams ?? {}).length > 0 || Object.entries(def.params).some(([n, d]) => isChanged(d as ParamDecl, rs.params[n]));
    // By step id, like the strip's boxes: right after a reorder the last run's places are someone else's.
    const stale = props.staleIds.includes(rs.id);
    const ran = props.steps.some((s) => s.id === rs.id);
    const pinned = props.pins.includes(rs.id);
    const focused = props.cards?.looking === index;
    const bypass = bypassRule(recipe, index, registry); // the strip toggle's rule too
    const remove = removeCheck(recipe, index, registry);
    items.push(
      <div
        key={`s${index}`}
        data-step={rs.id}
        className={[
          "card step",
          enabled ? "" : "disabled",
          props.error?.index === index ? "has-error" : "",
          props.inspect === index ? "inspected" : "",
          focused ? "focus" : "",
          dragFrom === index ? "dragging" : "",
        ].join(" ")}
        onDragOver={(e) => dragFrom !== null && e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (dragFrom !== null && dragFrom !== index) commit(moveStep(recipe, dragFrom, index, registry));
          setDragFrom(null);
        }}
      >
        <div className="card-head">
          <span
            className="handle"
            draggable
            title="Drag to reorder"
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              setDragFrom(index);
            }}
            onDragEnd={() => setDragFrom(null)}
          >
            ⠿
          </span>
          <button className="title link" title="Show this step's output" onClick={() => props.onInspect(index)}>
            {def.title}
          </button>
          {def.experimental && (
            <span className="badge experimental" title="Experimental: settings may change in a later version. Old recipes still load, with a warning.">
              experimental
            </span>
          )}
          <span className="card-tools">
            {!focused && (
              <>
                <button className="icon" aria-label={`Move ${def.title} up`} disabled={index === 0} onClick={() => commit(moveStep(recipe, index, index - 1, registry))}>
                  ↑
                </button>
                <button
                  className="icon"
                  aria-label={`Move ${def.title} down`}
                  disabled={index === recipe.steps.length - 1}
                  onClick={() => commit(moveStep(recipe, index, index + 1, registry))}
                >
                  ↓
                </button>
              </>
            )}
            {!focused && (
              <input
                type="checkbox"
                aria-label={`${enabled ? "Switch off" : "Switch on"} ${def.title}`}
                title={bypass.ok ? (enabled ? "On (untick to switch this step off)" : "Switched off") : bypass.reason}
                checked={enabled}
                disabled={!bypass.ok}
                onChange={() => commit(toggleBypass(recipe, index, registry))}
              />
            )}
            {stepChanged && (
              <button
                className="icon"
                title={lane ? `Defaults for this step, for ${lane.name} only: put its settings back (keeps the seed); the other inks keep theirs` : everyInk ? "Defaults for this step, for every ink: put each ink's settings back (keeps the seed); the inks stay independent" : "Defaults for this step: put every setting back (keeps the seed)"}
                aria-label={`Defaults for ${def.title}`}
                onClick={() =>
                  lane ? commit(resetLaneStep(recipe, registry, rs.id, lane.layer)) : everyInk ? commit(resetAllInks(recipe, registry, rs.id)) : props.onChange(resetStep(recipe, index, registry), false)
                }
              >
                ↺
              </button>
            )}
            <button className="help-btn" onClick={() => props.onHelp(def)} aria-label={`Help for ${def.title}`}>
              ?
            </button>
            <button
              className="pin-btn"
              aria-pressed={pinned}
              aria-label={`${pinned ? "Unpin" : "Pin"} ${def.title}`}
              title={pinned ? "Unpin: stop keeping these settings in the sidebar" : "Pin: keep these settings in the sidebar while you look at other steps"}
              onClick={() => props.onPin(rs.id)}
            >
              {pinned ? "Pinned" : "Pin"}
            </button>
            {!focused && (
              <button
                className="icon"
                aria-label={`Remove ${def.title}`}
                disabled={!remove.ok}
                title={remove.ok ? `Remove ${def.title}` : remove.reason}
                onClick={() => commit(removeStep(recipe, index, registry))}
              >
                ✕
              </button>
            )}
          </span>
        </div>
        <p className="summary">{def.summary}</p>
        {focused && (
          <>
            <div className="step-actions">
              <button
                disabled={!bypass.ok}
                title={bypass.ok ? (enabled ? "Skip this step and see what the chain does without it" : "Put this step back in the chain") : bypass.reason}
                onClick={() => commit(toggleBypass(recipe, index, registry))}
              >
                {enabled ? "Switch off" : "Switch on"}
              </button>
              <button
                disabled={!props.onBranch}
                title={props.onBranch ? "Save this version as a checkpoint, then try something else from this step on" : "Checkpoints are off for this image"}
                onClick={() => props.onBranch?.(index)}
              >
                Branch from here
              </button>
              <button disabled={!remove.ok} title={remove.ok ? `Take ${def.title} out of the recipe${lane ? ", for every ink" : ""} (Back undoes it)` : remove.reason} onClick={() => commit(removeStep(recipe, index, registry))}>
                Remove
              </button>
              {lane && props.onRemoveFromLane && (
                <button title={`Take ${def.title} out of the ${lane.name} lane only: the other inks keep it`} onClick={() => props.onRemoveFromLane!(index, lane.layer)}>
                  Take out of {lane.name}
                </button>
              )}
              <button className="move-left" title={`Move ${def.title} one place left in the ${laneAt(index) ? `${laneAt(index)!.name} lane` : "recipe strip"} (Alt+← on its box)`} onClick={() => moveBy(index, -1)}>
                Move left
              </button>
              <button className="move-right" title={`Move ${def.title} one place right in the ${laneAt(index) ? `${laneAt(index)!.name} lane` : "recipe strip"} (Alt+→ on its box)`} onClick={() => moveBy(index, 1)}>
                Move right
              </button>
            </div>
            {lane && !layerStep && <p className="hint lane-note">Settings for {lane.name} only.</p>}
            {!remove.ok && <p className="reason">{remove.reason}</p>}
          </>
        )}
        {enabled && layerStep && (
          <LayerScope
            step={rs}
            available={inputLayers(index)}
            editing={layer}
            onEditing={(l) => setEditing({ ...editing, [index]: l })}
            onChange={(patch) => patchStep(index, patch, false)}
          />
        )}
        {enabled && everyInk && <p className="hint all-inks-note">Settings for all inks: each ink's own settings change together. To change one ink, pick its box in a lane.</p>}
        {enabled && (() => {
          const control = (name: string) =>
            isShown(def.params, name, values) ? (
              name === "pens" && rs.step === "cell-dither" ? (
                <PenTicks
                  key={name}
                  recipe={recipe}
                  at={index}
                  help={def.params[name]!.help}
                  label={<ParamLabel text={def.params[name]!.label} changed={changedHere(name, def.params[name] as ParamDecl)} onReset={() => resetHere(name)} />}
                  onCommit={(ids) => setParam(index, name, ids, false)}
                  onOpenPens={() => props.onOpenPens?.()}
                />
              ) : (
              <ParamControl
                key={name}
                name={name}
                decl={def.params[name] as ParamDecl}
                value={values[name]}
                onDrag={(v) => setParam(index, name, v, true)}
                onCommit={(v) => (rs.step === "cell-dither" && name === "use" ? editCells(index, () => (v === "pens" ? drawWithPens(recipe, index, registry) : drawWithOneInk(recipe, index))) : setParam(index, name, v, false))}
                changed={changedHere(name, def.params[name] as ParamDecl)}
                onReset={() => resetHere(name)}
                {...((def.params[name] as ParamDecl).type === "ranges" && {
                  bands: bandsForCard(inputLayers(index), layer ?? undefined),
                  onShowSettings: (texture: string) => showSettings(rs.id, def.params, values, texture),
                  onFocus: props.onFocus && ((f: RangeFocus | null) => props.onFocus!(f && { ...f, step: rs.id })),
                })}
                {...(rs.step === "cell-dither" && name === "palette" && props.onSuggest && {
                  actions: [{
                    label: "Turn into pens",
                    title: "Put these colours on the page as pens you can edit, and draw the cells with them. The drawing may change; Back undoes it.",
                    onClick: () => editCells(index, () => turnIntoPens(recipe, index, registry)),
                  }, {
                    label: "Suggest from picture",
                    title: "Pick paints from the picture (how many: Colours to suggest) and write them into the palette. Back undoes it.",
                    onClick: () => suggest(index, Number(values.suggestColours), Number(values.seed)),
                    busy: suggesting.has(rs.id),
                  }],
                })}
              />
              )
            ) : null;
          /** Under "Cells will be" and its spacing, and under "Pens to use". */
          const after = (name: string) => {
            if (rs.step !== "cell-dither" || values.use !== "pens") return null;
            if (name === "hatchMm") return <FillNote key="fill-note" recipe={recipe} at={index} onChange={(r) => change(r, false, def)} />;
            if (name === "paperColour") return <ScannedPaper key="scanned-paper" recipe={recipe} at={index} onUse={(c) => setParam(index, name, c, false)} />;
            if (name === "penCount" && props.onSuggest && props.onSuggestPens)
              return (
                <SuggestPens
                  key="suggest-pens"
                  pens={props.pens ? props.pens.length : null}
                  busy={suggesting.has(rs.id)}
                  onLibrary={() => suggestFromPens(index)}
                  onPicture={() => suggestColours(index)}
                  onOpenPens={() => props.onOpenPens?.()}
                />
              );
            return null;
          };
          const { main, more } = splitSettings(def.params);
          const shownMore = more.filter((n) => isShown(def.params, n, values));
          return (
            <>
              {main.map((n) => [control(n), after(n)])}
              {shownMore.length > 0 && (
                <details className="more">
                  <summary>
                    More settings ({shownMore.length})
                    {shownMore.some((n) => changedHere(n, def.params[n] as ParamDecl)) && <span className="changed-dot more-changed" title="Some of these are changed" />}
                  </summary>
                  {shownMore.map(control)}
                </details>
              )}
            </>
          );
        })()}
        {enabled && def.cost !== "on-demand" && props.progress?.index === index && props.onCancel && (
          <RunProgress className="on-card" label={`Running ${def.title.toLowerCase()}…`} fraction={props.progress.fraction} onCancel={props.onCancel} />
        )}
        {enabled && def.cost === "on-demand" && (props.progress?.index === index || stale || !ran) && (
          <div className="run-row">
            <ProgressButton
              className="primary"
              busy={props.progress?.index === index && !!props.onCancel}
              fraction={props.progress?.fraction ?? null}
              label={`Run ${def.title.toLowerCase()}`}
              busyLabel={`Running ${def.title.toLowerCase()}…`}
              onClick={() => props.onRun()}
              onCancel={() => props.onCancel?.()}
            />
            <span className="hint">Takes a moment on big drawings, so it runs when you ask.</span>
          </div>
        )}
        {enabled && !stale && warningsFor(index).map((w, k) => (
          <div key={`w${k}`} className="warning" role="status">
            {w.layer !== undefined && layersFor(index).length > 1 ? `${layersFor(index).find((l) => l.id === w.layer)?.name ?? w.layer}: ` : ""}
            {w.message}
          </div>
        ))}
        {props.error?.index === index && <div className="error">{props.error.message}</div>}
      </div>,
    );
  });

  const c = props.cards;
  if (c) {
    const card = (i: number) => items.find((el) => el.key === `s${i}`);
    const lookingTitle = c.looking !== null ? (registry.get(recipe.steps[c.looking]?.step ?? "")?.title ?? "This step") : "";
    const count = c.pinned.length + (c.lookingPinned ? 1 : 0);
    return (
      <div className="steps">
        <span className="sr-only" role="status">
          {said}
        </span>
        {c.looking !== null && card(c.looking)}
        <div className="side-label pinned-label">
          Pinned{count > 0 && <span className="num">{count}</span>}
        </div>
        {c.lookingPinned && <p className="hint">{lookingTitle} is pinned too; its settings are at the top.</p>}
        {c.pinned.map(card)}
        <div className="pin-drop">
          {c.pinned.length || c.lookingPinned
            ? "Drop another box from the strip here to pin it."
            : "Pin steps to keep their settings here while you look at other steps: press Pin on a step, or drag its box from the strip onto this panel."}
        </div>
      </div>
    );
  }

  return (
    <div className="steps">
      {items}
      <p className="hint add-hint">To add a step, use a + between the boxes in the recipe strip below.</p>
    </div>
  );
}
