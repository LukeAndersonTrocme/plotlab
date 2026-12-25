import type { PlacedStage, Recipe } from "@plotlab/engine";
import type { InspectTarget, InspectView } from "./protocol.ts";

/**
 * The picture on the paper, which the pipeline worker hands to the view worker after a full
 * run: the view worker never sees the photo itself.
 */
export interface PlacedPicture {
  /** The source it was made from (`setSource`'s key). */
  sourceKey: string;
  /** How it was placed (`placementKey` of the recipe): it only fits recipes that place it the same way. */
  placement: string;
  /** At the recipe's working size; null when that's too big to keep a second copy of (VIEW_MAX_PIXELS). */
  full: PlacedStage | null;
  /** At most PROXY_SIDE on its long side. */
  preview: PlacedStage;
  /** Preview pixels per full pixel, 0..1: about how much quicker a step is at preview size. */
  scale: number;
}

/** While a slider moves: draw these stages of `recipe`, the step being looked at or Compare's strips. */
export interface ViewRequest {
  type: "view";
  id: number;
  recipe: Recipe;
  targets: InspectTarget[];
  /** Each step's time in its last full run (ms), by step id. */
  fullMs: Record<string, number>;
  /** Place of the first step that differs from the last full run: the one whose slider moves. The steps before it only have to run once. */
  changed: number;
  /** The first request of a drag: what was sent before may no longer be on screen, so send every stage again. */
  first: boolean;
}

export type ToViewWorker = ({ type: "placed" } & PlacedPicture) | ViewRequest;

export type FromViewWorker =
  /** Stage number `at` of the request's `targets`, drawn. */
  | { type: "view"; id: number; at: number; view: InspectView }
  /** The request is done. `left`: places in `targets` it didn't draw (too slow, or failed); the marks show those. */
  | { type: "viewed"; id: number; left: number[] };
