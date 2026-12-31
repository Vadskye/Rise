import { describe, expect, it } from 'vitest';
import { ActiveAbility } from '@src/abilities';
import { Creature } from '@src/character_sheet/creature';
import {
  checkSuccessfullyConverted,
  convertLatexToWebText,
  convertPassiveAbilityToMonsterLatex,
  replaceGenericTerms,
  replacePowerScalingDamage,
  standardizeModifierSign,
} from './monster_ability_text';

function makeAbility(overrides: Partial<ActiveAbility> = {}): ActiveAbility {
  return {
    name: 'Test Ability',
    kind: 'maneuver',
    isMagical: false,
    rank: 1,
    roles: [],
    ...overrides,
  };
}

function makeCreature(level = 7, power = 8): Creature {
  const creature = Creature.new();
  creature.setProperties({ level });
  creature.getRelevantPower = () => power;
  return creature;
}

describe('standardizeModifierSign', () => {
  it('normalizes LaTeX and ASCII signs and throws on invalid input', () => {
    expect(standardizeModifierSign('-')).toBe('-');
    expect(standardizeModifierSign('\\minus')).toBe('-');
    expect(standardizeModifierSign('+')).toBe('+');
    expect(standardizeModifierSign('\\plus')).toBe('+');
    expect(() => standardizeModifierSign('invalid')).toThrow(
      new Error("Unable to parse LaTeX modifier sign 'invalid'"),
    );
  });
});

describe('convertLatexToWebText', () => {
  it('strips LaTeX macros and normalizes signs, ranges, areas, and whitespace', () => {
    expect(convertLatexToWebText('\\glossterm{stamina}')).toBe('stamina');
    expect(convertLatexToWebText('\\weapontag{Heavy}')).toBe('Heavy');
    expect(convertLatexToWebText('\\reminder{plus 2}')).toBe('(plus 2)');
    expect(convertLatexToWebText('\\buff{empowered}')).toBe('empowered');
    expect(convertLatexToWebText('\\plus2')).toBe('+2');
    expect(convertLatexToWebText('\\minus3')).toBe('-3');
    expect(convertLatexToWebText('\\sparkle')).toBe('✨');
    expect(convertLatexToWebText('Hello \\\\ world')).toBe('Hello\nworld');
    expect(convertLatexToWebText('Ends with percent%')).toBe('Ends with percent');
    expect(convertLatexToWebText('\\shortrange \\smallarea \\atSubdual')).toBe(
      'Short (30 ft.) range Small (15 ft.) Subdual',
    );
  });
});

describe('replaceGenericTerms', () => {
  it('rewrites second-person pronouns, strips optional stamina prompt, and expands \\empowered', () => {
    const monster = makeCreature(7, 6);
    const ability = makeAbility({ isMagical: false });

    expect(
      replaceGenericTerms(
        monster,
        ability,
        'You can spend one \\glossterm{stamina}. If you do, you become \\empowered.',
      ),
    ).toBe(
      `The $name becomes \\buff{empowered} \\reminder{\\plus${monster.calculateRank()} damage}.`,
    );

    expect(
      replaceGenericTerms(monster, ability, 'Move up to your \\glossterm{speed} away from you.'),
    ).toBe('The $name moves up to its \\glossterm{speed} away from it.');

    expect(
      replaceGenericTerms(monster, ability, 'When you cast this spell, you create a wall.'),
    ).toBe('When the $name casts this ability, it creates a wall.');
  });
});

describe('replacePowerScalingDamage', () => {
  it('replaces full/half power damage and multiplied power hit point clauses', () => {
    const monster = makeCreature(7, 9);
    const ability = makeAbility({ isMagical: true });

    expect(
      replacePowerScalingDamage(
        monster,
        ability,
        'Deal extra damage equal to your power and damage equal to half your \\glossterm{power}.',
      ),
    ).toBe('Deal 9 \\glossterm{extra damage} and 4 damage.');

    expect(
      replacePowerScalingDamage(monster, ability, 'Regain hit points equal to twice your power.'),
    ).toBe('Regain 18 hit points.');
  });
});

describe('convertPassiveAbilityToMonsterLatex', () => {
  it('formats magical and mundane passive abilities', () => {
    expect(
      convertPassiveAbilityToMonsterLatex({
        name: 'Keen Sight',
        isMagical: false,
        effect: 'Sees in the dark.',
      }).trim(),
    ).toBe('\\parhead{Keen Sight} Sees in the dark.');

    expect(
      convertPassiveAbilityToMonsterLatex({
        name: 'Arcane Aura',
        isMagical: true,
        effect: 'Glows softly.',
      }).trim(),
    ).toBe('\\parhead{Arcane Aura\\sparkle} Glows softly.');
  });
});

describe('checkSuccessfullyConverted', () => {
  it('returns warnings without duplicating \\hprank checks', () => {
    const warnings = checkSuccessfullyConverted(
      'You take \\hprankone and \\damageranktwo damage. Make a strike.',
      'Test Monster',
      'Test Move',
    );
    expect(warnings.filter((w) => w.includes('\\hprank'))).toHaveLength(1);
    expect(warnings.some((w) => w.includes('\\damagerank'))).toBe(true);
    expect(warnings.some((w) => w.includes("still says 'you'"))).toBe(true);
    expect(warnings.some((w) => w.includes('still says it makes a strike'))).toBe(true);
  });

  it('returns empty array for clean converted text', () => {
    expect(
      checkSuccessfullyConverted(
        '\\begin{ability}{You} The $name makes a +5 strike vs. Armor.',
        'Test Monster',
        'Clean Move',
      ),
    ).toEqual([]);
  });
});
