/**
 * Declarative Part 1 spell resolution and Part 2/3 re-tag table (Layer 3, pure).
 * Zero `src/combat/` imports, zero `JSON.stringify`/`Math.random`.
 */

import type { ParsedAbility } from '@src/compiler/parser/ability_parser_types';
import type { SpellUnmodeledDomainKind } from '@src/compiler/parser/patterns/shared';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

function stubAttackClause(
  defenses: readonly RiseDefense[],
  targetArea?: { readonly size: string; readonly shape: string },
): ParsedAbility['clause'] {
  return {
    kind: 'clause_attack',
    defenses,
    ...(targetArea ? { targetArea, isArea: true } : {}),
  } as unknown as ParsedAbility['clause'];
}

const ALL_DEFENSES: readonly RiseDefense[] = [
  'armor_defense',
  'brawn',
  'fortitude',
  'reflex',
  'mental',
];

function allDefenseMods(
  value: number,
  sourceKind: 'enhancement' | 'condition' | 'misc',
): readonly {
  readonly defense: RiseDefense;
  readonly value: number;
  readonly sourceKind: 'enhancement' | 'condition' | 'misc';
}[] {
  return ALL_DEFENSES.map((defense) => ({ defense, value, sourceKind }));
}

function withPreEffects(ability: ParsedAbility, effects: readonly EngineEffectId[]): ParsedAbility {
  return {
    ...ability,
    unmodeledDomain: undefined,
    preEffects: effects.map((effect) => ({ effect, duration: 'brief' as const })),
  };
}

/** Accurate Part 2/3 `unmodeledDomain` re-tags for the 18 deferred spells. */
export const PART2_OR_3_RETAG_DOMAINS: Readonly<Record<string, SpellUnmodeledDomainKind>> =
  Object.freeze({
    // MISSING_HOOK_RETALIATION (4)
    'spell:acidic blood': 'retaliation',
    'spell:mighty acidic blood': 'retaliation',
    'spell:retributive lifebond': 'retaliation',
    'spell:mighty retributive lifebond': 'retaliation',
    // MISSING_HOOK_DELAYED_DMG (5)
    'spell:lifebomb': 'delayed_damage',
    'spell:massive lifebomb': 'delayed_damage',
    'spell:pour time sideways': 'delayed_damage',
    'spell:greater pour time sideways': 'delayed_damage',
    'spell:temporal stasis': 'delayed_damage',
    // MISSING_HOOK_MOVEMENT_MODE (3)
    'spell:distant thunderdash': 'movement_mode',
    'spell:lightbeam dash': 'movement_mode',
    'spell:thunderdash': 'movement_mode',
    // MISSING_HOOK_ZONE_BARRIER (1)
    'spell:earthen fortification': 'zone_barrier',
    // MISSING_HOOK_SUMMON (4)
    'spell:earthcraft': 'summon_companion',
    'spell:instant magic weapon': 'summon_companion',
    'spell:instant weapon': 'summon_companion',
    'spell:mystic forge': 'summon_companion',
    // MISSING_HOOK_RESOURCE_ECONOMY (1)
    'spell:instant arrow': 'resource_economy',
  });

type SpellPart1Transform = (ability: ParsedAbility) => ParsedAbility;

