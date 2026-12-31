import type { ActiveAbilityUsageTime } from '@src/abilities/active_abilities';
import {
  computeDamageBreakdown,
  computeTotalAccuracy,
  evaluateOutcome,
  evaluateTagDefenses,
  floorAwayFromZero,
  resolveDefense,
  rollSharedBaseDamage,
} from '@src/combat/combat_math';
import type {
  ActiveEffect,
  AttackActionSpec,
  AttackResolution,
  AttunementEntry,
  CombatantRuntimeState,
  CombatantSnapshot,
  D10RollResult,
  ExplosionPredicate,
  FightState,
  ModifierEntry,
  ReactiveAttackContext,
  ReadiedReaction,
  StaminaPolicy,
  StaminaState,
} from '@src/combat/combat_types';
import { createSeededRng, rollD10WithPredicate } from '@src/combat/dice';
import { applyDamageToCombatant, getVitalWoundModifiers } from '@src/combat/vital_wounds';
import type { RiseDefense } from '@src/core_mechanics/attributes';

export type TurnActionUsageTime = ActiveAbilityUsageTime | 'move' | 'free';

export interface ReactiveAttackExecutionResult {
  blockedByChaining: boolean;
  sharedRoll?: D10RollResult;
  resolutions: Record<string, AttackResolution>;
  defeatedIds: string[];
}

const DESPERATE_EXERTION_LOSS = 2;
const REACTIVE_SUPPRESSED_EFFECTS = new Set<ActiveEffect['effectId']>([
  'empowered',
  'focused',
  'maximized',
  'primed',
]);

let activeReactiveDepth = 0;

function hasEffect(combatant: CombatantRuntimeState, effectId: ActiveEffect['effectId']): boolean {
  return combatant.effects.some((e) => e.effectId === effectId);
}

/**
 * Computes the Rise stamina penalty (resources.tex L24-30):
 * 0 when current >= 0, -1..-4 when current is -1..-4, capped at -4 at <= -5 (unconscious).
 */
export function computeStaminaPenalty(current: number): number {
  if (current >= 0) {
    return 0;
  }
  return Math.max(-4, current);
}

/**
 * Checks whether a stamina *cost* may be paid under the given StaminaPolicy.
 * Paying a cost that drops stamina to <= -5 is always forbidden (resources.tex L30).
 * Monsters have effectiveMax === 0 and stamina never regenerates during combat.
 */
export function canPayStaminaCost(
  stamina: StaminaState,
  cost: number,
  policy: StaminaPolicy = 'spendToHalf',
  reserve: number = 0,
): boolean {
  if (cost <= 0) {
    return true;
  }

  const after = stamina.current - cost;
  // Cannot spend stamina as a cost if it would cause unconsciousness (<= -5).
  if (after <= -5) {
    return false;
  }

  switch (policy) {
    case 'spendNone':
      return false;
    case 'spendToHalf':
      return after >= Math.ceil(stamina.effectiveMax / 2);
    case 'spendToZero':
      return after >= 0;
    case 'reserve':
      return after >= reserve;
    case 'burnNegative':
      return after >= -4;
  }
}

/**
 * Checks whether Desperate Exertion (non-cost -2 stamina post-resolution) is permitted
 * under the active StaminaPolicy and allowFlag.
 * 'burnNegative' allows dropping to -5 because Desperate Exertion is not a cost.
 */
export function canUseDesperateExertion(
  stamina: StaminaState,
  policy: StaminaPolicy = 'spendToHalf',
  allowFlag?: boolean,
  reserve: number = 0,
): boolean {
  if (policy === 'spendNone' || allowFlag === false) {
    return false;
  }

  const after = stamina.current - DESPERATE_EXERTION_LOSS;
  switch (policy) {
    case 'spendToHalf':
      return after >= Math.ceil(stamina.effectiveMax / 2);
    case 'spendToZero':
      return after >= 0;
    case 'reserve':
      return after >= reserve;
    case 'burnNegative':
      return after >= -5;
  }
}

/**
 * Pays a stamina cost on a combatant, updating current stamina and penalty.
 * Returns false without mutating state if the cost would drop stamina to <= -5.
 */
