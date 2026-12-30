import { linearToSrgb, parseHex, srgbToLinear } from "../colour.ts";

export type Rgb = [number, number, number];

/** The average colour (linear RGB) of parallel lines on paper: opaque ink that doesn't spread, covering `width / spacing`. */
export function hatchColour(ink: Rgb, paper: Rgb, widthMm: number, spacingMm: number): Rgb {
  const a = Math.min(1, Math.max(0, widthMm / spacingMm));
  return [0, 1, 2].map((k) => a * ink[k]! + (1 - a) * paper[k]!) as Rgb;
}

/** Linear RGB of a `#rrggbb` colour; one that can't be read is drawn black everywhere, so it is black here too. */
export const linearOf = (colour: string): Rgb => (parseHex(colour)?.map(srgbToLinear) as Rgb | undefined) ?? [0, 0, 0];

export const hexOf = (linear: Rgb): string => "#" + linear.map((v) => Math.round(Math.min(1, Math.max(0, linearToSrgb(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, "0")).join("");
