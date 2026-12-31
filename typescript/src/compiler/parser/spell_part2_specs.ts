/**
 * Declarative Part 2 spell specs (Layer 3, pure).
 * Zero `src/combat/` imports, zero `JSON.stringify`/`Math.random`.
 *
 * Step 1 covers the 12 delayed reactive attack spells plus `delayed fireball`
 * standard lowering metadata (leaving `ESCAPE_HATCH_REGISTRY` untouched until Step 5).
 */

import type {
  ParsedAbility,
  ParsedDelayedReactiveSpec,
} from '@src/compiler/parser/ability_parser_types';
import type { SpellUnmodeledDomainKind } from '@src/compiler/parser/patterns/shared';
import { DicePool } from '@src/core_mechanics/dice_pool';

/** Re-tag map for Part 2 deferred spells. */
export const PART2_RETAG_DOMAINS: Readonly<Record<string, SpellUnmodeledDomainKind>> =
  Object.freeze({
    'spell:icecraft': 'summon_companion',
    'spell:time lock -- location': 'movement_mode',
  });

type SpellPart2Transform = (ability: ParsedAbility) => ParsedAbility;

function withDelayedReactive(
  ability: ParsedAbility,
  spec: ParsedDelayedReactiveSpec,
): ParsedAbility {
  return {
    ...ability,
    unmodeledDomain: undefined,
    delayedReactiveSpec: spec,
  };
}

