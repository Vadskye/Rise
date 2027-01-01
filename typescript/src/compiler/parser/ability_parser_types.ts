/**
 * Pure type contracts and mutable fold accumulator for `ability_parser.ts` (Layer 3, pure).
 */

import type {
  AreaShape,
  AreaSizeCode,
  AttackClauseOptions,
  ClauseAst,
  PowerPerDieSpec,
  RangeBandCode,
} from '@src/compiler/ast';
import type { BoilerplateConstantKey } from '@src/compiler/constants_match';
import type { IrSupportTargetScope, SpatialControlRider } from '@src/compiler/lower/ir';
import type {
  ExertionConditionKind,
  ParsedDamageFormula,
  SpellUnmodeledDomainKind,
} from '@src/compiler/parser/clause_patterns';
export type { SpellUnmodeledDomainKind };
import type { AbilityCostSpec, AbilityTypeSpec } from '@src/compiler/parser/sentence_segmenter';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Structured damage-over-time specification extracted from a hit/injury clause. */
export interface ParsedDotSpec {
  readonly trigger: 'hit' | 'injury';
  readonly effect: EngineEffectId;
  readonly duration: 'brief' | 'condition';
  readonly formula:
    | { readonly kind: 'power_fraction'; readonly powerFactor: 0.5 | 1 }
    | { readonly kind: 'strike_damage' }
    | { readonly kind: 'dice_plus_power'; readonly damage: ParsedDamageFormula };
  readonly noDotOnMiss?: boolean;
}

/** Structured self or target effect specification paired with a timing phase. */
export interface ParsedEffectSpec {
  readonly effect: EngineEffectId;
  readonly duration: 'brief' | 'condition';
}

/** Structured area targeting metadata preserving Rise size/range codes. */
export interface ParsedAreaSpec {
  readonly shape: AreaShape;
  readonly size: AreaSizeCode;
  readonly range?: RangeBandCode;
  readonly selector:
    | 'everything'
    | 'creature'
    | 'enemies'
    | 'supported_by_surface'
    | 'creature_or_object';
  readonly widthFt?: number;
  readonly lengthFt?: number;
  readonly maxTargets?: number;
  readonly from?: 'you' | 'target_corner';
  readonly adjacentDuringMovement?: boolean;
  readonly groundedSameSurface?: boolean;
}

/** Structured range penalty metadata extracted from ranged strike clauses. */
export interface ParsedRangePenalty {
  readonly mode: 'weapon_max_and_longshot' | 'adjacent_projectile_penalty' | 'reduce_longshot';
  readonly amount?: number;
}

/** Structured direction/adjacency constraint for line attacks (e.g. Lunge). */
export interface ParsedLineConstraint {
  readonly directlyAway: boolean;
  readonly maxAdjacentSpaces?: number;
}

/** Structured reactive attack payload for counter-attack buffs such as Fire Shield. */
export interface ParsedReactiveAttack {
  readonly trigger: 'on_melee_attack_against_self';
  readonly duration: 'brief';
  readonly defenses: readonly RiseDefense[];
  readonly damageFormula: ParsedDamageFormula;
}

/** Structured retaliate hook specification for parry/counter maneuvers and reactive strikes. */
export interface ParsedRetaliateSpec {
  readonly trigger:
    | 'onAttacked'
    | 'onBeingHit'
    | 'onMissAgainstSelf'
    | 'onDamageTaken'
    | 'onInjury';
  readonly defenses?: readonly RiseDefense[];
  readonly damageFormula?: ParsedDamageFormula;
  readonly flat?: number;
  readonly isMagical: boolean;
  readonly halfOnMiss?: boolean;
  readonly oncePerTurn?: boolean;
  readonly sourceKey?: string;
}

