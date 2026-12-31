/**
 * Declarative Part 3 spell specs (Layer 3, pure).
 * Zero `src/combat/` imports, zero `JSON.stringify`/`Math.random`.
 *
 * Step 1 covers the 9 misrouted `ZONE_BARRIER` attacks:
 * - 6 delayed reactive AoEs (`source_turn_start`, `delayTurns: 1`)
 * - 3 immediate attacks (`blight`, `mighty blight`, `pillars of light`)
 *
 * Step 2 covers the 62 remaining zone, barrier & wall spells lowering to `kind: 'zone'`.
 */

import type {
  ParsedAbility,
  ParsedDelayedReactiveSpec,
  ParsedEffectSpec,
  ParsedMovementSpec,
  ParsedPolymorphSpec,
  ParsedZoneActionSpec,
} from '@src/compiler/parser/ability_parser_types';
import type { SpellUnmodeledDomainKind } from '@src/compiler/parser/patterns/shared';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';

/** Re-tag map for Part 3 deferred spells (populated in later steps as needed). */
export const PART3_RETAG_DOMAINS: Readonly<Record<string, SpellUnmodeledDomainKind>> =
  Object.freeze({});

type SpellPart3Transform = (ability: ParsedAbility) => ParsedAbility;

function withDelayedReactive(
  ability: ParsedAbility,
  spec: ParsedDelayedReactiveSpec,
): ParsedAbility {
  return {
    ...ability,
    unmodeledDomain: undefined,
    zoneBarrierSpec: undefined,
    delayedReactiveSpec: spec,
  };
}

function withZone(
  ability: ParsedAbility,
  spec: Omit<ParsedZoneActionSpec, 'name' | 'isMagical'>,
): ParsedAbility {
  return {
    ...ability,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    zoneBarrierSpec: undefined,
    zoneActionSpec: {
      name: '',
      isMagical: true,
      ...spec,
    },
  };
}

function withMovement(ability: ParsedAbility, spec: ParsedMovementSpec): ParsedAbility {
  return {
    ...ability,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    zoneBarrierSpec: undefined,
    movementSpec: spec,
  };
}

function withPolymorph(
  ability: ParsedAbility,
  spec: {
    readonly sizeDelta?: -2 | -1 | 1 | 2;
    readonly defenseModifiers?: readonly {
      readonly defense: RiseDefense;
      readonly value: number;
      readonly sourceKind: 'enhancement' | 'condition' | 'misc';
    }[];
    readonly speedBonus?: number;
    readonly targetScope?: 'self' | 'ally' | 'self_and_allies';
    readonly naturalWeaponOverlay?: ParsedPolymorphSpec['naturalWeaponOverlay'];
    readonly movementSpec?: ParsedMovementSpec;
    readonly missChanceValue?: 0.2 | 0.5;
    readonly missChanceRequiresShadowed?: boolean;
    readonly preEffects?: readonly ParsedEffectSpec[];
  },
): ParsedAbility {
  const polymorphSpec: ParsedPolymorphSpec = {
    ...(spec.sizeDelta !== undefined ? { sizeDelta: spec.sizeDelta } : {}),
    ...(spec.naturalWeaponOverlay ? { naturalWeaponOverlay: spec.naturalWeaponOverlay } : {}),
  };
  const hasDr =
    (spec.defenseModifiers && spec.defenseModifiers.length > 0) ||
    spec.missChanceValue !== undefined ||
    spec.missChanceRequiresShadowed !== undefined;
  return {
    ...ability,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    zoneBarrierSpec: undefined,
    polymorphSpec,
    ...(spec.movementSpec ? { movementSpec: spec.movementSpec } : {}),
    ...(spec.targetScope ? { targetScope: spec.targetScope } : {}),
    ...(spec.speedBonus !== undefined
      ? { speedBonus: { amount: spec.speedBonus, bonusType: 'enhancement' as const } }
      : {}),
    ...(spec.preEffects ? { preEffects: spec.preEffects } : {}),
    ...(hasDr
      ? {
          damageReductionSpec: {
            ...(ability.damageReductionSpec ?? {}),
            ...(spec.defenseModifiers ? { defenseModifiers: spec.defenseModifiers } : {}),
            ...(spec.missChanceValue !== undefined
              ? { missChanceValue: spec.missChanceValue }
              : {}),
            ...(spec.missChanceRequiresShadowed !== undefined
              ? { missChanceRequiresShadowed: spec.missChanceRequiresShadowed }
              : {}),
          },
        }
      : {}),
  };
}

