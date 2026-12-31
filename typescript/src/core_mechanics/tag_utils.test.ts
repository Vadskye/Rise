import { describe, expect, it } from 'vitest';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';

describe('normalizeTagString', () => {
  it('returns empty string for empty input', () => {
    expect(normalizeTagString('')).toBe('');
  });

  it('unwraps glossary, abilitytag, weapontag, and \\at macros', () => {
    expect(normalizeTagString('\\atCreation')).toBe('creation');
    expect(normalizeTagString(' \\glossterm{mundane} ')).toBe('mundane');
    expect(normalizeTagString('\\abilitytag{Impact}')).toBe('impact');
    expect(normalizeTagString('\\weapontag{Light}')).toBe('light');
  });

  it('strips remaining macros, braces, and collapses whitespace', () => {
    expect(normalizeTagString('  {Fire\\foo   Damage}  ')).toBe('fire damage');
  });

  it('returns consistent results on repeated cached lookups', () => {
    const raw = '\\abilitytag{Psychic}  {Effect}';
    expect(normalizeTagString(raw)).toBe('psychic effect');
    expect(normalizeTagString(raw)).toBe('psychic effect');
  });
});
