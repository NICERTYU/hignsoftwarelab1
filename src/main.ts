import { CliApp } from './host/CliApp.ts';

/**
 * Top-level CLI entry point.
 *
 * Supports:
 * - `node src/main.ts`                           (Mode A: code assembly)
 * - `node src/main.ts --config plugins.config.json` (Mode B: config assembly)
 * - `node src/main.ts --no-plugins`              (built-in shapes & commands only)
 */
await new CliApp().run(process.argv.slice(2));
