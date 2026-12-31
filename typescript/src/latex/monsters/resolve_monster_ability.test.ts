import { describe, expect, it } from 'vitest';
import { ActiveAbility, ActiveAbilityRank } from '@src/abilities';
import { Creature, CreaturePropertyMap } from '@src/character_sheet/creature';
import { RiseWeaponTag } from '@src/character_sheet/rise_data';
import { calculateDamage, parseDamageRank } from '@src/core_mechanics/damage_calculation';
import {
  getWeaponAccuracy,
  getWeaponDamageDice,
  getWeaponPowerMultiplier,
} from '@src/monsters/weapons';
import {
  convertAbilityToMonsterLatex,
  formatResolvedAttackBreakdown,
  prepareActiveAbilitiesForWebPreview,
  resolveMonsterAbility,
} from './resolve_monster_ability';

function createStubCreature(
  props: Partial<CreaturePropertyMap> = {},
  overrides: {
    getRelevantPower?: (isMagical: boolean) => number;
    calculateRank?: () => ActiveAbilityRank;
    getSizeBasedSweepingTag?: () => RiseWeaponTag | null;
  } = {},
): Creature {
  const creature = Creature.new();
  creature.setProperties({
    name: 'Test Goblin',
    level: 10,
    ...props,
  });
  if (overrides.getRelevantPower) {
    creature.getRelevantPower = overrides.getRelevantPower;
  }
  if (overrides.calculateRank) {
    creature.calculateRank = overrides.calculateRank;
  }
  if (overrides.getSizeBasedSweepingTag) {
    creature.getSizeBasedSweepingTag = overrides.getSizeBasedSweepingTag;
  }
  return creature;
}

function makeAbility(overrides: Partial<ActiveAbility>): ActiveAbility {
  return {
    name: 'Test Ability',
    kind: 'maneuver',
    isMagical: false,
    rank: 1,
    roles: [],
    ...overrides,
  };
}

