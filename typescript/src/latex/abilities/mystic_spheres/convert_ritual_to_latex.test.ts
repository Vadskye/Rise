import { describe, expect, it } from 'vitest';
import { convertRitualToLatex } from './convert_ritual_to_latex';
import { RitualDefinition } from '@src/abilities';

describe('convertRitualToLatex', () => {
  it('should include stamina cost when staminaCost is true', () => {
    const ritual: RitualDefinition = {
      name: 'Test Ritual',
      usageTime: 'one hour',
      rank: 1,
      roles: ['narrative'],
      spheres: ['Astromancy'],
      effect: 'This is a test effect.',
      staminaCost: true,
    };
    const latex = convertRitualToLatex(ritual);
    expect(latex).toMatch(
      /\\abilitycost one \\glossterm\{stamina\} from the ritual's participants\./,
    );
  });

  it('should not include stamina cost when staminaCost is false', () => {
    const ritual: RitualDefinition = {
      name: 'Test Ritual No Stamina',
      usageTime: 'one hour',
      rank: 1,
      roles: ['narrative'],
      spheres: ['Astromancy'],
      effect: 'This is a test effect.',
      staminaCost: false,
    };
    const latex = convertRitualToLatex(ritual);
    expect(latex).not.toMatch(/This ritual requires/);
  });

  it('should include higher stamina cost for 24 hour rituals', () => {
    const ritual: RitualDefinition = {
      name: 'Long Ritual',
      usageTime: '24 hours',
      rank: 2,
      roles: ['narrative'],
      spheres: ['Astromancy'],
      effect: 'This is a test effect.',
      staminaCost: true,
    };
    const latex = convertRitualToLatex(ritual);
    // 2^2 * 2 = 8
    expect(latex).toMatch(
      /\\abilitycost 8 \\glossterm\{stamina\} from the ritual's participants\./,
    );
  });

  it('should include material cost when materialCost is true', () => {
    const ritual: RitualDefinition = {
      name: 'Expensive Ritual',
      usageTime: 'one hour',
      rank: 1,
      roles: ['narrative'],
      spheres: ['Astromancy'],
      effect: 'This is a test effect.',
      staminaCost: true,
      materialCost: true,
    };
    const latex = convertRitualToLatex(ritual);
    expect(latex).toMatch(/and the consumption of diamond dust/);
    expect(latex).toMatch(/rank 1 item \(40 gp\)/);
  });
});
