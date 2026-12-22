/**
 * Curves held as flat coordinates, for callers that draw millions of points before the region finder reads them
 * (#183). A curve kept as `Position[]` costs about 72 bytes a point on the heap; here it costs 16, in typed arrays
 * outside it. Reading the curves back gives each one with fresh points, the same numbers in the same order.
 */
import type { Position } from "../types.ts";
import type { Curve } from "./regions.ts";
import { F64Buf, I32Buf } from "./util.ts";

export class PackedCurves implements Iterable<Curve> {
  private readonly xy = new F64Buf(1 << 16);
  /** Per curve, where its points end (in points), with the sign bit set when it is closed. */
  private readonly ends = new I32Buf(1 << 12);

  /** Number of curves held. */
  get length(): number {
    return this.ends.n;
  }

  /** Adds a copy of the curve's points; the curve itself is not kept. */
  push(c: Curve): void {
    for (const [x, y] of c.points) {
      this.xy.push(x);
      this.xy.push(y);
    }
    const end = this.xy.n / 2;
    this.ends.push(c.closed ? ~end : end);
  }

  *[Symbol.iterator](): Iterator<Curve> {
    const xy = this.xy.a, ends = this.ends.a;
    for (let k = 0, from = 0; k < this.ends.n; k++) {
      const e = ends[k]!, closed = e < 0, to = closed ? ~e : e;
      const points = new Array<Position>(to - from);
      for (let i = from; i < to; i++) points[i - from] = [xy[2 * i]!, xy[2 * i + 1]!];
      yield { points, closed };
      from = to;
    }
  }
}
