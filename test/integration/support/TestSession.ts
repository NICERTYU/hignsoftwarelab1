import { CommandDispatcher } from '../../../src/kernel/cli/CommandDispatcher.ts';
import { CommandLexer } from '../../../src/kernel/cli/CommandLexer.ts';
import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import type { Document } from '../../../src/kernel/domain/Document.ts';
import { Editor } from '../../../src/kernel/editor/Editor.ts';
import { FileAccessError } from '../../../src/kernel/io/FileAccessError.ts';
import type { FileGateway } from '../../../src/kernel/io/FileGateway.ts';
import { SvgParser } from '../../../src/kernel/io/SvgParser.ts';
import { SvgWriter } from '../../../src/kernel/io/SvgWriter.ts';
import type { KernelRegistries } from '../../../src/kernel/registry/KernelRegistries.ts';
import { assertEquals } from '../../harness.ts';
import { createBuiltinRegistries } from '../../support/builtinTestRegistries.ts';

/** In-memory `FileGateway` for end-to-end integration tests. */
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

export interface CommandRun {
  readonly line: string;
  readonly tokens: readonly string[];
  readonly text: string;
  readonly lines: readonly string[];
}

export type ScriptLine = readonly [line: string, expected: readonly string[]];

/**
 * Drives the real application stack in-process using built-in registries
 * (or custom pre-wired registries with optional plugins).
 */
export class TestSession {
  readonly gateway = new InMemoryFileGateway();
  readonly registries: KernelRegistries;
  readonly editor: Editor;
  readonly lexer = new CommandLexer();
  readonly dispatcher: CommandDispatcher;
  readonly runs: CommandRun[] = [];

  constructor(registries: KernelRegistries = createBuiltinRegistries()) {
    this.registries = registries;
    this.editor = new Editor({
      shapeFactory: registries.shapeFactory,
      svgParser: new SvgParser(registries.shapeFactory),
      svgWriter: new SvgWriter(),
      fileGateway: this.gateway,
      attributeHandlers: registries.attributeHandlers,
      eventBus: registries.eventBus,
    });
    this.dispatcher = new CommandDispatcher(
      this.editor,
      registries.commands,
      registries.treeDecorators,
    );
  }

  run(line: string): string {
    const tokens = this.lexer.tokenize(line);
    let text = '';
    if (tokens.length > 0) {
      try {
        text = this.dispatcher.dispatch(tokens);
      } catch (error) {
        if (error instanceof CommandError) {
          text = `error: ${error.message}`;
        } else {
          throw error;
        }
      }
    }
    const run: CommandRun = {
      line,
      tokens,
      text,
      lines: text.length === 0 ? [] : text.split('\n'),
    };
    this.runs.push(run);
    return text;
  }

  lines(line: string): readonly string[] {
    const text = this.run(line);
    return text.length === 0 ? [] : text.split('\n');
  }

  replay(script: readonly ScriptLine[]): void {
    for (const [line, expected] of script) {
      assertEquals(this.lines(line), expected, `transcript line: ${line}`);
    }
  }

  runAll(lines: readonly string[]): string[] {
    const printed: string[] = [];
    for (const line of lines) {
      printed.push(...this.lines(line));
    }
    return printed;
  }

  get outputLines(): string[] {
    return this.runs.flatMap((run) => [...run.lines]);
  }

  get output(): string {
    return this.outputLines.join('\n');
  }

  document(): Document {
    return this.editor.requireDocument();
  }

  savedText(path: string): string {
    const contents = this.gateway.files.get(path);
    if (contents === undefined) {
      throw new Error(`test session: no file was saved at ${path}`);
    }
    return contents;
  }

  seedFile(path: string, contents: string): void {
    this.gateway.files.set(path, contents);
  }
}
