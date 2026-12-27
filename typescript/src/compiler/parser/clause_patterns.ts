/**
 * Declarative clause pattern registries for active Rise abilities (Layer 3, pure).
 * Groups load-time-validated `createPatternRegistry` definitions into shared core
 * attack/defense clauses, maneuver modifiers, and spell/self-buff clauses.
 */

import type { AreaSizeCode, RangeBandCode } from '@src/compiler/ast';
import {
  createPatternRegistry,
  type PatternDef,
  type PatternMatch,
  type PatternRegistry,
} from '@src/compiler/pattern_dsl';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { ENGINE_EFFECT_IDS, type EngineEffectId } from '@src/core_mechanics/effect_ids';

const DEFENSE_WORDS = ['armor', 'brawn', 'fortitude', 'reflex', 'mental'] as const;
const AREA_SIZE_WORDS = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const;
const AREA_SHAPE_WORDS = ['burst', 'cone', 'line', 'radius'] as const;
const RANGE_BAND_WORDS = ['adjacent', 'short', 'medium', 'long', 'distant', 'extreme'] as const;
const BEAD_SIZE_WORDS = ['fine', ...AREA_SIZE_WORDS] as const;
const ELEMENT_WORDS = ['acid', 'air', 'cold', 'earth', 'electricity', 'fire', 'poison'] as const;
const SIGN_WORDS = ['+', '-'] as const;

const DEFENSE_MAP: Readonly<Record<string, RiseDefense>> = {
  armor: 'armor_defense',
  brawn: 'brawn',
  fortitude: 'fortitude',
  reflex: 'reflex',
  mental: 'mental',
};

const AREA_SIZE_MAP: Readonly<Record<string, AreaSizeCode>> = {
  tiny: 'tiny',
  small: 'small',
  medium: 'med',
  large: 'large',
  huge: 'huge',
  gargantuan: 'gargantuan',
};

const RANGE_BAND_MAP: Readonly<Record<string, RangeBandCode>> = {
  adjacent: 'adjacent',
  short: 'short',
  medium: 'medium',
  long: 'long',
  distant: 'distant',
  extreme: 'extreme',
};

/** Maps a canonicalized defense keyword (`armor`, `fortitude`, etc.) to `RiseDefense`. */
export function toRiseDefense(word: string): RiseDefense {
  const mapped = DEFENSE_MAP[word];
  if (!mapped) {
    throw new Error(`Unknown defense keyword: "${word}".`);
  }
  return mapped;
}

/** Maps a canonicalized size keyword (`medium`, `small`, etc.) to `AreaSizeCode`. */
export function toAreaSizeCode(word: string): AreaSizeCode {
  const mapped = AREA_SIZE_MAP[word];
  if (!mapped) {
    throw new Error(`Unknown area size keyword: "${word}".`);
  }
  return mapped;
}

/** Maps a canonicalized range keyword (`short`, `medium`, etc.) to `RangeBandCode`. */
export function toRangeBandCode(word: string): RangeBandCode {
  const mapped = RANGE_BAND_MAP[word];
  if (!mapped) {
    throw new Error(`Unknown range band keyword: "${word}".`);
  }
  return mapped;
}

/** Parses a canonicalized dice token such as `2d6` or `1d8` into a `DicePool`. */
export function parseDiceToken(raw: string): DicePool {
  const match = /^(\d+)d(\d+)$/i.exec(raw);
  if (!match) {
    throw new Error(`Invalid dice token: "${raw}".`);
  }
  return DicePool.xdy(Number.parseInt(match[1], 10), Number.parseInt(match[2], 10));
}

function strCapture(match: PatternMatch, key: string): string {
  const value = match.captures[key];
  if (typeof value !== 'string') {
    throw new Error(`Pattern "${match.patternId}": expected string capture "${key}".`);
  }
  return value;
}

function optStrCapture(match: PatternMatch, key: string): string | undefined {
  const value = match.captures[key];
  return typeof value === 'string' ? value : undefined;
}

function intCapture(match: PatternMatch, key: string): number {
  return Number.parseInt(strCapture(match, key), 10);
}

function signedModifier(match: PatternMatch, signKey: string, amountKey: string): number {
  const sign = strCapture(match, signKey);
  const amount = intCapture(match, amountKey);
  return sign === '-' ? -amount : amount;
}

function effectCapture(match: PatternMatch, key: string): EngineEffectId {
  return strCapture(match, key) as EngineEffectId;
}

