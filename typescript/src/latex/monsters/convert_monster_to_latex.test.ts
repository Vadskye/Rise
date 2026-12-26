import { describe, expect, it } from 'vitest';
import { Creature } from '@src/character_sheet/creature';
import { MonsterGroup } from '@src/monsters/grimoire';
import { convertMonsterToLatex, genKnowledgeText } from './convert_monster_to_latex';
import { convertMonsterGroupToLatex } from './generate_monster_descriptions';

describe('convertMonsterToLatex', () => {
  it('can generate basic latex for a simple creature', () => {
    const creature = Creature.new();
    creature.setProperties({
      base_class: 'warrior',
      creature_origin: 'natural',
      creature_types: ['humanoid'],
      level: 1,
      name: 'Test Monster',
      size: 'medium',
    });
    const latexOutput = convertMonsterToLatex(creature);
    expect(latexOutput).toContain('monsubsection{Test Monster}{Level 1}{Medium natural warrior}');
    expect(latexOutput).toContain('\\begin{monsterstatistics}');
    expect(latexOutput).toContain('Types:} humanoid');
    expect(latexOutput).toContain('\\end{monsterstatistics}');
    expect(latexOutput).toContain('\\monsterabilitiesheader{Test Monster}');
  });

  it('scales weapon dice increment at level 7, 13, and 19 in generated latex', () => {
    // Level 7 brute with bite (1d8 base -> 1d10 with +1 increment, rank 3 = 2x weapon damage -> 2d10)
    const monster7 = Creature.new();
    monster7.setRequiredProperties({
      base_class: 'brute',
      elite: false,
      level: 7,
      alignment: 'neutral',
      creature_origin: 'natural',
      creature_types: ['beast'],
      size: 'medium',
    });
    monster7.setProperties({ name: 'Dire Beast' });
    monster7.addWeaponMult('bite');
    const latex7 = convertMonsterToLatex(monster7);
    expect(latex7, 'Level 7 monster scales bite to 2d10').toContain('2d10');

    // Level 13 brute with bite (1d8 base -> 2d6 with +2 increment, rank 5 = 3x weapon damage -> 6d6)
    const monster13 = Creature.new();
    monster13.setRequiredProperties({
      base_class: 'brute',
      elite: false,
      level: 13,
      alignment: 'neutral',
      creature_origin: 'natural',
      creature_types: ['beast'],
      size: 'medium',
    });
    monster13.setProperties({ name: 'Apex Beast' });
    monster13.addWeaponMult('bite');
    const latex13 = convertMonsterToLatex(monster13);
    expect(latex13, 'Level 13 monster scales bite to 6d6').toContain('6d6');

    // Level 19 brute with bite (1d8 base -> 2d8 with +3 increment, rank 7 = 6x weapon damage -> 12d8)
    const monster19 = Creature.new();
    monster19.setRequiredProperties({
      base_class: 'brute',
      elite: false,
      level: 19,
      alignment: 'neutral',
      creature_origin: 'natural',
      creature_types: ['beast'],
      size: 'medium',
    });
    monster19.setProperties({ name: 'Mythic Beast' });
    monster19.addWeaponMult('bite');
    const latex19 = convertMonsterToLatex(monster19);
    expect(latex19, 'Level 19 monster scales bite to 12d8').toContain('12d8');
  });
});

describe('genKnowledgeText', () => {
  it('can generate empty knowledge', () => {
    const creature = Creature.new();
    creature.setProperties({ creature_types: ['humanoid'] });
    expect(genKnowledgeText(creature.getKnowledgeResultConfig())).toBe('');
  });

  it('Can generate meaningful knowledge', () => {
    const creature = Creature.new();
    creature.setProperties({
      creature_types: ['humanoid'],
      knowledge_result_easy: 'Easy result',
      level: 20,
      name: 'Test Monster',
      knowledge_result_hard: 'Hard result',
    });

    expect(genKnowledgeText(creature.getKnowledgeResultConfig())).toBe(`
      \\monsterknowledgeheader{Test Monster}
      \\par Local DV 14: Easy result
\\par Local DV 24: Hard result
    `);
  });

  it('Generates correct difficulty for rank 1 monster', () => {
    const creature = Creature.new();
    creature.setProperties({
      creature_types: ['humanoid'],
      knowledge_result_easy: 'Easy info',
      knowledge_result_normal: 'Normal info',
      knowledge_result_hard: 'Hard info',
      knowledge_result_legendary: 'Legendary info',
      level: 1,
      name: 'Goblin Scout',
    });

    // Level 1 -> Rank 1 -> Base DV = 5 + 2*1 = 7
    // Easy = 2, Normal = 7, Hard = 12, Legendary = 17
    expect(genKnowledgeText(creature.getKnowledgeResultConfig())).toBe(`
      \\monsterknowledgeheader{Goblin Scout}
      \\par Local DV 2: Easy info
\\par Local DV 7: Normal info
\\par Local DV 12: Hard info
\\par Local DV 17: Legendary info
    `);
  });
});

describe('convertMonsterGroupToLatex error accumulation', () => {
  it('accumulates errors from failing monsters instead of throwing immediately', () => {
    const validCreature = Creature.new();
    validCreature.setProperties({
      base_class: 'warrior',
      creature_origin: 'natural',
      creature_types: ['humanoid'],
      level: 1,
      name: 'Valid Monster',
      size: 'medium',
    });

    const invalidCreature = Creature.new();
    invalidCreature.setProperties({
      name: 'Invalid Monster',
    });

    const group: MonsterGroup = {
      name: 'Test Group',
      hasArt: false,
      monsters: [validCreature, invalidCreature],
    };

    const errors: { name: string; error: unknown }[] = [];
    const latex = convertMonsterGroupToLatex(group, errors);

    expect(latex).toContain('Valid Monster');
    expect(errors.length).toBe(1);
    expect(errors[0].name).toBe('Test Group -> Invalid Monster');
    expect(errors[0].error instanceof Error).toBeTruthy();
  });
});