const PART2_COMPLETE_TRANSFORMS: Readonly<Record<string, SpellPart2Transform>> = Object.freeze({
  // --- Step 1: 12 delayed reactive attack spells ---
  'spell:call dust devil': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['brawn', 'reflex'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:call tornado': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['brawn', 'reflex'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:call massive tornado': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['brawn', 'reflex'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:rain of arrows': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['armor_defense'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:mighty rain of arrows': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['armor_defense'],
      isArea: true,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:lifebomb': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['fortitude'],
      isArea: true,
      enemiesOnly: true,
      fullHpAccuracyBonus: 4,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:massive lifebomb': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['fortitude'],
      isArea: true,
      enemiesOnly: true,
      fullHpAccuracyBonus: 4,
      isMagical: true,
      halfOnMiss: true,
    }),
  'spell:mystic artillery': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['armor_defense'],
      accuracyModifier: -3,
      targetLimit: 1,
      isMagical: true,
      halfOnMiss: false,
    }),
  'spell:mighty mystic artillery': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['armor_defense'],
      accuracyModifier: -3,
      targetLimit: 1,
      doubleExtraDamage: true,
      isMagical: true,
      halfOnMiss: false,
    }),
  'spell:solar flare': (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_start',
      defenses: ['fortitude', 'reflex'],
      isArea: true,
      enemiesOnly: true,
      injuryEffectId: 'dazzled',
      isMagical: true,
      halfOnMiss: true,
    }),
  "spell:executioner's axe": (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_end',
      defenses: ['armor_defense'],
      targetLimit: 2,
      isMagical: true,
      halfOnMiss: false,
    }),
  "spell:mighty executioner's axe": (a) =>
    withDelayedReactive(a, {
      delayTurns: 1,
      tickOn: 'source_turn_end',
      defenses: ['armor_defense'],
      targetLimit: 2,
      doubleExtraDamage: true,
      isMagical: true,
      halfOnMiss: false,
    }),
  // Standard lowering for Delayed Fireball (Cold-destroy bead & coordinate anchor ignored;
  // ESCAPE_HATCH_REGISTRY entry stays intact until Step 5).
  'spell:delayed fireball': (a) => ({
    ...a,
    unmodeledDomain: undefined,
  }),

  // --- Step 2: Stasis / Delayed-Buff, Misrouted DELAYED_DMG, ILLUSION_SOCIAL ---
  'spell:massive wave of senescence': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    hazardRepeatSpec: undefined,
    defenses: ['fortitude'],
    areaSpec: a.areaSpec ?? { shape: 'cone', size: 'large', selector: 'enemies' },
    hitEffects: [
      { effect: 'dazzled', duration: 'condition' },
      { effect: 'deafened', duration: 'condition' },
    ],
  }),
  'spell:pour time sideways': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    preEffects: [{ effect: 'stasis', duration: 'brief' }],
    delayedActionBuff: {
      triggerOn: 'after_stasis',
      extraMinor: 1,
      addSpeedToMovement: true,
    },
  }),
  // Invariant: Greater Pour Time Sideways sets disableMoveActions and zeroMovement
  // alongside +1 extraStandard action on the turn after stasis ends.
  'spell:greater pour time sideways': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    preEffects: [{ effect: 'stasis', duration: 'brief' }],
    delayedActionBuff: {
      triggerOn: 'after_stasis',
      extraStandard: 1,
      disableMoveActions: true,
      zeroMovement: true,
    },
  }),
  'spell:temporal stasis': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    preEffects: [{ effect: 'stasis', duration: 'condition' }],
  }),
  'spell:demotivate': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    defenses: ['mental'],
    accuracyBonus: 2,
  }),
  'spell:sympathetic link': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    accuracyBonus: 2,
  }),
  'spell:unwavering faith': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    tagImmunities: ['compulsion', 'emotion'],
  }),

  // --- Step 3: Defender Retaliation, Negation, Reroll & Phoenix Hooks (12 spells) ---
  // R1 (4): Acidic Blood, Mighty Acidic Blood, Retributive Lifebond, Mighty Retributive Lifebond
  'spell:acidic blood': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    retaliateSpecs: [
      {
        trigger: 'onDamageTaken',
        defenses: ['fortitude', 'reflex'],
        isMagical: true,
        halfOnMiss: true,
        oncePerTurn: true,
        sourceKey: 'spell:acidic blood',
      },
    ],
  }),
  // Note: raw LaTeX in toxicology.ts omits the word "lose" ("Whenever you hit points").
  'spell:mighty acidic blood': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    retaliateSpecs: [
      {
        trigger: 'onDamageTaken',
        defenses: ['fortitude', 'reflex'],
        isMagical: true,
        halfOnMiss: true,
        oncePerTurn: true,
        sourceKey: 'spell:mighty acidic blood',
      },
    ],
  }),
  'spell:retributive lifebond': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    retaliateSpecs: [
      {
        trigger: 'onInjury',
        defenses: ['fortitude'],
        isMagical: true,
        sourceKey: 'spell:retributive lifebond',
      },
    ],
  }),
  'spell:mighty retributive lifebond': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    retaliateSpecs: [
      {
        trigger: 'onInjury',
        defenses: ['fortitude'],
        isMagical: true,
        sourceKey: 'spell:mighty retributive lifebond',
      },
    ],
  }),

  // R2 (5): Absorb Magic, Greater Absorb Magic, Precognitive Defense, Greater Precognitive Defense, Blessing of Vitality
  'spell:absorb magic': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_negate_magic_attacks',
        charges: 2,
        onHitOnly: false,
        sourceKey: 'spell:absorb magic',
      },
    ],
  }),
  'spell:greater absorb magic': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    magicDefenseBonus: 1,
    part2Hooks: [
      {
        kind: 'arm_negate_magic_attacks',
        charges: 2,
        onHitOnly: true,
        sourceKey: 'spell:greater absorb magic',
      },
    ],
  }),
  'spell:precognitive defense': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_auto_protect_unaware',
        sourceKey: 'spell:precognitive defense',
      },
    ],
  }),
  'spell:greater precognitive defense': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_auto_protect_unaware',
        sourceKey: 'spell:greater precognitive defense',
        grantBraced: true,
      },
    ],
  }),
  'spell:blessing of vitality': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_negate_next_vital_wound',
        sourceKey: 'spell:blessing of vitality',
      },
    ],
  }),

  // R3 (2): Blessing of Precision, Instant Reversal -- Decision
  'spell:blessing of precision': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_reroll_on_miss',
        sourceKey: 'spell:blessing of precision',
        dismissOnHit: true,
      },
    ],
  }),
  'spell:instant reversal -- decision': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_rewind_action_on_miss',
        sourceKey: 'spell:instant reversal -- decision',
      },
    ],
  }),

  // R5 (1): Soul of the Phoenix
  'spell:soul of the phoenix': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_phoenix_resurrect',
        sourceKey: 'spell:soul of the phoenix',
        staminaCost: 3,
      },
    ],
  }),

  // --- Step 4: One-Shot Enhancements (R4, 8) + Misc R6 (4) ---
  // R4 (8)
  'spell:bloodfuel': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:bloodfuel',
        appliesTo: 'non_attunable_spell',
        extraDamageDice: DicePool.xdyPlus(1, 8, 0),
        stripTag: 'Life',
        selfHpLoss: 2,
        dismissOnUse: true,
      },
    ],
  }),
  'spell:charged blade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:charged blade',
        appliesTo: 'strike',
        extraDamageDice: DicePool.xdyPlus(1, 6, 0),
        addTag: 'Electricity',
        dismissOnUse: true,
      },
    ],
  }),
  'spell:crystalline power': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:crystalline power',
        appliesTo: 'non_attunable_spell',
        accuracyBonus: 2,
        extraDamageDice: DicePool.xdyPlus(1, 6, 0),
        dismissOnUse: true,
      },
    ],
  }),
  'spell:divine power': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:divine power',
        appliesTo: 'any_attack',
        extraDamageDice: DicePool.xdyPlus(1, 6, 0),
        expiresEndOfTurn: true,
        dismissOnUse: true,
      },
    ],
  }),
  'spell:enhance magic -- might': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:enhance magic -- might',
        appliesTo: 'magical_ability',
        extraDamageDice: DicePool.xdyPlus(1, 6, 0),
        expiresEndOfTurn: true,
        dismissOnUse: true,
      },
    ],
  }),
  'spell:enhance magic -- echo': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:enhance magic -- echo',
        appliesTo: 'non_attunable_spell',
        repeatNextTurn: true,
        dismissOnUse: true,
      },
    ],
  }),
  'spell:unerring blade': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:unerring blade',
        appliesTo: 'strike',
        accuracyBonus: 4,
        dismissOnUse: true,
      },
    ],
  }),
  'spell:channel flame': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_one_shot_enhancement',
        sourceKey: 'spell:channel flame',
        appliesTo: 'fire_ability',
        accuracyBonus: 2,
        dismissOnUse: true,
      },
    ],
  }),

  // R6 (4)
  'spell:burst of speed': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_free_sprint',
        sourceKey: 'spell:burst of speed',
      },
    ],
  }),
  'spell:distant chain': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    chainRangeBonusFt: 15,
  }),
  'spell:second mind': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_auto_sustain',
        sourceKey: 'spell:second mind',
      },
    ],
  }),
  'spell:illusory twin': (a) => ({
    ...a,
    unmodeledDomain: undefined,
    part2Hooks: [
      {
        kind: 'arm_illusory_twin',
        sourceKey: 'spell:illusory twin',
      },
    ],
  }),
});

/** Applies declarative Part 2 spell specs or re-tag domains by normalized `unitKey`. */
export function applyPart2SpellSpec(ability: ParsedAbility, unitKey: string): ParsedAbility {
  const key = unitKey.toLowerCase();
  const transform = PART2_COMPLETE_TRANSFORMS[key];
  if (transform) {
    return transform(ability);
  }
  const retag = PART2_RETAG_DOMAINS[key];
  if (retag) {
    return {
      ...ability,
      unmodeledDomain: retag,
    };
  }
  return ability;
}
