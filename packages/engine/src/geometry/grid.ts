import { I32Buf } from "./util.ts";

/** A uniform bucket grid over a bounding box, with items stored in compressed rows (CSR). */
export class Grid {
  readonly cols: number;
  readonly rows: number;

  constructor(readonly minX: number, readonly minY: number, readonly size: number, w: number, h: number) {
    this.cols = Math.max(1, Math.floor(w / size) + 1);
    this.rows = Math.max(1, Math.floor(h / size) + 1);
  }

  /** Grid for a box holding `n` items of typical length `typical`, capped so the cell count stays near-linear. */
  static fit(minX: number, minY: number, maxX: number, maxY: number, n: number, typical: number): Grid {
    const w = Math.max(maxX - minX, 1), h = Math.max(maxY - minY, 1);
    let size = Math.max(typical, Math.sqrt((w * h) / Math.max(4 * n, 1)), 1);
    if ((w / size + 1) * (h / size + 1) > 8e6) size = Math.sqrt((w * h) / 8e6) + 1;
    return new Grid(minX, minY, size, w, h);
  }

  col(x: number): number {
    return Math.min(this.cols - 1, Math.max(0, Math.floor((x - this.minX) / this.size)));
  }
  row(y: number): number {
    return Math.min(this.rows - 1, Math.max(0, Math.floor((y - this.minY) / this.size)));
  }

  /**
   * Appends to `out` every cell the segment passes through, walking it column by column (not its bounding box), with
   * a small margin so a point on a cell boundary belongs to the cells on both sides.
   */
  cellsOfSegment(x0: number, y0: number, x1: number, y1: number, out: I32Buf): void {
    const s = this.size, eps = 1e-7;
    const gx0 = (x0 - this.minX) / s, gy0 = (y0 - this.minY) / s;
    const gx1 = (x1 - this.minX) / s, gy1 = (y1 - this.minY) / s;
    const lo = Math.min(gx0, gx1), hi = Math.max(gx0, gx1);
    const c0 = Math.max(0, Math.floor(lo - eps)), c1 = Math.min(this.cols - 1, Math.floor(hi + eps));
    const slope = gx1 !== gx0 ? (gy1 - gy0) / (gx1 - gx0) : 0;
    for (let c = c0; c <= c1; c++) {
      let ylo: number, yhi: number;
      if (gx1 === gx0) {
        ylo = Math.min(gy0, gy1);
        yhi = Math.max(gy0, gy1);
      } else {
        const xa = Math.max(c, lo), xb = Math.min(c + 1, hi);
        const ya = gy0 + (xa - gx0) * slope, yb = gy0 + (xb - gx0) * slope;
        ylo = Math.min(ya, yb);
        yhi = Math.max(ya, yb);
      }
      const r0 = Math.max(0, Math.floor(ylo - eps)), r1 = Math.min(this.rows - 1, Math.floor(yhi + eps));
      for (let r = r0; r <= r1; r++) out.push(r * this.cols + c);
    }
  }

  /** Appends every cell a box overlaps. */
  cellsOfBox(x0: number, y0: number, x1: number, y1: number, out: I32Buf): void {
    const c0 = this.col(x0), c1 = this.col(x1), r0 = this.row(y0), r1 = this.row(y1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) out.push(r * this.cols + c);
  }

  /** Buckets items by cell: `cellsOf(i, out)` appends item i's cells. Returns CSR arrays. */
  bucket(n: number, cellsOf: (i: number, out: I32Buf) => void): { start: Int32Array; items: Int32Array } {
    const cells = new I32Buf(n * 2), owner = new I32Buf(n * 2), tmp = new I32Buf(64);
    for (let i = 0; i < n; i++) {
      tmp.n = 0;
      cellsOf(i, tmp);
      for (let k = 0; k < tmp.n; k++) {
        cells.push(tmp.a[k]!);
        owner.push(i);
      }
    }
    const nc = this.cols * this.rows;
    const start = new Int32Array(nc + 1);
    for (let k = 0; k < cells.n; k++) start[cells.a[k]! + 1]!++;
    for (let c = 0; c < nc; c++) start[c + 1]! += start[c]!;
    const fill = start.slice(0, nc);
    const items = new Int32Array(cells.n);
    for (let k = 0; k < cells.n; k++) items[fill[cells.a[k]!]!++] = owner.a[k]!;
    return { start, items };
  }
}
