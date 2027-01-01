import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { exportFormats, FORMAT_LABEL, type ExportFormat, type Recipe } from "@plotlab/engine";
import { builtinMachines, exportDevice } from "@plotlab/machines";
import { createRegistry } from "@plotlab/steps";
import { BATCH_ACCEPT, pickImages, slowSteps, slowWarning } from "./batch.ts";
import { BatchRunner, IDLE_BATCH, type BatchItem, type BatchState } from "./batchRunner.ts";
import { download } from "./download.ts";

const registry = createRegistry();

/** The Output panel's labels, without their file-type hints: "Plates", "HPGL". */
const formatLabel = (f: ExportFormat) => {
  const word = FORMAT_LABEL[f].replace(/ \(.*\)$/, "");
  return word.charAt(0).toUpperCase() + word.slice(1);
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const CAN_PICK_FOLDER = "webkitdirectory" in HTMLInputElement.prototype;

const itemText = (it: BatchItem) => {
  switch (it.status) {
    case "waiting":
      return "waiting";
    case "working":
      return it.fraction === null ? "working" : `${Math.round(it.fraction * 100)}%`;
    case "done":
      return "done";
    case "skipped":
      return `skipped: ${it.reason ?? ""}`;
  }
};

/**
 * "Apply to several images": makes the recipe as it is now for a pile of images and downloads
 * one zip. Not modal: the editor stays usable. The runner lives in its own worker; closing the
 * panel while it runs (not offered) or unmounting it cancels.
 *
 * The keyboard focus comes in on open and goes back on close, but Tab isn't trapped. Start, Cancel
 * and the end of a batch replace the buttons: the focus moves on to the new one, but only if it was
 * in the panel, so a batch that ends while you work in the editor doesn't take it away.
 */
export function BatchPanel(props: { recipe: Recipe; onClose: () => void }) {
  const { recipe } = props;
  const [files, setFiles] = useState<File[]>([]);
  const [leftOut, setLeftOut] = useState(0);
  const [chosen, setChosen] = useState<ExportFormat | null>(null);
  const [state, setState] = useState<BatchState>(IDLE_BATCH);
  const runner = useRef<BatchRunner | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  /** The focus was in the panel just before the phase changed; noted then, as the focused button is gone afterwards. */
  const hadFocus = useRef(false);

  useEffect(() => {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    choose.current?.focus();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (!hadFocus.current) return;
    hadFocus.current = false;
    (state.phase === "running" ? cancel : close).current?.focus();
  }, [state.phase]);

  // Unmounting cancels. The runner is made on Start, so StrictMode's extra cleanup finds none.
  useEffect(
    () => () => {
      runner.current?.dispose();
      runner.current = null;
    },
    [],
  );

  const formats = exportFormats(recipe.target, exportDevice(builtinMachines[recipe.machine]));
  const format = chosen !== null && formats.includes(chosen) ? chosen : formats[0]!;
  const warning = slowWarning(slowSteps(recipe, registry));

  const pick = (list: FileList | null) => {
    if (!list) return;
    const r = pickImages([...list]);
    setFiles(r.images);
    setLeftOut(r.leftOut);
  };

  const save = (r: BatchState["result"]) => {
    if (r && r.done > 0) download(r.name, r.zip, "application/zip");
  };

  const start = () => {
    runner.current?.dispose();
    let phase: BatchState["phase"] = "idle";
    const r = new BatchRunner((s) => {
      if (s.phase !== phase) hadFocus.current = !!panel.current?.contains(document.activeElement);
      phase = s.phase;
      setState(s);
      if (s.phase === "done") save(s.result);
    });
    runner.current = r;
    r.start(recipe, format, files);
  };

  const running = state.phase === "running";
  const finished = state.phase === "done" || state.phase === "cancelled" || state.phase === "failed";
  const total = state.items.length;
  const made = state.items.filter((it) => it.status === "done" || it.status === "skipped").length;
  const item = state.current !== null ? state.items[state.current] : undefined;

  return (
    <div ref={panel} className="batch-panel" role="dialog" aria-modal="false" aria-label="Apply to several images">
      <h2>Apply to several images</h2>

      {!running && !finished && (
        <>
          <div className="batch-row">
            <button ref={choose} onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>
              Choose images…
            </button>
            <input type="file" multiple accept={BATCH_ACCEPT} className="batch-files" hidden onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
            {CAN_PICK_FOLDER && (
              <>
                <button onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement).click()}>Choose a folder…</button>
                <input
                  type="file"
                  className="batch-folder"
                  hidden
                  {...{ webkitdirectory: "" }}
                  onChange={(e) => (pick(e.target.files), (e.target.value = ""))}
                />
              </>
            )}
          </div>
          <p className="batch-count" role="status">
            {plural(files.length, "image", "images")}
            {leftOut > 0 && `, ${plural(leftOut, "other file", "other files")} left out`}
          </p>
          <div className="batch-row">
            <span className="batch-label">Format</span>
            <span className="seg" role="group" aria-label="Format">
              {formats.map((f) => (
                <button key={f} aria-pressed={f === format} onClick={() => setChosen(f)}>
                  {formatLabel(f)}
                </button>
              ))}
            </span>
          </div>
          {warning && <p className="hint warn batch-warning">{warning}</p>}
          <p className="hint">Uses the recipe as it is now. Changes you make while it runs don't change these images.</p>
          <div className="batch-row batch-actions">
            <button className="primary" disabled={files.length === 0} onClick={start}>
              Start
            </button>
            <button onClick={props.onClose}>Close</button>
          </div>
        </>
      )}

      {running && (
        <>
          <p className="batch-now">{item && state.current !== null ? `Image ${state.current + 1} of ${total}: ${item.name}` : "Getting ready…"}</p>
          <progress aria-label="This image" max={1} {...(item?.fraction != null ? { value: item.fraction } : {})} />
          <progress aria-label="All images" max={total} value={made} />
          {state.left && <p className="hint">{state.left}</p>}
          <ul className="batch-items">
            {state.items.map((it, i) => (
              <li key={i} className={it.status}>
                <span className="batch-name" title={it.name}>
                  {it.name}
                </span>
                <span className="batch-status">{itemText(it)}</span>
              </li>
            ))}
          </ul>
          <div className="batch-row batch-actions">
            <button ref={cancel} title="Stop. Nothing is saved." onClick={() => runner.current?.cancel()}>
              Cancel
            </button>
          </div>
        </>
      )}

      {state.phase === "done" && state.result && (
        <>
          {state.result.done > 0 ? (
            <p role="status">
              Saved {state.result.name}: {plural(state.result.done, "image", "images")}
              {state.result.skipped > 0 && `, ${state.result.skipped} skipped`}
              {state.result.hasNotes && " (see notes.txt)"}
            </p>
          ) : (
            <>
              <p role="status">None of these images could be used.</p>
              <ul className="batch-items">
                {state.items.map((it, i) => (
                  <li key={i}>
                    <span className="batch-name">{it.name}</span>
                    <span className="batch-status">{it.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {state.phase === "cancelled" && <p role="status">Cancelled. Nothing was saved.</p>}
      {state.phase === "failed" && <p role="alert">Something went wrong: {state.error}</p>}
      {finished && (
        <div className="batch-row batch-actions">
          {state.phase === "done" && state.result && state.result.done > 0 && (
            <button title="If the download didn't start, or you need the .zip again." onClick={() => save(state.result)}>
              Save again
            </button>
          )}
          <button ref={close} className="primary" onClick={props.onClose}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}