function defenseList(match: PatternMatch): readonly RiseDefense[] {
  const defs: RiseDefense[] = [toRiseDefense(strCapture(match, 'def1'))];
  const second = optStrCapture(match, 'def2');
  if (second) {
    defs.push(toRiseDefense(second));
  }
  return defs;
}

/** Parsed damage formula payload before lowering into `CompiledActionIR`. */
export interface ParsedDamageFormula {
  readonly dice: DicePool;
  readonly powerFactor?: 0.5 | 1;
  readonly powerPerDie?: { readonly die: DicePool; readonly powerPer: number };
  readonly doubleExtraDamage?: boolean;
}

/** Parsed clause outcome emitted by one of the three pattern registries. */
export type ParsedClauseItem =
  | {
      readonly kind: 'strike';
      readonly isMelee: boolean;
      readonly isDualStrike: boolean;
      readonly strikeCount: number;
      readonly accuracyModifier?: number;
      readonly weaponMultiplier?: number;
      readonly globalMultiplier?: number;
    }
  | {
      readonly kind: 'attack_single';
      readonly defenses: readonly RiseDefense[];
      readonly range: RangeBandCode;
    }
  | {
      readonly kind: 'attack_area';
      readonly defenses: readonly RiseDefense[];
      readonly shape: 'burst' | 'cone' | 'line' | 'radius';
      readonly size: AreaSizeCode;
      readonly range?: RangeBandCode;
    }
  | {
      readonly kind: 'defense_override';
      readonly defense: RiseDefense;
      readonly replaces: RiseDefense;
    }
  | {
      readonly kind: 'secondary_hit_effect';
      readonly defense: RiseDefense;
      readonly effect: EngineEffectId;
      readonly isBrief: boolean;
      readonly asCondition: boolean;
    }
  | {
      readonly kind: 'secondary_hit_damage';
      readonly defense: RiseDefense;
      readonly extraDamagePowerFactor: 0.5;
    }
  | {
      readonly kind: 'miss_accuracy_penalty';
      readonly penalty: number;
    }
  | { readonly kind: 'crit_accuracy_bonus'; readonly bonus: number }
  | { readonly kind: 'cannot_crit' }
  | { readonly kind: 'cannot_desperate_exertion' }
  | { readonly kind: 'reroll_lower' }
  | {
      readonly kind: 'reroll_spend_stamina';
      readonly staminaCost: number;
      readonly accuracyBonus: number;
    }
  | { readonly kind: 'extra_damage_prone'; readonly powerFactor: 0.5 }
  | { readonly kind: 'extra_damage_sneak'; readonly dice: DicePool }
  | { readonly kind: 'extra_damage_double_unaware' }
  | { readonly kind: 'extra_damage_no_crit_immune' }
  | { readonly kind: 'bleed_power_fraction'; readonly powerFactor: 0.5 }
  | { readonly kind: 'bleed_strike_damage' }
  | { readonly kind: 'brief_effect_target'; readonly effect: EngineEffectId }
  | {
      readonly kind: 'brief_effect_self';
      readonly effect: EngineEffectId;
      readonly isThen: boolean;
    }
  | { readonly kind: 'higher_power_basis' }
  | { readonly kind: 'self_hp_loss_quarter' }
  | {
      readonly kind: 'then_injured_dual_buff';
      readonly effects: readonly [EngineEffectId, EngineEffectId];
    }
  | { readonly kind: 'rank_double_weapon_damage' }
  | { readonly kind: 'rank_extra_damage'; readonly dice?: DicePool; readonly powerFactor: 0.5 | 1 }
  | { readonly kind: 'damage_formula'; readonly formula: ParsedDamageFormula }
  | { readonly kind: 'burn_for_damage'; readonly formula: ParsedDamageFormula }
  | { readonly kind: 'half_damage' }
  | { readonly kind: 'speed_enhancement_bonus'; readonly amount: number }
  | { readonly kind: 'sustain_self_buff'; readonly effect: EngineEffectId }
  | { readonly kind: 'reactive_attack'; readonly defenses: readonly RiseDefense[] }
  | {
      readonly kind: 'delayed_bead_create';
      readonly beadSize: 'fine' | AreaSizeCode;
      readonly range: RangeBandCode;
    }
  | { readonly kind: 'delayed_bead_light' }
  | { readonly kind: 'delayed_bead_cancel'; readonly damageType: string }
  | {
      readonly kind: 'delayed_bead_explode';
      readonly defenses: readonly RiseDefense[];
      readonly shape: 'burst' | 'cone' | 'line' | 'radius';
      readonly size: AreaSizeCode;
    };