export function spendStaminaCost(combatant: CombatantRuntimeState, cost: number): boolean {
  if (cost < 0) {
    throw new Error(`Stamina cost cannot be negative, got ${cost}`);
  }
  if (cost === 0) {
    return true;
  }
  if (combatant.stamina.current - cost <= -5) {
    return false;
  }

  combatant.stamina.current -= cost;
  combatant.stamina.penalty = computeStaminaPenalty(combatant.stamina.current);
  return true;
}

/**
 * Applies a non-cost stamina loss (e.g. Desperate Exertion -2 or Subdual -3).
 * Allowed to drop to <= -5, which inflicts the unconscious marker and marks defeated = true.
 */
export function applyNonCostStaminaLoss(
  combatant: CombatantRuntimeState,
  amount: number,
): { unconscious: boolean } {
  if (amount < 0) {
    throw new Error(`Stamina loss amount cannot be negative, got ${amount}`);
  }

  combatant.stamina.current -= amount;
  combatant.stamina.penalty = computeStaminaPenalty(combatant.stamina.current);

  const unconscious = combatant.stamina.current <= -5;
  if (unconscious) {
    if (!hasEffect(combatant, 'unconscious')) {
      const nextOrder =
        combatant.effects.reduce((max, effect) => Math.max(max, effect.order), 0) + 1;
      combatant.effects.push({
        instanceId: 'unconscious:stamina',
        effectId: 'unconscious',
        sourceKey: 'stamina_exhaustion',
        sourceId: 'stamina',
        order: nextOrder,
        duration: 'condition',
      });
    }
    combatant.defeated = true;
  }

  return { unconscious };
}

/**
 * Resets a combatant's per-turn action budget.
 */
export function resetTurnActions(combatant: CombatantRuntimeState, elite: boolean): void {
  combatant.turnActions = {
    standard: true,
    move: true,
    minor: true,
    elite,
  };
  if (combatant.pendingTurnBuffs && combatant.pendingTurnBuffs.length > 0) {
    const inStasis = combatant.effects.some((e) => e.effectId === 'stasis');
    const remaining = [];
    for (const buff of combatant.pendingTurnBuffs) {
      if (buff.triggerOn === 'after_stasis' && inStasis) {
        remaining.push(buff);
        continue;
      }
      if (buff.extraMinor && buff.extraMinor > 0) {
        combatant.turnActions.minor = true;
      }
      if (buff.extraStandard && buff.extraStandard > 0) {
        combatant.turnActions.standard = true;
        combatant.bonusAttacksRemaining += buff.extraStandard;
      }
      if (buff.disableMoveActions) {
        combatant.turnActions.move = false;
      }
    }
    combatant.pendingTurnBuffs = remaining.length > 0 ? remaining : undefined;
  }
}

/**
 * Consumes a turn action for the given usageTime. Free actions are unlimited.
 */
export function consumeTurnAction(
  combatant: CombatantRuntimeState,
  usageTime: TurnActionUsageTime,
): boolean {
  switch (usageTime) {
    case 'standard':
      if (!combatant.turnActions.standard) {
        return false;
      }
      combatant.turnActions.standard = false;
      return true;
    case 'move':
      if (!combatant.turnActions.move) {
        return false;
      }
      combatant.turnActions.move = false;
      return true;
    case 'minor':
      if (!combatant.turnActions.minor) {
        return false;
      }
      combatant.turnActions.minor = false;
      return true;
    case 'free':
      return true;
    case 'elite':
      if (!combatant.turnActions.elite) {
        return false;
      }
      combatant.turnActions.elite = false;
      return true;
    default:
      return false;
  }
}

/**
 * Consumes the actor's standard action to ready a reaction (Combat.tex L729-739).
 */
export function readyReaction(
  state: FightState,
  actorId: string,
  readied: Omit<ReadiedReaction, 'readiedOrder'>,
): boolean {
  const actor = state.combatants[actorId];
  if (!actor || actor.defeated) {
    return false;
  }
  if (!consumeTurnAction(actor, 'standard')) {
    return false;
  }

  actor.readiedReaction = {
    ...readied,
    readiedOrder: state.nextEffectOrder++,
  };
  return true;
}

/**
 * Initializes deterministic non-grid positioning for all combatants in a fight.
 */
export function initializePositioning(state: FightState): void {
  for (const combatant of Object.values(state.combatants)) {
    combatant.rangeBand = 'short';
    combatant.engagedWithIds = [];
  }
}