function withClawAttack(
  ability: ParsedAbility,
  spec: {
    readonly defenses: readonly RiseDefense[];
    readonly area?: { readonly size: string; readonly shape: string };
    readonly dice?: DicePool;
    readonly powerFactor?: 0.5 | 1;
    readonly halfOnMiss?: boolean;
    readonly hitEffects?: readonly ParsedEffectSpec[];
    readonly doubleExtraDamage?: boolean;
    readonly cooldown?: number;
  },
): ParsedAbility {
  return {
    ...ability,
    unmodeledDomain: undefined,
    zoneBarrierSpec: undefined,
    clause: {
      kind: 'clause_attack',
      defenses: spec.defenses,
      ...(spec.area ? { targetArea: spec.area, isArea: true } : {}),
      ...(spec.halfOnMiss ? { halfOnMiss: true } : {}),
      ...(spec.doubleExtraDamage ? { doubleExtraDamage: true } : {}),
    } as unknown as ParsedAbility['clause'],
    defenses: spec.defenses,
    ...(spec.area ? { areaSpec: spec.area as ParsedAbility['areaSpec'] } : {}),
    ...(spec.dice
      ? {
          damageFormula: {
            dice: spec.dice,
            ...(spec.powerFactor !== undefined ? { powerFactor: spec.powerFactor } : {}),
            ...(spec.doubleExtraDamage ? { doubleExtraDamage: true } : {}),
          },
        }
      : {}),
    ...(spec.hitEffects ? { hitEffects: spec.hitEffects } : {}),
    ...(spec.cooldown !== undefined ? { cooldown: spec.cooldown } : {}),
  };
}

function withDashAttack(
  ability: ParsedAbility,
  spec: {
    readonly defenses: readonly RiseDefense[];
    readonly area?: { readonly size: string; readonly shape: string };
    readonly dice?: DicePool;
    readonly powerFactor?: 0.5 | 1;
    readonly halfOnMiss?: boolean;
    readonly useHigherPower?: boolean;
    readonly hitEffects?: readonly ParsedEffectSpec[];
    readonly injuryEffects?: readonly ParsedEffectSpec[];
    readonly critEffects?: readonly ParsedEffectSpec[];
    readonly doubleExtraDamage?: boolean;
    readonly includeTeleportRider?: boolean;
  },
): ParsedAbility {
  return {
    ...ability,
    unmodeledDomain: undefined,
    zoneBarrierSpec: undefined,
    clause: {
      kind: 'clause_attack',
      defenses: spec.defenses,
      ...(spec.area ? { targetArea: spec.area, isArea: true } : {}),
      ...(spec.halfOnMiss ? { halfOnMiss: true } : {}),
      ...(spec.doubleExtraDamage ? { doubleExtraDamage: true } : {}),
    } as unknown as ParsedAbility['clause'],
    defenses: spec.defenses,
    ...(spec.area ? { areaSpec: spec.area as ParsedAbility['areaSpec'] } : {}),
    ...(spec.dice
      ? {
          damageFormula: {
            dice: spec.dice,
            ...(spec.powerFactor !== undefined ? { powerFactor: spec.powerFactor } : {}),
            ...(spec.doubleExtraDamage ? { doubleExtraDamage: true } : {}),
          },
        }
      : {}),
    ...(spec.useHigherPower ? { powerBasis: 'higher_of_mundane_or_magical' as const } : {}),
    ...(spec.hitEffects ? { hitEffects: spec.hitEffects } : {}),
    ...(spec.injuryEffects ? { injuryEffects: spec.injuryEffects } : {}),
    ...(spec.critEffects ? { critEffects: spec.critEffects } : {}),
    ...(spec.includeTeleportRider
      ? {
          spatialRiders: [...(ability.spatialRiders ?? []), { kind: 'teleport_feet', feet: 0 }],
        }
      : {}),
  };
}

// Reusable DicePool constants matching lib/damage.tex
const D_1D6 = DicePool.xdy(1, 6);
const D_1D8 = DicePool.xdy(1, 8);
const D_1D10 = DicePool.xdy(1, 10);
const D_1D8_1D6 = new DicePool([{ size: 8 }, { size: 6 }]);
const D_2D6 = DicePool.xdy(2, 6);
const D_2D10 = DicePool.xdy(2, 10);
const D_3D6 = DicePool.xdy(3, 6);
const D_3D8 = DicePool.xdy(3, 8);
const D_7D6 = DicePool.xdy(7, 6);
const D_6D10 = DicePool.xdy(6, 10);

