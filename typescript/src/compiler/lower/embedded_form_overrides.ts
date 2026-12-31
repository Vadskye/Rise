/**
 * Targeted polymorph / Shifter combat form overrides for embedded LaTeX ability
 * blocks (Layer 3, pure).
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { EmbeddedOverrideBuilder } from '@src/compiler/lower/embedded_strike_overrides';
import { DicePool } from '@src/core_mechanics/dice_pool';

export const EMBEDDED_FORM_OVERRIDES: Readonly<Record<string, EmbeddedOverrideBuilder>> =
  Object.freeze({
    form_of_the_bear: (name, context) => {
      const rank = context.rank ?? 1;
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        durationType: 'sustain_minor',
        targetScope: 'self',
        effects: [],
        defenseModifiers: [
          { defense: 'fortitude', value: rank >= 4 ? 2 : 1, sourceKind: 'enhancement' },
        ],
        naturalWeaponOverlay: {
          name: 'Bite',
          damageDice: rank >= 5 ? DicePool.xdy(2, 6) : DicePool.xdy(1, 8),
          powerMultiplier: 1,
          tags: ['Natural'],
        },
      };
    },
    form_of_the_bull: (name, context) => {
      const rank = context.rank ?? 1;
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        durationType: 'sustain_minor',
        targetScope: 'self',
        effects: [],
        naturalWeaponOverlay: {
          name: 'Gore',
          damageDice: rank >= 5 ? DicePool.xdy(2, 6) : DicePool.xdy(1, 8),
          powerMultiplier: 1,
          tags: ['Natural'],
        },
        spatialExclusions: ['movement_path'],
      };
    },
    form_of_the_constrictor: (name, context) => {
      const rank = context.rank ?? 1;
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        durationType: 'sustain_minor',
        targetScope: 'self',
        effects: [],
        defenseModifiers: [
          { defense: 'brawn', value: rank >= 4 ? 2 : 1, sourceKind: 'enhancement' },
        ],
        naturalWeaponOverlay: {
          name: 'Bite',
          damageDice: rank >= 5 ? DicePool.xdy(2, 6) : DicePool.xdy(1, 8),
          powerMultiplier: 1,
          tags: ['Natural'],
        },
      };
    },
    form_of_the_hound: (name, context) => {
      const rank = context.rank ?? 1;
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        durationType: 'sustain_minor',
        targetScope: 'self',
        effects: [],
        speedBonus: 10,
        naturalWeaponOverlay: {
          name: 'Bite',
          damageDice: rank >= 5 ? DicePool.xdy(2, 6) : DicePool.xdy(1, 8),
          powerMultiplier: 1,
          tags: ['Heavy'],
        },
      };
    },
    form_of_the_wolf: (name, context) => {
      const rank = context.rank ?? 1;
      return {
        kind: 'self_buff',
        unitKey: context.unitKey,
        name,
        sourceKind: context.corpus,
        isMagical: true,
        usageTime: 'standard',
        durationType: 'sustain_minor',
        targetScope: 'self',
        effects: [],
        naturalWeaponOverlay: {
          name: 'Bite',
          damageDice: rank >= 5 ? DicePool.xdy(2, 6) : DicePool.xdy(1, 8),
          powerMultiplier: 1,
          tags: ['Natural'],
        },
        spatialExclusions: ['adjacency_flanking'],
      };
    },
  });