/**
 * Spends a move action to stand up from prone unless grappled.
 */
export function tryStandUpFromProne(state: FightState, actorId: string): boolean {
  const actor = state.combatants[actorId];
  if (!actor || actor.defeated) {
    return false;
  }
  if (!hasEffect(actor, 'prone') || hasEffect(actor, 'grappled')) {
    return false;
  }
  if (!consumeTurnAction(actor, 'move')) {
    return false;
  }

  actor.effects = actor.effects.filter((effect) => effect.effectId !== 'prone');
  return true;
}

/**
 * Engages a melee target, spending a move action whenever the target is not already engaged
 * (both on turn 1 and when re-engaging after a previous target is defeated).
 */
export function tryEngageMeleeTarget(
  state: FightState,
  actorId: string,
  targetId: string,
): boolean {
  if (actorId === targetId) {
    return false;
  }

  const actor = state.combatants[actorId];
  const target = state.combatants[targetId];
  if (!actor || !target || actor.defeated || target.defeated) {
    return false;
  }

  if (actor.engagedWithIds.includes(targetId)) {
    if (!target.engagedWithIds.includes(actorId)) {
      target.engagedWithIds.push(actorId);
    }
    actor.rangeBand = 'adjacent';
    target.rangeBand = 'adjacent';
    return true;
  }

  if (!consumeTurnAction(actor, 'move')) {
    return false;
  }

  actor.engagedWithIds.push(targetId);
  if (!target.engagedWithIds.includes(actorId)) {
    target.engagedWithIds.push(actorId);
  }
  actor.rangeBand = 'adjacent';
  target.rangeBand = 'adjacent';
  return true;
}

/**
 * Removes a defeated combatant from all engagement lists and restores unengaged
 * surviving combatants from 'adjacent' back to 'short'.
 */
export function clearEngagementOnDefeat(state: FightState, defeatedId: string): void {
  for (const [id, combatant] of Object.entries(state.combatants)) {
    if (id === defeatedId) {
      combatant.engagedWithIds = [];
      continue;
    }

    if (combatant.engagedWithIds.includes(defeatedId)) {
      combatant.engagedWithIds = combatant.engagedWithIds.filter(
        (engagedId) => engagedId !== defeatedId,
      );
      if (combatant.engagedWithIds.length === 0 && combatant.rangeBand === 'adjacent') {
        combatant.rangeBand = 'short';
      }
    }
  }
}

/**
 * Equipment.tex L353: Projectile weapons take -4 accuracy only against adjacent targets.
 */
export function isProjectilePenaltyActive(
  attacker: CombatantRuntimeState,
  targetId: string,
): boolean {
  return attacker.engagedWithIds.includes(targetId);
}

/**
 * Reference.tex L298: Prone targets gain +4 defenses against ranged attacks from non-adjacent attackers.
 */
export function isProneRangedBonusActive(
  attacker: CombatantRuntimeState,
  target: CombatantRuntimeState,
  targetId: string,
  action: Pick<AttackActionSpec, 'isRanged'>,
): boolean {
  return (
    action.isRanged && hasEffect(target, 'prone') && !attacker.engagedWithIds.includes(targetId)
  );
}

/**
 * Returns total attunement points currently invested by a combatant (including locked deep attunements).
 */
export function getUsedAttunementPoints(combatant: CombatantRuntimeState): number {
  let total = 0;
  for (const entry of combatant.attunements) {
    total += entry.points;
  }
  return total;
}

/**
 * Attunes a combatant to an ability (Combat.tex L1277-1297).
 * Enforces single instance per abilityName and point budget <= snapshot.maxAttunementPoints.
 */
export function attuneAbility(
  combatant: CombatantRuntimeState,
  snapshot: CombatantSnapshot,
  entry: AttunementEntry,
): boolean {
  if (combatant.attunements.some((existing) => existing.abilityName === entry.abilityName)) {
    return false;
  }
  if (getUsedAttunementPoints(combatant) + entry.points > snapshot.maxAttunementPoints) {
    return false;
  }

  combatant.attunements.push({
    ...entry,
    lockedUntilShortRest: entry.deep || entry.lockedUntilShortRest,
  });
  return true;
}

