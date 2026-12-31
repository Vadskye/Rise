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
}

export interface DelayedDamageEntry {
  entryId: string;
  sourceId: string;
  sourceTeamName: string;
  targetId: string;
  turnsRemaining: number;
  tickOn: 'source_turn_end' | 'target_turn_end';
  dice?: DicePool;
  flat?: number;
  isSubdual?: boolean;
  sourceBucket: DamageSourceBucket;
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
      tickOn: 'source_turn_end' | 'target_turn_end';
      dice?: DicePool;
      flat?: number;
      isSubdual?: boolean;
      sourceBucket: DamageSourceBucket;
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
