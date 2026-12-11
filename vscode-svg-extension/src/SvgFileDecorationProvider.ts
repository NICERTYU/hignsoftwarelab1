import * as vscode from 'vscode';
import { SvgBadgeMatcher } from './SvgBadgeMatcher';

/**
 * Provides the `[]` badge next to `.svg` files in the VSCode Explorer.
 *
 * Non-SVG files and directories (including directories whose name ends in
 * `.svg`) return `undefined`, and neither filenames nor file contents are ever
 * modified.
 */
export class SvgFileDecorationProvider implements vscode.FileDecorationProvider, vscode.Disposable {
  readonly #emitter = new vscode.EventEmitter<vscode.Uri | vscode.Uri[] | undefined>();
  readonly onDidChangeFileDecorations = this.#emitter.event;

  async provideFileDecoration(uri: vscode.Uri): Promise<vscode.FileDecoration | undefined> {
    if (!SvgBadgeMatcher.hasSvgExtension(uri.path)) {
      return undefined;
    }
    try {
      const stat = await vscode.workspace.fs.stat(uri);
      const isRegularFile =
        (stat.type & vscode.FileType.File) !== 0 &&
        (stat.type & vscode.FileType.Directory) === 0;
      if (!SvgBadgeMatcher.shouldDecorate(uri.path, isRegularFile)) {
        return undefined;
      }
      return new vscode.FileDecoration(SvgBadgeMatcher.BADGE, SvgBadgeMatcher.TOOLTIP);
    } catch {
      // Missing or virtual URI: stay silent instead of crashing Explorer.
      return undefined;
    }
  }

  refresh(uri?: vscode.Uri | vscode.Uri[]): void {
    this.#emitter.fire(uri);
  }

  dispose(): void {
    this.#emitter.dispose();
  }
}