/**
 * Releases an attunement by abilityName.
 * Deep attunements locked until a short rest cannot be released mid-fight to refund points.
 */
export function releaseAttunement(combatant: CombatantRuntimeState, abilityName: string): boolean {
  const index = combatant.attunements.findIndex((entry) => entry.abilityName === abilityName);
  if (index === -1) {
    return false;
  }
  if (combatant.attunements[index].lockedUntilShortRest) {
    return false;
  }

  combatant.attunements.splice(index, 1);
  return true;
}

/**
 * Processes sustained abilities at turn start (Combat.tex L1315-1325).
 * Auto-dismisses any sustained ability whose action cannot or will not be paid,
 * returning the dismissed ability names.
 */
export function processSustainAtTurnStart(
  combatant: CombatantRuntimeState,
  sustainedUsage: Record<string, 'minor' | 'standard'>,
  shouldKeep?: (abilityName: string) => boolean,
): string[] {
  const kept: string[] = [];
  const dismissed: string[] = [];
  let usedAutoSustain = false;

  for (const abilityName of combatant.sustainedAbilityNames) {
    const usage = sustainedUsage[abilityName];
    const wantsKeep = shouldKeep ? shouldKeep(abilityName) : true;
    if (!usage || !wantsKeep) {
      dismissed.push(abilityName);
      continue;
    }
    if (combatant.autoSustain && !usedAutoSustain && usage === 'minor') {
      usedAutoSustain = true;
      kept.push(abilityName);
      continue;
    }
    if (!consumeTurnAction(combatant, usage)) {
      dismissed.push(abilityName);
      continue;
    }
    kept.push(abilityName);
  }

  combatant.sustainedAbilityNames = kept;
  if (dismissed.length > 0) {
    const dismissedSet = new Set(dismissed);
    combatant.effects = combatant.effects.filter(
      (effect) => !(effect.duration === 'sustained' && dismissedSet.has(effect.sourceKey)),
    );
  }

  return dismissed;
}

/**
 * Waives the stamina cost of the next `sprint` when `freeSprint` (Burst of Speed) is armed,
 * consuming and dismissing the source attunement.
 */
export function consumeFreeSprintIfArmed(combatant: CombatantRuntimeState): boolean {
  if (!combatant.freeSprint) {
    return false;
  }
  const { sourceKey } = combatant.freeSprint;
  const lowerKey = sourceKey.toLowerCase();
  const bareName = sourceKey.includes(':')
    ? sourceKey.slice(sourceKey.indexOf(':') + 1)
    : sourceKey;
  const lowerBare = bareName.toLowerCase();
  combatant.freeSprint = undefined;
  combatant.attunements = combatant.attunements.filter(
    (a) => a.abilityName.toLowerCase() !== lowerKey && a.abilityName.toLowerCase() !== lowerBare,
  );
  combatant.sustainedAbilityNames = combatant.sustainedAbilityNames.filter((n) => n !== sourceKey);
  combatant.effects = combatant.effects.filter(
    (e) => e.sourceKey !== sourceKey && !e.sourceKey.startsWith(`${sourceKey}:`),
  );
  return true;
}

/**
 * Strips reactive-prohibited modifiers from an attack action (no Sweeping extra targets).
 */
export function sanitizeReactiveAction(action: AttackActionSpec): AttackActionSpec {
  return {
    ...action,
    sweepingCount: 0,
    tags: [...action.tags],
    defenses: [...action.defenses],
    debuffsToApply: [...action.debuffsToApply],
    hooks: [...action.hooks],
  };
}

