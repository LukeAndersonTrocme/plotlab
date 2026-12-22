import { Zip, ZipDeflate } from "fflate";

/** Fixed, so the same batch gives the same zip. */
export const BATCH_MTIME = new Date(2026, 0, 1);

/** A zip written as it goes: finished output is folded into Blob parts the browser can page out of the JS heap. */
export class BatchZip {
  private chunks: Uint8Array[] = [];
  private parts: Blob[] = [];
  private error: Error | null = null;
  private readonly zip = new Zip((err, chunk) => {
    if (err) this.error ??= err;
    else this.chunks.push(chunk);
  });

  add(path: string, data: Uint8Array | string): void {
    const file = new ZipDeflate(path, { level: 6 });
    file.mtime = BATCH_MTIME;
    this.zip.add(file);
    file.push(typeof data === "string" ? new TextEncoder().encode(data) : data, true);
    this.check();
  }

  /** Fold the chunks so far into one Blob part. */
  flush(): void {
    this.check();
    if (this.chunks.length === 0) return;
    this.parts.push(new Blob(this.chunks as BlobPart[]));
    this.chunks = [];
  }

  finish(): Blob {
    this.zip.end();
    this.check();
    this.flush();
    return new Blob(this.parts, { type: "application/zip" });
  }

  private check(): void {
    if (this.error) throw this.error;
  }
}