/** Structured Part 2 arm-hook specifications carried on `ParsedAbility` for self-buffs. */
export type ParsedPart2HookSpec =
  | {
      readonly kind: 'arm_negate_magic_attacks';
      readonly charges: number;
      readonly sourceKey: string;
      readonly onHitOnly?: boolean;
    }
  | {
      readonly kind: 'arm_auto_protect_unaware';
      readonly sourceKey: string;
      readonly grantBraced?: boolean;
    }
  | {
      readonly kind: 'arm_negate_next_vital_wound';
      readonly sourceKey: string;
    }
  | {
      readonly kind: 'arm_reroll_on_miss';
      readonly sourceKey: string;
      readonly dismissOnHit: boolean;
    }
  | {
      readonly kind: 'arm_rewind_action_on_miss';
      readonly sourceKey: string;
    }
  | {
      readonly kind: 'arm_phoenix_resurrect';
      readonly sourceKey: string;
      readonly staminaCost: number;
    }
  | {
      readonly kind: 'arm_one_shot_enhancement';
      readonly sourceKey: string;
      readonly appliesTo:
        | 'strike'
        | 'non_attunable_spell'
        | 'fire_ability'
        | 'magical_ability'
        | 'any_attack';
      readonly accuracyBonus?: number;
      readonly extraDamageDice?: DicePool;
      readonly addTag?: string;
      readonly stripTag?: string;
      readonly selfHpLoss?: number;
      readonly selfHpLossHalfMax?: boolean;
      readonly repeatNextTurn?: boolean;
      readonly expiresEndOfTurn?: boolean;
      readonly dismissOnUse: boolean;
    }
  | {
      readonly kind: 'arm_illusory_twin';
      readonly sourceKey: string;
    }
  | {
      readonly kind: 'arm_free_sprint';
      readonly sourceKey: string;
    }
  | {
      readonly kind: 'arm_auto_sustain';
      readonly sourceKey: string;
    }
  | {
      readonly kind: 'arm_time_lock';
      readonly timeLockMode: 'health' | 'mind';
      readonly staminaCost: number;
      readonly sourceKey: string;
    }
  | {
      readonly kind: 'arm_vital_regen';
      readonly staminaCost: number;
      readonly sourceKey: string;
    };

/** Structured healing specification for standalone heal actions or attack-attached heal hooks. */
export interface ParsedHealSpec {
  readonly trigger?: 'onHit' | 'onInjury' | 'onCrit';
  readonly dice?: DicePool;
  readonly flat?: number;
  readonly powerMultiplier?: 0 | 0.5 | 1;
  readonly self?: boolean;
}

/** Structured delayed-detonation hook marker (e.g. `spell:delayed fireball`). */
export interface DelayedHookSpec {
  readonly kind: 'delayed_detonation';
  readonly delayTurns: 1;
  readonly timing: 'end_of_next_turn';
  readonly beadSize: 'fine' | AreaSizeCode;
  readonly range: RangeBandCode;
  readonly cancelDamageType?: string;
}

/** Structured delayed reactive attack spec for Part 2 delayed spells. */
export interface ParsedDelayedReactiveSpec {
  readonly delayTurns: number;
  readonly tickOn: 'source_turn_start' | 'source_turn_end' | 'target_turn_end';
  readonly defenses: readonly RiseDefense[];
  readonly accuracyModifier?: number;
  readonly isArea?: boolean;
  readonly targetLimit?: number;
  readonly fullHpAccuracyBonus?: number;
  readonly doubleExtraDamage?: boolean;
  readonly isMagical?: boolean;
  readonly injuryEffectId?: EngineEffectId;
  readonly halfOnMiss?: boolean;
  readonly enemiesOnly?: boolean;
}

/** Structured bespoke rider marker (e.g. `maneuver:two-weapon rend`). */
export interface BespokeRiderSpec {
  readonly kind: 'bleed_equal_to_strike_damage';
  readonly trigger: 'hit';
}

/** Structured feat-level rank upgrade attached to embedded active abilities (e.g. Spectral Slice). */
export interface ParsedRankUpgrade {
  readonly level: number;
  readonly kind:
    | 'double_weapon_damage'
    | 'extra_damage'
    | 'weapon_multiplier'
    | 'global_multiplier'
    | 'accuracy_bonus'
    | 'extra_damage_dice'
    | 'extra_damage_power_factor'
    | 'extra_damage_power_per_die'
    | 'conditional_multiplier_upgrade'
    | 'versatile_blow_upgrade'
    | 'heal_dice'
    | 'hybrid_power_strength';
  readonly value?: number;
  readonly replace?: boolean;
  readonly dice?: DicePool;
  readonly powerFactor?: 0.5 | 1;
  readonly powerPerDie?: PowerPerDieSpec;
  readonly multiplier?: 2 | 3 | 4 | 5 | 6 | 8;
  readonly accuracyBonus?: number;
}

