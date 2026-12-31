/**
 * Targeted support, healing, and non-strike attack overrides for embedded LaTeX
 * ability blocks (Layer 3, pure).
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { EmbeddedActionContext } from '@src/compiler/lower/embedded_action_lower';
import type { EmbeddedOverrideBuilder } from '@src/compiler/lower/embedded_strike_overrides';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import { DicePool } from '@src/core_mechanics/dice_pool';

function buildBreathWeaponOverride(name: string, context: EmbeddedActionContext): CompiledActionIR {
  const rank = context.rank ?? 1;
  const clampedRank = Math.min(8, Math.max(1, rank));
  return {
    kind: 'attack',
    unitKey: context.unitKey,
    name,
    sourceKind: context.corpus,
    rank,
    isMagical: true,
    defenses: ['reflex'],
    damageDice: DicePool.xdy(clampedRank, 6),
    powerMultiplier: rank >= 5 ? 1 : rank >= 2 ? 0.5 : 0,
    areaShape: 'line',
    areaSize: 'med',
    usageTime: 'standard',
    cooldown: 2,
    options: { halfOnMiss: true },
    hooks: [],
  };
}

export const EMBEDDED_SUPPORT_OVERRIDES: Readonly<Record<string, EmbeddedOverrideBuilder>> =
  Object.freeze({
    assassination: (name, context) => {
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: false,
        usageTime: 'standard',
        durationType: 'instant',
        durationRemaining: 1,
        targetScope: 'self',
        effects: [{ effectId: 'primed', duration: 'fixed' }],
        spatialExclusions: ['adjacency_flanking'],
      };
    },
    aim: (name, context) => {
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: false,
        usageTime: 'standard',
        durationType: 'sustain_minor',
        targetScope: 'self',
        effects: [{ effectId: 'focused', duration: 'sustained' }],
      };
    },
    divine_aid: (name, context) => {
      const rank = context.rank ?? 1;
      const dice =
        rank >= 7
          ? DicePool.xdy(5, 6)
          : rank >= 6
            ? DicePool.xdy(4, 6)
            : rank >= 5
              ? DicePool.xdy(3, 6)
              : rank >= 3
                ? DicePool.xdy(2, 6)
                : DicePool.xdy(1, 6);
      return {
        kind: 'heal',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        staminaCost: 1,
        targetScope: 'ally',
        dice,
        powerMultiplier: rank >= 5 ? 1 : rank >= 2 ? 0.5 : 0,
        effects: ['braced'],
      };
    },
    lay_on_hands: (name, context) => {
      const rank = context.rank ?? 1;
      const dice =
        rank >= 7
          ? DicePool.xdy(5, 6)
          : rank >= 6
            ? DicePool.xdy(4, 6)
            : rank >= 5
              ? DicePool.xdy(3, 6)
              : rank >= 3
                ? DicePool.xdy(2, 6)
                : DicePool.xdy(1, 6);
      return {
        kind: 'heal',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        staminaCost: 1,
        targetScope: 'ally',
        dice,
        powerMultiplier: rank >= 5 ? 1 : rank >= 2 ? 0.5 : 0,
        removeConditions: 1,
      };
    },
    vital_restoration: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'heal',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        staminaCost: rank >= 5 ? 1 : 3,
        targetScope: 'ally',
        removeVitalWounds: rank >= 7 ? 2 : 1,
      };
    },
    exchange_soul_fragment: (name, context) => {
      const rank = context.rank ?? 3;
      const dice =
        rank >= 7
          ? DicePool.xdy(4, 6)
          : rank >= 6
            ? DicePool.xdy(3, 6)
            : rank >= 5
              ? DicePool.xdy(2, 6)
              : DicePool.xdy(1, 6);
      return {
        kind: 'heal',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        staminaCost: 1,
        targetScope: 'self',
        dice,
        powerMultiplier: rank >= 6 ? 1 : rank >= 4 ? 0.5 : 0,
        removeConditions: 1,
        hooks: [{ trigger: 'onTurnStart', kind: 'heal', self: true, repeatNextTurn: true, dice }],
      };
    },
    exchange_vitality: (name, context) => {
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        durationType: 'instant',
        targetScope: 'self',
        effects: [
          { effectId: 'empowered', duration: 'fixed' },
          { effectId: 'fortified', duration: 'fixed' },
        ],
        hooks: [
          {
            trigger: 'onTurnStart',
            kind: 'apply_effect',
            self: true,
            effectId: 'empowered',
            duration: 'fixed',
            repeatNextTurn: true,
          },
        ],
      };
    },
    denounce_the_heathens: (name, context) => {
      const rank = context.rank ?? 3;
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: true,
        defenses: ['mental'],
        powerMultiplier: 1,
        areaShape: 'radius',
        areaSize: 'med',
        usageTime: 'standard',
        options: {},
        hooks: [
          {
            trigger: 'onHit',
            kind: 'apply_effect',
            effectId: 'dazed',
            duration: rank >= 7 ? 'condition' : 'brief',
          },
        ],
      };
    },
    scouring_light: (name, context) => {
      const level = context.level ?? 6;
      const damageDice =
        level >= 21
          ? DicePool.xdy(6, 6)
          : level >= 18
            ? DicePool.xdy(5, 6)
            : level >= 15
              ? DicePool.xdy(4, 6)
              : level >= 12
                ? DicePool.xdy(3, 6)
                : level >= 9
                  ? DicePool.xdy(2, 6)
                  : DicePool.xdy(1, 6);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: true,
        defenses: ['reflex'],
        damageDice,
        powerMultiplier: level >= 15 ? 1 : level >= 9 ? 0.5 : 0,
        areaShape: 'line',
        areaSize: 'med',
        usageTime: 'standard',
        durationType: 'sustain_standard',
        options: { halfOnMiss: true },
        hooks: [],
      };
    },
    draconic_breath: buildBreathWeaponOverride,
    dragon_breath: buildBreathWeaponOverride,
    sudden_entropy: (name, context) => {
      const level = context.level ?? 1;
      const damageDice =
        level >= 18
          ? DicePool.xdy(6, 6)
          : level >= 15
            ? DicePool.xdy(5, 6)
            : level >= 12
              ? DicePool.xdy(4, 6)
              : level >= 9
                ? DicePool.xdy(3, 6)
                : level >= 6
                  ? DicePool.xdy(2, 6)
                  : DicePool.xdy(1, 6);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 1,
        isMagical: true,
        defenses: ['fortitude'],
        damageDice,
        powerMultiplier: level >= 12 ? 1 : level >= 6 ? 0.5 : 0,
        usageTime: 'standard',
        options: {},
        hooks: [],
      };
    },
    essence_spike: (name, context) => {
      const rank = context.rank ?? 1;
      const damageDice =
        rank >= 7
          ? DicePool.xdy(5, 6)
          : rank >= 6
            ? DicePool.xdy(4, 6)
            : rank >= 5
              ? DicePool.xdy(3, 6)
              : rank >= 3
                ? DicePool.xdy(2, 6)
                : DicePool.xdy(1, 6);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: true,
        defenses: ['armor_defense'],
        damageDice,
        powerMultiplier: rank >= 5 ? 1 : rank >= 2 ? 0.5 : 0,
        useHigherPower: true,
        usageTime: 'standard',
        options: {},
        hooks: [],
      };
    },
    mindbreak: (name, context) => {
      const level = context.level ?? 6;
      const damageDice =
        level >= 21
          ? DicePool.xdy(6, 6)
          : level >= 18
            ? DicePool.xdy(5, 6)
            : level >= 15
              ? DicePool.xdy(4, 6)
              : level >= 12
                ? DicePool.xdy(3, 6)
                : level >= 9
                  ? DicePool.xdy(2, 6)
                  : DicePool.xdy(1, 6);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank: context.rank ?? 3,
        isMagical: true,
        defenses: ['mental'],
        damageDice,
        powerMultiplier: level >= 15 ? 1 : level >= 9 ? 0.5 : 0,
        usageTime: 'standard',
        cooldown: 2,
        options: {},
        hooks: [
          {
            trigger: 'onInjury',
            kind: 'apply_effect',
            effectId: level >= 21 ? 'confused' : 'dazed',
          },
        ],
      };
    },
    animate_plants: (name, context) => {
      const rank = context.rank ?? 3;
      const dotDice =
        rank >= 7
          ? DicePool.xdy(2, 10)
          : rank >= 6
            ? DicePool.xdy(2, 8)
            : rank >= 5
              ? DicePool.xdy(1, 12)
              : rank >= 4
                ? DicePool.xdy(1, 10)
                : DicePool.xdy(1, 8);
      return {
        kind: 'attack',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        rank,
        isMagical: true,
        defenses: ['reflex'],
        powerMultiplier: 0,
        usageTime: 'standard',
        options: {},
        hooks: [
          { trigger: 'onHit', kind: 'apply_effect', effectId: 'slowed' },
          { trigger: 'onHit', kind: 'dot', dice: dotDice },
        ],
      };
    },
    quarry: (name, context) => {
      const rank = context.rank ?? 1;
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: false,
        usageTime: 'minor',
        durationType: 'sustain_minor',
        targetScope: 'ally',
        setsQuarry: rank >= 6 ? 2 : 1,
        effects: [],
      };
    },
  });
