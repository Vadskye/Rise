import type {
  ActiveAbilityDurationType,
  ActiveAbilityRank,
  ActiveAbilityUsageTime,
  ParsedDebuff,
} from '@src/abilities/active_abilities';
import type { TargetSelectionLogic } from '@src/character_sheet/creature';
import type {
  RiseAbilityDefinitionTag,
  RiseEffectTag,
  RiseSize,
} from '@src/character_sheet/rise_data';
import type { AreaSizeCode, AttackConditionalMultiplier, PowerPerDieSpec } from '@src/compiler/ast';
import type { D10RollResult, DamageBreakdown, SeededRng } from '@src/combat/dice';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';
import type { WeaponTag } from '@src/equipment/types';

export type {
  D10RollResult,
  DamageBreakdown,
  DamageMultiplier,
  DiceRollResult,
  ExplosionPredicate,
  SeededRng,
} from '@src/combat/dice';

export type StaminaPolicy =
  | 'spendNone'
  | 'spendToHalf'
  | 'spendToZero'
  | 'burnNegative'
  | 'reserve';

export type RangeBand = 'adjacent' | 'short' | 'medium' | 'long' | 'distant';

export interface SimHints {
  staminaPolicy?: StaminaPolicy; // Default: 'spendToHalf'
  staminaReserve?: number; // Used when staminaPolicy === 'reserve'
  priorityTags?: RiseEffectTag[];
  prebuffAbilityNames?: string[];
  allowDesperateExertion?: boolean; // Always false when staminaPolicy === 'spendNone'
  preferDualStrike?: boolean;
}

export interface WeaponSnapshot {
  readonly name: string;
  readonly accuracy: number;
  readonly damageDice: DicePool;
  readonly powerMultiplier: 0.5 | 1;
  readonly rawTags: readonly WeaponTag[];
  readonly isHeavy: boolean;
  readonly isLight: boolean;
  readonly isImpact: boolean;
  readonly isKeen: boolean;
  readonly isRanged: boolean;
  readonly isProjectile: boolean;
  readonly isThrown: boolean;
  readonly isNatural: boolean;
  readonly sweepingCount: number;
  readonly enhancementBonus: number;
  readonly critAccuracyBonus: number;
}

/** Lowercase, LaTeX-stripped tag/debuff sets. */
export interface TagDefenseMap {
  readonly immune: ReadonlySet<string>;
  readonly resistant: ReadonlySet<string>;
  readonly vulnerable: ReadonlySet<string>;
}

export interface CombatantSnapshot {
  readonly id: string;
  readonly name: string;
  readonly teamName: string;
  readonly isMonster: boolean;
  readonly elite: boolean;
  readonly hasMagicalAbilities?: boolean;
  readonly tags?: readonly string[];
  readonly level: number;
  readonly rank: ActiveAbilityRank;
  readonly size: RiseSize;
  readonly dexterity: number;
  readonly hasShield: boolean;
  readonly maxHp: number;
  readonly injuryPoint: number;
  readonly maxStamina: number;
  readonly maxAttunementPoints: number;
  readonly baseAccuracy: number;
  readonly brawlingAccuracy: number;
  readonly strikeAccuracyBonus: number;
  /**
   * Conditional accuracy bonus applied to non-projectile mundane attacks (e.g. Rage).
   * Kept separate from `baseAccuracy` / `brawlingAccuracy` so it never leaks into
   * magical attacks (like Luring Song) or projectile strikes.
   */
  readonly mundaneNonProjectileAccuracy?: number;
  readonly mundanePower: number;
  readonly magicalPower: number;
  readonly defenses: Readonly<Record<RiseDefense, number>>;
  readonly weaponDiceIncrement: number;
  readonly vitalRollsBonus: number;
  readonly speed: number;
  readonly tagDefenses: TagDefenseMap;
  readonly weapons: readonly WeaponSnapshot[];
  readonly actions: readonly CombatActionSpec[];
  readonly hooks: readonly CombatHookEntry[];
  readonly targetPreference: TargetSelectionLogic;
  readonly simHints: Readonly<SimHints>;
}

