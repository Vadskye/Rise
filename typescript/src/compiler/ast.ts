/**
 * Minimal closed AST for the Rise rules compiler (Layer 1).
 * Uses typed handles over canonical core mechanics definitions and includes
 * recursive compound nodes across all four AST unions for Stage 5a.
 */

import type { SourceSpan } from '@src/compiler/types';
import type { RiseAttribute, RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

export interface EffectHandle {
  readonly kind: 'effect_handle';
  readonly effectId: EngineEffectId;
}

export interface DefenseHandle {
  readonly kind: 'defense_handle';
  readonly defense: RiseDefense;
}

export function effectHandle(effectId: EngineEffectId): EffectHandle {
  return { kind: 'effect_handle', effectId };
}

export function defenseHandle(defense: RiseDefense): DefenseHandle {
  return { kind: 'defense_handle', defense };
}

export type TargetSelector = 'ally' | 'enemy' | 'creature';
export type AreaShape = 'burst' | 'cone' | 'line' | 'radius';
export type TurnOwner = 'actor' | 'target';
export type DurationEndEvent = 'save' | 'attack' | 'hit' | 'end_of_encounter';
export type TriggerTiming = 'on_hit' | 'on_crit' | 'on_miss' | 'start_of_turn' | 'end_of_turn';

export type SpatialExclusionKind =
  | 'adjacency_flanking'
  | 'knockback_fling'
  | 'movement_path'
  | 'vertical_height'
  | 'target_bounce'
  | 'companion_entity'
  | 'narrative_social'
  | 'area_square_random';

export type TargetAst =
  | { readonly kind: 'target_self'; readonly span?: SourceSpan }
  | {
      readonly kind: 'target_single';
      readonly selector: TargetSelector;
      readonly range?: number;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_area';
      readonly shape: AreaShape;
      readonly size: number;
      readonly selector?: TargetSelector;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_all';
      readonly targets: readonly TargetAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_either';
      readonly targets: readonly TargetAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'target_excluding';
      readonly base: TargetAst;
      readonly excluded: TargetAst;
      readonly span?: SourceSpan;
    };

export type DurationAst =
  | { readonly kind: 'duration_instant'; readonly span?: SourceSpan }
  | { readonly kind: 'duration_rounds'; readonly count: number; readonly span?: SourceSpan }
  | {
      readonly kind: 'duration_end_of_turn';
      readonly owner: TurnOwner;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'duration_start_of_turn';
      readonly owner: TurnOwner;
      readonly span?: SourceSpan;
    }
  | { readonly kind: 'duration_permanent'; readonly span?: SourceSpan }
  | {
      readonly kind: 'duration_until_event';
      readonly event: DurationEndEvent;
      readonly duration: DurationAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'duration_or';
      readonly options: readonly DurationAst[];
      readonly span?: SourceSpan;
    };

/** Closed union of derived character stat keys targeted by passive compiler modifiers. */
export type CompilerDerivedStatKey =
  | 'hit_points_max'
  | 'injury_point'
  | 'maximum_stamina'
  | 'attunement_points'
  | 'armor_defense'
  | 'brawn'
  | 'fortitude'
  | 'reflex'
  | 'mental'
  | 'accuracy'
  | 'brawling_accuracy'
  | 'accuracy_with_strikes'
  | 'mundane_power'
  | 'magical_power'
  | 'speed'
  | 'vital_rolls'
  | 'weapon_dice_increment'
  | 'durability'
  | 'initiative';

/** Closed union of target scopes for conditional passive modifiers. */
export type ScopedModifierTarget =
  | 'all_defenses'
  | 'defenses_vs_magical'
  | 'accuracy_vs_unaware'
  | 'longshot_penalty_reduction'
  | 'mount_defenses';

/** Closed union of runtime roll-rule passive mechanics. */
export type RollRuleKind =
  | 'evasion'
  | 'crit_negation_pct'
  | 'minimum_roll_floor'
  | 'lucky_numbers'
  | 'power_attr_override'
  | 'injury_con_suppression'
  | 'ignore_vital_wounds'
  | 'reload_speed'
  | 'action_economy';

/** Closed union of Rise area size codes. */
export type AreaSizeCode = 'tiny' | 'small' | 'med' | 'large' | 'huge' | 'gargantuan';

/** Closed union of Rise range band codes. */
export type RangeBandCode = 'adjacent' | 'short' | 'medium' | 'long' | 'distant' | 'extreme';

/** Structured attack reroll options for a `clause_attack` node. */
export interface AttackRerollOptions {
  readonly mode: 'lower' | 'replace_with_bonus';
  readonly staminaCost?: number;
  readonly accuracyBonus?: number;
}

/** Condition gating extra damage on a `clause_attack` node. */
export type ExtraDamageRequirement =
  | 'unaware_or_ally'
  | 'prone'
  | 'always'
  | 'hit_last_turn'
  | 'moved_straight_20ft';

/** Condition gating a conditional damage multiplier on a `clause_attack` node. */
export type ConditionalMultiplierRequirement =
  | 'injured'
  | 'prone'
  | 'damaged_you_since_last_turn'
  | 'hit_last_turn'
  | 'moved_straight_20ft'
  | 'no_attack_and_healed_last_turn'
  | 'vulnerable_or_injured';

/** Weapon-tag choice granted by an adaptive action variant. */
export type AdaptiveTagChoice = 'keen' | 'impact' | 'subdual' | 'sweeping';

/** Extra damage dice scaled by floor(power / powerDivisor). */
export interface PowerPerDieSpec {
  readonly dieSize: number;
  readonly powerDivisor: number;
}

/** Conditional or unconditional extra damage options attached to a `clause_attack` node. */
export interface AttackExtraDamageOptions {
  readonly requires?: ExtraDamageRequirement; // omit or 'always' = unconditional
  readonly dice?: DicePool;
  readonly powerFactor?: 0.5 | 1;
  readonly powerPerDie?: PowerPerDieSpec;
  readonly doubleIfFullyUnaware?: boolean;
  readonly noIfCritImmune?: boolean;
}

/** Conditional damage multiplier attached to a `clause_attack` node. */
export interface AttackConditionalMultiplier {
  readonly requires: ConditionalMultiplierRequirement;
  readonly multiplier: 2 | 3;
}

/** One selectable variant option for adaptive/choice attacks. */
export interface ActionVariantChoiceIR {
  readonly label: string; // e.g. 'Impact', 'Keen', 'Subdual', 'Precision', 'Power'
  readonly addTag?: AdaptiveTagChoice;
  readonly accuracyModifierDelta?: number;
  readonly weaponMultiplierOverride?: number;
  readonly extraDamageDice?: DicePool;
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly extraDamagePowerPerDie?: PowerPerDieSpec;
}

/** Secondary defense check triggered by an attack clause. */
export interface ConditionalSecondaryDefenseIR {
  readonly defense: RiseDefense;
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly extraDamagePowerPerDie?: PowerPerDieSpec;
  readonly missAccuracyPenalty?: number;
  readonly missPenaltyDuration?: 'fixed' | 'circumstance';
  readonly hitConditionEffect?: EngineEffectId;
  readonly triggerOn?: 'hit' | 'injury';
}

/** Cohesive modifier options carried by a `clause_attack` AST node. */
export interface AttackClauseOptions {
  readonly isStrike?: boolean;
  readonly isMelee?: boolean;
  readonly isShield?: boolean;
  readonly isDualStrike?: boolean;
  readonly strikeCount?: number;
  readonly accuracyModifier?: number;
  readonly critAccuracyBonus?: number;
  readonly weaponMultiplier?: number;
  readonly globalMultiplier?: number;
  readonly halfOnMiss?: boolean;
  readonly cannotCrit?: boolean;
  readonly cannotExplode?: boolean;
  readonly cannotDesperateExertion?: boolean;
  readonly ignoreSweeping?: boolean;
  readonly staminaCost?: number;
  readonly reroll?: AttackRerollOptions;
  readonly extraDamage?: AttackExtraDamageOptions;
  readonly conditionalMultiplier?: AttackConditionalMultiplier;
  readonly variantChoices?: readonly ActionVariantChoiceIR[];
  readonly conditionalExtra?: ConditionalSecondaryDefenseIR;
}

/** Closed discriminated union of passive modifier payloads lowered from feats, archetypes, and buffs. */
export type PassiveModPayload =
  | { readonly kind: 'attribute'; readonly attribute: RiseAttribute; readonly value: number }
  | {
      readonly kind: 'derived_stat';
      readonly stat: CompilerDerivedStatKey;
      readonly value: number;
      readonly minConstitution?: number;
    }
  | {
      readonly kind: 'tag_defense';
      readonly mode: 'immune' | 'resistant' | 'vulnerable';
      readonly tag: string;
    }
  | { readonly kind: 'crit_accuracy'; readonly bonus: number; readonly requiresSubChoice?: boolean }
  | {
      readonly kind: 'weapon_dice_increment';
      readonly bonus: number;
      readonly requiresSubChoice?: boolean;
    }
  | {
      readonly kind: 'strike_accuracy';
      readonly bonus: number;
      readonly requiresSubChoice?: boolean;
    }
  | { readonly kind: 'hp_attr_override'; readonly rule: 'lower_dex_wil'; readonly optional: true }
  | {
      readonly kind: 'armor_class_conditional';
      readonly lightSpeed: number;
      readonly mediumMaxDex: number;
      readonly heavyDefenseBonus: number;
    }
  | {
      readonly kind: 'optional_shield_armor';
      readonly armorBonus: number;
      readonly durabilityBonus: number;
      readonly optionalShieldBonus: number;
    }
  | {
      readonly kind: 'conditional_weapon_tag';
      readonly grip: 'two_handed';
      readonly addTag: string;
      readonly upgradeIncrement: number;
    }
  | {
      readonly kind: 'weapon_override';
      readonly weaponName: string;
      readonly accuracy?: number;
      readonly damageDice?: { readonly count: number; readonly size: number };
      readonly addTag?: string;
    }
  | {
      readonly kind: 'conditional_area_expand';
      readonly tag: string;
      readonly removesHalfOnMiss: true;
    }
  | {
      readonly kind: 'scoped_modifier';
      readonly target: ScopedModifierTarget;
      readonly value: number;
      readonly note?: string;
    }
  | {
      readonly kind: 'roll_rule';
      readonly rule: RollRuleKind;
      readonly value?: number;
      readonly note?: string;
    }
  | {
      readonly kind: 'rank_upgrade';
      readonly baseName: string;
      readonly summary: string;
      readonly stat?: CompilerDerivedStatKey;
      readonly newValue?: number;
    }
  | {
      readonly kind: 'embedded_action_ref';
      readonly slug: string;
      readonly status: 'compiled' | 'unsupported_engine_gap' | 'pending_choice';
      readonly reason?: string;
    }
  | { readonly kind: 'pending_choice'; readonly owner: '5d' | '5g'; readonly choiceKind: string }
  | { readonly kind: 'non_combat_access'; readonly note: string };

export type ActionAst =
  | {
      readonly kind: 'action_deal_damage';
      readonly pool: DicePool;
      readonly damageType?: string;
      readonly target?: TargetAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_apply_effect';
      readonly effect: EffectHandle;
      readonly target: TargetAst;
      readonly duration?: DurationAst;
      readonly stacks?: number;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_remove_effect';
      readonly effect: EffectHandle;
      readonly target: TargetAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_restore_health';
      readonly pool: DicePool;
      readonly target: TargetAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_modify_roll';
      readonly target: TargetAst;
      readonly modifier: number;
      readonly duration?: DurationAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_sequence';
      readonly actions: readonly ActionAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_choice';
      readonly options: readonly ActionAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_conditional';
      readonly condition: string;
      readonly thenAction: ActionAst;
      readonly elseAction?: ActionAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'action_passive_mod';
      readonly mod: PassiveModPayload;
      readonly sourceKey: string;
      readonly span?: SourceSpan;
    };

export type ClauseAst =
  | {
      readonly kind: 'clause_attack';
      readonly defense: DefenseHandle;
      readonly target: TargetAst;
      readonly onHit: ClauseAst;
      readonly onCrit?: ClauseAst;
      readonly onMiss?: ClauseAst;
      readonly options?: AttackClauseOptions;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_action';
      readonly action: ActionAst;
      readonly target?: TargetAst;
      readonly duration?: DurationAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_trigger';
      readonly timing: TriggerTiming;
      readonly clause: ClauseAst;
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_sequence';
      readonly clauses: readonly ClauseAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_all';
      readonly clauses: readonly ClauseAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_or';
      readonly clauses: readonly ClauseAst[];
      readonly span?: SourceSpan;
    }
  | {
      readonly kind: 'clause_conditional';
      readonly condition: string;
      readonly thenClause: ClauseAst;
      readonly elseClause?: ClauseAst;
      readonly span?: SourceSpan;
    };

export type AnyAstNode = ClauseAst | TargetAst | DurationAst | ActionAst;
