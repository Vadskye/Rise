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
import type { D10RollResult, DamageBreakdown, SeededRng } from '@src/combat/dice';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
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
  readonly mundanePower: number;
  readonly magicalPower: number;
  readonly defenses: Readonly<Record<RiseDefense, number>>;
  readonly weaponDiceIncrement: number;
  readonly vitalRollsBonus: number;
  readonly speed: number;
  readonly tagDefenses: TagDefenseMap;
  readonly weapons: readonly WeaponSnapshot[];
  readonly actions: readonly AttackActionSpec[];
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
  targetId?: string;
}

export interface CombatantRuntimeState {
  hp: number;
  vitalWounds: VitalWoundState;
  stamina: StaminaState;
  attunements: AttunementEntry[];
  sustainedAbilityNames: string[];
  cooldowns: Record<string, number>;
  effects: ActiveEffect[];
  rangeBand: RangeBand;
  engagedWithIds: string[];
  turnActions: { standard: boolean; move: boolean; minor: boolean; elite: boolean };
  readiedReaction?: ReadiedReaction;
  defeated: boolean;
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
  buffDebuffDelta: number;
  halfOnMiss: number;
  totalDamage: number;
}

export interface TeamFightStats {
  initialTotalHp: number;
  attacks: number;
  hits: number;
  targetAttempts: number;
  actionHits: number;
  dpr: DprAttribution;
  vitalWoundsTaken: number;
}

/** Backward-compatible extension of existing CombatSimulationResult (re-exported by combat_scenario.ts). */
export interface CombatSimulationResult {
  averageTurns: number;
  winRates: Record<string, number>;
  averageHpPercentRemaining: Record<string, number>;
  averageHitRates: Record<string, number>;
  actionHitRates: Record<string, number>;
  targetHitRates: Record<string, number>;
  averageDprByTeam?: Record<string, DprAttribution>;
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

export type CombatHookKind =
  | 'onAttackRoll'
  | 'onHit'
  | 'onCrit'
  | 'onMiss'
  | 'onInjury'
  | 'onTurnStart'
  | 'onTurnEnd'
  | 'onDamageTaken'
  | 'onTriggered';

/** Serializable hook payloads targeted by Phase 5 compiler (zero closures). */
export type CombatHookEffect =
  | {
      kind: 'apply_effect';
      effectId: EffectId;
      duration: ActiveEffectDuration;
      value?: number;
      injuredOnly?: boolean;
      self?: boolean;
    }
  | {
      kind: 'extra_damage';
      dice?: DicePool;
      flat?: number;
      source: 'feat' | 'archetype' | 'buff' | 'misc';
    }
  | { kind: 'expand_explosion'; minDie: number; scope: 'first' | 'bonus' | 'both' }
  | { kind: 'crit_accuracy'; bonus: number; sourceKey: string }
  | { kind: 'repeat_attack'; accuracyPenalty?: number }
  | { kind: 'dot'; effectId: 'bleed' | 'burn' | 'corrode'; dice: DicePool; doubleOnCrit: boolean }
  | { kind: 'modify_stamina'; delta: number; isCost: boolean };

export interface AttackActionSpec {
  name: string;
  usageTime: ActiveAbilityUsageTime;
  isMagical: boolean;
  isBrawling: boolean;
  isStrike: boolean;
  isRanged: boolean;
  isProjectile: boolean;
  useHigherPower?: boolean;
  defenses: RiseDefense[];
  areaRank: number | null;
  tags: RiseAbilityDefinitionTag[];
  rank: ActiveAbilityRank;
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
  cooldown: number;
  staminaCost: number;
  durationType?: ActiveAbilityDurationType;
  debuffsToApply: ParsedDebuff[];
  hooks: { trigger: CombatHookKind; effect: CombatHookEffect }[];
  sourceKind: 'weapon' | 'maneuver' | 'spell' | 'cantrip' | 'default' | 'elite_default';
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

export type EffectId =
  | 'braced'
  | 'shielded'
  | 'fortified'
  | 'empowered'
  | 'focused'
  | 'honed'
  | 'maximized'
  | 'primed'
  | 'steeled'
  | 'bleed'
  | 'burn'
  | 'corrode'
  | 'confused'
  | 'dazed'
  | 'dazzled'
  | 'distracted'
  | 'exposed'
  | 'frightened'
  | 'goaded'
  | 'grappled'
  | 'panicked'
  | 'prone'
  | 'sickened'
  | 'slowed'
  | 'unaware'
  | 'unconscious'
  | 'unsteady';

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
  dotDice?: DicePool;
  clearsOnNextAttack?: boolean;
  anchoredToId?: string;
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
