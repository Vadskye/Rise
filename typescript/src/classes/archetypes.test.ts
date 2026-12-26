import { describe, expect, it } from 'vitest';
import {
  getArchetypeClass,
  getArchetypeName,
  latexClassFeature,
  latexArchetypeDescription,
} from './archetypes';
import { RankAbility } from './types';

describe('Archetypes', () => {
  it('getArchetypeClass returns expected class', () => {
    expect(getArchetypeClass('Battlerager')).toBe('Barbarian');
    expect(getArchetypeClass('Alchemist')).toBe('Wizard');
    expect(getArchetypeClass('Dragon')).toBe('Dragon');
  });

  it('getArchetypeName returns title case name', () => {
    expect(getArchetypeName('BattleforgedResilience')).toBe('Battleforged Resilience');
    expect(getArchetypeName('DivineSpellMastery')).toBe('Divine Spell Mastery');
  });

  it('latexClassFeature matches Rust format', () => {
    const ability: RankAbility = {
      complexity: 2,
      name: 'Test Ability',
      isMagical: true,
      rank: 3,
      description: 'Ability description.',
    };
    const output = latexClassFeature(ability, 'Bbn');
    expect(output).toContain('\\cf{Bbn}[3]{Test Ability}[\\sparkle]');
    expect(output).toContain('Ability description.');
  });

  it('latexArchetypeDescription matches Rust format', () => {
    const output = latexArchetypeDescription('Totemist');
    expect(output).toContain('\\archetypedef{Bbn}{Totemist}');
    expect(output).toContain('This archetype allows you to embody the spirits of apex predators');
    expect(output).toContain('\\cf{Bbn}[1]{Totem Animal}');
    expect(output).toContain('You choose a totem animal that represents you.');
  });
});