export function getAttackerReactiveModifiers(
  attacker: CombatantRuntimeState,
  targetId: string,
  action: AttackActionSpec,
): {
  accuracyModifiers: ModifierEntry[];
  damagePenalties: number;
  explosionSuppressed: boolean;
  isDistracted: boolean;
  isDazzled: boolean;
  cannotTarget: boolean;
} {
  const accuracyModifiers: ModifierEntry[] = [];
  let damagePenalties = 0;
  let explosionSuppressed = false;
  let isDistracted = false;
  let isDazzled = false;
  let cannotTarget = false;

  const vwMods = getVitalWoundModifiers(attacker.vitalWounds.wounds);
  if (vwMods.accuracy !== 0) {
    accuracyModifiers.push({
      sourceKey: 'vital_wounds_accuracy',
      sourceKind: 'vital_wound',
      value: vwMods.accuracy,
    });
  }

  if (attacker.stamina.penalty < 0) {
    accuracyModifiers.push({
      sourceKey: 'stamina_penalty',
      sourceKind: 'stamina',
      value: attacker.stamina.penalty,
    });
  }

  if (action.isProjectile && isProjectilePenaltyActive(attacker, targetId)) {
    accuracyModifiers.push({
      sourceKey: 'projectile_engaged',
      sourceKind: 'weapon_tag',
      value: -4,
    });
  }

  if (attacker.quarry?.targetId === targetId) {
    accuracyModifiers.push({
      sourceKey: 'quarry_mark',
      sourceKind: 'ability',
      value: attacker.quarry.accuracyBonus,
    });
  }

  for (const effect of attacker.effects) {
    // Reactive attacks never benefit from empowered/focused/maximized/primed (Glossary.tex L599).
    if (REACTIVE_SUPPRESSED_EFFECTS.has(effect.effectId)) {
      continue;
    }

    const boundSource = effect.anchoredToId ?? effect.sourceId;
    switch (effect.effectId) {
      case 'sickened':
        explosionSuppressed = true;
        if (effect.magnitude !== undefined && effect.magnitude !== 0) {
          damagePenalties -= Math.abs(effect.magnitude);
        }
        break;
      case 'unsteady':
        accuracyModifiers.push({
          sourceKey: 'unsteady',
          sourceKind: 'condition',
          value: -2,
        });
        break;
      case 'frightened':
        if (boundSource === targetId) {
          accuracyModifiers.push({
            sourceKey: 'fear_accuracy',
            sourceKind: 'condition',
            value: -2,
          });
        }
        break;
      case 'panicked':
        if (boundSource === targetId) {
          cannotTarget = true;
        }
        break;
      case 'goaded':
        if (boundSource !== targetId) {
          accuracyModifiers.push({
            sourceKey: 'goaded',
            sourceKind: 'condition',
            value: -2,
          });
        }
        break;
      case 'distracted':
        isDistracted = true;
        break;
      case 'dazzled':
        isDazzled = true;
        break;
      default:
        break;
    }
  }

  return {
    accuracyModifiers,
    damagePenalties,
    explosionSuppressed,
    isDistracted,
    isDazzled,
    cannotTarget,
  };
}

