import { Writable } from 'node:stream';

/** Captures everything the REPL writes, in order (in-process, no child process). */
export class CapturingWritable extends Writable {
  readonly #chunks: string[] = [];

  override _write(
    chunk: unknown,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.#chunks.push(typeof chunk === 'string' ? chunk : String(chunk));
    callback();
  }

  get text(): string {
    return this.#chunks.join('');
  }
}