const PART1_COMPLETE_TRANSFORMS: Readonly<Record<string, SpellPart1Transform>> = Object.freeze({
  // --- A. already_supported (21 -> complete) ---
  'spell:boon of aggression': (a) => withPreEffects(a, ['maximized', 'enraged']),
  'spell:boon of deadly fortune': (a) => withPreEffects(a, ['honed']),
  'spell:boon of living steel': (a) => ({
    ...withPreEffects(a, ['steeled']),
    accuracyBonus: 1,
  }),
  'spell:boon of precision': (a) => withPreEffects(a, ['focused']),
  'spell:boon of tempered steel': (a) => withPreEffects(a, ['honed', 'steeled']),
  'spell:color spray': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    clause: stubAttackClause(['reflex', 'mental'], { size: 'small', shape: 'cone' }),
    hitEffects: [{ effect: 'dazzled', duration: 'condition' }],
    critEffects: [{ effect: 'blinded', duration: 'brief' }],
  }),
  'spell:divine mantle': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    damageReductionSpec: {
      ...a.damageReductionSpec,
      defenseModifiers: allDefenseMods(1, 'enhancement'),
    },
  }),
  'spell:faithful endurance': (a) => ({
    ...withPreEffects(a, ['fortified']),
    damageReductionSpec: {
      ...a.damageReductionSpec,
      defenseModifiers: [{ defense: 'fortitude', value: 2, sourceKind: 'enhancement' }],
    },
  }),
  'spell:fungal armor': (a) => ({ ...a, unmodeledDomain: undefined }),
  'spell:greater barkskin': (a) => ({ ...a, unmodeledDomain: undefined }),
  'spell:greater divine mantle': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    damageReductionSpec: {
      ...a.damageReductionSpec,
      defenseModifiers: allDefenseMods(2, 'enhancement'),
    },
  }),
  'spell:greater precognitive precision': (a) => ({
    ...withPreEffects(a, ['focused']),
    accuracyBonus: 2,
  }),
  'spell:greater reveal victory': (a) => ({
    ...withPreEffects(a, ['focused']),
    accuracyBonus: 2,
  }),
  'spell:greater shadowguide': (a) => withPreEffects(a, ['focused']),
  'spell:greater stoneskin': (a) => ({ ...a, unmodeledDomain: undefined }),
  'spell:greater waterward': (a) => ({ ...a, unmodeledDomain: undefined }),
  'spell:lifegift': (a) => ({
    ...withPreEffects(a, ['fortified']),
    damageReductionSpec: {
      ...a.damageReductionSpec,
      defenseModifiers: [{ defense: 'fortitude', value: 1, sourceKind: 'enhancement' }],
    },
  }),
  'spell:precognitive precision': (a) => ({
    ...withPreEffects(a, ['focused']),
    accuracyBonus: 1,
  }),
  'spell:reveal victory': (a) => ({
    ...withPreEffects(a, ['focused']),
    accuracyBonus: 1,
  }),
  'spell:shadowguide': (a) => withPreEffects(a, ['focused']),
  'spell:wind shear': (a) => ({
    ...withPreEffects(a, ['honed']),
    accuracyBonus: 2,
  }),

  // --- B. part1_new_hook (47 -> complete) ---
  // Condition immunities
  'spell:blessing of freedom': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    conditionImmunity: ['slowed'],
  }),
  'spell:blessing of divine warning': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    conditionImmunity: ['unaware'],
    immunePartiallyUnaware: true,
  }),
  'spell:foresight': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    conditionImmunity: ['unaware'],
    immunePartiallyUnaware: true,
  }),
  'spell:greater foresee safety': (a) => ({
    ...withPreEffects(a, ['braced']),
    conditionImmunity: ['unaware'],
    immunePartiallyUnaware: true,
  }),
  'spell:blessing of the purified body': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    conditionImmunity: ['poisoned'],
    autoResistPoison: true,
    damageReductionSpec: {
      ...a.damageReductionSpec,
      taggedEffects: [{ effectId: 'resistant', targetTag: 'poison' }],
    },
  }),

  // Ranged & magic defense bonuses
  'spell:wind screen': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    rangedDefenseBonus: 2,
  }),
  'spell:greater wind screen': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    rangedDefenseBonus: 4,
  }),
  'spell:zephyr shield': (a) => ({
    ...withPreEffects(a, ['shielded']),
    rangedDefenseBonus: 2,
  }),
  'spell:resist magic': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    magicDefenseBonus: 1,
  }),

  // Weapon tag grants & reach/ranged metadata
  'spell:windblade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    weaponTagGrant: ['Air', 'Long'],
  }),
  'spell:force extension': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    weaponTagGrant: ['Long'],
  }),
  'spell:extended sinews': (a) => ({
    ...withPreEffects(a, ['empowered']),
    weaponTagGrant: ['Long'],
  }),
  'spell:greater extended sinews': (a) => ({
    ...withPreEffects(a, ['empowered']),
    weaponTagGrant: ['Long'],
  }),
  'spell:distant spells': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    spellRangeBonusFt: 15,
  }),
  'spell:greater distant spells': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    spellRangeBonusFt: 60,
  }),

  // Granted standard actions
  'spell:call lightning': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    grantedStandardAction: true,
    clause: stubAttackClause(['reflex'], { size: 'large', shape: 'line' }),
    damageFormula: { dice: DicePool.xdy(1, 6), powerFactor: 1 },
  }),
  'spell:mighty call lightning': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    grantedStandardAction: true,
    clause: stubAttackClause(['reflex'], { size: 'large', shape: 'line' }),
    damageFormula: { dice: DicePool.xdy(1, 6), powerFactor: 1 },
  }),
  'spell:shrapnel grenade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    grantedStandardAction: true,
    clause: stubAttackClause(['armor_defense', 'reflex'], { size: 'tiny', shape: 'radius' }),
    damageFormula: { dice: DicePool.xdy(1, 6), powerFactor: 0.5 },
  }),
  'spell:mighty shrapnel grenade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    grantedStandardAction: true,
    clause: stubAttackClause(['armor_defense', 'reflex'], { size: 'tiny', shape: 'radius' }),
    damageFormula: { dice: DicePool.xdy(1, 6), powerFactor: 1 },
  }),

  // Dual choice buffs
  'spell:boon of protection': (a) => ({
    ...withPreEffects(a, ['fortified']),
    dualChoiceBuff: ['fortified', 'shielded'],
  }),
  'spell:mass boon of protection': (a) => ({
    ...withPreEffects(a, ['fortified']),
    dualChoiceBuff: ['fortified', 'shielded'],
  }),

  // Chain / attack / boon combat spells
  'spell:extra chain': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    chainBonus: 1,
  }),
  'spell:short-circuit': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    clause: stubAttackClause(['fortitude']),
    chainBonus: 1,
    hitEffects: [{ effect: 'dazed', duration: 'condition' }],
    critEffects: [{ effect: 'confused', duration: 'brief' }],
  }),
  'spell:boon of annihilation': (a) => ({
    ...withPreEffects(a, ['empowered', 'maximized']),
    grantedStandardAction: true,
  }),
  'spell:boon of invulnerability': (a) => ({
    ...withPreEffects(a, ['fortified', 'shielded']),
    grantedStandardAction: true,
  }),
  'spell:quicksilver infinity': (a) => ({
    ...withPreEffects(a, ['honed']),
    grantedStandardAction: true,
  }),
  'spell:mighty fling object': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    clause: stubAttackClause(['armor_defense']),
    damageFormula: { dice: DicePool.xdy(1, 6), powerFactor: 1 },
  }),

  // Anchor / endurance / utility-combat modifiers
  'spell:earthen anchor': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    groundedAnchorImmunity: true,
  }),
  'spell:mass earthen anchor': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    groundedAnchorImmunity: true,
  }),
  'spell:vital endurance': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    ignoreVitalWoundEffect: true,
  }),
  'spell:divine offering': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    ignoreVitalWoundEffect: true,
    briefConditionImmunity: true,
    damageReductionSpec: {
      ...a.damageReductionSpec,
      defenseModifiers: [{ defense: 'fortitude', value: 2, sourceKind: 'enhancement' }],
    },
  }),
  'spell:imbue weapon': (a) => ({
    ...withPreEffects(a, ['empowered']),
  }),
  'spell:magnetic blade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    accuracyBonus: 1,
    metallicWeaponAndTarget: true,
  }),
  'spell:empowered magnetic blade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    accuracyBonus: 2,
    metallicWeaponAndTarget: true,
  }),
  'spell:personal aquarium': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    damageReductionSpec: {
      ...a.damageReductionSpec,
      taggedEffects: [
        { effectId: 'resistant', targetTag: 'fire' },
        { effectId: 'vulnerable', targetTag: 'cold' },
        { effectId: 'vulnerable', targetTag: 'electricity' },
      ],
    },
  }),
  'spell:sturdy personal aquarium': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    damageReductionSpec: {
      ...a.damageReductionSpec,
      taggedEffects: [
        { effectId: 'resistant', targetTag: 'fire' },
        { effectId: 'vulnerable', targetTag: 'cold' },
        { effectId: 'vulnerable', targetTag: 'electricity' },
      ],
    },
  }),
  'spell:cleansing water': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    removeConditions: 1,
  }),
  'spell:restorative water': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    healSpec: {
      dice: DicePool.xdy(1, 6),
      flat: 0,
      powerFactor: 0.5,
      targetScope: 'ally',
    },
  }),
  'spell:blessing of proficiency': (a) => withPreEffects(a, ['focused']),
  'spell:reveal proficiency': (a) => withPreEffects(a, ['focused']),
  'spell:greater reveal proficiency': (a) => withPreEffects(a, ['focused']),
  'spell:mental reload': (a) => withPreEffects(a, ['focused']),
  'spell:phasing blade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    damageReductionSpec: { ...a.damageReductionSpec, grantCover: undefined },
    weaponTagGrant: ['Phasing'],
  }),
  'spell:mass phasing blade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    weaponTagGrant: ['Phasing'],
  }),
  'spell:phasing spells': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    weaponTagGrant: ['Phasing'],
  }),
  'spell:flame blade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    weaponTagGrant: ['Fire'],
  }),
  'spell:shillelagh': (a) => ({
    ...withPreEffects(a, ['empowered']),
  }),
});

/**
 * Applies Part 1 structured spell specs or Part 2/3 accurate `unmodeledDomain`
 * re-tags onto a parsed ability. Pure and deterministic.
 */
export function applyPart1SpellSpec(ability: ParsedAbility, unitKey: string): ParsedAbility {
  const retag = PART2_OR_3_RETAG_DOMAINS[unitKey];
  if (retag !== undefined) {
    return { ...ability, unmodeledDomain: retag };
  }
  const transform = PART1_COMPLETE_TRANSFORMS[unitKey];
  if (transform !== undefined) {
    return transform(ability);
  }
  return ability;
}