function getTargetReactiveDefenseModifiers(
  attacker: CombatantRuntimeState,
  target: CombatantRuntimeState,
  targetId: string,
  action: AttackActionSpec,
): {
  defenseModifiers: ModifierEntry[];
  perDefenseModifiers: Partial<Record<RiseDefense, ModifierEntry[]>>;
  isSteeled: boolean;
} {
  const defenseModifiers: ModifierEntry[] = [];
  const perDefenseModifiers: Partial<Record<RiseDefense, ModifierEntry[]>> = {};
  let isSteeled = false;

  const pushDefense = (defense: RiseDefense, entry: ModifierEntry): void => {
    const list = perDefenseModifiers[defense];
    if (list) {
      list.push(entry);
    } else {
      perDefenseModifiers[defense] = [entry];
    }
  };

  const vwMods = getVitalWoundModifiers(target.vitalWounds.wounds);
  if (vwMods.defenses !== 0) {
    defenseModifiers.push({
      sourceKey: 'vital_wounds_defenses',
      sourceKind: 'vital_wound',
      value: vwMods.defenses,
    });
  }
  if (vwMods.brawn !== 0) {
    pushDefense('brawn', {
      sourceKey: 'vital_wounds_brawn',
      sourceKind: 'vital_wound',
      value: vwMods.brawn,
    });
  }
  if (vwMods.fortitude !== 0) {
    pushDefense('fortitude', {
      sourceKey: 'vital_wounds_fortitude',
      sourceKind: 'vital_wound',
      value: vwMods.fortitude,
    });
  }
  if (vwMods.reflex !== 0) {
    pushDefense('reflex', {
      sourceKey: 'vital_wounds_reflex',
      sourceKind: 'vital_wound',
      value: vwMods.reflex,
    });
  }
  if (vwMods.mental !== 0) {
    pushDefense('mental', {
      sourceKey: 'vital_wounds_mental',
      sourceKind: 'vital_wound',
      value: vwMods.mental,
    });
  }

  for (const effect of target.effects) {
    switch (effect.effectId) {
      case 'exposed':
        defenseModifiers.push({
          sourceKey: 'exposed',
          sourceKind: 'condition',
          value: -4,
        });
        break;
      case 'unaware':
        defenseModifiers.push({
          sourceKey: 'unaware_or_unsteady',
          sourceKind: 'condition',
          value: -4,
        });
        break;
      case 'unsteady':
        pushDefense('armor_defense', {
          sourceKey: 'unaware_or_unsteady',
          sourceKind: 'condition',
          value: -2,
        });
        pushDefense('brawn', {
          sourceKey: 'unaware_or_unsteady',
          sourceKind: 'condition',
          value: -2,
        });
        pushDefense('reflex', {
          sourceKey: 'unaware_or_unsteady',
          sourceKind: 'condition',
          value: -2,
        });
        break;
      case 'dazed':
      case 'confused':
        defenseModifiers.push({
          sourceKey: 'dazed_or_confused',
          sourceKind: 'condition',
          value: -2,
        });
        break;
      case 'grappled':
        pushDefense('armor_defense', {
          sourceKey: 'grappled',
          sourceKind: 'condition',
          value: -2,
        });
        pushDefense('reflex', {
          sourceKey: 'grappled',
          sourceKind: 'condition',
          value: -2,
        });
        break;
      case 'prone':
        pushDefense('armor_defense', {
          sourceKey: 'prone_penalty',
          sourceKind: 'condition',
          value: -2,
        });
        pushDefense('reflex', {
          sourceKey: 'prone_penalty',
          sourceKind: 'condition',
          value: -2,
        });
        break;
      case 'slowed':
        pushDefense('armor_defense', {
          sourceKey: 'slowed',
          sourceKind: 'condition',
          value: -2,
        });
        pushDefense('reflex', {
          sourceKey: 'slowed',
          sourceKind: 'condition',
          value: -2,
        });
        break;
      case 'frightened':
        pushDefense('mental', {
          sourceKey: 'fear_mental',
          sourceKind: 'condition',
          value: -2,
        });
        break;
      case 'panicked':
        pushDefense('mental', {
          sourceKey: 'fear_mental',
          sourceKind: 'condition',
          value: -4,
        });
        break;
      case 'steeled':
        isSteeled = true;
        break;
      default:
        break;
    }
  }

  if (isProneRangedBonusActive(attacker, target, targetId, action)) {
    defenseModifiers.push({
      sourceKey: 'prone_ranged_cover',
      sourceKind: 'condition',
      value: 4,
    });
  }

  return { defenseModifiers, perDefenseModifiers, isSteeled };
}

/**
 * Executes a reactive attack (Glossary.tex L598-604, Combat.tex L729-739).
 * - Blocks reactive-on-reactive chaining (ctx.depth !== 1 or nested reactive execution).
 * - Strips Sweeping extra targets (restricts to single primary target when sweepingCount > 0 && areaRank === null).
 * - Suppresses empowered/focused/maximized/primed buffs and never uses Desperate Exertion.
 * - Shares one D10RollResult and one base damage roll across multi-target same-ability reactions.
 */