function buildStrike(match: PatternMatch, strikeCount: number): ParsedClauseItem {
  const accuracyModifier = match.flags.hasAccuracyMod
    ? signedModifier(match, 'accSign', 'accAmount')
    : undefined;
  const hasDouble = Boolean(match.flags.hasDouble);
  const isWeaponDouble = Boolean(match.flags.isWeaponDouble);
  return {
    kind: 'strike',
    isMelee: Boolean(match.flags.isMelee),
    isDualStrike: Boolean(match.flags.isDual),
    strikeCount,
    ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
    ...(hasDouble && isWeaponDouble ? { weaponMultiplier: 2 } : {}),
    ...(hasDouble && !isWeaponDouble ? { globalMultiplier: 2 } : {}),
  };
}

/** Shared core attack and defense pattern definitions. */
export const CORE_ATTACK_DEFENSE_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  {
    id: 'make_strike_article',
    slots: [
      { kind: 'literal', text: 'make' },
      { kind: 'literal', text: 'a' },
      { kind: 'optional', capture: 'isMelee', slots: [{ kind: 'literal', text: 'melee' }] },
      { kind: 'optional', capture: 'isDual', slots: [{ kind: 'literal', text: 'dual' }] },
      { kind: 'keyword', capture: 'strikeWord', values: ['strike', 'strikes'] },
      {
        kind: 'optional',
        capture: 'hasAccuracyMod',
        slots: [
          { kind: 'literal', text: 'with' },
          { kind: 'literal', text: 'a' },
          { kind: 'keyword', capture: 'accSign', values: SIGN_WORDS },
          { kind: 'int', capture: 'accAmount' },
          { kind: 'literal', text: 'accuracy' },
          { kind: 'keyword', capture: 'accLabel', values: ['bonus', 'penalty'] },
        ],
      },
      {
        kind: 'optional',
        capture: 'hasDouble',
        slots: [
          { kind: 'literal', text: 'that' },
          { kind: 'literal', text: 'deals' },
          { kind: 'literal', text: 'double' },
          {
            kind: 'optional',
            capture: 'isWeaponDouble',
            slots: [{ kind: 'literal', text: 'weapon' }],
          },
          { kind: 'literal', text: 'damage' },
        ],
      },
    ],
    build: (match) => buildStrike(match, 1),
  },
  {
    id: 'make_strike_count',
    slots: [
      { kind: 'literal', text: 'make' },
      { kind: 'int', capture: 'count' },
      { kind: 'optional', capture: 'isMelee', slots: [{ kind: 'literal', text: 'melee' }] },
      { kind: 'optional', capture: 'isDual', slots: [{ kind: 'literal', text: 'dual' }] },
      { kind: 'keyword', capture: 'strikeWord', values: ['strike', 'strikes'] },
      {
        kind: 'optional',
        capture: 'hasAccuracyMod',
        slots: [
          { kind: 'literal', text: 'with' },
          { kind: 'literal', text: 'a' },
          { kind: 'keyword', capture: 'accSign', values: SIGN_WORDS },
          { kind: 'int', capture: 'accAmount' },
          { kind: 'literal', text: 'accuracy' },
          { kind: 'keyword', capture: 'accLabel', values: ['bonus', 'penalty'] },
        ],
      },
      {
        kind: 'optional',
        capture: 'hasDouble',
        slots: [
          { kind: 'literal', text: 'that' },
          { kind: 'literal', text: 'deals' },
          { kind: 'literal', text: 'double' },
          {
            kind: 'optional',
            capture: 'isWeaponDouble',
            slots: [{ kind: 'literal', text: 'weapon' }],
          },
          { kind: 'literal', text: 'damage' },
        ],
      },
    ],
    build: (match) => buildStrike(match, intCapture(match, 'count')),
  },
  {
    id: 'attack_vs_creature_range',
    priorityGroup: 'attack_vs',
    priority: 10,
    slots: [
      { kind: 'literal', text: 'make' },
      { kind: 'literal', text: 'an' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'vs' },
      { kind: 'literal', text: '.' },
      { kind: 'defense', capture: 'def1', values: DEFENSE_WORDS },
      {
        kind: 'optional',
        capture: 'hasDef2',
        slots: [
          { kind: 'literal', text: 'and' },
          { kind: 'defense', capture: 'def2', values: DEFENSE_WORDS },
        ],
      },
      { kind: 'literal', text: 'against' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'creature' },
      { kind: 'literal', text: 'within' },
      { kind: 'keyword', capture: 'range', values: RANGE_BAND_WORDS },
      { kind: 'literal', text: 'range' },
    ],
    build: (match) => ({
      kind: 'attack_single',
      defenses: defenseList(match),
      range: toRangeBandCode(strCapture(match, 'range')),
    }),
  },
  {
    id: 'attack_vs_area',
    priorityGroup: 'attack_vs',
    priority: 5,
    slots: [
      { kind: 'literal', text: 'make' },
      { kind: 'literal', text: 'an' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'vs' },
      { kind: 'literal', text: '.' },
      { kind: 'defense', capture: 'def1', values: DEFENSE_WORDS },
      {
        kind: 'optional',
        capture: 'hasDef2',
        slots: [
          { kind: 'literal', text: 'and' },
          { kind: 'defense', capture: 'def2', values: DEFENSE_WORDS },
        ],
      },
      { kind: 'literal', text: 'against' },
      { kind: 'literal', text: 'everything' },
      { kind: 'literal', text: 'in' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'size', values: AREA_SIZE_WORDS },
      { kind: 'keyword', capture: 'shape', values: AREA_SHAPE_WORDS },
      {
        kind: 'optional',
        capture: 'fromYou',
        slots: [
          { kind: 'literal', text: 'from' },
          { kind: 'literal', text: 'you' },
        ],
      },
      {
        kind: 'optional',
        capture: 'hasRange',
        slots: [
          { kind: 'literal', text: 'within' },
          { kind: 'keyword', capture: 'range', values: RANGE_BAND_WORDS },
          { kind: 'literal', text: 'range' },
        ],
      },
    ],
    build: (match) => {
      const rangeWord = optStrCapture(match, 'range');
      return {
        kind: 'attack_area',
        defenses: defenseList(match),
        shape: strCapture(match, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
        size: toAreaSizeCode(strCapture(match, 'size')),
        ...(rangeWord ? { range: toRangeBandCode(rangeWord) } : {}),
      };
    },
  },
  {
    id: 'attack_defense_override',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'made' },
      { kind: 'literal', text: 'against' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: "target's" },
      { kind: 'defense', capture: 'defense', values: DEFENSE_WORDS },
      { kind: 'literal', text: 'defense' },
      { kind: 'literal', text: 'instead' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'its' },
      { kind: 'defense', capture: 'replaces', values: DEFENSE_WORDS },
      { kind: 'literal', text: 'defense' },
    ],
    build: (match) => ({
      kind: 'defense_override',
      defense: toRiseDefense(strCapture(match, 'defense')),
      replaces: toRiseDefense(strCapture(match, 'replaces')),
    }),
  },
  {
    id: 'conditional_secondary_hit_effect',
    slots: [
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'attack' },
      { kind: 'optional', capture: 'hasResult', slots: [{ kind: 'literal', text: 'result' }] },
      { kind: 'optional', capture: 'hasAlso', slots: [{ kind: 'literal', text: 'also' }] },
      { kind: 'literal', text: 'hits' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: "target's" },
      { kind: 'defense', capture: 'defense', values: DEFENSE_WORDS },
      { kind: 'literal', text: 'defense' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'it' },
      { kind: 'literal', text: 'is' },
      { kind: 'optional', capture: 'isBrief', slots: [{ kind: 'literal', text: 'briefly' }] },
      { kind: 'effect', capture: 'effect', values: ENGINE_EFFECT_IDS },
      {
        kind: 'optional',
        capture: 'asCondition',
        slots: [
          { kind: 'literal', text: 'as' },
          { kind: 'literal', text: 'a' },
          { kind: 'literal', text: 'condition' },
        ],
      },
    ],
    build: (match) => ({
      kind: 'secondary_hit_effect',
      defense: toRiseDefense(strCapture(match, 'defense')),
      effect: effectCapture(match, 'effect'),
      isBrief: Boolean(match.flags.isBrief),
      asCondition: Boolean(match.flags.asCondition),
    }),
  },
  {
    id: 'conditional_secondary_hit_damage',
    slots: [
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'result' },
      { kind: 'literal', text: 'hits' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: "target's" },
      { kind: 'defense', capture: 'defense', values: DEFENSE_WORDS },
      { kind: 'literal', text: 'defense' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'strike' },
      { kind: 'literal', text: 'deals' },
      { kind: 'literal', text: 'extra' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'equal' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'half' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'power' },
    ],
    build: (match) => ({
      kind: 'secondary_hit_damage',
      defense: toRiseDefense(strCapture(match, 'defense')),
      extraDamagePowerFactor: 0.5,
    }),
  },
  {
    id: 'conditional_miss_accuracy_penalty',
    slots: [
      { kind: 'literal', text: 'otherwise' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'literal', text: 'take' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'accuracy' },
      { kind: 'keyword', capture: 'label', values: ['bonus', 'penalty'] },
      { kind: 'literal', text: 'against' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
    ],
    build: (match) => ({
      kind: 'miss_accuracy_penalty',
      penalty: signedModifier(match, 'sign', 'amount'),
    }),
  },
];

