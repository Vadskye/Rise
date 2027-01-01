/**
 * Targeted strike overrides for embedded LaTeX ability blocks whose prose mixes
 * narrative/movement clauses with core combat attack mechanics (Layer 3, pure).
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { EmbeddedActionContext } from '@src/compiler/lower/embedded_action_lower';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import { DicePool } from '@src/core_mechanics/dice_pool';

export type EmbeddedOverrideBuilder = (
  name: string,
  context: EmbeddedActionContext,
) => CompiledActionIR;

export const SNEAK_ATTACK_DICE_BY_RANK: Readonly<Record<number, DicePool>> = Object.freeze({
  1: DicePool.xdy(1, 4),
  2: DicePool.xdy(1, 6),
  3: DicePool.xdy(1, 10),
  4: DicePool.xdy(1, 10),
  5: DicePool.xdy(3, 8),
  6: DicePool.xdy(4, 8),
  7: DicePool.xdy(6, 10),
});

export const EMBEDDED_STRIKE_OVERRIDES: Readonly<Record<string, EmbeddedOverrideBuilder>> =
  Object.freeze({
    banestrike: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          ...(rank >= 4 ? { accuracyModifier: 1 } : {}),
          weaponMultiplier: rank >= 6 ? 3 : rank >= 5 ? 2 : 1,
          conditionalMultiplier: {
            requires: 'vulnerable_or_injured',
            multiplier: rank >= 7 ? 3 : 2,
          },
        },
        hooks: [],
      };
    },
    perfect_blow: (name, context) => {
      const rank = context.rank ?? 3;
      const weaponMultiplier = rank >= 7 ? 8 : rank >= 6 ? 5 : rank >= 4 ? 3 : 2;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          isMelee: true,
          weaponMultiplier,
          ...(rank >= 5 ? { extraDamage: { powerFactor: 0.5 } } : {}),
        },
        hooks: [],
      };
    },
    invested_blow: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: true,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          staminaCost: 2,
          ...(rank >= 4 ? { accuracyModifier: 1 } : {}),
          weaponMultiplier: rank >= 6 ? 3 : rank >= 5 ? 2 : 1,
          globalMultiplier: rank >= 7 ? 3 : 2,
        },
        hooks: [],
      };
    },
    feral_frenzy: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          ...(rank >= 4 ? { accuracyModifier: 2 } : {}),
          ...(rank >= 7 ? { extraDamage: { dice: DicePool.xdy(1, 8) } } : {}),
        },
        hooks: [],
      };
    },
    sneak_attack: (name, context) => {
      const rank = context.rank ?? 1;
      const dice = SNEAK_ATTACK_DICE_BY_RANK[Math.min(7, Math.max(1, rank))] ?? DicePool.xdy(1, 4);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          weaponMultiplier: rank >= 6 ? 3 : rank >= 4 ? 2 : 1,
          extraDamage: {
            requires: 'unaware_or_ally',
            dice,
          },
        },
        hooks: [],
        spatialExclusions: ['adjacency_flanking'],
      };
    },
    no_escape: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          weaponMultiplier: rank >= 6 ? 3 : rank >= 4 ? 2 : 1,
          extraDamage: {
            dice: DicePool.xdy(1, 6),
            ...(rank >= 5 ? { powerFactor: 0.5 } : {}),
          },
        },
        hooks: [],
        spatialExclusions: ['movement_path'],
      };
    },
    ambush: (name, context) => {
      const rank = context.rank ?? 3;
      const dice =
        rank >= 7
          ? DicePool.xdy(5, 6)
          : rank >= 6
            ? DicePool.xdy(3, 6)
            : rank >= 5
              ? DicePool.xdy(2, 6)
              : DicePool.xdy(1, 4);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          weaponMultiplier: rank >= 4 ? 2 : 1,
          extraDamage: {
            dice,
            ...(rank >= 6 ? { powerFactor: 0.5 } : {}),
          },
        },
        hooks: [],
        spatialExclusions: ['movement_path'],
      };
    },
    savage_rush: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          isMelee: true,
          weaponMultiplier: rank >= 7 ? 4 : rank >= 4 ? 2 : 1,
          ...(rank >= 6
            ? { extraDamage: { powerFactor: 1 } }
            : rank >= 5
              ? { extraDamage: { powerFactor: 0.5 } }
              : {}),
        },
        hooks: [],
        spatialExclusions: ['movement_path'],
      };
    },
    death_from_above: (name, context) => {
      const rank = context.rank ?? 3;
      const dice =
        rank >= 7 ? DicePool.xdy(4, 6) : rank >= 5 ? DicePool.xdy(2, 6) : DicePool.xdy(1, 6);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          extraDamage: {
            dice,
            ...(rank >= 6 ? { powerFactor: 0.5 } : {}),
          },
        },
        hooks: [],
        spatialExclusions: ['vertical_height', 'movement_path'],
      };
    },
    shred_magic: (name, context) => {
      const level = context.level ?? 6;
      const extraDice =
        level >= 15 ? DicePool.xdy(2, 6) : level >= 9 ? DicePool.xdy(1, 6) : undefined;
      const powerFactor = level < 12 ? 0.5 : undefined;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          globalMultiplier: level >= 18 ? 3 : level >= 12 ? 2 : 1,
          extraDamage: {
            ...(extraDice ? { dice: extraDice } : {}),
            ...(powerFactor !== undefined ? { powerFactor } : {}),
          },
        },
        hooks: [],
      };
    },
    shield_slam: (name, context) => {
      const level = context.level ?? 6;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          isShield: true,
          ...(level >= 15 ? { accuracyModifier: 2 } : level >= 9 ? { accuracyModifier: 1 } : {}),
          weaponMultiplier: level >= 12 ? 2 : 1,
        },
        hooks: [],
      };
    },
    deliver_the_duel: (name, context) => {
      const level = context.level ?? 6;
      const dice =
        level >= 18
          ? DicePool.xdy(4, 10)
          : level >= 15
            ? DicePool.xdy(4, 6)
            : level >= 12
              ? DicePool.xdy(2, 6)
              : DicePool.xdy(1, 6);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          isMelee: true,
          ignoreSweeping: true,
          weaponMultiplier: level >= 9 ? 2 : 1,
          extraDamage: { dice },
        },
        hooks: [],
        spatialExclusions: ['adjacency_flanking'],
      };
    },
    cyclone: (name, context) => {
      const level = context.level ?? 6;
      const weaponMultiplier = level >= 18 ? 5 : level >= 15 ? 4 : level >= 12 ? 2 : 1;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        durationType: 'sustain_standard',
        options: {
          isStrike: true,
          isMelee: true,
          accuracyModifier: 3,
          weaponMultiplier,
          extraDamage:
            level >= 18
              ? { powerFactor: 1 }
              : level >= 9
                ? { powerFactor: 0.5 }
                : { dice: DicePool.xdy(1, 4) },
        },
        hooks: [],
        spatialExclusions: ['adjacency_flanking'],
      };
    },
    trample: (name, context) => {
      const level = context.level ?? 6;
      const damageRank = level >= 18 ? 7 : level >= 15 ? 6 : level >= 12 ? 5 : level >= 9 ? 4 : 3;
      const damageDice =
        damageRank >= 7
          ? DicePool.xdy(6, 6)
          : damageRank >= 6
            ? DicePool.xdy(5, 6)
            : damageRank >= 5
              ? DicePool.xdy(4, 6)
              : damageRank >= 4
                ? DicePool.xdy(3, 6)
                : DicePool.xdy(2, 6);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: false,
        defenses: ['brawn'],
        damageDice,
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          halfOnMiss: true,
        },
        hooks: [],
        spatialExclusions: ['movement_path'],
      };
    },
    call_to_heaven: (name, context) => {
      const level = context.level ?? 6;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: false,
        defenses: ['brawn'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          isMelee: true,
          globalMultiplier: level >= 18 ? 3 : level >= 12 ? 2 : 1,
        },
        hooks: [],
        spatialExclusions: ['vertical_height', 'knockback_fling'],
      };
    },
    elemental_infusion: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: true,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        ...(rank >= 2 ? { hybridPowerStrengthFactor: 0.5 as const } : {}),
        usageTime: 'standard',
        options: {
          isStrike: true,
          weaponMultiplier: rank >= 6 ? 3 : rank >= 5 ? 2 : 1,
          extraDamage:
            rank >= 7
              ? { dice: DicePool.xdy(2, 6), powerPerDie: { dieSize: 6, powerDivisor: 6 } }
              : rank >= 4
                ? { dice: DicePool.xdy(1, 6), powerPerDie: { dieSize: 6, powerDivisor: 8 } }
                : { dice: DicePool.xdy(1, 6) },
          variantChoices: [
            { label: 'Air' },
            { label: 'Earth' },
            { label: 'Fire' },
            { label: 'Water' },
          ],
        },
        hooks: [],
      };
    },
    smite: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: true,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        hybridPowerStrengthFactor: rank >= 2 ? 1 : 0.5,
        usageTime: 'standard',
        options: {
          isStrike: true,
          weaponMultiplier: rank >= 6 ? 3 : rank >= 5 ? 2 : 1,
          extraDamage:
            rank >= 7
              ? { dice: DicePool.xdy(2, 6), powerPerDie: { dieSize: 6, powerDivisor: 6 } }
              : rank >= 4
                ? { dice: DicePool.xdy(1, 6), powerPerDie: { dieSize: 6, powerDivisor: 8 } }
                : { dice: DicePool.xdy(1, 6) },
        },
        hooks: [],
      };
    },
    shifting_claw: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: true,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          weaponMultiplier: rank >= 7 ? 2 : rank >= 5 ? 3 : 2,
          ...(rank >= 7
            ? { extraDamage: { powerFactor: 1 } }
            : rank >= 5
              ? { extraDamage: { powerFactor: 0.5 } }
              : {}),
        },
        hooks: [],
      };
    },
    sharpening_slash: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: false,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          weaponMultiplier: rank >= 6 ? 3 : rank >= 5 ? 2 : 1,
          extraDamage:
            rank >= 7
              ? { dice: DicePool.xdy(2, 6), powerPerDie: { dieSize: 6, powerDivisor: 6 } }
              : rank >= 4
                ? { dice: DicePool.xdy(1, 6), powerPerDie: { dieSize: 6, powerDivisor: 8 } }
                : { dice: DicePool.xdy(1, 6) },
        },
        hooks: [],
        // Approximates non-crit condition (grants honed after slash unconditionally).
        postSelfEffects: ['honed'],
      };
    },
    violent_hand: (name, context) => {
      const level = context.level ?? 6;
      const weaponMultiplier =
        level >= 18 ? 8 : level >= 15 ? 5 : level >= 12 ? 3 : level >= 9 ? 3 : 2;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: true,
        defenses: ['armor_defense'],
        powerMultiplier: 1,
        usageTime: 'standard',
        options: {
          isStrike: true,
          isMelee: true,
          weaponMultiplier,
          ...(level >= 12 ? { extraDamage: { powerFactor: 0.5 } } : {}),
        },
        hooks: [],
      };
    },
  });
