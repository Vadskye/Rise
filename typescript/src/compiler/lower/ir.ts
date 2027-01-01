/**
 * Pure compiler Intermediate Representation (IR) for lowered builds (Layer 0/3 boundary).
 * Contains zero imports from `src/combat/` or `src/builds/` so compiler modules remain
 * pure and acyclic; `src/combat/action_ir_translator.ts` translates this IR into runtime specs.
 */

import type {
  AreaSizeCode,
  AttackClauseOptions,
  PassiveModPayload,
  RangeBandCode,
  SpatialExclusionKind,
} from '@src/compiler/ast';

export type { SpatialExclusionKind };
import type { CompileReasonCode, CompileStatus, CorpusKind } from '@src/compiler/types';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

/** Action economy slot required to activate a compiled ability. */
export type IrUsageTime = 'standard' | 'minor' | 'elite' | 'triggered';

/** Duration / maintenance model for a compiled ability. */
export type IrDurationType =
  | 'instant'
  | 'sustain_minor'
  | 'sustain_standard'
  | 'sustain_attunable_minor'
  | 'sustain_attunable_standard'
  | 'attune'
  | 'attune_deep'
  | 'attune_target'
  | 'attune_deep_target';

/** Spatial/control riders carried alongside maneuver or spell actions. */
export type SpatialControlRider =
  | {
      readonly kind: 'fling_feet';
      readonly feet: number;
      readonly trigger: 'hit' | 'injury' | 'crit';
    }
  | { readonly kind: 'grapple'; readonly controlsOnCrit?: boolean; readonly muzzles?: boolean }
  | { readonly kind: 'prone_size_based'; readonly maxSizeDelta: number }
  | {
      readonly kind: 'movement_path';
      readonly mode: 'charge' | 'line' | 'move_and_strike' | 'backstep';
      readonly invisibleDuringMove?: boolean;
    }
  | { readonly kind: 'disarm'; readonly stealWeapon?: boolean }
  | { readonly kind: 'redirect_attack'; readonly scope: 'melee_strike' | 'targeted_attack' }
  | { readonly kind: 'random_target'; readonly candidateCount: number }
  | { readonly kind: 'surface_blast'; readonly feetPerDamage: number }
  | { readonly kind: 'drink_potion_free_hand' }
  | {
      readonly kind: 'push_or_pull_feet';
      readonly direction: 'away' | 'toward' | 'clockwise';
      readonly feet: number;
    }
  | { readonly kind: 'teleport_feet'; readonly feet: number };

/** Conditional gating on desperate exertion stamina costs. */
export type ExertionCondition = 'unless_vital_wound' | 'no_move_rest_of_turn' | 'only_if_hits';

/** Target scope for support (`self_buff` and `heal`) actions. */
export type IrSupportTargetScope = 'self' | 'ally' | 'self_and_allies';

/** Pure defense bonus/penalty attached to a buff effect (e.g. Barkskin +1 enh Armor, Stoneskin -1 Reflex). */
export interface DefenseModifierSpec {
  readonly defense: RiseDefense;
  readonly value: number;
  readonly sourceKind: 'enhancement' | 'condition' | 'misc';
}

/** Pure natural-weapon overlay granted by a polymorph/attune spell (Part 3 §2.3). */
export interface NaturalWeaponOverlaySpec {
  readonly name: string;
  readonly damageDice: DicePool;
  readonly powerMultiplier: 0.5 | 1;
  readonly tags: readonly string[];
  readonly sweepingCount?: number;
  readonly isImpact?: boolean;
  readonly isLight?: boolean;
  readonly defenseOverride?: RiseDefense;
  readonly replacesFreeHand?: boolean;
}

export type MovementMode = 'fly' | 'hover' | 'swim' | 'climb' | 'burrow' | 'burrow_stone' | 'glide';

export type OneShotEnhancementAppliesTo =
  | 'strike'
  | 'non_attunable_spell'
  | 'fire_ability'
  | 'magical_ability'
  | 'any_attack';