export type VitalWoundEffect =
  | 'immediate_death'
  | 'dying'
  | 'unconscious_while_injured'
  | 'accuracy_minus_1'
  | 'speed_minus_5'
  | 'max_stamina_minus_2'
  | 'all_defenses_minus_1'
  | 'brawn_minus_2'
  | 'fortitude_minus_2'
  | 'reflex_minus_2'
  | 'mental_minus_2'
  | 'none';

export interface VitalWoundState {
  wounds: VitalWoundEffect[];
  priorNegativeThresholdCount: number;
  isDying: boolean;
  isDead: boolean;
}

export interface StaminaState {
  current: number;
  effectiveMax: number;
  penalty: number; // 0 or -1..-4
}

export interface AttunementEntry {
  abilityName: string;
  points: 1 | 2;
  deep: boolean;
  lockedUntilShortRest: boolean;
  isMagical?: boolean;
  targetId?: string;
}

export interface CombatantRuntimeState {
  hp: number;
  vitalWounds: VitalWoundState;
  stamina: StaminaState;
  attunements: AttunementEntry[];
  sustainedAbilityNames: string[];
  sustainedMagicalAbilityNames?: string[];
  usedMagicalActionLastTurn?: boolean;
  frenzyPoints?: number; // 0..4 (Feral Frenzy)
  investedStaminaLock?: number; // locked stamina returned on target defeat/short rest
  investedTargetIds?: string[];
  ambushStartUnawareIds?: string[]; // targets unaware at combat/turn start
  cooldowns: Record<string, number>;
  effects: ActiveEffect[];
  rangeBand: RangeBand;
  engagedWithIds: string[];
  turnActions: { standard: boolean; move: boolean; minor: boolean; elite: boolean };
  bonusAttacksRemaining: number;
  speedDelta: number;
  readiedReaction?: ReadiedReaction;
  defeated: boolean;
  /** Committed turn-history flags for conditional multiplier evaluation. */
  lastDamagedByIds?: string[];
  lastTurnHitTargetIds?: string[];
  lastTurnAttacked?: boolean;
  lastTurnHealed?: boolean;
  gainedVitalWoundSinceLastTurn?: boolean;
  /** Environmental lighting flag: true when combatant is shadowed (defaults false). */
  shadowed?: boolean;
  /** Queued turn buffs applied during `resetTurnActions` (e.g. Pour Time Sideways after stasis ends). */
  pendingTurnBuffs?: PendingTurnBuff[];
  /** Post-expiry immunity to `stasis` until short rest (Temporal Stasis). */
  stasisImmuneUntilShortRest?: boolean;
  /** Stacking penalty to Mental defense clamped at -10 (Demotivate: -2 hit / -4 crit). */
  stackingMentalPenalty?: number;
  /** Active tag immunities granted by buffs (e.g. Unwavering Faith: ['compulsion', 'emotion']). */
  tagImmunities?: readonly string[];
  /** True when Sympathetic Link is active (+2 enhancement accuracy on compulsion/emotion attacks). */
  sympatheticLink?: boolean;
  /** Source keys of defender hooks already triggered this turn (cleared at start of turn). */
  triggeredThisTurnSourceKeys?: string[];
  /** Absorb Magic / Greater Absorb Magic negation counter. */
  negateMagicAttacks?: { remaining: number; sourceKey: string; onHitOnly?: boolean };
  /** Precognitive Defense / Greater Precognitive Defense auto-protection when unaware. */
  autoProtectUnaware?: { sourceKey: string; grantBraced?: boolean };
  /** Blessing of Vitality: intercept 1 vital wound and dismiss. */
  negateNextVitalWound?: { sourceKey: string };
  /** Blessing of Precision: reroll missed attack d20 keeping higher; dismiss on hit/crit. */
  rerollOnMiss?: { sourceKey: string; dismissOnHit: boolean };
  /** Instant Reversal -- Decision: rewind missed attack once (stamina stays spent) and dismiss. */
  rewindActionOnMiss?: { sourceKey: string };
  /** Soul of the Phoenix: resurrect at start of next turn after death. */
  phoenixResurrect?: { sourceKey: string; staminaCost: number; pending?: boolean };
  /** Armed one-shot attack enhancements (R4); all matching entries stack and consume together. */
  pendingOneShotEnhancements?: OneShotEnhancement[];
  /** Illusory Twin: 1-charge 0-defense intercept on a targeted attack, then destroys twin & dismisses. */
  illusoryTwinActive?: { sourceKey: string };
  /** Burst of Speed: waives next sprint stamina cost and dismisses. */
  freeSprint?: { sourceKey: string };
  /** Second Mind: skips manual action slot cost for 1 free/minor sustained ability. */
  autoSustain?: { sourceKey: string };
  /** Distant Chain: non-grid range annotation (+15/+30 ft) for chain abilities. */
  chainRangeBonusFt?: number;
  /** Part 3 §2.2 movement, phasing, flicker, and teleport-control state. */
  movementModes?: readonly (
    | 'fly'
    | 'hover'
    | 'swim'
    | 'climb'
    | 'burrow'
    | 'burrow_stone'
    | 'glide'
  )[];
  flightUnsteady?: boolean;
  ignoresDifficultTerrain?: boolean;
  phasing?: 'creatures' | 'creatures_and_thin_objects';
  flickerActive?: boolean;
  teleportDelayAura?: boolean;
  pushDistanceBonusFt?: number;
  gravityAnchorActive?: boolean;
  swimDefenseBonus?: number;
  grappleEscapeFree?: boolean;
  /** Time Lock -- Health / Mind snapshot armed for rewind. */
  timeLockSnapshot?: {
    mode: 'health' | 'mind';
    hp?: number;
    conditionIds?: readonly EffectId[];
    staminaCost: number;
    sourceKey: string;
  };
  /** Vital Regeneration: spend stamina at end of turn (when penalty === 0) to remove 1 vital wound. */
  vitalRegen?: { staminaCost: number; sourceKey: string };
}

