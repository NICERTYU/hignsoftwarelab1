import { CommandDispatcher } from '../../../src/cli/CommandDispatcher.ts';
import { CommandLexer } from '../../../src/cli/CommandLexer.ts';
import { CommandError } from '../../../src/domain/CommandError.ts';
import type { Document } from '../../../src/domain/Document.ts';
import { ShapeFactory } from '../../../src/domain/ShapeFactory.ts';
import { Editor } from '../../../src/editor/Editor.ts';
import { FileAccessError } from '../../../src/io/FileAccessError.ts';
import type { FileGateway } from '../../../src/io/FileGateway.ts';
import { SvgParser } from '../../../src/io/SvgParser.ts';
import { SvgWriter } from '../../../src/io/SvgWriter.ts';
import { assertEquals } from '../../harness.ts';

/**
 * In-memory `FileGateway` for the end-to-end integration tests.
 *
 * The whole application stack (ShapeFactory -> SvgParser -> SvgWriter ->
 * Editor -> CommandDispatcher/CommandLexer) is real; only the file system is
 * replaced, so the tests never need a child process or a temporary file.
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

/** One executed transcript line plus exactly what the CLI layer would print. */
export interface CommandRun {
  readonly line: string;
  readonly tokens: readonly string[];
  /** Printed text; `''` for blank lines, comments and silent display gaps. */
  readonly text: string;
  /** Printed lines; `[]` when nothing is printed. */
  readonly lines: readonly string[];
}

/** One `[input line, expected printed lines]` pair of a transcript replay. */
export type ScriptLine = readonly [line: string, expected: readonly string[]];

/**
 * Drives the real application stack in-process, exactly like the REPL does:
 * `CommandLexer.tokenize` -> `CommandDispatcher.dispatch` -> real `Editor`,
 * with the real `SvgParser`/`SvgWriter`/`ShapeFactory` and an in-memory
 * `FileGateway`. Command errors are rendered as `error: <message>` on stdout,
 * matching `Repl`.
 */
export class TestSession {
  readonly gateway = new InMemoryFileGateway();
  readonly editor: Editor;
  readonly lexer = new CommandLexer();
  readonly dispatcher: CommandDispatcher;
  readonly runs: CommandRun[] = [];

  constructor() {
    const shapeFactory = ShapeFactory.builtin();
    this.editor = new Editor({
      shapeFactory,
      svgParser: new SvgParser(shapeFactory),
      svgWriter: new SvgWriter(),
      fileGateway: this.gateway,
    });
    this.dispatcher = new CommandDispatcher(this.editor);
  }

  /** Executes one line exactly like `Repl` and records the printed text. */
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

  /** Executes one line and returns its printed lines (empty when silent). */
  lines(line: string): readonly string[] {
    const text = this.run(line);
    return text.length === 0 ? [] : text.split('\n');
  }

  /**
   * Replays a whole transcript: every line is executed in order and its exact
   * printed output is compared with the expected lines.
   */
  replay(script: readonly ScriptLine[]): void {
    for (const [line, expected] of script) {
      assertEquals(this.lines(line), expected, `transcript line: ${line}`);
    }
  }

  /** Executes a script and returns every printed line of every command. */
  runAll(lines: readonly string[]): string[] {
    const printed: string[] = [];
    for (const line of lines) {
      printed.push(...this.lines(line));
    }
    return printed;
  }

  /** All printed output produced so far, one entry per printed line. */
  get outputLines(): string[] {
    return this.runs.flatMap((run) => [...run.lines]);
  }

  get output(): string {
    return this.outputLines.join('\n');
  }

  /** Current document (fails loudly when a test forgot to init/read). */
  document(): Document {
    return this.editor.requireDocument();
  }

  /** Contents the editor wrote for `path`, or a test failure when absent. */
  savedText(path: string): string {
    const contents = this.gateway.files.get(path);
    if (contents === undefined) {
      throw new Error(`test session: no file was saved at ${path}`);
    }
    return contents;
  }

  /** Seeds the in-memory file system with a file the editor can `read`. */
  seedFile(path: string, contents: string): void {
    this.gateway.files.set(path, contents);
  }
}