export interface SelfBuffSharedFlags extends DamageReductionFlags {
  readonly groundedAnchorImmunity?: boolean;
  readonly groundedOptimal?: boolean;
  readonly conditionImmunity?: readonly EngineEffectId[];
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
  readonly movementModes?: readonly MovementMode[];
  readonly flightUnsteady?: boolean;
  readonly ignoresDifficultTerrain?: boolean;
  readonly phasing?: 'creatures' | 'creatures_and_thin_objects';
  readonly flickerActive?: boolean;
  readonly teleportDelayAura?: boolean;
  readonly pushDistanceBonusFt?: number;
  readonly gravityAnchorActive?: boolean;
  readonly swimDefenseBonus?: number;
  readonly grappleEscapeFree?: boolean;
  readonly sizeDelta?: -2 | -1 | 1 | 2;
  readonly naturalWeaponOverlay?: NaturalWeaponOverlaySpec;
}

export interface ZoneSharedFlags {
  readonly grantCoverToTeam?: boolean;
  readonly grantConcealmentToTeam?: boolean;
  readonly rangedStrikePenalty?: number;
  readonly fireDestroys?: boolean;
  readonly growsOverTime?: boolean;
  readonly blocksMagicAbilities?: boolean;
  readonly selfDamagePerTurn?: number;
  readonly detonationAttack?: CompiledDelayedReactiveAttackIR;
  readonly requiresShadowed?: boolean;
  readonly injuredOnly?: boolean;
  readonly oncePerTurnPerTarget?: boolean;
  readonly defenses?: readonly RiseDefense[];
  readonly halfOnMiss?: boolean;
  readonly isMagical?: boolean;
  readonly accuracyBonus?: number;
}

/** Pure damage-reduction / miss-chance / evasion / cover flags shared across IR and runtime. */
export interface DamageReductionFlags {
  readonly damageMultiplierTaken?: 0.5;
  readonly missChanceValue?: 0.2 | 0.5;
  readonly missChanceScope?: 'all_attacks' | 'targeted_attacks';
  readonly missChanceRequiresShadowed?: boolean;
  readonly missChanceBypassedByVisualImmunity?: boolean;
  readonly evasionNoMissDamage?: 'armor_or_reflex' | 'any_defense';
  readonly grantCover?: true;
  readonly defenseModifiers?: readonly DefenseModifierSpec[];
}