/** Structured casting metadata/prerequisite flags extracted from spell rules text. */
export interface ParsedCastingMeta {
  readonly noSomatic?: boolean;
  readonly freeHandRequired?: boolean;
  readonly shadowedRequired?: boolean;
  readonly environmentalPrereqs?: readonly string[];
}

/** Structured zone/barrier/aura action specification for Part 3 compiled zone spells. */
export interface ParsedZoneActionSpec {
  readonly name: string;
  readonly kind: 'hazard' | 'barrier' | 'aura';
  readonly targetScope: 'engaged_enemies' | 'all_enemies' | 'all_allies' | 'range_band';
  readonly sustainedOrAttuned: boolean;
  readonly fixedHp?: number;
  readonly hpPowerMultiplier?: number;
  readonly durationRemaining?: number;
  readonly dotDice?: DicePool;
  readonly dotPowerMultiplier?: 0 | 0.5 | 1;
  readonly effectsToApply?: readonly {
    readonly effectId: EngineEffectId;
    readonly duration: 'fixed' | 'attuned' | 'sustained';
    readonly magnitude?: number;
  }[];
  readonly grantCoverToTeam?: boolean;
  readonly grantConcealmentToTeam?: boolean;
  readonly rangedStrikePenalty?: number;
  readonly fireDestroys?: boolean;
  readonly growsOverTime?: boolean;
  readonly blocksMagicAbilities?: boolean;
  readonly selfDamagePerTurn?: number;
  readonly detonationAttack?: {
    readonly defenses: readonly RiseDefense[];
    readonly accuracyModifier?: number;
    readonly isArea?: boolean;
    readonly targetLimit?: number;
    readonly fullHpAccuracyBonus?: number;
    readonly doubleExtraDamage?: boolean;
    readonly isMagical?: boolean;
    readonly injuryEffectId?: EngineEffectId;
    readonly halfOnMiss?: boolean;
    readonly enemiesOnly?: boolean;
  };
  readonly requiresShadowed?: boolean;
  readonly injuredOnly?: boolean;
  readonly oncePerTurnPerTarget?: boolean;
  readonly defenses?: readonly RiseDefense[];
  readonly halfOnMiss?: boolean;
  readonly isMagical?: boolean;
  readonly accuracyBonus?: number;
}

/** Structured wall, barrier, zone, or undergrowth specification extracted from spell rules text. */
export interface ParsedZoneBarrierSpec {
  readonly kind: 'wall' | 'barrier' | 'zone' | 'undergrowth';
  readonly blocksPassage?: boolean;
  readonly obstructsSight?: boolean;
  readonly hpFormula?: 'twice_power' | 'power' | 'fixed';
  readonly rangedPenaltyThrough?: number;
  readonly growsOverTime?: boolean;
}

/** Structured repeating or delayed hazard specification extracted from spell rules text. */
export interface ParsedHazardRepeatSpec {
  readonly mode:
    | 'cast_and_subsequent_actions'
    | 'next_turn_repeat'
    | 'each_escalation'
    | 'delayed_form';
  readonly openSpaceRequiredFt?: number;
  readonly awarenessDv?: number;
  readonly repeatFormula?: ParsedDamageFormula;
}

/** Structured poison-stage progression specification extracted from spell rules text. */
export interface ParsedPoisonSpec {
  readonly accuracyFromSpell?: boolean;
  readonly progressStages?: number;
  readonly removeSuccesses?: number;
  readonly requiresAlreadyPoisoned?: boolean;
}

