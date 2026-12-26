import { describe, expect, it } from 'vitest';
import { splitPropertyName } from './repeating_section';

describe('splitPropertyName', () => {
  it('should parse full property name', () => {
    const result = splitPropertyName('repeating_abilities_123_spellname');
    expect(result.sectionName, 'sectionName should be correct').toBe('abilities');
    expect(result.rowId, 'rowId should be correct').toBe('123');
    expect(result.rowPropertyName, 'rowPropertyName should be correct').toBe('spellname');
  });

  it('should parse property name with only section and property', () => {
    const result = splitPropertyName('repeating_abilities:spellname');
    expect(result.sectionName, 'sectionName should be correct').toBe('abilities');
    expect(result.rowId, 'rowId should be null').toBe(null);
    expect(result.rowPropertyName, 'rowPropertyName should be correct').toBe('spellname');
  });

  it('should parse property name with only section and property (underscore)', () => {
    const result = splitPropertyName('repeating_abilities_spellname');
    expect(result.sectionName, 'sectionName should be correct').toBe('abilities');
    expect(result.rowId, 'rowId should be null').toBe(null);
    expect(result.rowPropertyName, 'rowPropertyName should be correct').toBe('spellname');
  });

  it('should parse property name with only section', () => {
    const result = splitPropertyName('repeating_abilities');
    expect(result.sectionName, 'sectionName should be correct').toBe('abilities');
    expect(result.rowId, 'rowId should be null').toBe(null);
    expect(result.rowPropertyName, 'rowPropertyName should be null').toBe(null);
  });

  it('should throw error for unparseable property name', () => {
    expect(() => splitPropertyName('invalid_name'), 'should throw an error').toThrow();
  });
});
