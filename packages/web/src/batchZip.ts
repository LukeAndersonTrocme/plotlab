import { Zip, ZipDeflate } from "fflate";

/** Fixed, so the same batch gives the same zip. */
export const BATCH_MTIME = new Date(2026, 0, 1);

export const ZIP_TOO_BIG = "These files are too big for one .zip. Try fewer images at a time.";

export interface ZipLimits {
  /** Whole zip, directory included. */
  bytes: number;
  entries: number;
}

/** fflate writes plain zips (no Zip64): 32-bit sizes and 16-bit counts, whose top values are reserved. Past them the zip would be corrupt. */
const PLAIN_ZIP: ZipLimits = { bytes: 0xffff_fffe, entries: 0xfffe };
/** The directory at the end: this much per file plus its name, and one closing record. */
const DIRECTORY_ENTRY = 46;
const DIRECTORY_END = 22;

/** A zip written as it goes: finished output is folded into Blob parts the browser can page out of the JS heap. */
export class BatchZip {
  private chunks: Uint8Array[] = [];
  private parts: Blob[] = [];
  private error: Error | null = null;
  private readonly limits: ZipLimits;
  private written = 0;
  private entries = 0;
  private directory = DIRECTORY_END;
  private readonly zip = new Zip((err, chunk) => {
    if (err) this.error ??= err;
    else {
      this.chunks.push(chunk);
      this.written += chunk.length;
    }
  });

  constructor(limits: Partial<ZipLimits> = {}) {
    this.limits = { ...PLAIN_ZIP, ...limits };
  }

  /** Throws ZIP_TOO_BIG as soon as the finished zip couldn't stay within the limits. */
  add(path: string, data: Uint8Array | string): void {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    if (++this.entries > this.limits.entries || bytes.length > PLAIN_ZIP.bytes) throw new Error(ZIP_TOO_BIG);
    this.directory += DIRECTORY_ENTRY + new TextEncoder().encode(path).length;
    const file = new ZipDeflate(path, { level: 6 });
    file.mtime = BATCH_MTIME;
    this.zip.add(file);
    file.push(bytes, true);
    this.check();
    if (this.written + this.directory > this.limits.bytes) throw new Error(ZIP_TOO_BIG);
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