/** Structured sustain/trigger lifecycle specification extracted from spell rules text. */
export interface ParsedSustainTriggerSpec {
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

/** Lossless parsed active ability ready for lowering without re-parsing raw prose. */
/** Declarative movement, phasing, flicker, and teleport-control spec (Part 3 §2.2). */
export interface ParsedMovementSpec {
  readonly movementModes?: readonly (
    | 'fly'
    | 'hover'
    | 'swim'
    | 'climb'
    | 'burrow'
    | 'burrow_stone'
    | 'glide'
  )[];
  readonly flightUnsteady?: boolean;
  readonly ignoresDifficultTerrain?: boolean;
  readonly phasing?: 'creatures' | 'creatures_and_thin_objects';
  readonly flickerActive?: boolean;
  readonly teleportDelayAura?: boolean;
  readonly pushDistanceBonusFt?: number;
  readonly gravityAnchorActive?: boolean;
  readonly swimDefenseBonus?: number;
  readonly grappleEscapeFree?: boolean;
}

/** Declarative polymorph, size-delta, and natural-weapon overlay spec (Part 3 §2.3). */
export interface ParsedPolymorphSpec {
  readonly sizeDelta?: -2 | -1 | 1 | 2;
  readonly naturalWeaponOverlay?: {
    readonly name: string;
    readonly damageDice: DicePool;
    readonly powerMultiplier: 0.5 | 1;
    readonly tags: readonly string[];
    readonly sweepingCount?: number;
    readonly isImpact?: boolean;
    readonly isLight?: boolean;
    readonly defenseOverride?: RiseDefense;
    readonly replacesFreeHand?: boolean;
  };
}

export interface ParsedAbility {
  readonly sourceKey: string;
  readonly clause: ClauseAst;
  readonly cost?: AbilityCostSpec;
  readonly abilityType?: AbilityTypeSpec;
  readonly boilerplateConstants: readonly BoilerplateConstantKey[];
  readonly castingMeta?: ParsedCastingMeta;
  readonly genericSphereChoice?: boolean;
  readonly powerBasis?: 'higher_of_mundane_or_magical';
  readonly hybridPowerStrengthFactor?: 0.5 | 1;
  readonly defenses?: readonly RiseDefense[];
  readonly defenseOverride?: { readonly defense: RiseDefense; readonly replaces: RiseDefense };
  readonly targetRange?: RangeBandCode;
  readonly areaSpec?: ParsedAreaSpec;
  readonly damageFormula?: ParsedDamageFormula;
  readonly dotSpecs: readonly ParsedDotSpec[];
  readonly preEffects: readonly ParsedEffectSpec[];
  readonly postEffects: readonly ParsedEffectSpec[];
  readonly hitEffects: readonly ParsedEffectSpec[];
  readonly injuryEffects: readonly ParsedEffectSpec[];
  readonly selfHpLossFraction?: number;
  readonly requireInjured?: boolean;
  readonly speedBonus?: { readonly amount: number; readonly bonusType: 'enhancement' };
  readonly accuracyBonus?: number;
  readonly doubleIfGainedVitalWoundSinceLastTurn?: boolean;
  readonly deferExcessHealingToEndOfNextTurn?: boolean;
  readonly reactiveAttack?: ParsedReactiveAttack;
  readonly retaliateSpecs?: readonly ParsedRetaliateSpec[];
  readonly part2Hooks?: readonly ParsedPart2HookSpec[];
  readonly delayedHook?: DelayedHookSpec;
  readonly delayedReactiveSpec?: ParsedDelayedReactiveSpec;
  readonly delayedActionBuff?: {
    readonly triggerOn: 'after_stasis' | 'source_turn_start';
    readonly extraMinor?: number;
    readonly extraStandard?: number;
    readonly addSpeedToMovement?: boolean;
    readonly disableMoveActions?: boolean;
    readonly zeroMovement?: boolean;
  };
  readonly bespokeRider?: BespokeRiderSpec;
  readonly rankUpgrades: readonly ParsedRankUpgrade[];
  readonly exertionConditions?: readonly ExertionConditionKind[];
  readonly spatialRiders?: readonly SpatialControlRider[];
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly weaponRequirement?:
    | 'natural_punch_kick'
    | 'heavy'
    | 'shield'
    | 'projectile'
    | 'thrown'
    | 'two_weapons'
    | 'grappling_creature';
  readonly targetStableSurface?: boolean;
  readonly surfaceExclusive?: boolean;
  readonly rangePenalties?: readonly ParsedRangePenalty[];
  readonly lineConstraint?: ParsedLineConstraint;
  readonly targetScope?: IrSupportTargetScope;
  readonly healSpec?: ParsedHealSpec;
  readonly attackHealHooks?: readonly ParsedHealSpec[];
  readonly removeConditions?: number;
  readonly conditionalCleanseOnly?: boolean;
  readonly conditionalCleanseSpecs?: readonly {
    readonly mode: 'roll_d10' | 'auto_by_tag';
    readonly removeCount?: number;
    readonly tags?: readonly string[];
  }[];
  readonly preventNextCondition?: boolean;
  readonly zoneBarrierSpec?: ParsedZoneBarrierSpec;
  readonly zoneActionSpec?: ParsedZoneActionSpec;
  readonly movementSpec?: ParsedMovementSpec;
  readonly polymorphSpec?: ParsedPolymorphSpec;
  readonly part3HookSpecs?: readonly Readonly<Record<string, unknown>>[];
  readonly hazardRepeatSpec?: ParsedHazardRepeatSpec;
  readonly poisonSpec?: ParsedPoisonSpec;
  readonly sustainTriggerSpec?: ParsedSustainTriggerSpec;
  readonly unmodeledDomain?: SpellUnmodeledDomainKind;
  readonly briefConditionImmunity?: boolean;
  readonly briefHalfHpLossBelowInjuryPoint?: boolean;
  readonly goadedUpgradeShortRest?: boolean;
  readonly groundedAnchorImmunity?: boolean;
  readonly groundedOptimal?: boolean;
  readonly conditionImmunity?: readonly EngineEffectId[];
  readonly tagImmunities?: readonly string[];
  readonly immunePartiallyUnaware?: boolean;
  readonly autoResistPoison?: boolean;
  readonly rangedDefenseBonus?: number;
  readonly magicDefenseBonus?: number;
  readonly weaponTagGrant?: readonly string[];
  readonly spellRangeBonusFt?: number;
  readonly chainRangeBonusFt?: number;
  readonly chainBonus?: number;
  readonly dualChoiceBuff?: readonly [EngineEffectId, EngineEffectId];
  readonly ignoreVitalWoundEffect?: boolean;
  readonly grantedStandardAction?: boolean;
  readonly metallicWeaponAndTarget?: boolean;
  readonly damageReductionSpec?: {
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
  };
  readonly dispelSpec?: {
    readonly dispelMode: 'suppress' | 'end';
    readonly affectsCurses?: boolean;
    readonly affectsTargetScope?: 'random_active_magic' | 'all_sustained';
  };
}

/** Parse failure payload for malformed or unrecognized clauses. */
export interface AbilityParseFailure {
  readonly ok: false;
  readonly sourceKey: string;
  readonly reasonCode: 'UNPARSED_CLAUSE';
  readonly unparsedClauses: readonly string[];
  readonly message: string;
}

/** Discriminated result returned by `parseActiveAbility`. */
export type AbilityParseResult =
  | { readonly ok: true; readonly ability: ParsedAbility }
  | AbilityParseFailure;

/** Mutable fold state accumulated across segmented sentences of one active ability. */
export interface AbilityAccumulator {
  boilerplateConstants: BoilerplateConstantKey[];
  unparsedClauses: string[];
  castingMeta?: {
    noSomatic?: boolean;
    freeHandRequired?: boolean;
    shadowedRequired?: boolean;
    environmentalPrereqs?: string[];
  };
  genericSphereChoice?: boolean;
  hasAttack: boolean;
  attackOpts: Mutable<AttackClauseOptions>;
  defenses?: readonly RiseDefense[];
  defenseOverride?: { readonly defense: RiseDefense; readonly replaces: RiseDefense };
  targetRange?: RangeBandCode;
  areaSpec?: ParsedAreaSpec;
  damageFormula?: ParsedDamageFormula;
  powerBasis?: 'higher_of_mundane_or_magical';
  hybridPowerStrengthFactor?: 0.5 | 1;
  selfHpLossFraction?: number;
  requireInjured: boolean;
  speedBonus?: { readonly amount: number; readonly bonusType: 'enhancement' };
  accuracyBonus?: number;
  versatileChoicePending?: boolean;
  versatilePrecisionBonus?: number;
  versatilePowerFactor?: 0.5 | 1;
  doubleIfGainedVitalWoundSinceLastTurn?: boolean;
  deferExcessHealingToEndOfNextTurn?: boolean;
  reactiveAttack?: ParsedReactiveAttack;
  pendingReactiveDefenses?: readonly RiseDefense[];
  retaliateSpecs: ParsedRetaliateSpec[];
  beadSize?: 'fine' | AreaSizeCode;
  beadRange?: RangeBandCode;
  beadCancelType?: string;
  hasDelayedExplode: boolean;
  bespokeRider?: BespokeRiderSpec;
  dotSpecs: ParsedDotSpec[];
  preEffects: ParsedEffectSpec[];
  postEffects: ParsedEffectSpec[];
  hitEffects: ParsedEffectSpec[];
  injuryEffects: ParsedEffectSpec[];
  rankUpgrades: ParsedRankUpgrade[];
  exertionConditions: ExertionConditionKind[];
  spatialRiders: SpatialControlRider[];
  extraDamagePowerFactor?: 0.5 | 1;
  weaponRequirement?:
    | 'natural_punch_kick'
    | 'heavy'
    | 'shield'
    | 'projectile'
    | 'thrown'
    | 'two_weapons'
    | 'grappling_creature';
  targetStableSurface?: boolean;
  surfaceExclusive?: boolean;
  rangePenalties: ParsedRangePenalty[];
  lineConstraint?: ParsedLineConstraint;
  targetScope?: IrSupportTargetScope;
  rawHealSpecs: ParsedHealSpec[];
  removeConditions?: number;
  conditionalCleanseSeen: boolean;
  conditionalCleanseSpecs: {
    mode: 'roll_d10' | 'auto_by_tag';
    removeCount?: number;
    tags?: readonly string[];
  }[];
  preventNextCondition?: boolean;
  zoneBarrierSpec?: ParsedZoneBarrierSpec;
  hazardRepeatSpec?: ParsedHazardRepeatSpec;
  poisonSpec?: ParsedPoisonSpec;
  sustainTriggerSpec?: ParsedSustainTriggerSpec;
  unmodeledDomain?: SpellUnmodeledDomainKind;
  briefConditionImmunity?: boolean;
  briefHalfHpLossBelowInjuryPoint?: boolean;
  goadedUpgradeShortRest?: boolean;
  groundedAnchorImmunity?: boolean;
  groundedOptimal?: boolean;
  conditionImmunity?: EngineEffectId[];
  immunePartiallyUnaware?: boolean;
  autoResistPoison?: boolean;
  rangedDefenseBonus?: number;
  magicDefenseBonus?: number;
  weaponTagGrant?: string[];
  spellRangeBonusFt?: number;
  chainBonus?: number;
  dualChoiceBuff?: [EngineEffectId, EngineEffectId];
  ignoreVitalWoundEffect?: boolean;
  grantedStandardAction?: boolean;
  metallicWeaponAndTarget?: boolean;
  damageReductionSpec?: {
    damageMultiplierTaken?: 0.5;
    missChanceValue?: 0.2 | 0.5;
    missChanceScope?: 'all_attacks' | 'targeted_attacks';
    missChanceRequiresShadowed?: boolean;
    missChanceBypassedByVisualImmunity?: boolean;
    evasionNoMissDamage?: 'armor_or_reflex' | 'any_defense';
    grantCover?: true;
    defenseModifiers?: {
      readonly defense: RiseDefense;
      readonly value: number;
      readonly sourceKind: 'enhancement' | 'condition' | 'misc';
    }[];
    taggedEffects?: {
      readonly effectId: 'resistant' | 'vulnerable';
      readonly targetTag: string;
    }[];
  };
  dispelSpec?: {
    dispelMode: 'suppress' | 'end';
    affectsCurses?: boolean;
    affectsTargetScope?: 'random_active_magic' | 'all_sustained';
  };
}
