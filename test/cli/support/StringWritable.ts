import { Writable } from 'node:stream';

/** Captures everything written by the REPL into one string (no child process). */
export class StringWritable extends Writable {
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
