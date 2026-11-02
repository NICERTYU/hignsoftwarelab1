import { CommandError } from '../domain/CommandError.ts';

/**
 * Splits one REPL line into command tokens.
 *
 * Rules (design contract §4.6):
 * - an empty / whitespace-only line yields no tokens;
 * - a line whose first non-space character is `#` is a whole-line comment and
 *   yields no tokens (so command scripts can be stored and replayed);
 * - otherwise tokens are separated by whitespace, and a double-quoted token
 *   becomes a single token with the quotes removed (`\"` and `\\` are the
 *   supported escapes) so that text content may contain spaces;
 * - an unclosed quote is a user error: `unterminated quote`.
 *
 * A `#` that is not the first non-space character is an ordinary character,
 * which is what allows colour arguments such as `#ffffff`.
 */
export class CommandLexer {
  tokenize(line: string): string[] {
    const firstNonSpace = line.trimStart();
    if (firstNonSpace.length === 0 || firstNonSpace.startsWith('#')) {
      return [];
    }

    const tokens: string[] = [];
    let current = '';
    let started = false;
    let quoted = false;

    for (let index = 0; index < line.length; index += 1) {
      const character = line[index] as string;
      if (quoted) {
        if (character === '\\') {
          const escaped = line[index + 1];
          if (escaped === '"' || escaped === '\\') {
            current += escaped;
            index += 1;
            continue;
          }
          current += character;
          continue;
        }
        if (character === '"') {
          quoted = false;
          continue;
        }
        current += character;
        continue;
      }
      if (character === '"') {
        quoted = true;
        started = true;
        continue;
      }
      if (CommandLexer.isSeparator(character)) {
        if (started) {
          tokens.push(current);
          current = '';
          started = false;
        }
        continue;
      }
      current += character;
      started = true;
    }

    if (quoted) {
      throw new CommandError('unterminated quote');
    }
    if (started) {
      tokens.push(current);
    }
    return tokens;
  }

  private static isSeparator(character: string): boolean {
    return (
      character === ' ' ||
      character === '\t' ||
      character === '\r' ||
      character === '\n' ||
      character === '\f' ||
      character === '\v'
    );
  }
}
