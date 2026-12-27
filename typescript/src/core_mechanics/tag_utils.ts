/**
 * Strips LaTeX macros (\at..., \glossterm{...}, \abilitytag{...}, \weapontag{...}),
 * braces, and excess whitespace, and lowercases the result.
 */
export function normalizeTagString(raw: string): string {
  if (!raw) {
    return '';
  }
  return raw
    .replace(/\\(?:glossterm|abilitytag|weapontag)\{([^}]*)\}/g, '$1')
    .replace(/\\at([A-Za-z]+)/g, '$1')
    .replace(/\\[A-Za-z]+/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
