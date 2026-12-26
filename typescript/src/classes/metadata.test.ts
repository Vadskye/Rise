import { describe, expect, it } from 'vitest';
import { getClassName, getClassShorthand } from './metadata';

describe('Classes Metadata', () => {
  it('getClassName returns lowercase name', () => {
    expect(getClassName('Barbarian')).toBe('barbarian');
    expect(getClassName('Wizard')).toBe('wizard');
  });

  it('getClassShorthand returns expected shorthand', () => {
    expect(getClassShorthand('Barbarian')).toBe('Bbn');
    expect(getClassShorthand('Cleric')).toBe('Clr');
    expect(getClassShorthand('Wizard')).toBe('Wiz');
  });
});
