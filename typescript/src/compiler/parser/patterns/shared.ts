/**
 * Shared enum sets, lookup maps, capture helpers, template builder, and clause
 * payload types for active-ability pattern modules (Layer 3, pure).
 */

import type {
  ActionVariantChoiceIR,
  AreaSizeCode,
  ConditionalMultiplierRequirement,
  ExtraDamageRequirement,
  PowerPerDieSpec,
  RangeBandCode,
} from '@src/compiler/ast';
import type { BoilerplateConstantKey } from '@src/compiler/constants_match';
import type {
  ExertionCondition,
  IrSupportTargetScope,
  SpatialControlRider,
} from '@src/compiler/lower/ir';
import { createPatternBuilder, type PatternMatch } from '@src/compiler/pattern_dsl';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { ENGINE_EFFECT_IDS, type EngineEffectId } from '@src/core_mechanics/effect_ids';

export type ExertionConditionKind = ExertionCondition;

/** Optional non-attack domain tag for fail-closed gap routing in `action_lower.ts`. */
export type SpellUnmodeledDomainKind =
  | 'movement_mode'
  | 'natural_weapon_form'
  | 'summon_companion'
  | 'illusion_or_social'
  | 'dispel_suppress'
  | 'damage_reduction'
  | 'resource_economy'
  | 'delayed_damage'
  | 'zone_barrier'
  | 'retaliation'
  | 'modifier_rule'
  | 'non_combat_utility';

export const MULTIPLIER_WORDS = ['double', 'triple', 'quadruple'] as const;

export const DEFENSE_WORDS = ['armor', 'brawn', 'fortitude', 'reflex', 'mental'] as const;
export const AREA_SIZE_WORDS = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'] as const;
export const AREA_SHAPE_WORDS = ['burst', 'cone', 'line', 'radius'] as const;
export const RANGE_BAND_WORDS = [
  'adjacent',
  'short',
  'medium',
  'long',
  'distant',
  'extreme',
] as const;
export const BEAD_SIZE_WORDS = ['fine', ...AREA_SIZE_WORDS] as const;
export const ELEMENT_WORDS = [
  'acid',
  'air',
  'cold',
  'earth',
  'electricity',
  'fire',
  'poison',
] as const;
export const SIGN_WORDS = ['+', '-'] as const;

export const CLAUSE_ENUM_SETS = {
  defense: DEFENSE_WORDS,
  effect: ENGINE_EFFECT_IDS,
  areaSize: AREA_SIZE_WORDS,
  areaShape: AREA_SHAPE_WORDS,
  rangeBand: RANGE_BAND_WORDS,
  beadSize: BEAD_SIZE_WORDS,
  element: ELEMENT_WORDS,
  sign: SIGN_WORDS,
  multWord: MULTIPLIER_WORDS,
} as const;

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

/** Reads a required string capture from a `PatternMatch`. */
export function strCapture(match: PatternMatch, key: string): string {
  const value = match.captures[key];
  if (typeof value !== 'string') {
    throw new Error(`Pattern "${match.patternId}": expected string capture "${key}".`);
  }
  return value;
}

/** Reads an optional string capture from a `PatternMatch`. */
export function optStrCapture(match: PatternMatch, key: string): string | undefined {
  const value = match.captures[key];
  return typeof value === 'string' ? value : undefined;
}

/** Reads a required base-10 integer capture from a `PatternMatch`. */
export function intCapture(match: PatternMatch, key: string): number {
  return Number.parseInt(strCapture(match, key), 10);
}

/** Reads a signed integer modifier from adjacent sign (`+`/`-`) and magnitude captures. */
export function signedModifier(match: PatternMatch, signKey: string, amountKey: string): number {
  const sign = strCapture(match, signKey);
  const amount = intCapture(match, amountKey);
  return sign === '-' ? -amount : amount;
}

/** Reads an optional signed accuracy modifier guarded by `flagKey` (`hasAcc` by default). */
export function optionalAccMod(
  match: PatternMatch,
  flagKey = 'hasAcc',
  signKey = 'accSign',
  amountKey = 'accAmount',
): number | undefined {
  if (!match.flags[flagKey]) {
    return undefined;
  }
  return signedModifier(match, signKey, amountKey);
}

/** Reads a validated `EngineEffectId` capture from a `PatternMatch`. */
export function effectCapture(match: PatternMatch, key: string): EngineEffectId {
  return strCapture(match, key) as EngineEffectId;
}