/** Serialized reactive attack payload carried by a `delayed_damage` hook IR entry. */
export interface CompiledDelayedReactiveAttackIR {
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

/** Serialized combat hook attached to a compiled attack, self-buff, or heal action. */
export interface CompiledHookIR extends DamageReductionFlags {
  readonly trigger:
    | 'onHit'
    | 'onCrit'
    | 'onInjury'
    | 'onMiss'
    | 'onAttacked'
    | 'onBeingHit'
    | 'onMissAgainstSelf'
    | 'onTurnStart'
    | 'onTurnEnd'
    | 'onDamageTaken';
  readonly kind:
    | 'dot'
    | 'apply_effect'
    | 'retaliate'
    | 'delayed_damage'
    | 'delayed_action_buff'
    | 'multihit_crit'
    | 'heal'
    | 'conditional_cleanse'
    | 'prevent_next_condition'
    | 'bleed_equal_to_damage'
    | 'dispel_effect'
    | 'damage_reduction'
    | 'arm_negate_magic_attacks'
    | 'arm_auto_protect_unaware'
    | 'arm_negate_next_vital_wound'
    | 'arm_reroll_on_miss'
    | 'arm_rewind_action_on_miss'
    | 'arm_phoenix_resurrect'
    | 'arm_one_shot_enhancement'
    | 'arm_illusory_twin'
    | 'arm_free_sprint'
    | 'arm_auto_sustain'
    | 'arm_time_lock'
    | 'arm_vital_regen';
  readonly effectId?: EngineEffectId;
  readonly dice?: DicePool;
  readonly flat?: number;
  readonly self?: boolean;
  readonly powerMultiplier?: 0 | 0.5 | 1;
  readonly isMagical?: boolean;
  readonly defenses?: readonly RiseDefense[];
  readonly delayTurns?: number;
  readonly tickOn?: 'source_turn_start' | 'source_turn_end' | 'target_turn_end';
  readonly reactiveAttack?: CompiledDelayedReactiveAttackIR;
  readonly areaShape?: 'cone' | 'radius' | 'line' | 'burst';
  readonly areaSize?: AreaSizeCode;
  readonly cleanseMode?: 'roll_d10' | 'auto_by_tag';
  readonly removeCount?: number;
  readonly tags?: readonly string[];
  readonly dismissSourceKey?: string;
  readonly duration?: 'brief' | 'fixed' | 'condition';
  readonly dispelMode?: 'suppress' | 'end';
  readonly affectsCurses?: boolean;
  readonly affectsTargetScope?: 'random_active_magic' | 'all_sustained';
  readonly triggerOn?: 'after_stasis' | 'source_turn_start';
  readonly extraMinor?: number;
  readonly extraStandard?: number;
  readonly addSpeedToMovement?: boolean;
  readonly disableMoveActions?: boolean;
  readonly zeroMovement?: boolean;
  readonly oncePerTurn?: boolean;
  readonly sourceKey?: string;
  readonly halfOnMiss?: boolean;
  readonly charges?: number;
  readonly onHitOnly?: boolean;
  readonly grantBraced?: boolean;
  readonly dismissOnHit?: boolean;
  readonly staminaCost?: number;
  readonly appliesTo?: OneShotEnhancementAppliesTo;
  readonly accuracyBonus?: number;
  readonly extraDamageDice?: DicePool;
  readonly addTag?: string;
  readonly stripTag?: string;
  readonly selfHpLoss?: number;
  readonly selfHpLossHalfMax?: boolean;
  readonly repeatNextTurn?: boolean;
  readonly expiresEndOfTurn?: boolean;
  readonly dismissOnUse?: boolean;
  readonly timeLockMode?: 'health' | 'mind';
}

/**
 * Pure compiled zone/barrier/aura payload carried by `CompiledActionIR` (`kind: 'zone'`).
 * Zero closures; `hpPowerMultiplier` and `dotPowerMultiplier` are resolved in `src/combat/action_ir_translator.ts`.
 */
export interface CompiledZoneIR extends ZoneSharedFlags {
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
}

/** Closed discriminated union of compiled active combat actions. */
export type CompiledActionIR =
  | {
      readonly kind: 'attack';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind:
        | 'maneuver'
        | 'spell'
        | 'cantrip'
        | 'feat_feature'
        | 'archetype'
        | 'material';
      readonly rank: number;
      readonly isMagical: boolean;
      readonly defenses: readonly RiseDefense[];
      readonly damageDice?: DicePool;
      readonly powerMultiplier: 0 | 0.5 | 1;
      readonly useHigherPower?: boolean;
      /** Hybrid magical + Strength power (e.g. Smite, Elemental Infusion rank 2+). */
      readonly hybridPowerStrengthFactor?: 0.5 | 1;
      readonly areaShape?: 'cone' | 'radius' | 'line' | 'burst';
      readonly areaSize?: AreaSizeCode;
      readonly areaRange?: RangeBandCode;
      readonly areaEnemiesOnly?: boolean;
      readonly lineWidthFt?: number;
      readonly range?: RangeBandCode;
      readonly usageTime: IrUsageTime;
      readonly durationType?: IrDurationType;
      readonly options: AttackClauseOptions;
      readonly hooks: readonly CompiledHookIR[];
      readonly preSelfEffects?: readonly EngineEffectId[];
      readonly postSelfEffects?: readonly EngineEffectId[];
      readonly cannotDualStrike?: boolean;
      readonly cooldown?: number;
      readonly escapeHatch?: boolean;
      readonly spatialRiders?: readonly SpatialControlRider[];
      readonly spatialExclusions?: readonly SpatialExclusionKind[];
      readonly exertionConditions?: readonly ExertionCondition[];
      readonly removeConditions?: number;
      readonly briefHalfHpLossBelowInjuryPoint?: boolean;
      readonly goadedUpgradeShortRest?: boolean;
    }
  | ({
      readonly kind: 'self_buff';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind: 'maneuver' | 'spell' | 'cantrip' | 'archetype' | 'feat_feature';
      readonly isMagical?: boolean;
      readonly usageTime: IrUsageTime;
      readonly durationType: IrDurationType;
      readonly durationRemaining?: number;
      readonly targetScope?: IrSupportTargetScope;
      readonly staminaCost?: number;
      readonly selfDamageFractionMaxHp?: number;
      readonly requireInjured?: boolean;
      readonly effects: readonly {
        readonly effectId: EngineEffectId;
        readonly duration: 'fixed' | 'attuned' | 'sustained';
        readonly targetTag?: string;
      }[];
      readonly speedBonus?: number;
      /** Sets the actor's active Quarry mark accuracy bonus (+1 base, +2 Quarry+). */
      readonly setsQuarry?: 1 | 2;
      readonly accuracyBonus?: number;
      readonly hooks?: readonly CompiledHookIR[];
      readonly exertionConditions?: readonly ExertionCondition[];
      readonly removeConditions?: number;
      readonly briefConditionImmunity?: boolean;
      readonly spatialRiders?: readonly SpatialControlRider[];
      readonly spatialExclusions?: readonly SpatialExclusionKind[];
    } & SelfBuffSharedFlags)
  | {
      readonly kind: 'heal';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind: 'maneuver' | 'spell' | 'cantrip' | 'archetype' | 'feat_feature';
      readonly isMagical?: boolean;
      readonly usageTime: IrUsageTime;
      readonly durationType?: IrDurationType;
      readonly targetScope: IrSupportTargetScope;
      readonly dice?: DicePool;
      readonly flat?: number;
      readonly powerMultiplier?: 0 | 0.5 | 1;
      readonly staminaCost?: number;
      readonly staminaCostFromTarget?: boolean;
      readonly doubleIfGainedVitalWoundSinceLastTurn?: boolean;
      readonly deferExcessHealingToEndOfNextTurn?: boolean;
      readonly exertionConditions?: readonly ExertionCondition[];
      readonly removeConditions?: number;
      /** Number of vital wounds removed by this heal action (Vital Restoration). */
      readonly removeVitalWounds?: number;
      readonly effects?: readonly EngineEffectId[];
      readonly hooks?: readonly CompiledHookIR[];
      readonly spatialRiders?: readonly SpatialControlRider[];
      readonly spatialExclusions?: readonly SpatialExclusionKind[];
    }
  | {
      readonly kind: 'zone';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind: 'maneuver' | 'spell' | 'cantrip' | 'archetype' | 'feat_feature';
      readonly isMagical: boolean;
      readonly usageTime: IrUsageTime;
      readonly durationType?: IrDurationType;
      readonly zone: CompiledZoneIR;
      readonly spatialExclusions?: readonly SpatialExclusionKind[];
    };

/** Compiled passive modifier group emitted for an archetype rank, feat feature, or material. */
export interface CompiledPassiveIR {
  readonly unitKey: string;
  readonly name: string;
  readonly mods: readonly PassiveModPayload[];
}

/** Bundle output emitted for an archetype or feat feature (surrounding passives + embedded actions). */
export interface CompiledFeatureBundle {
  readonly passive?: CompiledPassiveIR;
  readonly actions: readonly CompiledActionIR[];
}

/** Fallback diagnostic emitted when an active ability cannot be strictly compiled. */
export interface ActionFallbackIR {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly name: string;
  readonly status: Exclude<CompileStatus, 'complete' | 'excluded_non_combat'>;
  readonly reasonCode: CompileReasonCode;
  readonly message: string;
}

/** Complete pure IR output for a compiled character build. */
export interface CompiledBuildIR {
  readonly passives: readonly CompiledPassiveIR[];
  readonly actions: readonly CompiledActionIR[];
  readonly materials?: readonly CompiledMaterialIR[];
  readonly augments?: readonly CompiledAugmentIR[];
  readonly escapeHatchUnitKeys: readonly string[];
  readonly excludedUnitKeys: readonly string[];
}

/** Extra damage payload attached to a compiled weapon special material. */
export type CompiledMaterialExtraDamage =
  | { readonly kind: 'flat'; readonly value: number }
  | { readonly kind: 'dice'; readonly pool: DicePool };

/** Conditional weapon tag/accuracy transformation applied by a special material. */
export type CompiledMaterialTagFlip =
  | { readonly when: 'non_heavy'; readonly addTag: 'Light' }
  | { readonly when: 'heavy'; readonly removeTag: 'Heavy'; readonly addTag: 'Versatile Grip' }
  | { readonly when: 'light'; readonly removeTag: 'Light' }
  | { readonly when: 'non_heavy_non_projectile'; readonly addTag: 'Heavy' }
  | { readonly when: 'heavy_or_projectile'; readonly accuracyDelta: -1 };

/** Compiled pure IR representation of a weapon special material. */
export interface CompiledMaterialIR {
  readonly materialId: string;
  readonly name: string;
  readonly dragonType?: string;
  readonly extraDamage?: CompiledMaterialExtraDamage;
  readonly accuracyBonus?: number;
  readonly critAccuracyBonus?: number;
  readonly elementTag?: string;
  readonly tagFlips: readonly CompiledMaterialTagFlip[];
  readonly minStrNormal?: number;
  readonly minStrHeavy?: number;
  readonly doubleObjectDamage?: boolean;
  readonly vulnerabilityMaterial?: 'cold iron' | 'silver';
  readonly embeddedAction?: Extract<CompiledActionIR, { kind: 'attack' }>;
}

/** Condition predicate gating an augment bonus or doubling effect. */
export type AugmentCondition =
  | { readonly kind: 'injured_target' }
  | { readonly kind: 'attacked_self_since_last_turn' }
  | { readonly kind: 'not_attacked_since_start_of_last_turn' }
  | { readonly kind: 'lower_strength_target' }
  | { readonly kind: 'lower_dexterity_target' }
  | { readonly kind: 'lower_rank_target' }
  | { readonly kind: 'grounded_caster' };

/** Closed effect union for compiled maneuver augments. */
export type CompiledManeuverAugmentEffect =
  | { readonly kind: 'extra_damage_per_excess'; readonly perRank: number }
  | { readonly kind: 'accuracy_per_excess'; readonly perRank: number }
  | { readonly kind: 'damage_multiplier'; readonly multiplier: 0.5 }
  | {
      readonly kind: 'extra_strike';
      readonly strikeDamageMultiplier: 0.5;
      readonly extraDamagePerExcess: number;
    }
  | { readonly kind: 'longshot_reduction_per_excess'; readonly perRank: number }
  | { readonly kind: 'walk_feet_per_excess'; readonly feetPerRank: number }
  | { readonly kind: 'brief_all_defenses_half_excess_min_1' }
  | { readonly kind: 'brief_all_defenses_flat'; readonly value: number }
  | { readonly kind: 'spellfused_reactive_spell' };

/** Closed effect union for compiled spell augments. */
export type CompiledSpellAugmentEffect =
  | { readonly kind: 'range_step_delta'; readonly delta: 1 }
  | { readonly kind: 'area_step_delta'; readonly delta: 1 }
  | { readonly kind: 'force_cone_area' }
  | { readonly kind: 'extra_damage_per_archetype_rank'; readonly perRank: number }
  | { readonly kind: 'accuracy_flat'; readonly value: number }
  | { readonly kind: 'add_tag_options'; readonly tags: readonly string[] }
  | { readonly kind: 'power_attr_override'; readonly attribute: 'intelligence' }
  | { readonly kind: 'ally_immune' }
  | { readonly kind: 'calculated_roll' }
  | { readonly kind: 'desperate_exertion_boost'; readonly staminaCost: 1 }
  | { readonly kind: 'incendiary_zone_repeat'; readonly repeatDamageMultiplier: 0.5 };

/** Closed eligibility predicate for compiled maneuver augments. */
export type ManeuverAugmentEligibility =
  | 'strike'
  | 'melee_strike'
  | 'melee_strike_or_brawling'
  | 'damaging'
  | 'non_movement';

/** Closed discriminated union of compiled maneuver and spell augments. */
export type CompiledAugmentIR =
  | {
      readonly targetKind: 'maneuver';
      readonly unitKey: string;
      readonly name: string;
      readonly effects: readonly CompiledManeuverAugmentEffect[];
      readonly condition?: AugmentCondition;
      readonly conditionDoublesBonus?: boolean;
      readonly eligibility?: ManeuverAugmentEligibility;
      readonly eligibilityNote?: string;
    }
  | {
      readonly targetKind: 'spell';
      readonly unitKey: string;
      readonly name: string;
      readonly tradition?: 'arcane' | 'divine' | 'nature' | 'pact';
      readonly effects: readonly CompiledSpellAugmentEffect[];
      readonly condition?: AugmentCondition;
      readonly eligibilityNote?: string;
    };
