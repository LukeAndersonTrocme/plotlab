import { useEffect, useRef, useState } from "react";
import type { Plot, Position } from "@plotlab/engine";
import type { MachineProfile } from "@plotlab/machines";
import { clockElapsed, clockPause, clockResume, clockSeek, clockStart, frameAt, liveKey, nextHold, strokeNear, timelineFor, type LiveClock, type LiveFrame } from "./liveplot.ts";

/**
 * The live plot view's state (#188): on or off, the clock, pen-change holds and It's here.
 * Only the view: never a recipe edit. Off, silently, when `active` goes false (leaving Plot
 * mode); off with a note when the plot or machine changes under it.
 */
export function useLive(plot: Plot | null, machine: MachineProfile, active: boolean) {
  const [on, setOn] = useState(false);
  const [clock, setClock] = useState<LiveClock | null>(null);
  const [, setNow] = useState(0);
  /** The pen change the clock is waiting at (its start second), until Pen swapped. */
  const [hold, setHold] = useState<number | null>(null);
  const [arming, setArming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Only while on: building the timeline costs ~50 ms for 100k strokes.
  const tl = on && plot ? timelineFor(plot, machine) : null;
  const key = on && plot ? liveKey(plot, machine.id) : null;

  const reset = () => {
    setOn(false);
    setClock(null);
    setHold(null);
    setArming(false);
  };

  // A new run, pass order or machine: the clock no longer matches the plot.
  const keyRef = useRef(key);
  useEffect(() => {
    const was = keyRef.current;
    keyRef.current = key;
    if (was === key || was === null || key === null) return;
    if (on) {
      reset();
      setNote("The plot changed, so Follow the plot stopped. Press it again to start over.");
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active) {
      reset();
      setNote(null);
    }
  }, [active]);

  const running = on && clock !== null && clock.pausedAtS === null;

  // Tick while running: re-render, stop at a pen change, stop at the end.
  const clockRef = useRef(clock);
  clockRef.current = clock;
  useEffect(() => {
    if (!running || !tl) return;
    let last = clockElapsed(clockRef.current!, performance.now());
    let drawn = -Infinity;
    let raf = requestAnimationFrame(function tick(now) {
      const c = clockRef.current;
      if (!c) return;
      const s = clockElapsed(c, now);
      const h = nextHold(tl, last, s);
      if (h !== null) {
        setClock(clockSeek(clockPause(c, now), h, now));
        setHold(h);
        return;
      }
      if (s >= tl.totalS) {
        setClock(clockSeek(clockPause(c, now), tl.totalS, now));
        return;
      }
      last = s;
      // ~10 redraws a second: enough at plotter speed, and light on a laptop that may be
      // driving the plotter too.
      if (now - drawn >= 100) {
        drawn = now;
        setNow(now);
      }
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [running, tl, clock]);

  // Keep the screen awake while the plot runs (where the browser allows it).
  useEffect(() => {
    if (!running) return;
    let lock: { release(): Promise<void> } | null = null;
    let gone = false;
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<{ release(): Promise<void> }> } };
    nav.wakeLock
      ?.request("screen")
      .then((l) => (gone ? void l.release().catch(() => {}) : (lock = l)))
      .catch(() => {});
    return () => {
      gone = true;
      void lock?.release().catch(() => {});
    };
  }, [running]);

  const elapsedS = clock && tl ? Math.min(tl.totalS, clockElapsed(clock, performance.now())) : 0;
  const frame: LiveFrame | null = on && plot && tl ? frameAt(plot, tl, elapsedS) : null;
  const now = () => performance.now();

  return {
    on,
    /** Started (the clock exists), running or paused. */
    started: clock !== null,
    running,
    done: !!tl && clock !== null && elapsedS >= tl.totalS,
    elapsedS,
    totalS: tl?.totalS ?? 0,
    frame,
    /** The pass waiting for its pen, during a pen-change hold. */
    changeTo: hold !== null && plot && tl ? (frameAt(plot, tl, hold + 1e-9).changeTo ?? null) : null,
    arming,
    note,
    toggle: () => {
      if (on) reset();
      else {
        setOn(true);
        setNote(null);
      }
    },
    start: () => {
      setClock(clockStart(now()));
      setHold(null);
      setNote(null);
    },
    pause: () => clock && setClock(clockPause(clock, now())),
    resume: () => clock && hold === null && setClock(clockResume(clock, now())),
    stop: reset,
    penSwapped: () => {
      if (!clock || hold === null || !tl) return;
      const c = tl.events.find((e) => e.kind === "change" && e.startS === hold);
      setClock(clockResume(clockSeek(clock, hold + (c?.durS ?? 0), now()), now()));
      setHold(null);
    },
    armHere: () => setArming((a) => !a),
    /** It's here: the pen is on the stroke nearest `p` (within `radiusMm`), so the clock goes to its start. */
    hereAt: (p: Position, radiusMm: number) => {
      setArming(false);
      if (!plot || !tl || !clock) return;
      const s = strokeNear(plot, tl, p, radiusMm, clockElapsed(clock, now()));
      if (s === null) return;
      setClock(clockSeek(clock, s, now()));
      setHold(null);
    },
  };
}

export type Live = ReturnType<typeof useLive>;
