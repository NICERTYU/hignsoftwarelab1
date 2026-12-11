import type { CommandEditorPort } from '../extensions/Command.ts';

/**
 * Everything the CLI layer is allowed to ask the editor (ports & adapters).
 * Extends `CommandEditorPort` so `Editor` satisfies both CLI and `Command` plugins.
 */
export interface EditorApi extends CommandEditorPort {}