describe('resolveMonsterAbility', () => {
  it('resolves a single strike ability via the compiler', () => {
    const monster = createStubCreature(
      {
        name: 'Bandit',
        accuracy: 4,
        accuracy_with_strikes: 1,
        mundane_power: 6,
      },
      {
        getRelevantPower: (isMagical) => (isMagical ? 2 : 6),
        getSizeBasedSweepingTag: () => null,
      },
    );
    const ability = makeAbility({
      name: 'Quick Slash+',
      weapon: 'smallsword',
      effect: 'Make a melee strike with a +2 accuracy bonus.',
      narrative: 'Player flavor text.',
      cost: 'One optional \\glossterm{stamina} (see text).',
    });

    const resolved = resolveMonsterAbility(monster, ability);
    const weaponAcc = getWeaponAccuracy('smallsword');
    const weaponDice = getWeaponDamageDice('smallsword', 0);
    const weaponPowerMult = getWeaponPowerMultiplier('smallsword');

    expect(resolved.source).toBe('compiler');
    expect(resolved.spec).not.toBeNull();
    expect(resolved.warnings).toEqual([]);
    expect(resolved.resolvedAccuracy).toBe(4 + weaponAcc + 1 + 2);
    expect(resolved.resolvedDamage?.dice.length).toBe(weaponDice.count);
    expect(resolved.resolvedDamage?.flatModifier).toBe(Math.floor(6 * weaponPowerMult));
    expect(resolved.ability.name).toBe('Quick Slash');
    expect(resolved.ability.narrative).toBeUndefined();
    expect(resolved.ability.cost).toBeUndefined();
    expect(resolved.ability.forMonster).toBe(true);
    expect(resolved.ability.effect).toBeUndefined();
    expect(resolved.ability.attack?.targeting).toContain('strike vs. Armor with its smallsword.');
  });

  it('resolves strike with double weapon multiplier and global multiplier', () => {
    const monster = createStubCreature(
      {
        name: 'Brute',
        accuracy: 3,
        mundane_power: 4,
      },
      {
        getRelevantPower: () => 4,
        getSizeBasedSweepingTag: () => null,
      },
    );
    const ability = makeAbility({
      name: 'Crushing Blow',
      weapon: 'greatsword',
      effect:
        'Make a melee strike. On a hit, the attack deals double weapon damage. The attack deals double damage.',
    });

    const resolved = resolveMonsterAbility(monster, ability);
    const baseDice = getWeaponDamageDice('greatsword', 0);
    const powerMult = getWeaponPowerMultiplier('greatsword');

    expect(resolved.source).toBe('compiler');
    expect(resolved.spec?.weaponMultiplier).toBe(2);
    expect(resolved.spec?.globalMultiplier).toBe(2);
    expect(resolved.resolvedDamage?.dice.length).toBe(baseDice.count * 2 * 2);
    expect(resolved.resolvedDamage?.flatModifier).toBe(2 * Math.floor(4 * powerMult));
  });

  it('uses the higher of mundane and magical power when specified', () => {
    const monster = createStubCreature(
      {
        name: 'Spellblade',
        accuracy: 5,
        mundane_power: 2,
        magical_power: 8,
      },
      {
        getRelevantPower: (isMagical) => (isMagical ? 8 : 2),
        getSizeBasedSweepingTag: () => null,
      },
    );
    const ability = makeAbility({
      name: 'Arcane Strike',
      isMagical: false,
      weapon: 'smallsword',
      effect:
        'Make a strike. You use the higher of your mundane power and your magical power when calculating damage.',
    });

    const resolved = resolveMonsterAbility(monster, ability);
    const powerMult = getWeaponPowerMultiplier('smallsword');

    expect(resolved.source).toBe('compiler');
    expect(resolved.spec?.useHigherPower).toBe(true);
    expect(resolved.resolvedDamage?.flatModifier).toBe(Math.floor(8 * powerMult));
    expect(resolved.ability.attack?.targeting).not.toMatch(/higher of your magical power/i);
  });

  it('resolves a brawling attack ability', () => {
    const monster = createStubCreature({
      name: 'Wrestler',
      accuracy: 3,
      brawling_accuracy: 6,
    });
    const ability = makeAbility({
      name: 'Bear Hug',
      tags: ['Brawling'],
      attack: {
        targeting: 'Make a brawling attack vs. Reflex.',
        hit: 'The target is grabbed.',
      },
    });

    const resolved = resolveMonsterAbility(monster, ability);

    expect(resolved.source).toBe('compiler');
    expect(resolved.spec?.isBrawling).toBe(true);
    expect(resolved.resolvedAccuracy).toBe(monster.brawling_accuracy);
    expect(resolved.ability.attack?.targeting).toContain('$brawlingaccuracy attack vs. Reflex');
  });

  it('resolves a damage-rank ability with power and excess rank scaling', () => {
    const monster = createStubCreature(
      {
        name: 'Pyromancer',
        accuracy: 5,
        magical_power: 7,
      },
      {
        getRelevantPower: (isMagical) => (isMagical ? 7 : 1),
        calculateRank: () => 4,
      },
    );
    const ability = makeAbility({
      name: 'Firebolt',
      kind: 'spell',
      isMagical: true,
      rank: 2,
      scaling: 'damage',
      type: 'Attune',
      attack: {
        targeting: 'Make an attack vs. Reflex.',
        hit: '\\damageranktwo.',
      },
    });

    const resolved = resolveMonsterAbility(monster, ability);
    const expectedDamage = calculateDamage(monster, ability, parseDamageRank('two'), false);

    expect(resolved.source).toBe('compiler');
    expect(resolved.resolvedAccuracy).toBe(5);
    expect(resolved.resolvedDamage?.toString()).toBe(expectedDamage.toString());
    expect(resolved.ability.type).toBeUndefined();
    expect(resolved.ability.scaling).toBeUndefined();
    expect(resolved.ability.attack?.targeting).toBe(
      'The $name makes a $accuracy attack vs. Reflex.',
    );
    expect(resolved.ability.attack?.hit).toBe(`${expectedDamage.toString()} damage.`);
  });

  it('splices an alternate defense into strike targeting', () => {
    const monster = createStubCreature(
      {
        name: 'Mind Piercer',
        accuracy: 4,
        magical_power: 5,
      },
      {
        getRelevantPower: () => 5,
        getSizeBasedSweepingTag: () => null,
      },
    );
    const ability = makeAbility({
      name: 'Psyche Blade',
      isMagical: true,
      weapon: 'smallsword',
      effect:
        "Make a melee strike. The attack is made against the target's Resolve defense instead of its Armor defense.",
    });

    const resolved = resolveMonsterAbility(monster, ability);

    expect(resolved.source).toBe('compiler');
    expect(resolved.ability.attack?.targeting).toContain('strike vs. Resolve with its smallsword.');
    expect(resolved.ability.attack?.targeting).not.toContain('instead of its Armor defense');
  });

  it('falls back gracefully with a warning for unparseable monster-only prose', () => {
    const monster = createStubCreature({
      name: 'Ancient Hydra',
      accuracy: 5,
    });
    const ability = makeAbility({
      name: 'Regrow Heads',
      scaling: 'healing',
      effect: 'You regain \\hpranktwo and sprout two new heads next round.',
    });

    const resolved = resolveMonsterAbility(monster, ability);

    expect(resolved.source).toBe('fallback');
    expect(resolved.spec).toBeNull();
    expect(resolved.resolvedAccuracy).toBeNull();
    expect(resolved.resolvedDamage).toBeNull();
    expect(resolved.warnings.length).toBeGreaterThan(0);
    expect(resolved.warnings[0]).toContain('Compiler fallback');
    expect(resolved.ability.scaling).toBeUndefined();
    expect(resolved.ability.effect).toContain('The $name regains');
    expect(resolved.ability.effect).not.toContain('\\hpranktwo');
  });

  it('never mutates the input ability, tags, or attack object', () => {
    const monster = createStubCreature(
      {
        name: 'Knight',
        accuracy: 5,
        magical_power: 4,
      },
      {
        getRelevantPower: () => 4,
        calculateRank: () => 3,
      },
    );
    const originalTags = ['Fire'];
    const originalAttack = {
      targeting: 'Make an attack vs. Armor.',
      hit: '\\damageranktwo damage.',
    };
    const ability = makeAbility({
      name: 'Flame Arc+',
      kind: 'spell',
      isMagical: true,
      rank: 1,
      scaling: 'damage',
      type: 'Attune',
      narrative: 'Keep me intact.',
      tags: originalTags as ActiveAbility['tags'],
      attack: originalAttack,
    });

    const snapshot = structuredClone(ability);
    const resolved = resolveMonsterAbility(monster, ability);

    expect(resolved.ability).not.toBe(ability);
    expect(resolved.ability.tags).not.toBe(originalTags);
    expect(resolved.ability.attack).not.toBe(originalAttack);
    expect(ability).toEqual(snapshot);
  });

  it('prepares active abilities for web preview with resolved placeholders', () => {
    const monster = createStubCreature(
      {
        name: 'Goblin Raider',
        accuracy: 4,
        accuracy_with_strikes: 1,
        mundane_power: 5,
      },
      {
        getRelevantPower: () => 5,
        getSizeBasedSweepingTag: () => null,
      },
    );
    const ability = makeAbility({
      name: 'Skewer',
      weapon: 'smallsword',
      effect: 'Make a melee strike with a +2 accuracy bonus.',
    });

    const [preview] = prepareActiveAbilitiesForWebPreview(monster, [ability]);
    const weaponAcc = getWeaponAccuracy('smallsword');
    const expectedAcc = 4 + weaponAcc + 1 + 2;

    expect(preview.attack?.targeting).toContain(`+${expectedAcc}`);
    expect(preview.attack?.targeting).toContain('goblin raider');
    expect(preview.attack?.targeting).not.toContain('$accuracy');
    expect(preview.attack?.targeting).not.toContain('$name');
    expect(ability.effect).toBe('Make a melee strike with a +2 accuracy bonus.');
  });

  it('formats a human-readable breakdown for compiler and fallback results', () => {
    const monster = createStubCreature(
      {
        name: 'Champion',
        accuracy: 4,
        accuracy_with_strikes: 1,
        mundane_power: 6,
      },
      {
        getRelevantPower: () => 6,
        calculateRank: () => 3,
        getSizeBasedSweepingTag: () => null,
      },
    );
    const strikeResolved = resolveMonsterAbility(
      monster,
      makeAbility({
        name: 'Power Strike',
        rank: 1,
        weapon: 'smallsword',
        effect: 'Make a melee strike.',
      }),
    );
    const strikeBreakdown = formatResolvedAttackBreakdown(monster, strikeResolved);

    expect(strikeBreakdown.some((line) => line.startsWith('Source: compiler'))).toBe(true);
    expect(strikeBreakdown.some((line) => line.startsWith('Accuracy:'))).toBe(true);
    expect(strikeBreakdown.some((line) => line.startsWith('Damage:'))).toBe(true);
    expect(strikeBreakdown.some((line) => line === 'Excess rank: +2')).toBe(true);

    const fallbackResolved = resolveMonsterAbility(
      monster,
      makeAbility({
        name: 'Roar',
        effect: 'Nearby birds scatter into the sky.',
      }),
    );
    const fallbackBreakdown = formatResolvedAttackBreakdown(monster, fallbackResolved);

    expect(fallbackBreakdown.some((line) => line.startsWith('Source: fallback'))).toBe(true);
    expect(fallbackBreakdown.some((line) => line.startsWith('Warning:'))).toBe(true);
  });

  it('converts a resolved ability into monster LaTeX without unresolved placeholders', () => {
    const monster = createStubCreature(
      {
        name: 'Ogre Warrior',
        accuracy: 4,
        accuracy_with_strikes: 1,
        mundane_power: 6,
      },
      {
        getRelevantPower: () => 6,
        getSizeBasedSweepingTag: () => null,
      },
    );
    const ability = makeAbility({
      name: 'Heavy Cleave',
      weapon: 'smallsword',
      effect: 'Make a melee strike with a +1 accuracy bonus.',
    });

    const latex = convertAbilityToMonsterLatex(monster, ability);
    const weaponAcc = getWeaponAccuracy('smallsword');
    const expectedAcc = 4 + weaponAcc + 1 + 1;

    expect(latex).toContain(`+${expectedAcc}`);
    expect(latex).not.toContain('$accuracy');
    expect(latex).not.toContain('$name');
  });
});
