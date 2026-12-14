/**
 * Machine profile: everything the pipeline needs to know about a plotter.
 * A new plotter = a new profile JSON, plus at most a small driver for its protocol.
 * Kept protocol-agnostic on purpose; the purchase isn't decided yet.
 */
import type { HpglSetup } from "@plotlab/engine";

export type Protocol = "svg" | "gcode-grbl" | "hpgl" | "ebb";

export interface MachineProfile {
  id: string;
  name: string;
  /** Drawable area in mm. */
  bed: { widthMm: number; heightMm: number };
  /** Where the machine's (0,0) is relative to the paper as seen in the preview. */
  origin: "top-left" | "bottom-left";
  pen: {
    /** Time to lift / lower the pen, seconds. */
    upS: number;
    downS: number;
    /** Manual pen change between layers, seconds (used in time estimates only). */
    changeS: number;
  };
  motion: {
    drawMmS: number;
    travelMmS: number;
    /** Acceleration used for trapezoidal move timing. */
    accelMmS2: number;
    /**
     * Fraction of draw speed kept through a right-angle (or sharper) corner: 0 = full stop,
     * 1 = no slowdown. Gentler turns keep more; curves are also held to √(accel × radius).
     */
    cornerSpeedFactor: number;
  };
  protocol: Protocol;
  /** For `protocol: "hpgl"`: units, which way the plotter's axes run on the paper, speed. */
  hpgl?: HpglSetup;
  /** True until the profile's numbers have been checked on the real machine. */
  untested?: boolean;
  /** Where each number comes from (a manual page, a measurement, or "guess"), keyed by field. */
  sources?: Record<string, string>;
}