/** Reads one or two defense captures (`def1`, optional `def2`). */
export function defenseList(match: PatternMatch): readonly RiseDefense[] {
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
  readonly extraDice?: DicePool;
  readonly powerFactor?: 0.5 | 1;
  readonly powerPerDie?: { readonly die: DicePool; readonly powerPer: number };
  readonly doubleExtraDamage?: boolean;
}

/** Parsed area metadata shared across `strike`, `attack_area`, and `strike_target_area`. */
export interface ParsedClauseArea {
  readonly shape: 'burst' | 'cone' | 'line' | 'radius';
  readonly size?: AreaSizeCode;
  readonly range?: RangeBandCode;
  readonly lengthFt?: number;
  readonly widthFt?: number;
  readonly maxTargets?: number;
  readonly selector: 'everything' | 'enemies' | 'supported_by_surface' | 'creature_or_object';
  readonly from?: 'you' | 'target_corner';
  readonly adjacentDuringMovement?: boolean;
  readonly groundedSameSurface?: boolean;
}

/** Parsed clause outcome emitted by the combined active-ability pattern registry. */
export type ParsedClauseItem =
  | {
      readonly kind: 'strike';
      readonly isMelee: boolean;
      readonly isRanged?: boolean;
      readonly isDualStrike: boolean;
      readonly strikeCount: number;
      readonly accuracyModifier?: number;
      readonly weaponMultiplier?: number;
      readonly globalMultiplier?: number;
      readonly targetRange?: RangeBandCode;
      readonly weaponRequirement?:
        | 'natural_punch_kick'
        | 'heavy'
        | 'shield'
        | 'projectile'
        | 'thrown'
        | 'two_weapons'
        | 'grappling_creature';
      readonly isAdditional?: boolean;
      readonly extraDamageDice?: DicePool;
      readonly extraDamagePowerFactor?: 0.5 | 1;
      readonly extraDamagePowerPerDie?: PowerPerDieSpec;
      readonly area?: ParsedClauseArea;
      readonly targetStableSurface?: boolean;
      readonly surfaceExclusive?: boolean;
    }
  | {
      readonly kind: 'strike_multiplier';
      readonly weaponMultiplier?: number;
      readonly globalMultiplier?: number;
    }
  | {
      readonly kind: 'strike_target_area';
      readonly area: ParsedClauseArea;
      readonly globalMultiplier?: number;
    }
  | { readonly kind: 'on_miss_half_damage' }
  | {
      readonly kind: 'attack_single';
      readonly defenses: readonly RiseDefense[];
      readonly range: RangeBandCode;
      readonly accuracyModifier?: number;
    }
  | {
      readonly kind: 'attack_area';
      readonly defenses: readonly RiseDefense[];
      readonly shape: 'burst' | 'cone' | 'line' | 'radius';
      readonly size: AreaSizeCode;
      readonly range?: RangeBandCode;
      readonly widthFt?: number;
      readonly selector?: 'everything' | 'enemies';
      readonly from?: 'you' | 'target_corner';
      readonly groundedSameSurface?: boolean;
    }
  | {
      readonly kind: 'line_direction_constraint';
      readonly directlyAway: boolean;
      readonly maxAdjacentSpaces?: number;
    }
  | {
      readonly kind: 'range_penalty';
      readonly mode: 'weapon_max_and_longshot' | 'adjacent_projectile_penalty' | 'reduce_longshot';
      readonly amount?: number;
    }
  | {
      readonly kind: 'exertion';
      readonly condition: ExertionConditionKind;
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
      readonly extraDamagePowerFactor?: 0.5 | 1;
      readonly extraDamagePowerPerDie?: PowerPerDieSpec;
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
  | {
      readonly kind: 'extra_damage_conditional';
      readonly requires: ExtraDamageRequirement;
      readonly dice?: DicePool;
      readonly powerFactor?: 0.5 | 1;
      readonly powerPerDie?: PowerPerDieSpec;
    }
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
  | { readonly kind: 'cannot_explode' }
  | {
      readonly kind: 'variant_tag_choice';
      readonly choices: readonly ActionVariantChoiceIR[];
      readonly append?: boolean;
    }
  | {
      readonly kind: 'variant_tag_note';
      readonly note: 'melee_spatial_exclusion' | 'chosen_tag_benefit';
    }
  | {
      readonly kind: 'conditional_multiplier';
      readonly requires: ConditionalMultiplierRequirement;
      readonly multiplier: 2 | 3;
    }
  | { readonly kind: 'brief_condition_immunity_self' }
  | { readonly kind: 'brief_half_hp_loss_below_injury_point' }
  | { readonly kind: 'goaded_upgrade_short_rest' }
  | { readonly kind: 'hybrid_power_strength'; readonly factor: 0.5 | 1 }
  | { readonly kind: 'rank_hybrid_power_strength'; readonly factor: 0.5 | 1 }
  | { readonly kind: 'alignment_self_damage_note' }
  | { readonly kind: 'rank_weapon_multiplier'; readonly multiplier: 2 | 3 | 4 | 5 | 6 | 8 }
  | { readonly kind: 'rank_global_multiplier'; readonly multiplier: 2 | 3 }
  | {
      readonly kind: 'rank_accuracy_bonus';
      readonly value: number;
      readonly replace?: boolean;
    }
  | {
      readonly kind: 'rank_extra_damage_power_per_die';
      readonly dieSize: number;
      readonly powerDivisor: number;
    }
  | { readonly kind: 'rank_conditional_multiplier_upgrade'; readonly multiplier: 2 | 3 }
  | { readonly kind: 'variant_versatile_choice' }
  | { readonly kind: 'versatile_precision_bonus'; readonly accuracyBonus: number }
  | { readonly kind: 'versatile_power_extra_damage'; readonly powerFactor: 0.5 | 1 }
  | {
      readonly kind: 'rank_versatile_blow_upgrade';
      readonly accuracyBonus: number;
      readonly extraDamageDice: DicePool;
      readonly extraDamagePowerFactor?: 0.5 | 1;
      readonly extraDamagePowerPerDie?: PowerPerDieSpec;
    }
  | { readonly kind: 'rank_heal_dice'; readonly dice: DicePool }
  | { readonly kind: 'heal_double_if_vital_wound' }
  | { readonly kind: 'heal_defer_excess_to_end_of_next_turn' }
  | { readonly kind: 'heal_excess_lost_note' }
  | { readonly kind: 'heal_medicine_poison_rider_note' }
  | { readonly kind: 'damage_formula'; readonly formula: ParsedDamageFormula }
  | { readonly kind: 'burn_for_damage'; readonly formula: ParsedDamageFormula }
  | { readonly kind: 'half_damage' }
  | { readonly kind: 'speed_enhancement_bonus'; readonly amount: number }
  | { readonly kind: 'sustain_self_buff'; readonly effect: EngineEffectId }
  | {
      readonly kind: 'reactive_attack';
      readonly defenses: readonly RiseDefense[];
      readonly isEmanationAura?: boolean;
    }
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
    }
  | {
      readonly kind: 'brawling_attack';
      readonly defenses: readonly RiseDefense[];
      readonly requiresFreeHand?: boolean;
      readonly targetMode: 'touch' | 'grappling' | 'grappling_medium_or_larger';
    }
  | {
      readonly kind: 'spatial_rider';
      readonly rider: SpatialControlRider;
      readonly defense?: RiseDefense;
    }
  | {
      readonly kind: 'target_effect';
      readonly effect: EngineEffectId;
      readonly duration: 'brief' | 'condition';
      readonly requiresCrit?: boolean;
      readonly defense?: RiseDefense;
    }
  | {
      readonly kind: 'self_effect';
      readonly effect: EngineEffectId;
      readonly duration: 'brief' | 'condition';
      readonly isThen?: boolean;
    }
  | {
      readonly kind: 'target_damage_clause';
      readonly formula: ParsedDamageFormula;
      readonly alsoProne?: boolean;
    }
  | { readonly kind: 'target_unable_to_stand'; readonly isBrief: boolean }
  | { readonly kind: 'grapple_control_on_crit' }
  | { readonly kind: 'grapple_muzzle'; readonly failurePercent: number }
  | {
      readonly kind: 'grapple_pin_penalty';
      readonly doublesDefensePenalties?: boolean;
      readonly escapePenalty?: number;
      readonly isCritUpgrade?: boolean;
    }
  | {
      readonly kind: 'called_shot_setup';
      readonly low: number;
      readonly high: number;
      readonly globalMultiplier?: number;
    }
  | { readonly kind: 'reactive_strike_ready'; readonly isMelee: boolean }
  | { readonly kind: 'boilerplate_constant'; readonly key: BoilerplateConstantKey }
  | {
      readonly kind: 'retaliate_clause';
      readonly trigger: 'onAttacked' | 'onBeingHit' | 'onMissAgainstSelf';
      readonly defenses?: readonly RiseDefense[];
      readonly damageFormula?: ParsedDamageFormula;
      readonly flat?: number;
      readonly isMagical: boolean;
      readonly redirectScope?: 'melee_strike' | 'targeted_attack';
    }
  | { readonly kind: 'parry_sustain_buff'; readonly effects: readonly EngineEffectId[] }
  | {
      readonly kind: 'target_effect_pair';
      readonly effects: readonly [EngineEffectId, EngineEffectId];
      readonly duration: 'brief' | 'condition';
      readonly defense?: RiseDefense;
    }
  | {
      readonly kind: 'self_effect_pair';
      readonly effects: readonly [EngineEffectId, EngineEffectId];
      readonly duration: 'brief' | 'condition';
      readonly isChoice?: boolean;
      readonly isThen?: boolean;
    }
  | {
      readonly kind: 'secondary_hit_effect_multi';
      readonly defenses: readonly RiseDefense[];
      readonly effect: EngineEffectId;
      readonly duration: 'brief' | 'condition';
    }
  | {
      readonly kind: 'damage_and_effect';
      readonly formula?: ParsedDamageFormula;
      readonly globalMultiplier?: number;
      readonly effect?: EngineEffectId;
      readonly duration?: 'brief' | 'condition';
      readonly becomesCondition?: boolean;
    }
  | {
      readonly kind: 'clause_annotation';
      readonly tag:
        | 'ignore_adjacent_projectile_penalty'
        | 'treat_as_injured_on_crit'
        | 'weight_limit_check'
        | 'grapple_details_ref'
        | 'non_stacking_note'
        | 'body_bludgeon_rule'
        | 'called_shot_rule'
        | 'sweeping_bonus'
        | 'ricochet_rule'
        | 'barrage_penalty'
        | 'chargebreaker_rule'
        | 'pressure_point_rule'
        | 'quickdraw_sheathe'
        | 'steal_weapon_strike'
        | 'deathseeking_target'
        | 'rebounding_target'
        | 'arrowguide_bonus'
        | 'fragmentary_penalty'
        | 'focusing_lunge_bonus'
        | 'defense_penalty_hit'
        | 'choose_target_note'
        | 'retaliate_timing_note'
        | 'retaliate_limit_note'
        | 'redirect_no_reduce_note'
        | 'secondary_target_compare'
        | 'secondary_target_effect'
        | 'secondary_target_damage'
        | 'target_defense_penalty'
        | 'target_accuracy_penalty'
        | 'self_defense_penalty'
        | 'alchemical_throw_note'
        | 'free_hand_note'
        | 'poison_accuracy_bonus'
        | 'followup_accuracy_bonus'
        | 'followup_extra_damage'
        | 'hunt_bonus_note'
        | 'guardbreaker_note'
        | 'rumble_delayed_note'
        | 'not_doubled_note'
        | 'no_heavy_weapon_note'
        | 'auditory_effect_note'
        | 'split_strike_accuracy'
        | 'conditional_multiplier'
        | 'miss_target_acc_penalty'
        | 'random_target_note'
        | 'repeat_strike_damage'
        | 'charge_condition_bonus'
        | 'midair_accuracy_bonus'
        | 'move_through_space_note'
        | 'flash_reveal_note'
        | 'rain_of_arrows_note'
        | 'sustain_followup_note'
        | 'elite_cleanse_roll'
        | 'once_per_turn_per_target'
        | 'defense_penalty_vs_tag'
        | 'conditional_accuracy_bonus';
      readonly value?: number;
      readonly accuracyModifier?: number;
      readonly globalMultiplier?: number;
      readonly defense?: RiseDefense;
    }
  | {
      readonly kind: 'dot_clause';
      readonly effect: 'bleed' | 'burn' | 'corrode';
      readonly duration: 'brief' | 'condition';
      readonly formula:
        | { readonly kind: 'power_fraction'; readonly powerFactor: 0.5 | 1 }
        | { readonly kind: 'dice_plus_power'; readonly damage: ParsedDamageFormula }
        | { readonly kind: 'strike_damage' };
      readonly trigger?: 'hit' | 'injury';
    }
  | {
      readonly kind: 'sustain_self_effect';
      readonly effects: readonly EngineEffectId[];
      readonly speedBonus?: number;
      readonly extraStrikeDice?: DicePool;
      readonly halfDamageAllSources?: boolean;
    }
  | {
      readonly kind: 'heal_clause';
      readonly targetScope?: IrSupportTargetScope;
      readonly dice?: DicePool;
      readonly flat?: number;
      readonly powerMultiplier?: 0 | 0.5 | 1;
      readonly self?: boolean;
      readonly trigger?: 'onHit' | 'onInjury' | 'onCrit';
    }
  | {
      readonly kind: 'cleanse_clause';
      readonly count: number;
      readonly targetScope?: IrSupportTargetScope;
      readonly isConditional?: boolean;
      readonly cleanseMode?: 'roll_d10' | 'auto_by_tag' | 'prevent_next_condition';
      readonly tags?: readonly string[];
    }
  | {
      readonly kind: 'ally_boon_target';
      readonly targetScope: IrSupportTargetScope;
      readonly effects?: readonly EngineEffectId[];
      readonly duration?: 'brief' | 'condition';
      readonly accuracyBonus?: number;
    }
  | {
      readonly kind: 'casting_meta';
      readonly noSomatic?: boolean;
      readonly freeHandRequired?: boolean;
      readonly shadowedRequired?: boolean;
      readonly environmentalPrereq?: string;
    }
  | {
      readonly kind: 'zone_barrier_spec';
      readonly barrierKind: 'wall' | 'barrier' | 'zone' | 'undergrowth';
      readonly blocksPassage?: boolean;
      readonly obstructsSight?: boolean;
      readonly hpFormula?: 'twice_power' | 'power' | 'fixed';
      readonly rangedPenaltyThrough?: number;
      readonly growsOverTime?: boolean;
    }
  | {
      readonly kind: 'hazard_repeat_spec';
      readonly mode:
        | 'cast_and_subsequent_actions'
        | 'next_turn_repeat'
        | 'each_escalation'
        | 'delayed_form';
      readonly openSpaceRequiredFt?: number;
      readonly awarenessDv?: number;
      readonly repeatFormula?: ParsedDamageFormula;
    }
  | {
      readonly kind: 'poison_spec';
      readonly accuracyFromSpell?: boolean;
      readonly progressStages?: number;
      readonly removeSuccesses?: number;
      readonly requiresAlreadyPoisoned?: boolean;
    }
  | {
      readonly kind: 'sustain_trigger_spec';
      readonly phase:
        | 'on_cast_or_sustain'
        | 'on_sustain'
        | 'start_of_turn'
        | 'end_of_turn'
        | 'on_attack_roll';
      readonly dismissOnUse?: boolean;
      readonly dismissOutOfRange?: boolean;
      readonly iceCrystalDelta?: -1 | 0 | 1;
    }
  | { readonly kind: 'generic_sphere_choice' }
  | {
      readonly kind: 'dispel_spec';
      readonly dispelMode: 'suppress' | 'end';
      readonly affectsCurses?: boolean;
      readonly affectsTargetScope?: 'random_active_magic' | 'all_sustained';
    }
  | {
      readonly kind: 'damage_reduction_spec';
      readonly damageMultiplierTaken?: 0.5;
      readonly missChanceValue?: 0.2 | 0.5;
      readonly missChanceScope?: 'all_attacks' | 'targeted_attacks';
      readonly missChanceRequiresShadowed?: boolean;
      readonly missChanceBypassedByVisualImmunity?: boolean;
      readonly evasionNoMissDamage?: 'armor_or_reflex' | 'any_defense';
      readonly grantCover?: true;
      readonly defenseModifiers?: readonly {
        readonly defense: RiseDefense;
        readonly value: number;
        readonly sourceKind: 'enhancement' | 'condition' | 'misc';
      }[];
      readonly taggedEffects?: readonly {
        readonly effectId: 'resistant' | 'vulnerable';
        readonly targetTag: string;
      }[];
      readonly targetScope?: IrSupportTargetScope;
      readonly preEffects?: readonly EngineEffectId[];
      readonly reactiveAttack?: {
        readonly defenses: readonly RiseDefense[];
      };
    }
  | { readonly kind: 'weapon_tag_grant'; readonly tags: readonly string[] }
  | { readonly kind: 'unmodeled_domain'; readonly domain: SpellUnmodeledDomainKind };

/** Builds a normalized `strike` clause outcome from common strike template flags. */
export function buildStrike(match: PatternMatch, strikeCount: number): ParsedClauseItem {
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

/** Terse template builder bound to active-ability enum sets. */
export const pat = createPatternBuilder<ParsedClauseItem>(CLAUSE_ENUM_SETS);