/** Maneuver modifier, reroll, rider, and rank-upgrade pattern definitions. */
export const MANEUVER_MODIFIER_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  {
    id: 'crit_accuracy_bonus',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'gain' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'accuracy' },
      { kind: 'keyword', capture: 'label', values: ['bonus', 'penalty'] },
      { kind: 'literal', text: 'with' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'strike' },
      { kind: 'literal', text: 'for' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'purpose' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'determining' },
      { kind: 'literal', text: 'whether' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'get' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'critical' },
      { kind: 'literal', text: 'hit' },
    ],
    build: (match) => ({
      kind: 'crit_accuracy_bonus',
      bonus: signedModifier(match, 'sign', 'amount'),
    }),
  },
  {
    id: 'cannot_crit',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'cannot' },
      { kind: 'literal', text: 'get' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'critical' },
      { kind: 'literal', text: 'hit' },
      { kind: 'literal', text: 'with' },
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'strike' },
    ],
    build: () => ({ kind: 'cannot_crit' }),
  },
  {
    id: 'cannot_desperate_exertion',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'cannot' },
      { kind: 'literal', text: 'use' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'desperate' },
      { kind: 'literal', text: 'exertion' },
      { kind: 'literal', text: 'ability' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'affect' },
      { kind: 'keyword', capture: 'det', values: ['this', 'these'] },
      { kind: 'keyword', capture: 'noun', values: ['strike', 'strikes'] },
    ],
    build: () => ({ kind: 'cannot_desperate_exertion' }),
  },
  {
    id: 'reroll_lower',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'reroll' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'roll' },
      { kind: 'literal', text: 'once' },
      { kind: 'literal', text: 'and' },
      { kind: 'literal', text: 'keep' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'lower' },
      { kind: 'literal', text: 'result' },
    ],
    build: () => ({ kind: 'reroll_lower' }),
  },
  {
    id: 'reroll_spend_stamina',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'can' },
      { kind: 'literal', text: 'spend' },
      { kind: 'int', capture: 'staminaCost' },
      { kind: 'literal', text: 'stamina' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'reroll' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'roll' },
      { kind: 'literal', text: 'with' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'sign', values: SIGN_WORDS },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'accuracy' },
      { kind: 'keyword', capture: 'label', values: ['bonus', 'penalty'] },
    ],
    build: (match) => ({
      kind: 'reroll_spend_stamina',
      staminaCost: intCapture(match, 'staminaCost'),
      accuracyBonus: signedModifier(match, 'sign', 'amount'),
    }),
  },
  {
    id: 'extra_damage_prone',
    slots: [
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'prone' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'strike' },
      { kind: 'literal', text: 'deals' },
      { kind: 'literal', text: 'extra' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'equal' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'half' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'power' },
    ],
    build: () => ({ kind: 'extra_damage_prone', powerFactor: 0.5 }),
  },
  {
    id: 'extra_damage_sneak',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'strike' },
      { kind: 'literal', text: 'deals' },
      { kind: 'dice', capture: 'dice' },
      { kind: 'literal', text: 'extra' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'unaware' },
      { kind: 'literal', text: 'or' },
      { kind: 'literal', text: 'partially' },
      { kind: 'literal', text: 'unaware' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'or' },
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'they' },
      { kind: 'literal', text: 'are' },
      { kind: 'literal', text: 'adjacent' },
      { kind: 'literal', text: 'to' },
      { kind: 'int', capture: 'allyCount' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'allies' },
    ],
    build: (match) => ({
      kind: 'extra_damage_sneak',
      dice: parseDiceToken(strCapture(match, 'dice')),
    }),
  },
  {
    id: 'extra_damage_double_unaware',
    slots: [
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'extra' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'doubled' },
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'fully' },
      { kind: 'literal', text: 'unaware' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'attack' },
    ],
    build: () => ({ kind: 'extra_damage_double_unaware' }),
  },
  {
    id: 'extra_damage_no_crit_immune',
    slots: [
      { kind: 'literal', text: 'it' },
      { kind: 'literal', text: 'does' },
      { kind: 'literal', text: 'not' },
      { kind: 'literal', text: 'apply' },
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'immune' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'critical' },
      { kind: 'literal', text: 'hits' },
    ],
    build: () => ({ kind: 'extra_damage_no_crit_immune' }),
  },
  {
    id: 'bleed_power_fraction',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'literal', text: 'bleeds' },
      { kind: 'literal', text: 'for' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'equal' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'half' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'power' },
    ],
    build: () => ({ kind: 'bleed_power_fraction', powerFactor: 0.5 }),
  },
  {
    id: 'bleed_strike_damage',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'literal', text: 'bleeds' },
      { kind: 'literal', text: 'for' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'equal' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'dealt' },
      { kind: 'literal', text: 'by' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'strike' },
    ],
    build: () => ({ kind: 'bleed_strike_damage' }),
  },
  {
    id: 'brief_effect_target',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'effect', capture: 'effect', values: ENGINE_EFFECT_IDS },
    ],
    build: (match) => ({ kind: 'brief_effect_target', effect: effectCapture(match, 'effect') }),
  },
  {
    id: 'brief_effect_self',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'are' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'effect', capture: 'effect', values: ENGINE_EFFECT_IDS },
    ],
    build: (match) => ({
      kind: 'brief_effect_self',
      effect: effectCapture(match, 'effect'),
      isThen: false,
    }),
  },
  {
    id: 'then_brief_effect_self',
    slots: [
      { kind: 'literal', text: 'then' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'are' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'effect', capture: 'effect', values: ENGINE_EFFECT_IDS },
    ],
    build: (match) => ({
      kind: 'brief_effect_self',
      effect: effectCapture(match, 'effect'),
      isThen: true,
    }),
  },
  {
    id: 'higher_power_basis',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'use' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'higher' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'magical' },
      { kind: 'literal', text: 'power' },
      { kind: 'literal', text: 'and' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'mundane' },
      { kind: 'literal', text: 'power' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'determine' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'with' },
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'ability' },
    ],
    build: () => ({ kind: 'higher_power_basis' }),
  },
  {
    id: 'self_hp_loss_quarter',
    slots: [
      { kind: 'literal', text: 'whenever' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'use' },
      { kind: 'literal', text: 'or' },
      { kind: 'literal', text: 'sustain' },
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'maneuver' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'may' },
      { kind: 'literal', text: 'choose' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'lose' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'quarter' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'maximum' },
      { kind: 'literal', text: 'hit' },
      { kind: 'literal', text: 'points' },
    ],
    build: () => ({ kind: 'self_hp_loss_quarter' }),
  },
  {
    id: 'then_injured_dual_buff',
    slots: [
      { kind: 'literal', text: 'then' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'are' },
      { kind: 'literal', text: 'injured' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'become' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'effect', capture: 'eff1', values: ENGINE_EFFECT_IDS },
      { kind: 'literal', text: 'and' },
      { kind: 'effect', capture: 'eff2', values: ENGINE_EFFECT_IDS },
    ],
    build: (match) => ({
      kind: 'then_injured_dual_buff',
      effects: [effectCapture(match, 'eff1'), effectCapture(match, 'eff2')],
    }),
  },
  {
    id: 'rank_double_weapon_damage',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'strike' },
      { kind: 'literal', text: 'deals' },
      { kind: 'literal', text: 'double' },
      { kind: 'literal', text: 'weapon' },
      { kind: 'literal', text: 'damage' },
    ],
    build: () => ({ kind: 'rank_double_weapon_damage' }),
  },
  {
    id: 'rank_extra_damage_half_power',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'strike' },
      { kind: 'literal', text: 'deals' },
      { kind: 'literal', text: 'extra' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'equal' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'half' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'power' },
    ],
    build: () => ({ kind: 'rank_extra_damage', powerFactor: 0.5 }),
  },
  {
    id: 'rank_extra_damage_increases_half',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'extra' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'increases' },
      { kind: 'literal', text: 'to' },
      { kind: 'dice', capture: 'dice' },
      { kind: 'literal', text: '+' },
      { kind: 'literal', text: 'half' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'power' },
    ],
    build: (match) => ({
      kind: 'rank_extra_damage',
      dice: parseDiceToken(strCapture(match, 'dice')),
      powerFactor: 0.5,
    }),
  },
  {
    id: 'rank_extra_damage_increases_full',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'extra' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'increases' },
      { kind: 'literal', text: 'to' },
      { kind: 'dice', capture: 'dice' },
      { kind: 'literal', text: '+' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'power' },
    ],
    build: (match) => ({
      kind: 'rank_extra_damage',
      dice: parseDiceToken(strCapture(match, 'dice')),
      powerFactor: 1,
    }),
  },
];