export function executeReactiveAttack(
  state: FightState,
  attackerId: string,
  targetIds: readonly string[],
  action: AttackActionSpec,
  ctx: ReactiveAttackContext,
): ReactiveAttackExecutionResult {
  if ((ctx.depth as number) !== 1 || activeReactiveDepth > 0) {
    return { blockedByChaining: true, resolutions: {}, defeatedIds: [] };
  }

  const attacker = state.combatants[attackerId];
  const attackerSnapshot = state.snapshots[attackerId];
  if (!attacker || !attackerSnapshot || attacker.defeated) {
    return { blockedByChaining: false, resolutions: {}, defeatedIds: [] };
  }

  const sanitized = sanitizeReactiveAction(action);
  // Restrict Sweeping non-area attacks to a single primary target.
  const restrictedTargetIds =
    action.sweepingCount > 0 && action.areaRank === null ? targetIds.slice(0, 1) : targetIds;

  const validTargetIds = restrictedTargetIds.filter((id) => {
    const target = state.combatants[id];
    const snapshot = state.snapshots[id];
    return Boolean(target && snapshot && !target.defeated);
  });

  if (validTargetIds.length === 0) {
    return { blockedByChaining: false, resolutions: {}, defeatedIds: [] };
  }

  activeReactiveDepth += 1;
  try {
    const explosionSuppressed = hasEffect(attacker, 'sickened');
    const reactivePredicate: ExplosionPredicate = {
      firstDie: (roll) => roll === 10,
      bonusDie: (roll) => roll === 10,
      maxExplosions: 2,
      suppressed: explosionSuppressed,
    };

    let sharedRoll: D10RollResult;
    if (ctx.sharedRoll) {
      sharedRoll = ctx.sharedRoll;
    } else {
      sharedRoll = rollD10WithPredicate(state.rng, reactivePredicate);
      if (hasEffect(attacker, 'distracted')) {
        const secondRoll = rollD10WithPredicate(state.rng, reactivePredicate);
        if (secondRoll.total < sharedRoll.total) {
          sharedRoll = secondRoll;
        }
      }
    }

    const baseDamageRoll = rollSharedBaseDamage(
      sanitized.damageDice,
      sanitized.extraDamageDice,
      sanitized.weaponMultiplier,
      sanitized.globalMultiplier,
      state.rng,
      {
        maximized: false,
        isIndirectDamage: sanitized.isIndirectDamage,
      },
    );

    // Falls back to 0 Strength when a snapshot fixture omits `strength`.
    const rawPower =
      sanitized.hybridPowerStrengthFactor !== undefined
        ? attackerSnapshot.magicalPower +
          Math.floor((attackerSnapshot.strength ?? 0) * sanitized.hybridPowerStrengthFactor)
        : sanitized.useHigherPower
          ? Math.max(attackerSnapshot.mundanePower, attackerSnapshot.magicalPower)
          : sanitized.isMagical
            ? attackerSnapshot.magicalPower
            : attackerSnapshot.mundanePower;
    const powerBonus = floorAwayFromZero(rawPower * sanitized.powerMultiplier);

    const normalizedTags = sanitized.tags.map((tag) => tag.toLowerCase());
    const resolutions: Record<string, AttackResolution> = {};
    const defeatedIds: string[] = [];

    for (const targetId of validTargetIds) {
      const target = state.combatants[targetId];
      const targetSnapshot = state.snapshots[targetId];
      const attackerMods = getAttackerReactiveModifiers(attacker, targetId, sanitized);
      if (attackerMods.cannotTarget) {
        continue;
      }

      const sickenedPenalty =
        attackerMods.explosionSuppressed && attackerMods.damagePenalties === 0
          ? -attackerSnapshot.rank
          : attackerMods.damagePenalties;

      const mundaneNonProjectileBonus =
        !sanitized.isMagical && !sanitized.isProjectile
          ? (attackerSnapshot.mundaneNonProjectileAccuracy ?? 0)
          : 0;
      const baseAccuracy =
        (sanitized.isBrawling ? attackerSnapshot.brawlingAccuracy : attackerSnapshot.baseAccuracy) +
        mundaneNonProjectileBonus;
      const accuracyWithoutRoll = computeTotalAccuracy({
        baseAccuracy,
        weaponAccuracy: sanitized.weaponAccuracy,
        strikeAccuracyBonus: sanitized.isStrike ? attackerSnapshot.strikeAccuracyBonus : 0,
        attackModifier: sanitized.accuracyModifier,
        scalingAccuracyBonus: sanitized.scalingAccuracyBonus,
        modifiers: attackerMods.accuracyModifiers,
      });
      const totalAccuracy = accuracyWithoutRoll + sharedRoll.total;

      const tagCheck = evaluateTagDefenses(normalizedTags, targetSnapshot.tagDefenses);
      const targetMods = getTargetReactiveDefenseModifiers(attacker, target, targetId, sanitized);
      const defenseResult = resolveDefense({
        defenses: sanitized.defenses,
        targetDefenses: targetSnapshot.defenses,
        defenseModifiers: targetMods.defenseModifiers,
        perDefenseModifiers: targetMods.perDefenseModifiers,
        isImmune: tagCheck.isImmune,
        isResistant: tagCheck.isResistant,
        isVulnerable: tagCheck.isVulnerable,
      });

      const missChanceFailed =
        sanitized.areaRank === null && attackerMods.isDazzled && state.rng.next() < 0.2;

      const outcome = missChanceFailed
        ? { degree: 'Miss' as const, critCount: 0 }
        : evaluateOutcome(
            totalAccuracy,
            defenseResult.effectiveDefense,
            sanitized.critAccuracyBonus,
          );

      const missMargin = defenseResult.effectiveDefense - totalAccuracy;
      const counterfactualRng = createSeededRng(state.rng.getState());
      const damageResult = computeDamageBreakdown({
        degree: outcome.degree,
        critCount: outcome.critCount,
        baseDice: sanitized.damageDice,
        weaponMultiplier: sanitized.weaponMultiplier,
        globalMultiplier: sanitized.globalMultiplier,
        powerBonus,
        extraDamageDice: sanitized.extraDamageDice,
        extraDamageFlat: sanitized.extraDamageFlat,
        damagePenalties: sickenedPenalty,
        isIndirectDamage: sanitized.isIndirectDamage,
        halfOnMiss: sanitized.halfOnMiss,
        impactMissThreshold: sanitized.impactMissThreshold,
        missMargin,
        missChanceFailed,
        isImmune: defenseResult.isImmune,
        isResistant: defenseResult.effectiveResistant,
        isSteeled: targetMods.isSteeled,
        maximized: false,
        rng: state.rng,
        preRolledBase: baseDamageRoll,
      });

      if (sharedRoll.explosionBonus > 0 && !missChanceFailed && !defenseResult.isImmune) {
        const noExplosionTotal = totalAccuracy - sharedRoll.explosionBonus;
        const noExplosionOutcome = evaluateOutcome(
          noExplosionTotal,
          defenseResult.effectiveDefense,
          sanitized.critAccuracyBonus,
        );
        const noExplosionDamage = computeDamageBreakdown({
          degree: noExplosionOutcome.degree,
          critCount: noExplosionOutcome.critCount,
          baseDice: sanitized.damageDice,
          weaponMultiplier: sanitized.weaponMultiplier,
          globalMultiplier: sanitized.globalMultiplier,
          powerBonus,
          extraDamageDice: sanitized.extraDamageDice,
          extraDamageFlat: sanitized.extraDamageFlat,
          damagePenalties: sickenedPenalty,
          isIndirectDamage: sanitized.isIndirectDamage,
          halfOnMiss: sanitized.halfOnMiss,
          impactMissThreshold: sanitized.impactMissThreshold,
          missMargin: defenseResult.effectiveDefense - noExplosionTotal,
          missChanceFailed: false,
          isImmune: false,
          isResistant: defenseResult.effectiveResistant,
          isSteeled: targetMods.isSteeled,
          maximized: false,
          rng: counterfactualRng,
          preRolledBase: baseDamageRoll,
        });
        damageResult.breakdown.explosionBonus =
          damageResult.breakdown.finalDamage - noExplosionDamage.breakdown.finalDamage;
      }

      const appliedDamage =
        damageResult.breakdown.finalDamage > 0
          ? applyDamageToCombatant(
              target,
              targetSnapshot,
              damageResult.breakdown.finalDamage,
              sanitized.isSubdual,
              state.rng,
            )
          : { woundsTaken: 0, triggeredInjury: target.hp <= targetSnapshot.injuryPoint };

      if (target.defeated) {
        clearEngagementOnDefeat(state, targetId);
        defeatedIds.push(targetId);
      }

      resolutions[targetId] = {
        degree: outcome.degree,
        critCount: outcome.critCount,
        roll: sharedRoll,
        totalAccuracy,
        effectiveDefense: defenseResult.effectiveDefense,
        critOnlyBonus: sanitized.critAccuracyBonus,
        targetDefensesHit: outcome.degree !== 'Miss',
        breakdown: damageResult.breakdown,
        appliedEffects: [],
        triggeredInjury: appliedDamage.triggeredInjury,
        isReactive: true,
        impactTriggered: damageResult.impactTriggered,
      };
    }

    return {
      blockedByChaining: false,
      sharedRoll,
      resolutions,
      defeatedIds,
    };
  } finally {
    activeReactiveDepth -= 1;
  }
}
