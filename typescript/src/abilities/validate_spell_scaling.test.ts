import { describe, expect, it } from 'vitest';
import { validateSpellScaling } from './validate_spells';
import { MysticSphere, allMysticSpheres } from './mystic_spheres';

describe('validateSpellScaling', () => {
  describe('unit tests on mock spheres', () => {
    it('flags missing damage scaling on damaging spells', () => {
      const mockSphere: MysticSphere = {
        name: 'Pyromancy',
        shortDescription: 'Test',
        sources: ['arcane'],
        spells: [
          {
            name: 'Unscaled Firebolt',
            rank: 1,
            roles: ['burst'],
            attack: {
              hit: '\\damagerankone.',
              targeting: 'Make an attack vs. Armor against one creature.',
            },
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(1);
      expect(issues[0].type).toBe('missing_damage_scaling');
      expect(issues[0].spellName).toBe('Unscaled Firebolt');
      expect(issues[0].expectedScaling).toBe('damage');
    });

    it('flags missing damage scaling on functionsLike spells with damage overrides', () => {
      const mockSphere: MysticSphere = {
        name: 'Pyromancy',
        shortDescription: 'Test',
        sources: ['arcane'],
        spells: [
          {
            name: 'Mighty Blast',
            rank: 5,
            roles: ['burst'],
            functionsLike: {
              name: 'firebolt',
              exceptThat: 'the damage increases to \\damageranksix.',
            },
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(1);
      expect(issues[0].type).toBe('missing_damage_scaling');
      expect(issues[0].spellName).toBe('Mighty Blast');
    });

    it('accepts damaging spell with scaling: damage', () => {
      const mockSphere: MysticSphere = {
        name: 'Pyromancy',
        shortDescription: 'Test',
        sources: ['arcane'],
        spells: [
          {
            name: 'Firebolt',
            rank: 1,
            roles: ['burst'],
            scaling: 'damage',
            attack: {
              hit: '\\damagerankone.',
              targeting: 'Make an attack vs. Armor against one creature.',
            },
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(0);
    });

    it('flags inconsistent scaling when a damaging spell has accuracy scaling', () => {
      const mockSphere: MysticSphere = {
        name: 'Pyromancy',
        shortDescription: 'Test',
        sources: ['arcane'],
        spells: [
          {
            name: 'Miscalibrated Firebolt',
            rank: 1,
            roles: ['burst'],
            scaling: 'accuracy',
            attack: {
              hit: '\\damagerankone.',
              targeting: 'Make an attack vs. Armor against one creature.',
            },
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(1);
      expect(issues[0].type).toBe('inconsistent_scaling');
      expect(issues[0].spellName).toBe('Miscalibrated Firebolt');
    });

    it('flags missing healing scaling on healing spells', () => {
      const mockSphere: MysticSphere = {
        name: 'Vivimancy',
        shortDescription: 'Test',
        sources: ['divine'],
        spells: [
          {
            name: 'Unscaled Heal',
            rank: 2,
            roles: ['healing'],
            effect: 'The target regains \\hpranktwo hit points.',
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(1);
      expect(issues[0].type).toBe('missing_healing_scaling');
      expect(issues[0].spellName).toBe('Unscaled Heal');
    });

    it('flags missing accuracy scaling on non-damaging attack spells', () => {
      const mockSphere: MysticSphere = {
        name: 'Enchantment',
        shortDescription: 'Test',
        sources: ['arcane'],
        spells: [
          {
            name: 'Unscaled Charm',
            rank: 2,
            roles: ['softener'],
            attack: {
              hit: 'The target is charmed.',
              targeting: 'Make an attack vs. Mental against one creature.',
            },
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(1);
      expect(issues[0].type).toBe('missing_accuracy_scaling');
      expect(issues[0].spellName).toBe('Unscaled Charm');
    });

    it('does not flag utility spells without attacks or damage', () => {
      const mockSphere: MysticSphere = {
        name: 'Fabrication',
        shortDescription: 'Test',
        sources: ['arcane'],
        spells: [
          {
            name: 'Iron Wall',
            rank: 2,
            roles: ['barrier'],
            effect: 'A non-damaging iron wall appears.',
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(0);
    });

    it('does not flag rank 7 spells missing scaling (rank 7 spells do not scale)', () => {
      const mockSphere: MysticSphere = {
        name: 'Pyromancy',
        shortDescription: 'Test',
        sources: ['arcane'],
        spells: [
          {
            name: 'Ultimate Fireball',
            rank: 7,
            roles: ['burst'],
            attack: {
              hit: '\\damagerankseven.',
              targeting: 'Make an attack vs. Armor against one creature.',
            },
          },
        ],
      };

      const issues = validateSpellScaling([mockSphere]);
      expect(issues.length).toBe(0);
    });
  });

  it('all live mystic spheres have valid scaling with 0 issues', () => {
    const issues = validateSpellScaling(allMysticSpheres);
    expect(
      issues.length,
      `Expected 0 scaling issues, but found: ${JSON.stringify(issues, null, 2)}`,
    ).toBe(0);
  });
});