const PART3_COMPLETE_TRANSFORMS: Readonly<Record<string, SpellPart3Transform>> = Object.freeze({
  // --- Step 1: 6 misrouted delayed reactive AoEs ---
  'spell:acid rain': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['fortitude', 'reflex'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:massive acid rain': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['fortitude', 'reflex'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:circle of death': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['fortitude'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:mighty circle of death': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['fortitude'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:erupting spikefruit': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['armor_defense'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:massive erupting spikefruit': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['armor_defense'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),

  // --- Step 1: 3 misrouted immediate attacks ---
  // Blight / Mighty Blight: +10 accuracy bonus vs plant targets (note; plant tag not tracked in combatant snapshot).
  'spell:blight': (a) =>
    withDashAttack(a, {
      defenses: a.defenses ?? ['fortitude'],
      ...(a.areaSpec ? { area: a.areaSpec } : {}),
      ...(a.damageFormula?.dice ? { dice: a.damageFormula.dice } : { dice: D_2D6 }),
      powerFactor: a.damageFormula?.powerFactor === 0.5 ? 0.5 : 1,
      halfOnMiss: true,
    }),
  'spell:mighty blight': (a) =>
    withDashAttack(a, {
      defenses: a.defenses ?? ['fortitude'],
      ...(a.areaSpec ? { area: a.areaSpec } : {}),
      ...(a.damageFormula?.dice ? { dice: a.damageFormula.dice } : { dice: D_3D6 }),
      powerFactor: a.damageFormula?.powerFactor === 0.5 ? 0.5 : 1,
      halfOnMiss: true,
    }),
  // Pillars of Light: up to 5 tiny-area 30ft cylinders vs Reflex, halfOnMiss.
  'spell:pillars of light': (a) =>
    withDashAttack(a, {
      defenses: a.defenses ?? ['reflex'],
      area: a.areaSpec ?? { shape: 'radius', size: 'tiny' },
      ...(a.damageFormula?.dice ? { dice: a.damageFormula.dice } : { dice: D_3D6 }),
      powerFactor: a.damageFormula?.powerFactor === 0.5 ? 0.5 : 1,
      halfOnMiss: true,
    }),

  // --- Step 2: 26 hazard/damage/debuff zones ---
  'spell:acid pool': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['fortitude'],
      dotDice: D_1D6,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
    }),
  'spell:mighty acid pool': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['fortitude'],
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      halfOnMiss: true,
    }),
  'spell:caltrops': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense'],
      dotDice: D_1D8_1D6,
      dotPowerMultiplier: 0,
      oncePerTurnPerTarget: true,
    }),
  'spell:mighty caltrops': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense'],
      dotDice: D_7D6,
      dotPowerMultiplier: 0,
      oncePerTurnPerTarget: true,
    }),
  'spell:dust storm': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['reflex'],
      growsOverTime: true,
      effectsToApply: [{ effectId: 'dazzled', duration: 'sustained' }],
    }),
  'spell:field of visions': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['mental'],
      effectsToApply: [{ effectId: 'dazzled', duration: 'fixed' }],
    }),
  'spell:geyser': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['brawn', 'reflex'],
      dotDice: D_1D10,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
    }),
  'spell:mighty geyser': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['brawn', 'reflex'],
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      halfOnMiss: true,
    }),
  'spell:gravity well': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['brawn'],
      effectsToApply: [{ effectId: 'slowed', duration: 'fixed' }],
    }),
  'spell:growing astral rupture': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['mental'],
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      growsOverTime: true,
      halfOnMiss: true,
    }),
  'spell:kaleidoscopic pattern': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['mental'],
      effectsToApply: [{ effectId: 'dazed', duration: 'fixed' }],
    }),
  'spell:powderkeg': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      fixedHp: 10,
      selfDamagePerTurn: 5,
      fireDestroys: true,
      dotDice: D_3D8,
      dotPowerMultiplier: 0,
      detonationAttack: {
        defenses: ['armor_defense', 'reflex'],
        isArea: true,
        isMagical: true,
        injuryEffectId: 'burn',
        halfOnMiss: true,
      },
    }),
  'spell:mighty powderkeg': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      fixedHp: 10,
      selfDamagePerTurn: 5,
      fireDestroys: true,
      dotDice: D_6D10,
      dotPowerMultiplier: 0,
      detonationAttack: {
        defenses: ['armor_defense', 'reflex'],
        isArea: true,
        isMagical: true,
        injuryEffectId: 'burn',
        halfOnMiss: true,
      },
    }),
  'spell:volcano': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense', 'reflex'],
      dotDice: D_1D10,
      dotPowerMultiplier: 0.5,
      growsOverTime: true,
      halfOnMiss: true,
    }),
  'spell:mighty volcano': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense', 'reflex'],
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      growsOverTime: true,
      halfOnMiss: true,
    }),
  // Rank 5 damage (`1d6 + 1d6 per 2 power`) approximated with dotPowerMultiplier: 0.5.
  'spell:my growing shadow hungers': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['fortitude'],
      dotDice: D_1D6,
      dotPowerMultiplier: 0.5,
      growsOverTime: true,
      halfOnMiss: true,
      effectsToApply: [{ effectId: 'frightened', duration: 'fixed' }],
    }),
  'spell:persistent astral rupture': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['mental'],
      dotDice: D_1D10,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:radiant aura': (a) =>
    withZone(a, {
      kind: 'aura',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['fortitude'],
      effectsToApply: [{ effectId: 'dazzled', duration: 'fixed' }],
      oncePerTurnPerTarget: true,
    }),
  'spell:raging river': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['brawn'],
      dotDice: D_1D10,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
    }),
  'spell:repulsion field': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['brawn'],
    }),
  'spell:slowtime field': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      injuredOnly: true,
      effectsToApply: [{ effectId: 'slowed', duration: 'sustained' }],
    }),
  'spell:the shadows bite and claw': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense', 'mental'],
      dotDice: D_1D10,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
      requiresShadowed: true,
    }),
  // Rank 5 damage (`1d6 + 1d6 per 2 power`) approximated with dotPowerMultiplier: 0.5.
  'spell:the mighty shadows bite and claw': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense', 'mental'],
      dotDice: D_1D6,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
      requiresShadowed: true,
    }),
  'spell:wind tunnel': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['brawn'],
    }),
  'spell:intense wind tunnel': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['brawn'],
    }),
  'spell:dimensional lock': (a) =>
    withZone(a, {
      kind: 'aura',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      blocksMagicAbilities: true,
    }),

  // --- Step 2: 6 concealment/fog/web zones ---
  'spell:fog cloud': (a) =>
    withZone(a, {
      kind: 'aura',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      grantConcealmentToTeam: true,
    }),
  'spell:persistent fog cloud': (a) =>
    withZone(a, {
      kind: 'aura',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      grantConcealmentToTeam: true,
    }),
  'spell:solid fog cloud': (a) =>
    withZone(a, {
      kind: 'aura',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      grantConcealmentToTeam: true,
    }),
  'spell:the shadows dance around me': (a) =>
    withZone(a, {
      kind: 'aura',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      grantConcealmentToTeam: true,
    }),
  'spell:web': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
      fireDestroys: true,
    }),
  'spell:massive web': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 4,
      fireDestroys: true,
    }),

  // --- Step 2: 10 damaging barriers/walls ---
  'spell:blade barrier': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      grantCoverToTeam: true,
      defenses: ['armor_defense'],
      dotDice: D_1D8_1D6,
      dotPowerMultiplier: 0,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:blade perimeter': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      grantCoverToTeam: true,
      defenses: ['armor_defense'],
      dotDice: D_3D8,
      dotPowerMultiplier: 0,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:mighty blade barrier': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      grantCoverToTeam: true,
      defenses: ['armor_defense'],
      dotDice: D_7D6,
      dotPowerMultiplier: 0,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:enervating wall': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['fortitude'],
      dotDice: D_1D8,
      dotPowerMultiplier: 1,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
      effectsToApply: [{ effectId: 'sickened', duration: 'fixed' }],
    }),
  'spell:massive enervating wall': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['fortitude'],
      dotDice: D_3D6,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
      effectsToApply: [{ effectId: 'sickened', duration: 'fixed' }],
    }),
  'spell:wall of fire': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense', 'reflex'],
      dotDice: D_1D10,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:mighty wall of fire': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      defenses: ['armor_defense', 'reflex'],
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:wall of thorns': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
      grantCoverToTeam: true,
      defenses: ['armor_defense'],
      dotDice: D_1D6,
      dotPowerMultiplier: 0.5,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:massive wall of thorns': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
      grantCoverToTeam: true,
      defenses: ['armor_defense'],
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      halfOnMiss: true,
      oncePerTurnPerTarget: true,
    }),
  'spell:protective cage': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
      grantCoverToTeam: true,
    }),

  // --- Step 2: 20 blocking/cover/vision/HP walls ---
  'spell:desperate shieldwall': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      durationRemaining: 1,
      grantCoverToTeam: true,
    }),
  'spell:greater desperate shieldwall': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      durationRemaining: 1,
      grantCoverToTeam: true,
      effectsToApply: [{ effectId: 'shielded', duration: 'fixed' }],
    }),
  'spell:earthen fortification': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      fixedHp: 50,
      grantCoverToTeam: true,
    }),
  'spell:ice globe': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 1,
    }),
  'spell:invulnerable barrier': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 5,
    }),
  'spell:massive mystic barrier': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
    }),
  'spell:mystic barrier': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 2,
    }),
  'spell:massive wall of force': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 4,
    }),
  'spell:sturdy wall of force': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 4,
    }),
  'spell:wall of force': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 2,
    }),
  'spell:massive wall of light': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      grantConcealmentToTeam: true,
    }),
  'spell:wall of light': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      grantConcealmentToTeam: true,
    }),
  'spell:wall of darkness': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      grantConcealmentToTeam: true,
    }),
  // Source copy-paste bug: text says "functions like the wall of force spell"; stone-wall stats applied.
  'spell:massive wall of stone': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 5,
      blocksMagicAbilities: undefined,
    }),
  'spell:wall of stone': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
    }),
  'spell:massive wall of water': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
      grantCoverToTeam: true,
      grantConcealmentToTeam: true,
      rangedStrikePenalty: -4,
    }),
  'spell:wall of water': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 2,
      grantCoverToTeam: true,
      grantConcealmentToTeam: true,
      rangedStrikePenalty: -4,
    }),
  'spell:wall of ice': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 1,
    }),
  'spell:wall of magic impedance': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hpPowerMultiplier: 3,
      blocksMagicAbilities: true,
    }),
  'spell:wall of wind': (a) =>
    withZone(a, {
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      rangedStrikePenalty: -4,
    }),

  // --- Step 3: 8 dash/teleport attacks ---
  'spell:lightbeam dash': (a) =>
    withDashAttack(a, {
      defenses: ['reflex'],
      area: { size: 'medium', shape: 'line' },
      dice: D_1D8,
      powerFactor: 0.5,
      halfOnMiss: true,
      includeTeleportRider: true,
    }),
  'spell:distant lightbeam dash': (a) =>
    withDashAttack(a, {
      defenses: ['reflex'],
      area: { size: 'long', shape: 'line' },
      dice: D_3D6,
      powerFactor: 1,
      halfOnMiss: true,
      includeTeleportRider: true,
    }),
  'spell:thunderdash': (a) =>
    withDashAttack(a, {
      defenses: ['fortitude'],
      area: { size: 'tiny', shape: 'radius' },
      dice: D_1D6,
      powerFactor: 0.5,
      halfOnMiss: true,
      hitEffects: [{ effect: 'deafened', duration: 'brief' }],
      injuryEffects: [{ effect: 'deafened', duration: 'condition' }],
      includeTeleportRider: true,
    }),
  'spell:distant thunderdash': (a) =>
    withDashAttack(a, {
      defenses: ['fortitude'],
      area: { size: 'tiny', shape: 'radius' },
      dice: D_2D6,
      powerFactor: 1,
      halfOnMiss: true,
      hitEffects: [{ effect: 'deafened', duration: 'condition' }],
      critEffects: [{ effect: 'dazed', duration: 'brief' }],
      includeTeleportRider: true,
    }),
  'spell:shadowstep slice': (a) =>
    withDashAttack(a, {
      defenses: ['armor_defense'],
      useHigherPower: true,
      includeTeleportRider: true,
    }),
  'spell:shadowstep flurry': (a) =>
    withDashAttack(a, {
      defenses: ['armor_defense'],
      useHigherPower: true,
      includeTeleportRider: true,
    }),
  'spell:surfing slam': (a) =>
    withDashAttack(a, {
      defenses: ['armor_defense'],
      dice: D_2D6,
      powerFactor: 1,
      injuryEffects: [{ effect: 'prone', duration: 'condition' }],
    }),
  'spell:mighty surfing slam': (a) =>
    withDashAttack(a, {
      defenses: ['armor_defense'],
      dice: D_2D10,
      powerFactor: 1,
      doubleExtraDamage: true,
      injuryEffects: [
        { effect: 'prone', duration: 'condition' },
        { effect: 'dazed', duration: 'brief' },
      ],
    }),

  // --- Step 3: 12 flight/swim/climb/burrow spells ---
  'spell:agile flight': (a) => withMovement(a, { movementModes: ['fly'], flightUnsteady: false }),
  'spell:flight': (a) => withMovement(a, { movementModes: ['fly'], flightUnsteady: true }),
  'spell:levitate': (a) => withMovement(a, { movementModes: ['fly'], flightUnsteady: true }),
  'spell:rapid flight': (a) => withMovement(a, { movementModes: ['fly'], flightUnsteady: true }),
  'spell:wings of the phoenix': (a) =>
    withMovement(a, { movementModes: ['fly'], flightUnsteady: true }),
  'spell:aquatic agility': (a) => withMovement(a, { movementModes: ['swim'], swimDefenseBonus: 1 }),
  'spell:aqueous form': (a) =>
    withMovement(a, { movementModes: ['swim'], ignoresDifficultTerrain: true }),
  'spell:earthglide': (a) => withMovement(a, { movementModes: ['burrow'] }),
  'spell:rapid earthglide': (a) => withMovement(a, { movementModes: ['burrow'] }),
  'spell:solid earthglide': (a) => withMovement(a, { movementModes: ['burrow_stone'] }),
  'spell:malleable body': (a) => withMovement(a, { movementModes: ['climb'] }),
  'spell:mistform': (a) => withMovement(a, { movementModes: ['fly'], flightUnsteady: false }),

  // --- Step 3: 9 phasing/terrain/gravity/jump spells ---
  'spell:air walk': (a) => withMovement(a, { ignoresDifficultTerrain: true }),
  'spell:dimension walk': (a) => withMovement(a, { phasing: 'creatures' }),
  'spell:fluid motion': (a) => withMovement(a, { phasing: 'creatures', grappleEscapeFree: true }),
  'spell:greater phasestep': (a) => withMovement(a, { phasing: 'creatures_and_thin_objects' }),
  'spell:phasestep': (a) => withMovement(a, { phasing: 'creatures' }),
  'spell:misty step': (a) => withMovement(a, { phasing: 'creatures', movementModes: ['glide'] }),
  'spell:personal gravitation': (a) => withMovement(a, { gravityAnchorActive: true }),
  'spell:distant personal gravitation': (a) => withMovement(a, { gravityAnchorActive: true }),
  'spell:updraft': (a) => withMovement(a, { pushDistanceBonusFt: 10 }),

  // --- Step 3: 5 flicker/teleport-control spells ---
  'spell:astral instability': (a) => withMovement(a, { flickerActive: true }),
  'spell:astral refuge': (a) => withMovement(a, { flickerActive: true }),
  'spell:delay teleportation': (a) => withMovement(a, { teleportDelayAura: true }),
  'spell:tactical translocation': (a) => withMovement(a, { phasing: 'creatures' }),
  'spell:time lock -- location': (a) => withMovement(a, { flickerActive: true }),

  // --- Step 4: 5 misrouted polymorph/natural-weapon attacks ---
  'spell:extended claw': (a) =>
    // Grants Long + Sweeping(1) on natural-weapon mundane melee strike.
    withClawAttack(a, {
      defenses: ['armor_defense'],
    }),
  'spell:flesh-rending claw': (a) =>
    withClawAttack(a, {
      defenses: ['armor_defense'],
      hitEffects: [{ effect: 'bleed', duration: 'brief' }],
      powerFactor: 0.5,
    }),
  'spell:twisting claw': (a) =>
    withClawAttack(a, {
      defenses: ['reflex'],
    }),
  'spell:acid breath': (a) =>
    withClawAttack(a, {
      defenses: ['fortitude', 'reflex'],
      area: { size: 'medium', shape: 'cone' },
      dice: D_1D10,
      powerFactor: 0.5,
      halfOnMiss: true,
      doubleExtraDamage: true,
      hitEffects: [{ effect: 'corrode', duration: 'brief' }],
      cooldown: 1,
    }),
  'spell:massive acid breath': (a) =>
    withClawAttack(a, {
      defenses: ['fortitude', 'reflex'],
      area: { size: 'large', shape: 'cone' },
      dice: D_2D6,
      powerFactor: 1,
      halfOnMiss: true,
      doubleExtraDamage: true,
      hitEffects: [{ effect: 'corrode', duration: 'brief' }],
      cooldown: 1,
    }),

  // --- Step 4: 8 size-delta spells ---
  // Divine Might / Greater Divine Might omit Brawn bonus per canonical spell text.
  'spell:divine might': (a) =>
    withPolymorph(a, {
      sizeDelta: 1,
      defenseModifiers: [{ defense: 'reflex', value: -1, sourceKind: 'misc' }],
      speedBonus: -10,
    }),
  'spell:greater divine might': (a) =>
    withPolymorph(a, {
      sizeDelta: 2,
      defenseModifiers: [{ defense: 'reflex', value: -2, sourceKind: 'misc' }],
      speedBonus: -10,
    }),
  'spell:enlarge': (a) =>
    withPolymorph(a, {
      sizeDelta: 1,
      defenseModifiers: [
        { defense: 'brawn', value: 1, sourceKind: 'misc' },
        { defense: 'reflex', value: -1, sourceKind: 'misc' },
      ],
      speedBonus: -10,
    }),
  'spell:greater enlarge': (a) =>
    withPolymorph(a, {
      sizeDelta: 2,
      defenseModifiers: [
        { defense: 'brawn', value: 2, sourceKind: 'misc' },
        { defense: 'reflex', value: -2, sourceKind: 'misc' },
      ],
      speedBonus: -10,
    }),
  'spell:mass enlarge': (a) =>
    withPolymorph(a, {
      sizeDelta: 1,
      defenseModifiers: [
        { defense: 'brawn', value: 1, sourceKind: 'misc' },
        { defense: 'reflex', value: -1, sourceKind: 'misc' },
      ],
      speedBonus: -10,
      targetScope: 'self_and_allies',
    }),
  'spell:shrink': (a) =>
    withPolymorph(a, {
      sizeDelta: -1,
      defenseModifiers: [
        { defense: 'brawn', value: -1, sourceKind: 'misc' },
        { defense: 'reflex', value: 1, sourceKind: 'misc' },
      ],
    }),
  'spell:greater shrink': (a) =>
    withPolymorph(a, {
      sizeDelta: -2,
      defenseModifiers: [
        { defense: 'brawn', value: -2, sourceKind: 'misc' },
        { defense: 'reflex', value: 2, sourceKind: 'misc' },
      ],
    }),
  'spell:mass shrink': (a) =>
    withPolymorph(a, {
      sizeDelta: -1,
      defenseModifiers: [
        { defense: 'brawn', value: -1, sourceKind: 'misc' },
        { defense: 'reflex', value: 1, sourceKind: 'misc' },
      ],
      targetScope: 'self_and_allies',
    }),

  // --- Step 4: 9 natural-weapon overlay spells ---
  'spell:aqueous tentacle': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Aqueous Tentacle',
        damageDice: D_1D8,
        powerMultiplier: 1,
        tags: ['water', 'long'],
        replacesFreeHand: true,
      },
    }),
  'spell:mass aqueous tentacle': (a) =>
    withPolymorph(a, {
      targetScope: 'self_and_allies',
      naturalWeaponOverlay: {
        name: 'Aqueous Tentacle',
        damageDice: D_1D8,
        powerMultiplier: 1,
        tags: ['water', 'long'],
        replacesFreeHand: true,
      },
    }),
  'spell:mighty aqueous tentacle': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Mighty Aqueous Tentacle',
        damageDice: D_2D6,
        powerMultiplier: 1,
        tags: ['water', 'long'],
        replacesFreeHand: true,
      },
    }),
  'spell:stonefist': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Stonefist',
        damageDice: D_1D10,
        powerMultiplier: 1,
        tags: ['bludgeoning', 'impact', 'resonating'],
        isImpact: true,
        replacesFreeHand: true,
      },
    }),
  // NOTE: mass stonefist omits the usual "Except that" clause wording variance; targets self_and_allies.
  'spell:mass stonefist': (a) =>
    withPolymorph(a, {
      targetScope: 'self_and_allies',
      naturalWeaponOverlay: {
        name: 'Stonefist',
        damageDice: D_1D10,
        powerMultiplier: 1,
        tags: ['bludgeoning', 'impact', 'resonating'],
        isImpact: true,
        replacesFreeHand: true,
      },
    }),
  'spell:mighty stonefist': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Mighty Stonefist',
        damageDice: D_2D6,
        powerMultiplier: 1,
        tags: ['bludgeoning', 'impact', 'resonating'],
        isImpact: true,
        replacesFreeHand: true,
      },
    }),
  'spell:vine tentacle': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Vine Tentacle',
        damageDice: D_1D6,
        powerMultiplier: 1,
        tags: ['bludgeoning', 'light', 'long'],
        isLight: true,
        replacesFreeHand: false,
      },
    }),
  'spell:mighty vine tentacle': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Mighty Vine Tentacle',
        damageDice: D_1D10,
        powerMultiplier: 1,
        tags: ['bludgeoning', 'light', 'long'],
        isLight: true,
        replacesFreeHand: false,
      },
    }),
  'spell:octopus tentacles': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Octopus Tentacles',
        damageDice: D_1D8,
        powerMultiplier: 1,
        tags: ['water', 'long', 'light', 'sweeping'],
        isLight: true,
        sweepingCount: 7,
        replacesFreeHand: false,
      },
    }),

  // --- Step 4: 3 form overlay spells ---
  'spell:form of the snake': (a) =>
    withPolymorph(a, {
      sizeDelta: -1,
      speedBonus: -10,
      movementSpec: { movementModes: ['climb'] },
      naturalWeaponOverlay: {
        name: 'Snake Bite',
        damageDice: D_1D6,
        powerMultiplier: 1,
        tags: ['piercing'],
        replacesFreeHand: false,
      },
    }),
  'spell:form of the wolf': (a) =>
    withPolymorph(a, {
      naturalWeaponOverlay: {
        name: 'Wolf Bite',
        damageDice: D_1D8,
        powerMultiplier: 1,
        tags: ['piercing'],
        replacesFreeHand: false,
      },
    }),
  'spell:shadowform': (a) =>
    withPolymorph(a, {
      movementSpec: { phasing: 'creatures', movementModes: ['climb'] },
      missChanceValue: 0.2,
      missChanceRequiresShadowed: true,
      preEffects: [{ effect: 'prone', duration: 'condition' }],
    }),

  // --- Step 5: 17 summon, concoction, gear & resource economy spells ---
  // Floating attack summons (5)
  'spell:ball lightning': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'range_band',
      sustainedOrAttuned: true,
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      defenses: ['reflex', 'fortitude'],
      halfOnMiss: true,
    }),
  'spell:mighty ball lightning': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'range_band',
      sustainedOrAttuned: true,
      dotDice: D_3D6,
      dotPowerMultiplier: 1,
      defenses: ['reflex', 'fortitude'],
      halfOnMiss: true,
    }),
  'spell:daggerswarm': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'range_band',
      sustainedOrAttuned: true,
      dotDice: D_1D6,
      dotPowerMultiplier: 1,
      defenses: ['armor_defense'],
      accuracyBonus: 1,
    }),
  'spell:bladeswarm': (a) =>
    withZone(a, {
      kind: 'hazard',
      targetScope: 'range_band',
      sustainedOrAttuned: true,
      dotDice: D_2D6,
      dotPowerMultiplier: 1,
      defenses: ['armor_defense'],
    }),
  'spell:charged dash': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['reflex'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),

  // Concoctions (4)
  'spell:bracing concoction': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    targetScope: 'self_and_allies',
    preEffects: [
      { effect: 'braced', duration: 'condition' },
      { effect: 'focused', duration: 'condition' },
    ],
    spatialRiders: [{ kind: 'drink_potion_free_hand' }],
  }),
  'spell:concoction of power': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    targetScope: 'self_and_allies',
    preEffects: [
      { effect: 'empowered', duration: 'condition' },
      { effect: 'maximized', duration: 'condition' },
    ],
    spatialRiders: [{ kind: 'drink_potion_free_hand' }],
  }),
  'spell:maximal concoction': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    targetScope: 'self_and_allies',
    preEffects: [{ effect: 'maximized', duration: 'condition' }],
    spatialRiders: [{ kind: 'drink_potion_free_hand' }],
  }),
  'spell:priming concoction': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    targetScope: 'self_and_allies',
    preEffects: [{ effect: 'primed', duration: 'condition' }],
    spatialRiders: [{ kind: 'drink_potion_free_hand' }],
  }),

  // Gear overlays (2) — Fire-resistance armor property documented as non-grid item overlay note.
  'spell:icecraft': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    weaponTagGrant: ['Cold'],
  }),
  'spell:instant shield': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    damageReductionSpec: {
      ...(a.damageReductionSpec ?? {}),
      grantCover: true,
      defenseModifiers: [
        { defense: 'armor_defense', value: 2, sourceKind: 'enhancement' },
        { defense: 'reflex', value: 2, sourceKind: 'enhancement' },
      ],
    },
  }),

  // Resource economy & time locks (6)
  'spell:fire seeds': (a) =>
    withDashAttack(a, {
      defenses: ['armor_defense', 'reflex'],
      area: { shape: 'radius', size: 'tiny' },
      dice: D_2D6,
      powerFactor: 1,
      halfOnMiss: true,
    }),
  'spell:mighty fire seeds': (a) =>
    withDashAttack(a, {
      defenses: ['armor_defense', 'reflex'],
      area: { shape: 'radius', size: 'tiny' },
      dice: D_3D6,
      powerFactor: 1,
      halfOnMiss: true,
    }),
  'spell:poison carrier': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    conditionImmunity: ['poisoned'],
    autoResistPoison: true,
  }),
  'spell:time lock -- health': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_time_lock',
        timeLockMode: 'health',
        staminaCost: 1,
        sourceKey: 'spell:time lock -- health',
      },
    ],
  }),
  'spell:time lock -- mind': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_time_lock',
        timeLockMode: 'mind',
        staminaCost: 1,
        sourceKey: 'spell:time lock -- mind',
      },
    ],
  }),
  'spell:vital regeneration': (a) => ({
    ...a,
    clause: { kind: 'clause_sequence', clauses: [] },
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_vital_regen',
        staminaCost: 3,
        sourceKey: 'spell:vital regeneration',
      },
    ],
  }),
});

/**
 * Applies Part 3 declarative spell specs (Step 1: 9 misrouted `ZONE_BARRIER` attacks).
 * Pure transform preserving `ability` unchanged when no Part 3 override applies.
 */
export function applyPart3SpellSpec(ability: ParsedAbility, unitKey: string): ParsedAbility {
  const retag = PART3_RETAG_DOMAINS[unitKey];
  if (retag) {
    return { ...ability, unmodeledDomain: retag };
  }
  const transform = PART3_COMPLETE_TRANSFORMS[unitKey];
  if (transform) {
    const out = transform(ability);
    if (out.zoneActionSpec && !out.zoneActionSpec.name) {
      const idx = unitKey.indexOf(':');
      return {
        ...out,
        zoneActionSpec: {
          ...out.zoneActionSpec,
          name: idx >= 0 ? unitKey.slice(idx + 1) : unitKey,
        },
      };
    }
    return out;
  }
  return ability;
}
