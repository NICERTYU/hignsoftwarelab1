import * as vscode from 'vscode';
import { SvgDocumentSymbolProvider } from './SvgDocumentSymbolProvider';
import { SvgFileDecorationProvider } from './SvgFileDecorationProvider';

/**
 * VSCode extension entry point.
 *
 * Registers both providers with the VSCode host and binds their lifecycles to
 * `context.subscriptions` so VSCode disposes them cleanly on deactivation.
 */
export function activate(context: vscode.ExtensionContext): void {
  const decorationProvider = new SvgFileDecorationProvider();
  const symbolProvider = new SvgDocumentSymbolProvider();

  context.subscriptions.push(
    decorationProvider,
    vscode.window.registerFileDecorationProvider(decorationProvider),
    vscode.languages.registerDocumentSymbolProvider({ pattern: '**/*.svg' }, symbolProvider),
  );
}

export function deactivate(): void {
  // All disposables are registered on `context.subscriptions` and cleaned up by VSCode.
}
