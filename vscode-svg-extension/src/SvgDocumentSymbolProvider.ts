import * as vscode from 'vscode';
import type { SvgOutlineNode } from './SvgOutlineNode';
import { SvgOutlineParser } from './SvgOutlineParser';

/**
 * Adapter bridging the editor-agnostic `SvgOutlineParser` to VSCode's native
 * `DocumentSymbolProvider` interface for the Outline view.
 */
export class SvgDocumentSymbolProvider implements vscode.DocumentSymbolProvider {
  readonly #parser = new SvgOutlineParser();

  provideDocumentSymbols(document: vscode.TextDocument): vscode.DocumentSymbol[] {
    const roots = this.#parser.parseSafe(document.getText());
    return roots.map((node) => SvgDocumentSymbolProvider.#toDocumentSymbol(node, document));
  }

  static #toDocumentSymbol(
    node: SvgOutlineNode,
    document: vscode.TextDocument,
  ): vscode.DocumentSymbol {
    const range = new vscode.Range(
      document.positionAt(node.startOffset),
      document.positionAt(node.endOffset),
    );
    const selectionRange = new vscode.Range(
      document.positionAt(node.selectionStartOffset),
      document.positionAt(node.selectionEndOffset),
    );
    const kind = SvgDocumentSymbolProvider.#symbolKind(node);
    const symbol = new vscode.DocumentSymbol(
      node.displayName,
      '',
      kind,
      range,
      selectionRange,
    );
    symbol.children = node.children.map((child) =>
      SvgDocumentSymbolProvider.#toDocumentSymbol(child, document),
    );
    return symbol;
  }

  static #symbolKind(node: SvgOutlineNode): vscode.SymbolKind {
    const tag = node.localTagName.toLowerCase();
    if (tag === 'svg') {
      return vscode.SymbolKind.Namespace;
    }
    if (tag === 'g' || tag === 'defs' || tag === 'symbol' || node.children.length > 0) {
      return vscode.SymbolKind.Module;
    }
    if (tag === 'text' || tag === 'tspan') {
      return vscode.SymbolKind.String;
    }
    return vscode.SymbolKind.Struct;
  }
}
