const TAG_CACHE_CAP = 4096;
const normalizeTagCache = new Map<string, string>();

/**
 * Strips LaTeX macros (\at..., \glossterm{...}, \abilitytag{...}, \weapontag{...}),
 * braces, and excess whitespace, and lowercases the result.
 */
export function normalizeTagString(raw: string): string {
  if (!raw) {
    return '';
  }
  const cached = normalizeTagCache.get(raw);
  if (cached !== undefined) {
    return cached;
  }
  const normalized = raw
    .replace(/\\(?:glossterm|abilitytag|weapontag)\{([^}]*)\}/g, '$1')
    .replace(/\\at([A-Za-z]+)/g, '$1')
    .replace(/\\[A-Za-z]+/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (normalizeTagCache.size >= TAG_CACHE_CAP) {
    normalizeTagCache.clear();
  }
  normalizeTagCache.set(raw, normalized);
  return normalized;
}
