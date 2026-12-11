/**
 * Pure badge eligibility matcher for Explorer items, decoupled from the
 * `vscode` runtime so unit tests can run without launching VSCode.
 */
export class SvgBadgeMatcher {
  static readonly BADGE = '[]';
  static readonly TOOLTIP = 'SVG file';

  /** Returns true iff `filePath` ends with `.svg` (case-insensitive) and is not a directory. */
  static shouldDecorate(filePath: string, isRegularFile: boolean): boolean {
    if (!isRegularFile) {
      return false;
    }
    return SvgBadgeMatcher.hasSvgExtension(filePath);
  }

  /** Fast syntactic pre-check before hitting filesystem `stat`. */
  static hasSvgExtension(filePath: string): boolean {
    const lower = filePath.toLowerCase();
    const lastSlash = Math.max(lower.lastIndexOf('/'), lower.lastIndexOf('\\'));
    const baseName = lastSlash >= 0 ? lower.slice(lastSlash + 1) : lower;
    return baseName.length > 4 && baseName.endsWith('.svg');
  }
}
