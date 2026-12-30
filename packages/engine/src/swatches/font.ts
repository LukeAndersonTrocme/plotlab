import type { Position } from "../types.ts";

/**
 * A small single-stroke alphabet, so a pen can write a label. Each glyph is strokes of points on
 * a grid 4 wide and 6 high (digits "xy", y down), strokes separated by "|". Capitals only.
 */
const GLYPHS: Record<string, string> = {
  A: "06 02 20 42 46|04 44", B: "03 33 42 41 30 00 06 36 45 44 33", C: "41 30 10 01 05 16 36 45", D: "00 20 42 44 26 06 00",
  E: "40 00 06 46|03 33", F: "40 00 06|03 33", G: "41 30 10 01 05 16 36 45 43 23", H: "00 06|40 46|03 43",
  I: "10 30|20 26|16 36", J: "40 45 36 16 05", K: "00 06|40 03 46", L: "00 06 46", M: "06 00 23 40 46", N: "06 00 46 40",
  O: "10 30 41 45 36 16 05 01 10", P: "06 00 30 41 42 33 03", Q: "10 30 41 45 36 16 05 01 10|24 46", R: "06 00 30 41 42 33 03|23 46",
  S: "41 30 10 01 02 13 33 44 45 36 16 05", T: "00 40|20 26", U: "00 05 16 36 45 40", V: "00 26 40", W: "00 16 23 36 40",
  X: "00 46|40 06", Y: "00 23 40|23 26", Z: "00 40 06 46",
  0: "10 30 41 45 36 16 05 01 10|32 14", 1: "11 20 26|16 36", 2: "01 10 30 41 42 06 46", 3: "01 10 30 41 42 33 44 45 36 16 05|13 33",
  4: "36 30 04 44", 5: "40 00 02 32 43 45 36 06", 6: "40 20 02 05 16 36 45 44 33 03", 7: "00 40 16",
  8: "13 02 01 10 30 41 42 33 13 04 05 16 36 45 44 33", 9: "42 33 13 02 01 10 30 41 44 26",
  ".": "25 26", ",": "25 17", ":": "22 23|25 26", "-": "13 33", "/": "06 40", "(": "30 21 25 36", ")": "10 21 25 16", "+": "13 33|22 24",
  "#": "10 16|30 36|02 42|04 44", "&": "46 11 10 20 21 03 05 16 26 44", "'": "20 21", '"': "10 11|30 31", "%": "06 40|01 02|44 45", _: "06 46",
  "?": "01 10 30 41 42 23 24|25 26",
};
const ADVANCE = 5.5, HEIGHT = 6;

const readable = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’‘]/g, "'").replace(/[–—]/g, "-").toUpperCase();

/** The text as pen strokes, its top-left at (x, y). Accents are dropped; a sign the alphabet lacks is a "?". Cut to `maxWidth`. */
export function strokeText(text: string, x: number, y: number, heightMm: number, maxWidth = Infinity): Position[][] {
  const k = heightMm / HEIGHT, fits = Math.floor((maxWidth / k + ADVANCE - 4) / ADVANCE);
  return [...readable(text)].slice(0, Math.max(0, fits)).flatMap((ch, i) =>
    /\s/.test(ch) ? [] : (GLYPHS[ch] ?? GLYPHS["?"]!).split("|").map((s) => s.split(" ").map((p): Position => [x + (i * ADVANCE + Number(p[0])) * k, y + Number(p[1]) * k])),
  );
}