export type OneShotEnhancementAppliesTo =
  | 'strike'
  | 'non_attunable_spell'
  | 'fire_ability'
  | 'magical_ability'
  | 'any_attack';

export interface OneShotEnhancement {
  readonly sourceKey: string;
  readonly appliesTo: OneShotEnhancementAppliesTo;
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

export interface PendingTurnBuff {
  triggerOn?: 'after_stasis' | 'source_turn_start';
  extraMinor?: number;
  extraStandard?: number;
  addSpeedToMovement?: boolean;
  disableMoveActions?: boolean;
  zeroMovement?: boolean;
}

export interface DprAttribution {
  baseDamage: number;
  power: number;
  extraDice: number;
  extraFlat: number;
  damagePenalties: number;
  critBonus: number;
  explosionBonus: number;
  featBonus: number;
  archetypeBonus: number;
  materialBonus: number;
  augmentBonus: number;
  buffDebuffDelta: number;
  halfOnMiss: number;
  dotDamage: number;
  zoneDamage: number;
  delayedDamage: number;
  totalDamage: number;
}

export interface TurnsPercentiles {
  min: number;
  median: number;
  p90: number;
  max: number;
}

export interface CombatantTurnDamageStats {
  turns: number;
  mean: number;
  stdDev: number;
  cvPct: number;
}

export interface TeamFightStats {
  initialTotalHp: number;
  attacks: number;
  hits: number;
  targetAttempts: number;
  actionHits: number;
  standardTargetAttempts?: number;
  standardHits?: number;
  dpr: DprAttribution;
  dprByCombatant: Record<string, DprAttribution>;
  dprByAbility: Record<string, DprAttribution>;
  roundDamageByCombatant?: Record<string, Record<number, number>>;
  standardActionCounts?: Record<string, number>;
  vitalWoundsTaken: number;
}

/** Backward-compatible extension of existing CombatSimulationResult (re-exported by combat_scenario.ts). */
export interface CombatSimulationResult {
  averageTurns: number;
  turnsPercentiles?: TurnsPercentiles;
  drawRate?: number;
  winRates: Record<string, number>;
  averageHpPercentRemaining: Record<string, number>;
  averageHitRates: Record<string, number>;
  actionHitRates: Record<string, number>;
  targetHitRates: Record<string, number>;
  standardActionHitRates?: Record<string, number>;
  averageDprByTeam?: Record<string, DprAttribution>;
  averageDprByCombatant?: Record<string, Record<string, DprAttribution>>;
  averageDprByAbility?: Record<string, Record<string, DprAttribution>>;
  damageVarianceByTeam?: Record<string, CombatantTurnDamageStats>;
  standardActionCountsByTeam?: Record<string, Record<string, number>>;
  averageVitalWoundsByTeam?: Record<string, number>;
  seed?: number;
}

/** Isolated fight-local state (zero global Creature/sheet mutations). Snapshots are deeply readonly and shared across iterations. */
export interface FightState {
  readonly snapshots: Readonly<Record<string, CombatantSnapshot>>;
  combatants: Record<string, CombatantRuntimeState>;
  teamOrder: string[];
  aliveIdsByTeam: Record<string, string[]>;
  teamStats: Record<string, TeamFightStats>;
  zones: ActiveZone[];
  delayedEffects: DelayedDamageEntry[];
  nextZoneId: number;
  nextEffectOrder: number;
  round: number;
  verbose: boolean;
  rng: SeededRng;
}

export type HitDegree = 'Miss' | 'Hit' | 'Crit';

export interface ModifierEntry {
  sourceKey: string; // Same sourceKey does not stack (largest magnitude wins)
  sourceKind:
    | 'ability'
    | 'enhancement'
    | 'condition'
    | 'feat'
    | 'archetype'
    | 'vital_wound'
    | 'stamina'
    | 'weapon_tag'
    | 'misc';
  value: number;
  maxTotal?: number;
  minTotal?: number; // Caps applied last
}

export interface DualStrikeSpec {
  primaryWeapon: WeaponSnapshot;
  secondaryWeapon: WeaponSnapshot;
  isSplitStrike: boolean;
  combinedAccuracyModifier: number;
  combinedDamageDice: DicePool;
  powerMultiplier: 0.5 | 1;
  impactMissThreshold: 0 | 5 | 8;
  critAccuracyBonus: number;
  isLightCombined: boolean;
  isSubdual: boolean;
}

export type DamageSourceBucket =
  | 'extraFlat'
  | 'feat'
  | 'archetype'
  | 'material'
  | 'augment'
  | 'buff'
  | 'misc';

export type CombatHookKind =
  | 'onAttackRoll'
  | 'onHit'
  | 'onCrit'
  | 'onMiss'
  | 'onInjury'
  | 'onTurnStart'
  | 'onTurnEnd'
  | 'onDamageTaken'
  | 'onTriggered'
  | 'onAttacked'
  | 'onBeingHit'
  | 'onMissAgainstSelf'
  | 'onHeal'
  | 'onShortRest';

export interface CombatHookEntry {
  trigger: CombatHookKind;
  effect: CombatHookEffect;
}

export type ZoneKind = 'hazard' | 'barrier' | 'aura';
export type ZoneTargetScope = 'engaged_enemies' | 'all_enemies' | 'all_allies' | 'range_band';

export interface ActiveZone {
  zoneId: string;
  name: string;
  sourceId: string;
  teamName: string;
  kind: ZoneKind;
  targetScope: ZoneTargetScope;
  rangeBand?: RangeBand;
  durationRemaining?: number;
  sustainedOrAttuned: boolean;
  hp?: number;
  maxHp?: number;
  dotDice?: DicePool;
  dotFlat?: number;
  effectsToApply?: readonly {
    effectId: EffectId;
    duration: ActiveEffectDuration;
    magnitude?: number;
  }[];
  hooks: readonly CombatHookEntry[];
  grantCoverToTeam?: boolean;
  grantConcealmentToTeam?: boolean;
  rangedStrikePenalty?: number;
  fireDestroys?: boolean;
  growsOverTime?: boolean;
  blocksMagicAbilities?: boolean;
  selfDamagePerTurn?: number;
  detonationAttack?: DelayedReactiveAttackSpec;
  requiresShadowed?: boolean;
  injuredOnly?: boolean;
  oncePerTurnPerTarget?: boolean;
  defenses?: readonly RiseDefense[];
  halfOnMiss?: boolean;
  isMagical?: boolean;
  accuracyBonus?: number;
}

export interface DelayedReactiveAttackSpec {
  readonly defenses: readonly RiseDefense[];
  readonly accuracyModifier?: number;
  readonly isArea?: boolean;
  readonly targetLimit?: number;
  readonly fullHpAccuracyBonus?: number;
  readonly doubleExtraDamage?: boolean;
  readonly isMagical?: boolean;
  readonly injuryEffectId?: EffectId;
  readonly halfOnMiss?: boolean;
  readonly enemiesOnly?: boolean;
}

export interface DelayedDamageEntry {
  entryId: string;
  sourceId: string;
  sourceTeamName: string;
  targetId: string;
  turnsRemaining: number;
  tickOn: 'source_turn_start' | 'source_turn_end' | 'target_turn_end';
  dice?: DicePool;
  flat?: number;
  isSubdual?: boolean;
  sourceBucket: DamageSourceBucket;
  reactiveAttack?: DelayedReactiveAttackSpec;
  effectsToApply?: readonly {
    effectId: EffectId;
    duration: ActiveEffectDuration;
    magnitude?: number;
  }[];
}

/** Serializable hook payloads targeted by Phase 5 compiler (zero closures). */
export type CombatHookEffect =
  | {
      kind: 'apply_effect';
      effectId: EffectId;
      duration: ActiveEffectDuration;
      value?: number;
      targetTag?: string;
      injuredOnly?: boolean;
      self?: boolean;
    }
  | {
      kind: 'extra_damage';
      dice?: DicePool;
      flat?: number;
      source: Exclude<DamageSourceBucket, 'extraFlat'>;
    }
  | { kind: 'expand_explosion'; minDie: number; scope: 'first' | 'bonus' | 'both' }
  | { kind: 'crit_accuracy'; bonus: number; sourceKey: string }
  | { kind: 'repeat_attack'; accuracyPenalty?: number }
  | {
      kind: 'dot';
      effectId: 'bleed' | 'burn' | 'corrode' | 'poisoned';
      dice: DicePool;
      flat?: number;
      duration?: ActiveEffectDuration;
      doubleOnCrit: boolean;
    }
  | { kind: 'modify_stamina'; delta: number; isCost: boolean }
  | {
      kind: 'delayed_damage';
      turns: number;
      tickOn: 'source_turn_start' | 'source_turn_end' | 'target_turn_end';
      dice?: DicePool;
      flat?: number;
      isSubdual?: boolean;
      sourceBucket: DamageSourceBucket;
      reactiveAttack?: DelayedReactiveAttackSpec;
    }
  | {
      kind: 'delayed_action_buff';
      triggerOn: 'after_stasis' | 'source_turn_start';
      extraMinor?: number;
      extraStandard?: number;
      addSpeedToMovement?: boolean;
      disableMoveActions?: boolean;
      zeroMovement?: boolean;
    }
  | { kind: 'spawn_zone'; zone: Omit<ActiveZone, 'zoneId' | 'sourceId' | 'teamName'> }
  | { kind: 'heal'; dice?: DicePool; flat?: number; self?: boolean }
  | { kind: 'remove_vital_wound'; count: number; self?: boolean }
  | { kind: 'grant_action'; slot: 'standard' | 'move' | 'minor' | 'bonus_attack'; count: number }
  | { kind: 'modify_speed'; delta: number; duration: ActiveEffectDuration; turns?: number }
  | {
      kind: 'retaliate';
      damageDice?: DicePool;
      damageFlat?: number;
      isMagical?: boolean;
      defenses?: RiseDefense[];
      halfOnMiss?: boolean;
      oncePerTurn?: boolean;
      sourceKey?: string;
    }
  | {
      kind: 'arm_negate_magic_attacks';
      charges: number;
      sourceKey: string;
      onHitOnly?: boolean;
    }
  | {
      kind: 'arm_auto_protect_unaware';
      sourceKey: string;
      grantBraced?: boolean;
    }
  | {
      kind: 'arm_negate_next_vital_wound';
      sourceKey: string;
    }
  | {
      kind: 'arm_reroll_on_miss';
      sourceKey: string;
      dismissOnHit: boolean;
    }
  | {
      kind: 'arm_rewind_action_on_miss';
      sourceKey: string;
    }
  | {
      kind: 'arm_phoenix_resurrect';
      sourceKey: string;
      staminaCost: number;
    }
  | ({ kind: 'arm_one_shot_enhancement' } & OneShotEnhancement)
  | { kind: 'arm_illusory_twin'; sourceKey: string }
  | { kind: 'arm_free_sprint'; sourceKey: string }
  | { kind: 'arm_auto_sustain'; sourceKey: string }
  | {
      kind: 'arm_time_lock';
      mode: 'health' | 'mind';
      staminaCost: number;
      sourceKey: string;
    }
  | {
      kind: 'arm_vital_regen';
      staminaCost: number;
      sourceKey: string;
    }
  | {
      kind: 'conditional_cleanse';
      mode: 'roll_d10' | 'auto_by_tag';
      removeCount?: number; // default 1; roll_d10: >=7 removes 1, 10 removes 2
      tags?: readonly string[]; // e.g. ['compulsion', 'emotion']
    }
  | {
      kind: 'prevent_next_condition';
      dismissSourceKey: string;
    }
  | {
      kind: 'bleed_equal_to_damage';
      duration: ActiveEffectDuration;
    }
  | {
      kind: 'dispel_effect';
      dispelMode: 'suppress' | 'end';
      affectsCurses?: boolean;
      affectsTargetScope?: 'random_active_magic' | 'all_sustained';
    }
  | {
      kind: 'damage_reduction';
      damageMultiplierTaken?: 0.5;
      missChanceValue?: 0.2 | 0.5;
      missChanceScope?: 'all_attacks' | 'targeted_attacks';
      missChanceRequiresShadowed?: boolean;
      missChanceBypassedByVisualImmunity?: boolean;
      evasionNoMissDamage?: 'armor_or_reflex' | 'any_defense';
      grantCover?: true;
      defenseModifiers?: readonly {
        readonly defense: RiseDefense;
        readonly value: number;
        readonly sourceKind: 'enhancement' | 'condition' | 'misc';
      }[];
    };

export interface BaseActionSpec {
  readonly unitKey?: string;
  name: string;
  usageTime: ActiveAbilityUsageTime;
  cooldown: number;
  staminaCost: number;
  isMagical: boolean;
  tags: RiseAbilityDefinitionTag[];
  rank: ActiveAbilityRank;
  durationType?: ActiveAbilityDurationType;
  hooks: CombatHookEntry[];
  provenance?: 'compiled' | 'legacy';
  sourceKind:
    | 'weapon'
    | 'maneuver'
    | 'spell'
    | 'cantrip'
    | 'default'
    | 'elite_default'
    | 'material'
    | 'archetype'
    | 'feat_feature';
}

/** Secondary defense check triggered by an attack (e.g., Fake Out vs. Reflex). */
export interface ConditionalSecondaryDefense {
  readonly defense: RiseDefense;
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly extraDamagePowerPerDie?: PowerPerDieSpec;
  readonly missAccuracyPenalty?: number;
  readonly missPenaltyDuration?: ActiveEffectDuration;
  readonly hitConditionEffect?: EffectId;
  readonly triggerOn?: 'hit' | 'injury';
}

export interface AttackActionSpec extends BaseActionSpec {
  readonly kind: 'attack';
  /** 0-based index into `CombatantSnapshot.weapons` for dual-wield isolation. */
  weaponIndex?: number;
  weaponBinding?: 'explicit' | 'auto';
  requireMelee?: boolean;
  requireShield?: boolean;
  isBrawling: boolean;
  isStrike: boolean;
  isRanged: boolean;
  isProjectile: boolean;
  useHigherPower?: boolean;
  defenses: RiseDefense[];
  areaRank: number | null;
  areaShape?: 'cone' | 'radius' | 'line' | 'burst';
  areaSize?: AreaSizeCode;
  rangeStepDelta?: number;
  areaStepDelta?: number;
  forceConeArea?: boolean;
  powerAttrOverride?: 'intelligence';
  weaponAccuracy: number;
  scalingAccuracyBonus: number;
  accuracyModifier: number;
  critAccuracyBonus: number;
  /** Un-multiplied base dice (weapon dice for strikes; full DR pool for spells with powerMultiplier = 0). */
  damageDice: DicePool;
  weaponMultiplier: number;
  globalMultiplier: number;
  powerMultiplier: number;
  extraDamageDice: DicePool;
  extraDamageFlat: number;
  isIndirectDamage: boolean;
  isSubdual: boolean;
  halfOnMiss: boolean;
  impactMissThreshold: 0 | 5 | 8;
  sweepingCount: number;
  isReactive?: boolean;
  cannotDualStrike?: boolean;
  hasVerbalComponent?: boolean;
  debuffsToApply: ParsedDebuff[];
  /**
   * Optional post-roll reroll behavior composing with `rollMode`:
   * - `'lower'`: reroll and keep the lower total.
   * - `'replace_with_bonus'`: spend `rerollStaminaCost` (when affordable) and keep the reroll
   *   result as written with `+rerollAccuracyBonus` (Desperate Pierce).
   */
  rerollMode?: 'lower' | 'replace_with_bonus';
  rerollStaminaCost?: number;
  rerollAccuracyBonus?: number;
  cannotDesperateExertion?: boolean;
  /** Caps hit degree at `'Hit'` and zeroes `critCount`. */
  cannotCrit?: boolean;
  /** Suppresses d10 explosions in both AI scoring and resolution. */
  cannotExplode?: boolean;
  strikeCount?: number;
  isDualStrike?: boolean;
  extraDamageRequires?: 'unaware_or_ally' | 'prone' | 'hit_last_turn' | 'moved_straight_20ft';
  extraDamagePowerFactor?: 0.5 | 1;
  extraDamagePowerPerDie?: PowerPerDieSpec;
  conditionalMultiplier?: AttackConditionalMultiplier;
  doubleExtraIfFullyUnaware?: boolean;
  noExtraIfCritImmune?: boolean;
  conditionalExtra?: ConditionalSecondaryDefense;
}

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

export interface SelfBuffActionSpec extends BaseActionSpec {
  readonly kind: 'self_buff';
  effectsToApply: readonly {
    effectId: EffectId;
    duration: ActiveEffectDuration;
    durationRemaining?: number;
    magnitude?: number;
    targetTag?: string;
  }[];
  speedBonus?: number;
  grantedActions?: readonly ('standard' | 'move' | 'minor' | 'bonus_attack')[];
  /** Applied on use/sustain only when `hp > injuryPoint` (inclusive injured = `hp <= injuryPoint`). */
  selfDamageFractionMaxHp?: number;
  /** When true, effects only apply if post-cost `hp <= injuryPoint`. */
  requireInjured?: boolean;
  /** While grounded, grants immunity to push, fling, and teleport effects from attacks. */
  groundedAnchorImmunity?: boolean;
  /** Within 30 ft of stable ground, treated as grounded or not grounded, whichever is more beneficial. */
  groundedOptimal?: boolean;
  conditionImmunity?: readonly EffectId[];
  immunePartiallyUnaware?: boolean;
  autoResistPoison?: boolean;
  rangedDefenseBonus?: number;
  magicDefenseBonus?: number;
  weaponTagGrant?: readonly string[];
  spellRangeBonusFt?: number;
  chainRangeBonusFt?: number;
  chainBonus?: number;
  dualChoiceBuff?: readonly [EffectId, EffectId];
  ignoreVitalWoundEffect?: boolean;
  grantedStandardAction?: boolean;
  metallicWeaponAndTarget?: boolean;
  damageMultiplierTaken?: 0.5;
  missChanceValue?: 0.2 | 0.5;
  missChanceScope?: 'all_attacks' | 'targeted_attacks';
  missChanceRequiresShadowed?: boolean;
  missChanceBypassedByVisualImmunity?: boolean;
  evasionNoMissDamage?: 'armor_or_reflex' | 'any_defense';
  grantCover?: true;
  defenseModifiers?: readonly {
    readonly defense: RiseDefense;
    readonly value: number;
    readonly sourceKind: 'enhancement' | 'condition' | 'misc';
  }[];
  /** Part 3 §2.2 movement, phasing, flicker, and teleport-control fields. */
  movementModes?: readonly (
    | 'fly'
    | 'hover'
    | 'swim'
    | 'climb'
    | 'burrow'
    | 'burrow_stone'
    | 'glide'
  )[];
  flightUnsteady?: boolean;
  ignoresDifficultTerrain?: boolean;
  phasing?: 'creatures' | 'creatures_and_thin_objects';
  flickerActive?: boolean;
  teleportDelayAura?: boolean;
  pushDistanceBonusFt?: number;
  gravityAnchorActive?: boolean;
  swimDefenseBonus?: number;
  grappleEscapeFree?: boolean;
  /** Part 3 §2.3 polymorph, size-delta, and natural-weapon overlay fields. */
  sizeDelta?: -2 | -1 | 1 | 2;
  naturalWeaponOverlay?: NaturalWeaponOverlaySpec;
}

export interface ZoneActionSpec extends BaseActionSpec {
  readonly kind: 'zone';
  zone: Omit<ActiveZone, 'zoneId' | 'sourceId' | 'teamName'>;
}

export interface HealActionSpec extends BaseActionSpec {
  readonly kind: 'heal';
  dice?: DicePool;
  flat?: number;
  removeVitalWounds?: number;
  targetScope: 'self' | 'ally';
}

export type CombatActionSpec =
  | AttackActionSpec
  | SelfBuffActionSpec
  | ZoneActionSpec
  | HealActionSpec;

export function isAttackAction(action: CombatActionSpec): action is AttackActionSpec {
  return action.kind === 'attack';
}

export interface AttackResolution {
  degree: HitDegree;
  critCount: number;
  roll: D10RollResult;
  totalAccuracy: number;
  effectiveDefense: number;
  critOnlyBonus: number;
  targetDefensesHit: boolean;
  breakdown: DamageBreakdown;
  appliedEffects: EffectId[];
  triggeredInjury: boolean;
  isReactive: boolean;
  impactTriggered: boolean;
}

export type EffectId = EngineEffectId;

export type ActiveEffectDuration =
  | 'fixed'
  | 'condition'
  | 'poison'
  | 'circumstance'
  | 'attuned'
  | 'sustained'
  | 'permanent';

export interface ActiveEffect {
  instanceId: string;
  effectId: EffectId;
  sourceKey: string;
  sourceId: string;
  order: number;
  duration: ActiveEffectDuration;
  durationRemaining?: number;
  magnitude?: number;
  targetTag?: string;
  dotDice?: DicePool;
  clearsOnNextAttack?: boolean;
  anchoredToId?: string;
  /** True when the active effect originates from a magical ability (eligible for dispel/suppress). */
  isMagical?: boolean;
  /** True when the active effect is a Curse (only affected by Greater Suppress Magic / equivalent). */
  isCurse?: boolean;
  /** True while suppressed by Suppress Magic or equivalent. */
  suppressed?: boolean;
  /** Runtime combat hooks attached while this effect is active (e.g., Fire Shield retaliation). */
  hooks?: readonly CombatHookEntry[];
  /** Pure damage-reduction flags (Step 3 DR spells). */
  damageMultiplierTaken?: 0.5;
  /** Part 1 condition immunity and ranged/magic defense bonuses. */
  conditionImmunity?: readonly EffectId[];
  immunePartiallyUnaware?: boolean;
  rangedDefenseBonus?: number;
  magicDefenseBonus?: number;
  missChanceValue?: 0.2 | 0.5;
  missChanceScope?: 'all_attacks' | 'targeted_attacks';
  missChanceRequiresShadowed?: boolean;
  missChanceBypassedByVisualImmunity?: boolean;
  evasionNoMissDamage?: 'armor_or_reflex' | 'any_defense';
  grantCover?: true;
  defenseModifiers?: readonly {
    readonly defense: RiseDefense;
    readonly value: number;
    readonly sourceKind: 'enhancement' | 'condition' | 'misc';
  }[];
}

export interface ReactiveAttackContext {
  isReactive: true;
  sharedRoll?: D10RollResult;
  depth: 1;
}

export interface ReadiedReaction {
  action: AttackActionSpec;
  targetId: string;
  readiedOrder: number;
  trigger: 'enemy_enters_adjacent' | 'enemy_attacks_self' | 'enemy_acts';
}
