import type { CellMap } from "./types.ts";

/**
 * Nearest-cell lookup by centroid distance, for error that has no touching unvisited cell to go to.
 * Centroids are bucketed on a uniform grid with bucket side √(mean cell area); queries walk the buckets
 * ring by ring. Visited cells are pruned from buckets lazily as queries meet them.
 */
export class CellIndex {
  private readonly buckets: number[][];
  private readonly cols: number;
  private readonly rows: number;
  private readonly side: number;
  private readonly x0: number;
  private readonly y0: number;

  constructor(private readonly map: CellMap) {
    const { xMm, yMm, widthMm, heightMm } = map.frame, n = map.polygons.length;
    let area = 0;
    for (const a of map.areas) area += a;
    this.side = n > 0 && area > 0 ? Math.sqrt(area / n) : 1;
    this.x0 = xMm;
    this.y0 = yMm;
    this.cols = Math.max(1, Math.ceil(widthMm / this.side));
    this.rows = Math.max(1, Math.ceil(heightMm / this.side));
    this.buckets = Array.from({ length: this.cols * this.rows }, () => []);
    map.centroids.forEach(([x, y], i) => this.buckets[this.col(y, this.rows, this.y0) * this.cols + this.col(x, this.cols, this.x0)]!.push(i));
  }

  private col(v: number, count: number, origin: number): number {
    return Math.min(count - 1, Math.max(0, Math.floor((v - origin) / this.side)));
  }

  /** Up to k unvisited cells nearest to cell i's centroid (never i itself), nearest first. */
  nearestUnvisited(i: number, visited: Uint8Array, k: number): number[] {
    const [px, py] = this.map.centroids[i]!;
    const bx = this.col(px, this.cols, this.x0), by = this.col(py, this.rows, this.y0);
    const found: Array<{ j: number; r: number }> = [];
    const maxRing = Math.max(this.cols, this.rows);
    for (let ring = 0; ring <= maxRing; ring++) {
      for (let y = by - ring; y <= by + ring; y++) {
        if (y < 0 || y >= this.rows) continue;
        for (let x = bx - ring; x <= bx + ring; x++) {
          if (x < 0 || x >= this.cols || Math.max(Math.abs(x - bx), Math.abs(y - by)) !== ring) continue;
          const list = this.buckets[y * this.cols + x]!;
          for (let t = list.length - 1; t >= 0; t--) {
            const j = list[t]!;
            if (visited[j]) { list[t] = list[list.length - 1]!; list.pop(); continue; }
            if (j === i) continue;
            const [qx, qy] = this.map.centroids[j]!;
            found.push({ j, r: Math.hypot(qx - px, qy - py) });
          }
        }
      }
      // every centroid within ring·side of p lies in a bucket already searched
      if (found.length >= k) {
        found.sort((a, b) => a.r - b.r);
        if (found[k - 1]!.r <= ring * this.side) return found.slice(0, k).map(({ j }) => j);
      }
    }
    found.sort((a, b) => a.r - b.r);
    return found.slice(0, k).map(({ j }) => j);
  }
}