/** Spell damage, self-buff, reactive attack, and delayed-detonation pattern definitions. */
export const SPELL_BUFF_PATTERNS: readonly PatternDef<ParsedClauseItem>[] = [
  {
    id: 'damage_dice_plus_power',
    slots: [
      { kind: 'dice', capture: 'dice' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: '+' },
      { kind: 'literal', text: 'power' },
    ],
    build: (match) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(match, 'dice')),
        powerFactor: 1,
      },
    }),
  },
  {
    id: 'damage_dice_plus_per_power',
    slots: [
      { kind: 'dice', capture: 'dice' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'plus' },
      { kind: 'dice', capture: 'perDie' },
      { kind: 'literal', text: 'per' },
      { kind: 'int', capture: 'perPower' },
      { kind: 'literal', text: 'power' },
      {
        kind: 'optional',
        capture: 'doubleExtra',
        slots: [
          { kind: 'literal', text: ',' },
          { kind: 'literal', text: 'and' },
          { kind: 'literal', text: 'any' },
          { kind: 'literal', text: 'extra' },
          { kind: 'literal', text: 'damage' },
          { kind: 'literal', text: 'is' },
          { kind: 'literal', text: 'doubled' },
        ],
      },
    ],
    build: (match) => ({
      kind: 'damage_formula',
      formula: {
        dice: parseDiceToken(strCapture(match, 'dice')),
        powerPerDie: {
          die: parseDiceToken(strCapture(match, 'perDie')),
          powerPer: intCapture(match, 'perPower'),
        },
        ...(match.flags.doubleExtra ? { doubleExtraDamage: true } : {}),
      },
    }),
  },
  {
    id: 'burn_for_damage',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'target' },
      { kind: 'literal', text: 'also' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'literal', text: 'burns' },
      { kind: 'literal', text: 'for' },
      { kind: 'dice', capture: 'dice' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: '+' },
      { kind: 'literal', text: 'power' },
    ],
    build: (match) => ({
      kind: 'burn_for_damage',
      formula: {
        dice: parseDiceToken(strCapture(match, 'dice')),
        powerFactor: 1,
      },
    }),
  },
  {
    id: 'half_damage_miss',
    slots: [
      { kind: 'literal', text: 'half' },
      { kind: 'literal', text: 'damage' },
    ],
    build: () => ({ kind: 'half_damage' }),
  },
  {
    id: 'speed_enhancement_bonus',
    slots: [
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'gain' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: '+' },
      { kind: 'int', capture: 'amount' },
      { kind: 'literal', text: 'foot' },
      { kind: 'literal', text: 'enhancement' },
      { kind: 'literal', text: 'bonus' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'speed' },
    ],
    build: (match) => ({
      kind: 'speed_enhancement_bonus',
      amount: intCapture(match, 'amount'),
    }),
  },
  {
    id: 'sustain_self_buff',
    slots: [
      { kind: 'literal', text: 'whenever' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'cast' },
      { kind: 'literal', text: 'or' },
      { kind: 'literal', text: 'sustain' },
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'spell' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'are' },
      { kind: 'literal', text: 'briefly' },
      { kind: 'effect', capture: 'effect', values: ENGINE_EFFECT_IDS },
    ],
    build: (match) => ({
      kind: 'sustain_self_buff',
      effect: effectCapture(match, 'effect'),
    }),
  },
  {
    id: 'reactive_attack_intro',
    slots: [
      { kind: 'literal', text: 'as' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'brief' },
      { kind: 'literal', text: 'effect' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'whenever' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'creature' },
      { kind: 'literal', text: 'makes' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'melee' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'against' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'make' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'reactive' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'vs' },
      { kind: 'literal', text: '.' },
      { kind: 'defense', capture: 'def1', values: DEFENSE_WORDS },
      {
        kind: 'optional',
        capture: 'hasDef2',
        slots: [
          { kind: 'literal', text: 'and' },
          { kind: 'defense', capture: 'def2', values: DEFENSE_WORDS },
        ],
      },
      { kind: 'literal', text: 'against' },
      { kind: 'literal', text: 'them' },
    ],
    build: (match) => ({
      kind: 'reactive_attack',
      defenses: defenseList(match),
    }),
  },
  {
    id: 'delayed_bead_create',
    slots: [
      { kind: 'literal', text: 'when' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'cast' },
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'spell' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'create' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'beadSize', values: BEAD_SIZE_WORDS },
      { kind: 'literal', text: 'bead' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'fire' },
      { kind: 'literal', text: 'in' },
      { kind: 'literal', text: 'midair' },
      { kind: 'literal', text: 'at' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'location' },
      { kind: 'literal', text: 'in' },
      { kind: 'keyword', capture: 'range', values: RANGE_BAND_WORDS },
      { kind: 'literal', text: 'range' },
    ],
    build: (match) => {
      const sizeWord = strCapture(match, 'beadSize');
      return {
        kind: 'delayed_bead_create',
        beadSize: sizeWord === 'fine' ? 'fine' : toAreaSizeCode(sizeWord),
        range: toRangeBandCode(strCapture(match, 'range')),
      };
    },
  },
  {
    id: 'delayed_bead_light',
    slots: [
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'bead' },
      { kind: 'literal', text: 'sheds' },
      { kind: 'literal', text: 'light' },
      { kind: 'literal', text: 'like' },
      { kind: 'literal', text: 'a' },
      { kind: 'literal', text: 'torch' },
    ],
    build: () => ({ kind: 'delayed_bead_light' }),
  },
  {
    id: 'delayed_bead_cancel',
    slots: [
      { kind: 'literal', text: 'it' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'immune' },
      { kind: 'literal', text: 'to' },
      { kind: 'literal', text: 'most' },
      { kind: 'literal', text: 'forms' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'but' },
      { kind: 'literal', text: 'if' },
      { kind: 'literal', text: 'it' },
      { kind: 'literal', text: 'takes' },
      { kind: 'literal', text: 'damage' },
      { kind: 'literal', text: 'from' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'damageType', values: ELEMENT_WORDS },
      { kind: 'literal', text: 'ability' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'it' },
      { kind: 'literal', text: 'is' },
      { kind: 'literal', text: 'destroyed' },
      { kind: 'literal', text: 'and' },
      { kind: 'literal', text: 'this' },
      { kind: 'literal', text: 'spell' },
      { kind: 'literal', text: 'has' },
      { kind: 'literal', text: 'no' },
      { kind: 'literal', text: 'further' },
      { kind: 'literal', text: 'effect' },
    ],
    build: (match) => ({
      kind: 'delayed_bead_cancel',
      damageType: strCapture(match, 'damageType'),
    }),
  },
  {
    id: 'delayed_bead_explode',
    slots: [
      { kind: 'literal', text: 'at' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'end' },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'your' },
      { kind: 'literal', text: 'next' },
      { kind: 'literal', text: 'turn' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'the' },
      { kind: 'literal', text: 'bead' },
      { kind: 'literal', text: 'explodes' },
      { kind: 'literal', text: ',' },
      { kind: 'literal', text: 'and' },
      { kind: 'literal', text: 'you' },
      { kind: 'literal', text: 'make' },
      { kind: 'literal', text: 'an' },
      { kind: 'literal', text: 'attack' },
      { kind: 'literal', text: 'vs' },
      { kind: 'literal', text: '.' },
      { kind: 'defense', capture: 'def1', values: DEFENSE_WORDS },
      {
        kind: 'optional',
        capture: 'hasDef2',
        slots: [
          { kind: 'literal', text: 'and' },
          { kind: 'defense', capture: 'def2', values: DEFENSE_WORDS },
        ],
      },
      { kind: 'literal', text: 'against' },
      { kind: 'literal', text: 'everything' },
      { kind: 'literal', text: 'in' },
      { kind: 'literal', text: 'a' },
      { kind: 'keyword', capture: 'size', values: AREA_SIZE_WORDS },
      { kind: 'keyword', capture: 'shape', values: AREA_SHAPE_WORDS },
      { kind: 'literal', text: 'of' },
      { kind: 'literal', text: 'it' },
    ],
    build: (match) => ({
      kind: 'delayed_bead_explode',
      defenses: defenseList(match),
      shape: strCapture(match, 'shape') as 'burst' | 'cone' | 'line' | 'radius',
      size: toAreaSizeCode(strCapture(match, 'size')),
    }),
  },
];

/** Validated registry for shared core attack and defense clauses. */
export const coreAttackDefenseRegistry: PatternRegistry<ParsedClauseItem> = createPatternRegistry(
  CORE_ATTACK_DEFENSE_PATTERNS,
);

/** Validated registry for maneuver modifier, reroll, rider, and rank-upgrade clauses. */
export const maneuverModifierRegistry: PatternRegistry<ParsedClauseItem> = createPatternRegistry(
  MANEUVER_MODIFIER_PATTERNS,
);

/** Validated registry for spell damage, buff, reactive, and delayed-detonation clauses. */
export const spellBuffRegistry: PatternRegistry<ParsedClauseItem> =
  createPatternRegistry(SPELL_BUFF_PATTERNS);
