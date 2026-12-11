import { CommandError } from '../../src/kernel/domain/CommandError.ts';
import type { Document } from '../../src/kernel/domain/Document.ts';
import { FileAccessError } from '../../src/kernel/io/FileAccessError.ts';
import type { FileGateway } from '../../src/kernel/io/FileGateway.ts';
import type { ParsedSvg } from '../../src/kernel/io/ParsedSvg.ts';
import type { SvgParserPort } from '../../src/kernel/io/SvgParserPort.ts';
import type { SvgWriterPort } from '../../src/kernel/io/SvgWriterPort.ts';

/**
 * In-memory stand-ins for the three io ports, so editor tests never touch the
 * real filesystem, XML parser or serialiser.
 */
export class InMemoryFileGateway implements FileGateway {
  readonly files = new Map<string, string>();
  readonly writes: string[] = [];
  readonly unreadable = new Set<string>();
  readonly unwritable = new Set<string>();

  readText(path: string): string {
    if (this.unreadable.has(path)) {
      throw new FileAccessError('read', path);
    }
    const contents = this.files.get(path);
    if (contents === undefined) {
      throw new FileAccessError('read', path);
    }
    return contents;
  }

  writeText(path: string, contents: string): void {
    if (this.unwritable.has(path)) {
      throw new FileAccessError('write', path);
    }
    this.files.set(path, contents);
    this.writes.push(path);
  }
}

/** Parser stub returning a prepared `ParsedSvg` (or a prepared failure). */
export class StubSvgParser implements SvgParserPort {
  readonly inputs: string[] = [];
  readonly #results = new Map<string, ParsedSvg>();
  readonly #failures = new Map<string, string>();

  willParse(sourcePath: string, document: Document, warnings: readonly string[] = []): void {
    this.#results.set(sourcePath, { document, warnings });
  }

  willFail(sourcePath: string, message: string): void {
    this.#failures.set(sourcePath, message);
  }

  parse(xml: string, sourcePath: string): ParsedSvg {
    this.inputs.push(xml);
    const failure = this.#failures.get(sourcePath);
    if (failure !== undefined) {
      throw new CommandError(failure);
    }
    const result = this.#results.get(sourcePath);
    if (result === undefined) {
      throw new CommandError(`invalid svg: no stub parser result for ${sourcePath}`);
    }
    return result;
  }
}

/** Writer stub: a deterministic serialisation plus a record of what was written. */
export class StubSvgWriter implements SvgWriterPort {
  readonly documents: Document[] = [];

  serialize(document: Document): string {
    this.documents.push(document);
    return `<svg elements="${document.countElements()}" width="${document.width}" height="${document.height}"/>`;
  }
}
