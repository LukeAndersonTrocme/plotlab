/** Builds one family's cell map: `build-family.ts <family> <name> <widthMm> <heightMm> <cellMm>`; prints the cell count. */
import { makeCellMap } from "../../src/cellmap/dither.ts";

const [family, name, w, h, cell] = process.argv.slice(2);
const map = makeCellMap({ xMm: 0, yMm: 0, widthMm: Number(w), heightMm: Number(h) }, { family, tiling: name, pattern: name, cellMm: Number(cell), seed: 1 } as never);
console.log(map.polygons.length);
