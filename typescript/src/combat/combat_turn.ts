import { SimulatorReadyAttack } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';
import { evaluateAttackAdjustments } from '@src/combat/ability_behaviors';
import { selectBestAction } from '@src/combat/action_ai';
import {
  applyNonCostStaminaLoss,
  clearEngagementOnDefeat,
  consumeTurnAction,
  executeReactiveAttack,
  processSustainAtTurnStart,
  resetTurnActions,
  spendStaminaCost,
  tryEngageMeleeTarget,
  tryStandUpFromProne,
} from '@src/combat/action_economy';
import {
  computeContextAccuracy,
  deriveAttackContext,
  isHalfOnMissSuppressed,
  resolveContextDefense,
} from '@src/combat/combat_context';
import {
  computeDamageBreakdown,
  DamageBreakdownResult,
  evaluateConditionalMultiplier,
  evaluateOutcome,
  evaluateSecondaryConditionalExtraDamage,
  evaluateTagDefenses,
  evaluateUnconditionalExtraDamage,
  floorAwayFromZero,
  PreRolledBaseDamage,
  rollSharedBaseDamage,
} from '@src/combat/combat_math';
import { type CombatantRuntimeState, isAttackAction } from '@src/combat/combat_types';
import type {
  ActiveEffect,
  AttackActionSpec,
  CombatActionSpec,
  CombatHookEntry,
  D10RollResult,
  EffectId,
  ExplosionPredicate,
  FightState,
  HitDegree,
  ModifierEntry,
  SeededRng,
} from '@src/combat/combat_types';
import { createSeededRng, rollD10WithPredicate, rollDicePool } from '@src/combat/dice';
import { selectBestWeaponIndex } from '@src/combat/weapon_selection';
import {
  clearDelayedEffectsForTarget,
  queueDelayedDamage,
  tickDelayedEffects,
} from '@src/combat/delayed_effects';
import {
  applyEffect,
  clearExposedOnAttack,
  clearSourceBoundEffects,
  combineDicePools,
  deriveEffectModifiers,
  removeConditions,
  tickEndOfTurnEffects,
  tickStartOfTurnEffects,
} from '@src/combat/effects';
import { applyHealing, removeVitalWounds } from '@src/combat/healing';
import {
  armCombatantFlagsFromHooks,
  dispatchHooks,
  type HookDispatchResult,
  type RetaliationHookPayload,
} from '@src/combat/hook_dispatch';
import {
  applyDamageToCombatant,
  resetNegativeHpAtTurnStart,
  updateStaminaPenalty,
} from '@src/combat/vital_wounds';
import {
  absorbDamageWithBarriers,
  buildZoneDetonationAttack,
  clearSourceZones,
  damageFireVulnerableZones,
  resolveZoneTargets,
  spawnZone,
  tickZones,
} from '@src/combat/zones';
import { DicePool } from '@src/core_mechanics/dice_pool';

/**
 * Outcome of a single combat step or action.
 */
export enum CombatStepStatus {
  Ongoing,
  Victory,
  Draw,
}

/**
 * Result of a single combat action, tracking status and potential winner.
 */
export interface CombatStepResult {
  status: CombatStepStatus;
  winner: string | null;
}

function getRelevantPower(
  attackerSnapshot: FightState['snapshots'][string],
  action: AttackActionSpec,
): number {
  // Falls back to 0 Strength when a snapshot fixture omits `strength`.
  if (action.hybridPowerStrengthFactor !== undefined) {
    return (
      attackerSnapshot.magicalPower +
      Math.floor((attackerSnapshot.strength ?? 0) * action.hybridPowerStrengthFactor)
    );
  }
  if (action.useHigherPower) {
    return Math.max(attackerSnapshot.mundanePower, attackerSnapshot.magicalPower);
  }
  return action.isMagical ? attackerSnapshot.magicalPower : attackerSnapshot.mundanePower;
}

// Tracks whether a combatant used a magical standard/elite action during the current turn
// so `usedMagicalActionLastTurn` flips cleanly at end of turn without mutating mid-turn state.
const usedMagicalActionThisTurn = new WeakMap<FightState['combatants'][string], boolean>();

function rollD10WithMode(
  rng: SeededRng,
  predicate: ExplosionPredicate,
  rollMode: 'normal' | 'focused' | 'distracted',
  minimumDieRoll?: number,
): D10RollResult {
  const clampRoll = (result: D10RollResult): D10RollResult => {
    if (minimumDieRoll === undefined || minimumDieRoll <= 1 || result.rolls.length === 0) {
      return result;
    }
    // Parity with action_ai.ts buildD10Pmf: clamp the base die roll up to minimumDieRoll.
    const clampedFirst = Math.max(result.rolls[0], Math.min(10, minimumDieRoll));
    if (clampedFirst === result.rolls[0]) {
      return result;
    }
    const delta = clampedFirst - result.rolls[0];
    const rolls = [...result.rolls];
    rolls[0] = clampedFirst;
    return {
      rolls,
      total: result.total + delta,
      explosions: result.explosions,
      explosionBonus: result.total + delta - clampedFirst,
    };
  };
  const first = clampRoll(rollD10WithPredicate(rng, predicate));
  if (rollMode === 'normal') {
    return first;
  }
  const second = clampRoll(rollD10WithPredicate(rng, predicate));
  if (rollMode === 'focused') {
    return second.total > first.total ? second : first;
  }
  return second.total < first.total ? second : first;
}

function makeEmptyDpr(): FightState['teamStats'][string]['dpr'] {
  return {
    baseDamage: 0,
    power: 0,
    extraDice: 0,
    extraFlat: 0,
    damagePenalties: 0,
    critBonus: 0,
    explosionBonus: 0,
    featBonus: 0,
    archetypeBonus: 0,
    materialBonus: 0,
    augmentBonus: 0,
    buffDebuffDelta: 0,
    halfOnMiss: 0,
    dotDamage: 0,
    zoneDamage: 0,
    delayedDamage: 0,
    totalDamage: 0,
  };
}

function applyBreakdownToDpr(
  dpr: FightState['teamStats'][string]['dpr'],
  bd: DamageBreakdownResult['breakdown'],
): void {
  dpr.baseDamage += bd.baseDamage;
  dpr.power += bd.power;
  dpr.extraDice += bd.extraDice;
  dpr.extraFlat += bd.extraFlat;
  dpr.damagePenalties += bd.damagePenalties;
  dpr.critBonus += bd.critBonus;
  dpr.explosionBonus += bd.explosionBonus;
  dpr.featBonus += bd.featBonus;
  dpr.archetypeBonus += bd.archetypeBonus;
  dpr.materialBonus += bd.materialBonus;
  dpr.augmentBonus += bd.augmentBonus;
  dpr.buffDebuffDelta += bd.buffDebuffDelta;
  dpr.halfOnMiss += bd.halfOnMiss;
  dpr.totalDamage += bd.finalDamage;
}

function ensureRoundDamageBucket(
  teamStats: FightState['teamStats'][string],
  combatantId: string,
  round: number,
): Record<number, number> {
  if (!teamStats.roundDamageByCombatant) {
    teamStats.roundDamageByCombatant = {};
  }
  let byRound = teamStats.roundDamageByCombatant[combatantId];
  if (!byRound) {
    byRound = {};
    teamStats.roundDamageByCombatant[combatantId] = byRound;
  }
  if (byRound[round] === undefined) {
    byRound[round] = 0;
  }
  return byRound;
}

function recordSourceDpr(
  state: FightState,
  teamName: string,
  combatantId: string,
  abilityName: string,
  applyFn: (dpr: FightState['teamStats'][string]['dpr']) => void,
): void {
  const teamStats = state.teamStats[teamName];
  if (!teamStats) {
    return;
  }
  const beforeTotal = teamStats.dpr.totalDamage;
  applyFn(teamStats.dpr);
  const damageDelta = teamStats.dpr.totalDamage - beforeTotal;
  if (!teamStats.dprByCombatant[combatantId]) {
    teamStats.dprByCombatant[combatantId] = makeEmptyDpr();
  }
  applyFn(teamStats.dprByCombatant[combatantId]);
  if (!teamStats.dprByAbility[abilityName]) {
    teamStats.dprByAbility[abilityName] = makeEmptyDpr();
  }
  applyFn(teamStats.dprByAbility[abilityName]);
  if (damageDelta !== 0) {
    const byRound = ensureRoundDamageBucket(teamStats, combatantId, state.round);
    byRound[state.round] += damageDelta;
  }
}

const CONDITIONAL_MISS_PENALTY_PREFIX = 'conditional_miss_penalty:';

function getCombatantHooks(
  combatant: FightState['combatants'][string],
  snapshot: FightState['snapshots'][string],
): readonly CombatHookEntry[] {
  let hasEffectHooks = false;
  for (const effect of combatant.effects) {
    if (effect.hooks && effect.hooks.length > 0) {
      hasEffectHooks = true;
      break;
    }
  }
  if (!hasEffectHooks) {
    return snapshot.hooks;
  }
  const effectHooks = combatant.effects.flatMap((effect) => effect.hooks ?? []);
  return snapshot.hooks.length > 0 ? [...snapshot.hooks, ...effectHooks] : effectHooks;
}

function getTargetScopedPenaltyMods(
  attackerState: FightState['combatants'][string],
  targetId: string,
): ModifierEntry[] {
  const mods: ModifierEntry[] = [];
  for (const effect of attackerState.effects) {
    if (
      effect.sourceKey.startsWith(CONDITIONAL_MISS_PENALTY_PREFIX) &&
      effect.anchoredToId === targetId &&
      effect.magnitude !== undefined &&
      effect.magnitude !== 0
    ) {
      mods.push({
        sourceKey: effect.sourceKey,
        sourceKind: 'condition',
        value: effect.magnitude,
      });
    }
  }
  return mods;
}

function rollAttackWithReroll(
  state: FightState,
  attackerState: FightState['combatants'][string],
  attackerSnapshot: FightState['snapshots'][string],
  action: AttackActionSpec,
  explosionPredicate: ExplosionPredicate,
  rollMode: 'normal' | 'focused' | 'distracted',
  minimumDieRoll?: number,
): { roll: D10RollResult; accuracyBonus: number } {
  const first = rollD10WithMode(state.rng, explosionPredicate, rollMode, minimumDieRoll);
  if (!action.rerollMode) {
    return { roll: first, accuracyBonus: 0 };
  }
  if (action.rerollMode === 'lower') {
    const second = rollD10WithMode(state.rng, explosionPredicate, rollMode, minimumDieRoll);
    return { roll: second.total < first.total ? second : first, accuracyBonus: 0 };
  }
  // 'replace_with_bonus': keep the reroll result as written with +rerollAccuracyBonus.
  const cost = action.rerollStaminaCost ?? 0;
  const policy = attackerSnapshot.simHints.staminaPolicy;
  const canSpend =
    cost <= 0 ||
    attackerState.stamina.current >= cost ||
    (policy === 'burnNegative' && attackerState.stamina.current - cost >= -4);
  if (!canSpend) {
    return { roll: first, accuracyBonus: 0 };
  }
  if (cost > 0 && !attackerSnapshot.isMonster) {
    spendStaminaCost(attackerState, cost);
  }
  const reroll = rollD10WithMode(state.rng, explosionPredicate, rollMode, minimumDieRoll);
  return { roll: reroll, accuracyBonus: action.rerollAccuracyBonus ?? 0 };
}

function capOutcomeForCannotCrit(
  outcome: { degree: HitDegree; critCount: number },
  cannotCrit?: boolean,
): { degree: HitDegree; critCount: number } {
  if (cannotCrit && outcome.degree === 'Crit') {
    return { degree: 'Hit', critCount: 0 };
  }
  return outcome;
}

function resolveTargetConditionalExtraDamage(
  state: FightState,
  attackerId: string,
  targetId: string,
  action: AttackActionSpec,
  baseExtraDice: DicePool,
  baseExtraFlat: number,
  isCritImmune: boolean,
): { extraDice: DicePool; extraFlat: number } {
  const adj = evaluateAttackAdjustments(
    state,
    attackerId,
    targetId,
    action,
    baseExtraDice,
    baseExtraFlat,
    isCritImmune,
  );
  if (adj.suppressExtraDamage) {
    return { extraDice: DicePool.empty(), extraFlat: 0 };
  }
  return {
    extraDice: adj.extraDamageDice ?? baseExtraDice,
    extraFlat: adj.extraDamageFlat ?? baseExtraFlat,
  };
}

function applyHealingAndNotify(
  state: FightState,
  targetId: string,
  amount: number,
  allowOnHealHook: boolean = true,
): number {
  const targetState = state.combatants[targetId];
  const targetSnapshot = state.snapshots[targetId];
  if (!targetState || !targetSnapshot) {
    return 0;
  }
  const healed = applyHealing(targetState, targetSnapshot, amount);
  if (healed > 0) {
    targetState.lastTurnHealed = true;
  }
  const targetHooks = getCombatantHooks(targetState, targetSnapshot);
  if (healed > 0 && allowOnHealHook && targetHooks.length > 0) {
    const onHealResult = dispatchHooks(state, targetId, targetId, 'onHeal', targetHooks);
    applyHookPayloads(state, onHealResult, false);
  }
  return healed;
}

function applyHookPayloads(
  state: FightState,
  result: HookDispatchResult,
  allowOnHealHook: boolean = true,
): void {
  for (const delayed of result.delayedDamages) {
    const sourceSnapshot = state.snapshots[delayed.sourceId];
    if (!sourceSnapshot) {
      continue;
    }
    queueDelayedDamage(state, {
      sourceId: delayed.sourceId,
      sourceTeamName: sourceSnapshot.teamName,
      targetId: delayed.targetId,
      turnsRemaining: delayed.turns,
      tickOn: delayed.tickOn,
      dice: delayed.dice,
      flat: delayed.flat,
      isSubdual: delayed.isSubdual,
      sourceBucket: delayed.sourceBucket,
      ...(delayed.reactiveAttack ? { reactiveAttack: delayed.reactiveAttack } : {}),
    });
  }

  for (const buff of result.delayedActionBuffs ?? []) {
    const combatant = state.combatants[buff.combatantId];
    if (!combatant) {
      continue;
    }
    combatant.pendingTurnBuffs ??= [];
    combatant.pendingTurnBuffs.push({
      triggerOn: buff.triggerOn,
      ...(buff.extraMinor !== undefined ? { extraMinor: buff.extraMinor } : {}),
      ...(buff.extraStandard !== undefined ? { extraStandard: buff.extraStandard } : {}),
      ...(buff.addSpeedToMovement !== undefined
        ? { addSpeedToMovement: buff.addSpeedToMovement }
        : {}),
      ...(buff.disableMoveActions !== undefined
        ? { disableMoveActions: buff.disableMoveActions }
        : {}),
      ...(buff.zeroMovement !== undefined ? { zeroMovement: buff.zeroMovement } : {}),
    });
  }

  for (const z of result.spawnZones) {
    const sourceSnapshot = state.snapshots[z.sourceId];
    if (!sourceSnapshot) {
      continue;
    }
    spawnZone(state, sourceSnapshot, z.zone);
  }

  for (const heal of result.heals) {
    const healAmount =
      (heal.dice ? rollDicePool(heal.dice, state.rng).total : 0) + (heal.flat ?? 0);
    applyHealingAndNotify(state, heal.targetId, healAmount, allowOnHealHook);
  }

  for (const removal of result.vitalWoundRemovals) {
    const targetState = state.combatants[removal.targetId];
    const targetSnapshot = state.snapshots[removal.targetId];
    if (!targetState || !targetSnapshot) {
      continue;
    }
    removeVitalWounds(targetState, targetSnapshot, removal.count);
  }

  for (const grant of result.grantedActions) {
    const combatant = state.combatants[grant.combatantId];
    if (!combatant) {
      continue;
    }
    if (grant.slot === 'bonus_attack') {
      combatant.bonusAttacksRemaining += grant.count;
    } else if (grant.count > 0) {
      combatant.turnActions[grant.slot] = true;
    }
  }

  for (const speedChange of result.speedChanges) {
    const combatant = state.combatants[speedChange.combatantId];
    if (!combatant) {
      continue;
    }
    combatant.speedDelta += speedChange.delta;
  }
}

/**
 * Pure helper for multi-encounter callers: dispatches `onShortRest` hooks for `combatantId`
 * and applies any resulting hook payloads.
 */
export function triggerShortRestHooks(state: FightState, combatantId: string): HookDispatchResult {
  const snapshot = state.snapshots[combatantId];
  const combatant = state.combatants[combatantId];
  if (combatant) {
    combatant.stasisImmuneUntilShortRest = false;
  }
  const hooks = combatant ? getCombatantHooks(combatant, snapshot) : snapshot.hooks;
  const result = dispatchHooks(state, combatantId, combatantId, 'onShortRest', hooks);
  applyHookPayloads(state, result);
  return result;
}

function dismissSourceAttunement(combatant: CombatantRuntimeState, sourceKey: string): void {
  const lowerKey = sourceKey.toLowerCase();
  const bareName = sourceKey.includes(':')
    ? sourceKey.slice(sourceKey.indexOf(':') + 1)
    : sourceKey;
  const lowerBare = bareName.toLowerCase();
  combatant.effects = combatant.effects.filter(
    (e) => e.sourceKey !== sourceKey && !e.sourceKey.startsWith(`${sourceKey}:`),
  );
  combatant.attunements = combatant.attunements.filter(
    (a) => a.abilityName.toLowerCase() !== lowerKey && a.abilityName.toLowerCase() !== lowerBare,
  );
}

export function executeTeamTurn(teamName: string, state: FightState): CombatStepResult {
  const attackers = [...state.aliveIdsByTeam[teamName]];
  for (const attackerId of attackers) {
    const combatant = state.combatants[attackerId];
    const snapshot = state.snapshots[attackerId];
    // Soul of the Phoenix: resurrect BEFORE any defeated skip at start of next turn.
    if (combatant.defeated && combatant.phoenixResurrect?.pending) {
      const { sourceKey, staminaCost } = combatant.phoenixResurrect;
      combatant.defeated = false;
      combatant.hp = snapshot.maxHp;
      combatant.vitalWounds.isDead = false;
      combatant.vitalWounds.isDying = false;
      combatant.vitalWounds.priorNegativeThresholdCount = 0;
      combatant.vitalWounds.wounds = combatant.vitalWounds.wounds.map((w) =>
        w === 'immediate_death' || w === 'dying' ? 'unconscious_while_injured' : w,
      );
      combatant.effects = combatant.effects.filter((e) => e.duration !== 'condition');
      combatant.stamina.current -= staminaCost;
      updateStaminaPenalty(combatant);
      combatant.phoenixResurrect = undefined;
      dismissSourceAttunement(combatant, sourceKey);
    }
    if (combatant.defeated) {
      continue;
    }

    const teamStats = state.teamStats[teamName];
    if (teamStats) {
      ensureRoundDamageBucket(teamStats, attackerId, state.round);
    }

    // 1. Start-of-turn lifecycle
    combatant.triggeredThisTurnSourceKeys = [];
    resetNegativeHpAtTurnStart(combatant);
    resetTurnActions(combatant, snapshot.elite);

    if (combatant.sustainedAbilityNames.length > 0) {
      const sustainedUsage: Record<string, 'minor' | 'standard'> = {};
      for (const action of snapshot.actions) {
        if (action.usageTime === 'minor' || action.usageTime === 'standard') {
          sustainedUsage[action.name] = action.usageTime;
        }
      }
      processSustainAtTurnStart(combatant, sustainedUsage);
    }

    tickStartOfTurnEffects(state, attackerId);
    resolveTriggeredDelayedEffects(state, attackerId, 'start');

    const startHooks = getCombatantHooks(combatant, snapshot);
    if (startHooks.length > 0) {
      const startResult = dispatchHooks(state, attackerId, attackerId, 'onTurnStart', startHooks);
      applyHookPayloads(state, startResult);
    }

    for (const abilityName in combatant.cooldowns) {
      if (combatant.cooldowns[abilityName] > 0) {
        combatant.cooldowns[abilityName]--;
      }
    }

    // 2. Action selection & execution
    const result = executeAttackerAction(attackerId, teamName, state);

    // 3. End-of-turn lifecycle (only if fight is still ongoing or to resolve DoTs)
    if (result.status === CombatStepStatus.Ongoing) {
      handleEndOfTurn(attackerId, state);
      const afterDot = checkVictory(state);
      if (afterDot.status !== CombatStepStatus.Ongoing) {
        return afterDot;
      }
    } else {
      return result;
    }
  }

  return { status: CombatStepStatus.Ongoing, winner: null };
}

export function executeAttackerAction(
  attackerId: string,
  teamName: string,
  state: FightState,
): CombatStepResult {
  const potentialTargets = getPotentialTargets(teamName, state);
  if (potentialTargets.length === 0) {
    return checkVictory(state);
  }

  const combatant = state.combatants[attackerId];
  const snapshot = state.snapshots[attackerId];
  const actions = snapshot.actions;

  // Stasis / frozen / cannot-act effects suppress all turn actions.
  const selfMods = deriveEffectModifiers(combatant, snapshot, attackerId, false, false);
  if (selfMods.blocksActions) {
    return checkVictory(state);
  }

  // Stand up from prone using move action when able (blocked while grappled).
  if (combatant.turnActions.move && combatant.effects.some((e) => e.effectId === 'prone')) {
    tryStandUpFromProne(state, attackerId);
  }

  if (snapshot.elite && combatant.turnActions.elite) {
    const eliteActions = actions.filter((a) => a.usageTime === 'elite');
    if (eliteActions.length > 0) {
      const result = selectAndExecuteAction(attackerId, teamName, state, eliteActions);
      if (result.status !== CombatStepStatus.Ongoing) {
        return result;
      }
    }
  }

  if (combatant.turnActions.minor) {
    const minorActions = actions.filter((a) => a.usageTime === 'minor');
    if (minorActions.length > 0) {
      const result = selectAndExecuteAction(attackerId, teamName, state, minorActions);
      if (result.status !== CombatStepStatus.Ongoing) {
        return result;
      }
    }
  }

  if (combatant.turnActions.standard) {
    const standardActions = actions.filter((a) => a.usageTime === 'standard');
    if (standardActions.length > 0) {
      // Enraged (`mustAttack`) is scoped to standard actions only: suppress non-attack
      // standard actions when an attack action exists; minor/move actions remain allowed.
      const hasStandardAttack = standardActions.some(isAttackAction);
      const effectiveStandardActions =
        selfMods.mustAttack && hasStandardAttack
          ? standardActions.filter(isAttackAction)
          : standardActions;
      const result = selectAndExecuteAction(attackerId, teamName, state, effectiveStandardActions);
      if (result.status !== CombatStepStatus.Ongoing) {
        return result;
      }
    }
  }

  // Consume any granted bonus attacks.
  while (combatant.bonusAttacksRemaining > 0 && !combatant.defeated) {
    const attackActions = actions.filter((a) => isAttackAction(a) && a.usageTime === 'standard');
    const fallbackAttacks =
      attackActions.length > 0 ? attackActions : actions.filter(isAttackAction);
    if (fallbackAttacks.length === 0) {
      break;
    }
    combatant.bonusAttacksRemaining -= 1;
    const result = selectAndExecuteAction(attackerId, teamName, state, fallbackAttacks, false);
    if (result.status !== CombatStepStatus.Ongoing) {
      return result;
    }
  }

  return checkVictory(state);
}

function selectAndExecuteAction(
  attackerId: string,
  teamName: string,
  state: FightState,
  availableActions: readonly CombatActionSpec[],
  consumeSlot: boolean = true,
): CombatStepResult {
  const potentialTargets = getPotentialTargets(teamName, state);
  if (potentialTargets.length === 0) {
    return checkVictory(state);
  }

  const scored = selectBestAction(state, attackerId, availableActions, potentialTargets);
  if (!scored || scored.targetIds.length === 0) {
    return { status: CombatStepStatus.Ongoing, winner: null };
  }

  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  const action = scored.action;

  if (consumeSlot) {
    consumeTurnAction(attackerState, action.usageTime);
    if (action.isMagical && (action.usageTime === 'standard' || action.usageTime === 'elite')) {
      usedMagicalActionThisTurn.set(attackerState, true);
    }
    if (action.usageTime === 'standard') {
      const teamStats = state.teamStats[teamName];
      if (teamStats) {
        if (!teamStats.standardActionCounts) {
          teamStats.standardActionCounts = {};
        }
        teamStats.standardActionCounts[action.name] =
          (teamStats.standardActionCounts[action.name] ?? 0) + 1;
      }
    }
  }

  if (action.cooldown > 0) {
    attackerState.cooldowns[action.name] = action.cooldown;
  }

  if (!attackerSnapshot.isMonster && action.staminaCost > 0) {
    spendStaminaCost(attackerState, action.staminaCost);
  }

  if (isAttackAction(action)) {
    // Deterministic non-grid engagement: melee attackers spend a move action to engage.
    if (!action.isRanged && attackerState.turnActions.move) {
      tryEngageMeleeTarget(state, attackerId, scored.targetIds[0]);
    }
    if (action.unitKey === 'archetype:invested_blow' && scored.targetIds.length === 1) {
      lockInvestedStamina(attackerState, scored.targetIds[0], 2);
    }
    resolveAttack(
      attackerId,
      scored.targetIds,
      action,
      state,
      teamName,
      scored.useDesperateExertion,
    );
  } else if (action.kind === 'self_buff') {
    // Inclusive injured boundary: hp <= injuryPoint (Glossary.tex:389 / Combat.tex:118).
    if (
      action.selfDamageFractionMaxHp &&
      action.selfDamageFractionMaxHp > 0 &&
      attackerState.hp > attackerSnapshot.injuryPoint
    ) {
      const selfDamage = Math.floor(attackerSnapshot.maxHp * action.selfDamageFractionMaxHp);
      if (selfDamage > 0) {
        attackerState.hp = Math.max(0, attackerState.hp - selfDamage);
      }
    }
    const postCostInjured = attackerState.hp <= attackerSnapshot.injuryPoint;
    if (!action.requireInjured || postCostInjured) {
      const drFields = {
        ...(action.damageMultiplierTaken !== undefined
          ? { damageMultiplierTaken: action.damageMultiplierTaken }
          : {}),
        ...(action.missChanceValue !== undefined
          ? { missChanceValue: action.missChanceValue }
          : {}),
        ...(action.missChanceScope !== undefined
          ? { missChanceScope: action.missChanceScope }
          : {}),
        ...(action.missChanceRequiresShadowed !== undefined
          ? { missChanceRequiresShadowed: action.missChanceRequiresShadowed }
          : {}),
        ...(action.missChanceBypassedByVisualImmunity !== undefined
          ? { missChanceBypassedByVisualImmunity: action.missChanceBypassedByVisualImmunity }
          : {}),
        ...(action.evasionNoMissDamage !== undefined
          ? { evasionNoMissDamage: action.evasionNoMissDamage }
          : {}),
        ...(action.grantCover ? { grantCover: true as const } : {}),
        ...(action.defenseModifiers && action.defenseModifiers.length > 0
          ? { defenseModifiers: action.defenseModifiers }
          : {}),
      };
      const hasDrFields = Object.keys(drFields).length > 0;
      if (action.effectsToApply.length > 0) {
        for (let i = 0; i < action.effectsToApply.length; i++) {
          const effectSpec = action.effectsToApply[i];
          applyEffect(state, attackerId, {
            instanceId: `${action.name}:${effectSpec.effectId}:${state.nextEffectOrder}`,
            effectId: effectSpec.effectId,
            sourceKey: `${action.name}:${effectSpec.effectId}`,
            sourceId: attackerId,
            duration: effectSpec.duration,
            durationRemaining: effectSpec.durationRemaining,
            magnitude: effectSpec.magnitude,
            targetTag: effectSpec.targetTag,
            ...(i === 0 && action.hooks.length > 0 ? { hooks: action.hooks } : {}),
            ...(i === 0 && hasDrFields ? drFields : {}),
          });
        }
      } else if (hasDrFields || action.hooks.length > 0) {
        // Pure DR / retaliation buff without a standalone condition effect uses a zero-magnitude
        // neutral carrier so no unrequested defense bonus is invented.
        applyEffect(state, attackerId, {
          instanceId: `${action.name}:dr:${state.nextEffectOrder}`,
          effectId: 'failure chance',
          sourceKey: action.unitKey ?? action.name,
          sourceId: attackerId,
          duration: action.durationType?.startsWith('Attune')
            ? 'attuned'
            : action.durationType?.startsWith('Sustain')
              ? 'sustained'
              : 'fixed',
          magnitude: 0,
          ...(action.hooks.length > 0 ? { hooks: action.hooks } : {}),
          ...drFields,
        });
      }
      if (action.hooks.length > 0) {
        armCombatantFlagsFromHooks(state, attackerId, action.hooks);
      }
    }
    if (action.speedBonus) {
      attackerState.speedDelta += action.speedBonus;
    }
    if (action.setsQuarry !== undefined) {
      const enemyTeam = state.teamOrder.find((t) => t !== teamName);
      const targetId = enemyTeam ? state.aliveIdsByTeam[enemyTeam]?.[0] : undefined;
      if (targetId) {
        attackerState.quarry = { targetId, accuracyBonus: action.setsQuarry };
      }
    }
    if (action.grappleEscapeFree) {
      attackerState.grappleEscapeFree = true;
      attackerState.effects = attackerState.effects.filter((e) => e.effectId !== 'grappled');
    }
    if (action.movementModes && action.movementModes.length > 0) {
      attackerState.movementModes = action.movementModes;
    }
    if (action.flightUnsteady !== undefined) {
      attackerState.flightUnsteady = action.flightUnsteady;
    }
    if (action.ignoresDifficultTerrain !== undefined) {
      attackerState.ignoresDifficultTerrain = action.ignoresDifficultTerrain;
    }
    if (action.phasing !== undefined) {
      attackerState.phasing = action.phasing;
    }
    if (action.flickerActive !== undefined) {
      attackerState.flickerActive = action.flickerActive;
    }
    if (action.teleportDelayAura !== undefined) {
      attackerState.teleportDelayAura = action.teleportDelayAura;
    }
    if (action.pushDistanceBonusFt !== undefined) {
      attackerState.pushDistanceBonusFt = action.pushDistanceBonusFt;
    }
    if (action.gravityAnchorActive !== undefined) {
      attackerState.gravityAnchorActive = action.gravityAnchorActive;
    }
    if (action.swimDefenseBonus !== undefined) {
      attackerState.swimDefenseBonus = action.swimDefenseBonus;
    }
    for (const slot of action.grantedActions ?? []) {
      if (slot === 'bonus_attack') {
        attackerState.bonusAttacksRemaining += 1;
      } else {
        attackerState.turnActions[slot] = true;
      }
    }
  } else if (action.kind === 'zone') {
    spawnZone(state, attackerSnapshot, action.zone);
  } else if (action.kind === 'heal') {
    const recipientId = scored.targetIds[0];
    const healAmount =
      (action.dice ? rollDicePool(action.dice, state.rng).total : 0) + (action.flat ?? 0);
    applyHealingAndNotify(state, recipientId, healAmount);
    if (action.removeVitalWounds && action.removeVitalWounds > 0) {
      const recipientState = state.combatants[recipientId];
      const recipientSnapshot = state.snapshots[recipientId];
      if (recipientState && recipientSnapshot) {
        removeVitalWounds(recipientState, recipientSnapshot, action.removeVitalWounds);
      }
    }
  }

  return checkVictory(state);
}

function executeRetaliations(
  state: FightState,
  retaliations: readonly RetaliationHookPayload[],
): void {
  for (const ret of retaliations) {
    const actor = state.combatants[ret.actorId];
    const actorSnapshot = state.snapshots[ret.actorId];
    if (!actor || !actorSnapshot || actor.defeated) {
      continue;
    }
    const bestWeaponIndex = selectBestWeaponIndex(actorSnapshot.weapons, {
      mundanePower: actorSnapshot.mundanePower,
      excludeProjectile: true,
    });
    const weapon =
      bestWeaponIndex >= 0 ? actorSnapshot.weapons[bestWeaponIndex] : actorSnapshot.weapons[0];
    const damageDice = ret.damageDice ?? weapon?.damageDice ?? DicePool.empty();
    const isMagical = ret.isMagical ?? false;
    const retaliateAction: AttackActionSpec = {
      kind: 'attack',
      name: 'Retaliate',
      usageTime: 'triggered',
      cooldown: 0,
      staminaCost: 0,
      isMagical,
      tags: [],
      rank: actorSnapshot.rank,
      hooks: [],
      sourceKind: 'default',
      isBrawling: false,
      isStrike: !isMagical,
      isRanged: false,
      isProjectile: false,
      defenses: ret.defenses ?? ['armor_defense'],
      areaRank: null,
      weaponAccuracy: weapon?.accuracy ?? 0,
      scalingAccuracyBonus: 0,
      accuracyModifier: 0,
      critAccuracyBonus: 0,
      damageDice,
      weaponMultiplier: 1,
      globalMultiplier: 1,
      powerMultiplier: ret.damageDice ? 0 : (weapon?.powerMultiplier ?? 1),
      extraDamageDice: DicePool.empty(),
      extraDamageFlat: ret.damageFlat ?? 0,
      isIndirectDamage: false,
      isSubdual: false,
      halfOnMiss: ret.halfOnMiss ?? false,
      impactMissThreshold: 0,
      sweepingCount: 0,
      isReactive: true,
      debuffsToApply: [],
    };
    const reactiveResult = executeReactiveAttack(
      state,
      ret.actorId,
      [ret.targetId],
      retaliateAction,
      { isReactive: true, depth: 1 },
    );
    const res = reactiveResult.resolutions[ret.targetId];
    if (!reactiveResult.blockedByChaining && res) {
      recordSourceDpr(state, actorSnapshot.teamName, ret.actorId, 'retaliate', (dpr) =>
        applyBreakdownToDpr(dpr, res.breakdown),
      );
    }
    for (const defeatedId of reactiveResult.defeatedIds) {
      handleCreatureDeath(defeatedId, state);
    }
  }
}

/**
 * Resolves a single attack action against one or more targets using the unified
 * deriveAttackContext() pipeline (0% math drift with action_ai.ts).
 */
function matchesOneShotEnhancement(
  action: AttackActionSpec,
  enh: NonNullable<CombatantRuntimeState['pendingOneShotEnhancements']>[number],
): boolean {
  switch (enh.appliesTo) {
    case 'any_attack':
      return true;
    case 'strike':
      return action.tags.some((t) => t.toLowerCase() === 'strike');
    case 'magical_ability':
      return action.isMagical;
    case 'non_attunable_spell':
      return action.isMagical && !action.tags.some((t) => t.toLowerCase() === 'attune');
    case 'fire_ability':
      return action.tags.some((t) => t.toLowerCase() === 'fire');
  }
}

export function resolveAttack(
  attackerId: string,
  targets: readonly string[],
  action: AttackActionSpec,
  state: FightState,
  teamName: string,
  useDesperateExertion: boolean = false,
): void {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  const teamStats = state.teamStats[teamName];

  // Consume all matching armed one-shot enhancements together before rolling;
  // non-matching attacks leave them armed, and expiresEndOfTurn clears unspent buffs at turn end.
  let oneShotAccBonus = 0;
  let oneShotExtraDice = DicePool.empty();
  let oneShotRepeatNextTurn = false;
  if (attackerState.pendingOneShotEnhancements?.length) {
    const remaining: NonNullable<CombatantRuntimeState['pendingOneShotEnhancements']> = [];
    const matched: NonNullable<CombatantRuntimeState['pendingOneShotEnhancements']> = [];
    for (const enh of attackerState.pendingOneShotEnhancements) {
      if (matchesOneShotEnhancement(action, enh)) {
        matched.push(enh);
      } else {
        remaining.push(enh);
      }
    }
    if (matched.length > 0) {
      attackerState.pendingOneShotEnhancements = remaining.length > 0 ? remaining : undefined;
      let nextTags = [...action.tags];
      for (const enh of matched) {
        if (enh.accuracyBonus) {
          oneShotAccBonus += enh.accuracyBonus;
        }
        if (enh.extraDamageDice) {
          oneShotExtraDice = combineDicePools(oneShotExtraDice, enh.extraDamageDice);
        }
        if (enh.addTag) {
          const lower = enh.addTag.toLowerCase();
          if (!nextTags.some((t) => t.toLowerCase() === lower)) {
            nextTags.push(enh.addTag as (typeof nextTags)[number]);
          }
        }
        if (enh.stripTag) {
          const lower = enh.stripTag.toLowerCase();
          nextTags = nextTags.filter((t) => t.toLowerCase() !== lower);
        }
        if (enh.selfHpLossHalfMax) {
          const loss = Math.floor(attackerSnapshot.maxHp / 2);
          attackerState.hp = Math.max(0, attackerState.hp - loss);
        } else if (enh.selfHpLoss && enh.selfHpLoss > 0) {
          attackerState.hp = Math.max(0, attackerState.hp - enh.selfHpLoss);
        }
        if (enh.repeatNextTurn) {
          oneShotRepeatNextTurn = true;
        }
        if (enh.dismissOnUse) {
          dismissSourceAttunement(attackerState, enh.sourceKey);
        }
      }
      action = { ...action, tags: nextTags };
    }
  }

  if (oneShotRepeatNextTurn) {
    for (const targetId of targets) {
      const targetState = state.combatants[targetId];
      if (!targetState || targetState.defeated) {
        continue;
      }
      queueDelayedDamage(state, {
        sourceId: attackerId,
        sourceTeamName: attackerSnapshot.teamName,
        targetId,
        turnsRemaining: 1,
        tickOn: 'source_turn_start',
        dice: action.damageDice,
        flat: action.extraDamageFlat,
        sourceBucket: 'misc',
        reactiveAttack: {
          defenses: [...action.defenses],
          isMagical: action.isMagical,
        },
      });
    }
  }

  const attackerHooks = getCombatantHooks(attackerState, attackerSnapshot);
  const combinedAttackerHooks =
    attackerHooks.length > 0 ? [...action.hooks, ...attackerHooks] : action.hooks;
  const hasHooks = combinedAttackerHooks.length > 0;
  let hookExtraDice = DicePool.empty();
  let hookExtraFlat = 0;
  let hookFeatBonus = 0;
  let hookArchetypeBonus = 0;
  let hookMaterialBonus = 0;
  let hookAugmentBonus = 0;
  let hookBuffDelta = 0;
  let hookCritAccMods: ModifierEntry[] = [];
  let hookExplosionMinFirst = 10;
  let hookExplosionMinBonus = 10;

  if (hasHooks && targets.length > 0) {
    const rollHooks = dispatchHooks(
      state,
      attackerId,
      targets[0],
      'onAttackRoll',
      combinedAttackerHooks,
    );
    applyHookPayloads(state, rollHooks);
    hookExtraDice = rollHooks.extraDamageDice;
    hookExtraFlat = rollHooks.extraDamageBySource.misc;
    hookFeatBonus = rollHooks.extraDamageBySource.feat;
    hookArchetypeBonus = rollHooks.extraDamageBySource.archetype;
    hookMaterialBonus = rollHooks.extraDamageBySource.material;
    hookAugmentBonus = rollHooks.extraDamageBySource.augment;
    hookBuffDelta = rollHooks.extraDamageBySource.buff;
    hookCritAccMods = rollHooks.critAccuracyModifiers;
    for (const exp of rollHooks.explosionExpansions) {
      if (exp.scope === 'first' || exp.scope === 'both') {
        hookExplosionMinFirst = Math.min(hookExplosionMinFirst, exp.minDie);
      }
      if (exp.scope === 'bonus' || exp.scope === 'both') {
        hookExplosionMinBonus = Math.min(hookExplosionMinBonus, exp.minDie);
      }
    }
  }

  const relevantPower = getRelevantPower(attackerSnapshot, action);
  const unconditionalExtra = evaluateUnconditionalExtraDamage(relevantPower, action);
  const basePlusUnconditionalExtraDice =
    unconditionalExtra.extraDice.dice.length > 0 || unconditionalExtra.extraDice.flatModifier !== 0
      ? combineDicePools(action.extraDamageDice, unconditionalExtra.extraDice)
      : action.extraDamageDice;

  const baseEffectiveExtraDice =
    hookExtraDice.dice.length > 0 || hookExtraDice.flatModifier !== 0
      ? combineDicePools(basePlusUnconditionalExtraDice, hookExtraDice)
      : basePlusUnconditionalExtraDice;
  const effectiveExtraDice =
    oneShotExtraDice.dice.length > 0 || oneShotExtraDice.flatModifier !== 0
      ? combineDicePools(baseEffectiveExtraDice, oneShotExtraDice)
      : baseEffectiveExtraDice;

  const hasConditionalExtraDamage =
    action.extraDamageRequires !== undefined ||
    action.doubleExtraIfFullyUnaware === true ||
    action.noExtraIfCritImmune === true;

  const firstTargetId = targets[0];
  const initialCtx =
    firstTargetId !== undefined
      ? deriveAttackContext(state, attackerId, firstTargetId, action, false)
      : null;

  const powerBonus =
    action.powerMultiplier > 0 ? floorAwayFromZero(relevantPower * action.powerMultiplier) : 0;

  const effectiveUseDesperateExertion = useDesperateExertion && !action.cannotDesperateExertion;
  const extraAccMods: ModifierEntry[] = [];
  if (effectiveUseDesperateExertion) {
    extraAccMods.push({
      sourceKey: 'desperate_exertion',
      sourceKind: 'misc',
      value: 2,
    });
  }
  if (oneShotAccBonus !== 0) {
    extraAccMods.push({
      sourceKey: 'one_shot_enhancement',
      sourceKind: 'enhancement',
      value: oneShotAccBonus,
    });
  }
  const hookCritAccTotal = hookCritAccMods.reduce((sum, entry) => sum + entry.value, 0);

  const strikeCount = Math.max(1, action.strikeCount ?? 1);
  let actionHit = false;

  for (let strikeIdx = 0; strikeIdx < strikeCount; strikeIdx++) {
    if (attackerState.defeated) {
      break;
    }

    // Multi-target attacks roll shared base damage ONCE (Combat.tex; crit extra dice roll per target).
    const preRolledBase = rollSharedBaseDamage(
      action.damageDice,
      hasConditionalExtraDamage ? hookExtraDice : effectiveExtraDice,
      action.weaponMultiplier,
      action.globalMultiplier,
      state.rng,
      {
        maximized: initialCtx?.isMaximized ?? false,
        isIndirectDamage: action.isIndirectDamage,
      },
    );

    teamStats.attacks++;
    attackerState.lastTurnAttacked = true;

    for (const targetId of targets) {
      if (attackerState.defeated) {
        break;
      }
      const targetSnapshot = state.snapshots[targetId];
      const targetState = state.combatants[targetId];
      if (!targetSnapshot || !targetState || targetState.defeated) {
        continue;
      }

      const ctx = deriveAttackContext(state, attackerId, targetId, action, false);
      if (ctx.cannotTarget) {
        continue;
      }

      teamStats.targetAttempts++;
      if (action.usageTime === 'standard') {
        teamStats.standardTargetAttempts = (teamStats.standardTargetAttempts ?? 0) + 1;
      }

      // Apply any runtime explosion expansions from onAttackRoll hooks.
      const explosionPredicate: ExplosionPredicate =
        hookExplosionMinFirst < 10 || hookExplosionMinBonus < 10
          ? {
              firstDie: (roll) =>
                ctx.explosionPredicate.firstDie(roll) || roll >= hookExplosionMinFirst,
              bonusDie: (roll) =>
                ctx.explosionPredicate.bonusDie(roll) || roll >= hookExplosionMinBonus,
              maxExplosions: ctx.explosionPredicate.maxExplosions,
              suppressed: ctx.explosionPredicate.suppressed,
            }
          : ctx.explosionPredicate;

      // Failure chance is checked BEFORE miss chance and attack roll; on failure suppress ALL effects.
      const failureChanceFailed = ctx.failureChance > 0 && state.rng.next() < ctx.failureChance;
      if (failureChanceFailed) {
        if (state.verbose) {
          console.log(
            `Round ${state.round}: ${attackerSnapshot.name} fails to execute ${action.name} (failure chance)`,
          );
        }
        continue;
      }

      const missChanceFailed = ctx.missChance > 0 && state.rng.next() < ctx.missChance;

      const isCritImmune =
        ctx.isSteeled ||
        targetSnapshot.tagDefenses.immune.has('critical hit') ||
        targetSnapshot.tagDefenses.immune.has('critical hits');

      const targetAdj = evaluateAttackAdjustments(
        state,
        attackerId,
        targetId,
        action,
        action.extraDamageDice,
        action.extraDamageFlat,
        isCritImmune,
      );

      const { roll, accuracyBonus: rerollAccBonus } = rollAttackWithReroll(
        state,
        attackerState,
        attackerSnapshot,
        action,
        explosionPredicate,
        ctx.rollMode,
        targetAdj.minimumDieRoll,
      );

      // Exposed applies to this attack and clears immediately when attacked (Reference.tex L221-222).
      clearExposedOnAttack(targetState);

      // Illusory Twin: 1-charge 0-defense intercept on a targeted attack, then destroys twin & dismisses.
      if (action.areaRank === null && targetState.illusoryTwinActive) {
        const { sourceKey } = targetState.illusoryTwinActive;
        targetState.illusoryTwinActive = undefined;
        dismissSourceAttunement(targetState, sourceKey);
        continue;
      }

      // Precognitive Defense / Greater Precognitive Defense: auto-activate when targeted while unaware.
      if (targetState.autoProtectUnaware) {
        const isUnaware = targetState.effects.some(
          (e) => e.effectId === 'unaware' || e.targetTag?.toLowerCase() === 'partially unaware',
        );
        if (isUnaware) {
          const { sourceKey, grantBraced } = targetState.autoProtectUnaware;
          targetState.autoProtectUnaware = undefined;
          dismissSourceAttunement(targetState, sourceKey);
          targetState.effects = targetState.effects.filter(
            (e) =>
              e.effectId !== 'dazed' &&
              e.effectId !== 'unaware' &&
              e.targetTag?.toLowerCase() !== 'partially unaware',
          );
          applyEffect(state, targetId, {
            instanceId: `${sourceKey}:immunity:${state.nextEffectOrder}`,
            effectId: 'failure chance',
            sourceKey: `${sourceKey}:immunity`,
            sourceId: targetId,
            duration: 'fixed',
            durationRemaining: 1,
            magnitude: 0,
            conditionImmunity: ['dazed', 'unaware'],
            immunePartiallyUnaware: true,
          });
          if (grantBraced) {
            applyEffect(state, targetId, {
              instanceId: `${sourceKey}:braced:${state.nextEffectOrder}`,
              effectId: 'braced',
              sourceKey: `${sourceKey}:braced`,
              sourceId: targetId,
              duration: 'fixed',
              durationRemaining: 1,
            });
          }
          continue;
        }
      }

      // Absorb Magic (onHitOnly: false): consumes 1 charge before hit/miss/effect application.
      if (
        action.isMagical &&
        targetState.negateMagicAttacks &&
        !targetState.negateMagicAttacks.onHitOnly &&
        targetState.negateMagicAttacks.remaining > 0
      ) {
        targetState.negateMagicAttacks.remaining -= 1;
        if (targetState.negateMagicAttacks.remaining <= 0) {
          const { sourceKey } = targetState.negateMagicAttacks;
          targetState.negateMagicAttacks = undefined;
          dismissSourceAttunement(targetState, sourceKey);
        }
        continue;
      }

      const perTargetAccMods = [
        ...extraAccMods,
        ...getTargetScopedPenaltyMods(attackerState, targetId),
      ];
      if (targetAdj.accuracyBonus !== 0) {
        perTargetAccMods.push({
          sourceKey: 'ability_behavior_adjustment',
          sourceKind: 'misc',
          value: targetAdj.accuracyBonus,
        });
      }
      if (rerollAccBonus !== 0) {
        perTargetAccMods.push({
          sourceKey: 'reroll_bonus',
          sourceKind: 'misc',
          value: rerollAccBonus,
        });
      }

      const totalAccuracy = computeContextAccuracy(
        attackerSnapshot,
        action,
        ctx,
        perTargetAccMods.length > 0 ? perTargetAccMods : undefined,
      );
      const defResult = resolveContextDefense(ctx, targetSnapshot, action.defenses);
      const critOnlyBonus = action.critAccuracyBonus + ctx.critOnlyBonus + hookCritAccTotal;
      let total = roll.total + totalAccuracy;

      let rawOutcome = missChanceFailed
        ? { degree: 'Miss' as const, critCount: 0 }
        : evaluateOutcome(total, defResult.effectiveDefense, critOnlyBonus);
      let outcome = capOutcomeForCannotCrit(rawOutcome, action.cannotCrit);

      let hit = outcome.degree !== 'Miss';

      // Blessing of Precision: on missed attack, reroll d20 keeping higher; dismiss on hit/crit.
      if (!hit && !missChanceFailed && attackerState.rerollOnMiss) {
        const { sourceKey, dismissOnHit } = attackerState.rerollOnMiss;
        const rerolled = rollAttackWithReroll(
          state,
          attackerState,
          attackerSnapshot,
          action,
          explosionPredicate,
          ctx.rollMode,
          targetAdj.minimumDieRoll,
        );
        const keptTotal = Math.max(roll.total, rerolled.roll.total) + totalAccuracy;
        const keptRaw = evaluateOutcome(keptTotal, defResult.effectiveDefense, critOnlyBonus);
        const keptOutcome = capOutcomeForCannotCrit(keptRaw, action.cannotCrit);
        if (keptTotal >= total) {
          total = keptTotal;
          rawOutcome = keptRaw;
          outcome = keptOutcome;
          hit = outcome.degree !== 'Miss';
        }
        if (hit && dismissOnHit) {
          attackerState.rerollOnMiss = undefined;
          dismissSourceAttunement(attackerState, sourceKey);
        }
      }

      // Instant Reversal -- Decision: rewind missed attack once (stamina stays spent) and dismiss.
      if (!hit && !missChanceFailed && attackerState.rewindActionOnMiss) {
        const { sourceKey } = attackerState.rewindActionOnMiss;
        attackerState.rewindActionOnMiss = undefined;
        dismissSourceAttunement(attackerState, sourceKey);
        const rewound = rollAttackWithReroll(
          state,
          attackerState,
          attackerSnapshot,
          action,
          explosionPredicate,
          ctx.rollMode,
          targetAdj.minimumDieRoll,
        );
        total = rewound.roll.total + totalAccuracy;
        rawOutcome = evaluateOutcome(total, defResult.effectiveDefense, critOnlyBonus);
        outcome = capOutcomeForCannotCrit(rawOutcome, action.cannotCrit);
        hit = outcome.degree !== 'Miss';
      }

      // Greater Absorb Magic (onHitOnly: true): consumes 1 charge only when a magical attack beats defenses.
      if (
        hit &&
        action.isMagical &&
        targetState.negateMagicAttacks &&
        targetState.negateMagicAttacks.onHitOnly &&
        targetState.negateMagicAttacks.remaining > 0
      ) {
        targetState.negateMagicAttacks.remaining -= 1;
        if (targetState.negateMagicAttacks.remaining <= 0) {
          const { sourceKey } = targetState.negateMagicAttacks;
          targetState.negateMagicAttacks = undefined;
          dismissSourceAttunement(targetState, sourceKey);
        }
        continue;
      }

      if (hit) {
        teamStats.hits++;
        if (action.usageTime === 'standard') {
          teamStats.standardHits = (teamStats.standardHits ?? 0) + 1;
        }
        actionHit = true;
      }

      const secondary = action.conditionalExtra;
      const secondaryHit = secondary
        ? !missChanceFailed &&
          total >= resolveContextDefense(ctx, targetSnapshot, [secondary.defense]).effectiveDefense
        : false;
      const secondaryExtra = evaluateSecondaryConditionalExtraDamage(
        relevantPower,
        secondary,
        secondaryHit,
        hit,
      );

      const condMultiplier = evaluateConditionalMultiplier(
        action,
        attackerSnapshot,
        attackerState,
        targetSnapshot,
        targetState,
      );
      const effectiveWeaponMultiplier =
        targetAdj.weaponMultiplierOverride ?? action.weaponMultiplier;
      const effectiveGlobalMultiplier =
        (targetAdj.globalMultiplierOverride ?? action.globalMultiplier) * condMultiplier;

      let targetExtraDice = effectiveExtraDice;
      let targetExtraFlat = action.extraDamageFlat + unconditionalExtra.flatBonus;
      let targetPreRolledBase = preRolledBase;

      const hasBehaviorExtraOverride =
        targetAdj.suppressExtraDamage === true ||
        targetAdj.doubleExtraDamage === true ||
        targetAdj.extraDamageDice !== action.extraDamageDice ||
        targetAdj.extraDamageFlat !== action.extraDamageFlat;
      const multipliersChanged =
        effectiveWeaponMultiplier !== action.weaponMultiplier ||
        effectiveGlobalMultiplier !== action.globalMultiplier;

      if (hasConditionalExtraDamage || hasBehaviorExtraOverride || multipliersChanged) {
        if (hasConditionalExtraDamage || hasBehaviorExtraOverride) {
          const condExtra = resolveTargetConditionalExtraDamage(
            state,
            attackerId,
            targetId,
            action,
            action.extraDamageDice,
            action.extraDamageFlat,
            isCritImmune,
          );
          const withUnconditionalDice =
            unconditionalExtra.extraDice.dice.length > 0 ||
            unconditionalExtra.extraDice.flatModifier !== 0
              ? combineDicePools(condExtra.extraDice, unconditionalExtra.extraDice)
              : condExtra.extraDice;
          targetExtraDice =
            hookExtraDice.dice.length > 0 || hookExtraDice.flatModifier !== 0
              ? combineDicePools(withUnconditionalDice, hookExtraDice)
              : withUnconditionalDice;
          targetExtraFlat = condExtra.extraFlat + unconditionalExtra.flatBonus;
        }
        if (multipliersChanged) {
          targetPreRolledBase = rollSharedBaseDamage(
            action.damageDice,
            targetExtraDice,
            effectiveWeaponMultiplier,
            effectiveGlobalMultiplier,
            state.rng,
            {
              maximized: ctx.isMaximized,
              isIndirectDamage: action.isIndirectDamage,
            },
          );
        } else {
          const intGlobal =
            Number.isInteger(effectiveGlobalMultiplier) && effectiveGlobalMultiplier >= 1
              ? effectiveGlobalMultiplier
              : 1;
          const rolledTargetExtra = action.isIndirectDamage
            ? 0
            : rollDicePool(targetExtraDice, state.rng, {
                maximized: ctx.isMaximized,
                diceMultiplier: intGlobal,
              }).total;
          targetPreRolledBase = {
            baseDiceTotal: preRolledBase.baseDiceTotal,
            extraDiceTotal: rolledTargetExtra,
          };
        }
      }

      const missMargin = outcome.degree === 'Miss' ? defResult.effectiveDefense - total : 0;
      const extraFlatCombined = targetExtraFlat + ctx.extraDamageFlat + hookExtraFlat;

      // Save RNG state before rolling crit extra dice so counterfactual stays non-intrusive.
      const counterfactualRngState =
        roll.explosions > 0 && !missChanceFailed && !defResult.isImmune ? state.rng.getState() : -1;

      const damageResult = computeDamageBreakdown({
        degree: outcome.degree,
        critCount: outcome.critCount,
        baseDice: action.damageDice,
        weaponMultiplier: effectiveWeaponMultiplier,
        globalMultiplier: effectiveGlobalMultiplier,
        powerBonus,
        extraDamageDice: targetExtraDice,
        extraDamageFlat: extraFlatCombined,
        unscaledExtraFlat: secondaryExtra.flatBonus,
        unscaledExtraDice: secondaryExtra.extraDice,
        damagePenalties: ctx.damagePenalties,
        featBonus: hookFeatBonus,
        archetypeBonus: hookArchetypeBonus,
        materialBonus: hookMaterialBonus,
        augmentBonus: hookAugmentBonus,
        buffDebuffDelta: hookBuffDelta,
        isIndirectDamage: action.isIndirectDamage,
        halfOnMiss: action.halfOnMiss,
        impactMissThreshold: action.impactMissThreshold,
        missMargin,
        missChanceFailed,
        isImmune: defResult.isImmune,
        isResistant: defResult.effectiveResistant,
        evasionNoMissDamage: isHalfOnMissSuppressed(ctx, action),
        damageMultiplierTaken: ctx.damageMultiplierTaken,
        isSteeled: ctx.isSteeled,
        maximized: ctx.isMaximized,
        rng: state.rng,
        preRolledBase: targetPreRolledBase,
      });

      // Orthogonal counterfactual explosionBonus (miss->hit, miss->crit, or hit->crit).
      if (counterfactualRngState !== -1) {
        const noExplosionTotal = total - roll.explosionBonus;
        const noExplosionOutcome = capOutcomeForCannotCrit(
          evaluateOutcome(noExplosionTotal, defResult.effectiveDefense, critOnlyBonus),
          action.cannotCrit,
        );
        if (
          noExplosionOutcome.degree !== outcome.degree ||
          noExplosionOutcome.critCount !== outcome.critCount
        ) {
          const counterfactualRng = createSeededRng(counterfactualRngState);
          const noExplosionDamage = computeDamageBreakdown({
            degree: noExplosionOutcome.degree,
            critCount: noExplosionOutcome.critCount,
            baseDice: action.damageDice,
            weaponMultiplier: action.weaponMultiplier,
            globalMultiplier: effectiveGlobalMultiplier,
            powerBonus,
            extraDamageDice: targetExtraDice,
            extraDamageFlat: extraFlatCombined,
            unscaledExtraFlat: secondaryExtra.flatBonus,
            unscaledExtraDice: secondaryExtra.extraDice,
            damagePenalties: ctx.damagePenalties,
            featBonus: hookFeatBonus,
            archetypeBonus: hookArchetypeBonus,
            materialBonus: hookMaterialBonus,
            augmentBonus: hookAugmentBonus,
            buffDebuffDelta: hookBuffDelta,
            isIndirectDamage: action.isIndirectDamage,
            halfOnMiss: action.halfOnMiss,
            impactMissThreshold: action.impactMissThreshold,
            missMargin:
              noExplosionOutcome.degree === 'Miss'
                ? defResult.effectiveDefense - noExplosionTotal
                : 0,
            missChanceFailed: false,
            isImmune: false,
            isResistant: defResult.effectiveResistant,
            evasionNoMissDamage: isHalfOnMissSuppressed(ctx, action),
            damageMultiplierTaken: ctx.damageMultiplierTaken,
            isSteeled: ctx.isSteeled,
            maximized: ctx.isMaximized,
            rng: counterfactualRng,
            preRolledBase: targetPreRolledBase,
          });
          damageResult.breakdown.explosionBonus =
            damageResult.breakdown.finalDamage - noExplosionDamage.breakdown.finalDamage;
        }
      }

      const bd = damageResult.breakdown;
      recordSourceDpr(state, teamName, attackerId, action.name, (dpr) =>
        applyBreakdownToDpr(dpr, bd),
      );

      const barrierResult = absorbDamageWithBarriers(
        state,
        targetSnapshot.teamName,
        bd.finalDamage,
      );
      const { triggeredInjury } = applyDamageAndEffects(
        targetId,
        barrierResult.remainingDamage,
        outcome.degree,
        action,
        state,
        attackerId,
      );
      if (bd.finalDamage > 0 && action.tags.some((t) => t.toLowerCase() === 'fire')) {
        resolveZoneDetonations(state, damageFireVulnerableZones(state));
      }

      if (secondary && !missChanceFailed) {
        if (
          secondaryHit &&
          hit &&
          secondary.hitConditionEffect &&
          (secondary.triggerOn !== 'injury' || triggeredInjury)
        ) {
          applyEffect(state, targetId, {
            instanceId: `${action.name}:conditional:${secondary.hitConditionEffect}:${state.nextEffectOrder}`,
            effectId: secondary.hitConditionEffect,
            sourceKey: `${action.name}:conditional:${secondary.hitConditionEffect}`,
            sourceId: attackerId,
            duration: 'fixed',
            durationRemaining: 2,
          });
        } else if (!secondaryHit && secondary.missAccuracyPenalty) {
          // Reuse no-op 'shaken' effectId with anchoredToId + magnitude so no unintended
          // Mental defense penalty or Emotion immunity rejection occurs (effects.ts is unchanged).
          applyEffect(state, attackerId, {
            instanceId: `${CONDITIONAL_MISS_PENALTY_PREFIX}${action.name}:${targetId}:${state.nextEffectOrder}`,
            effectId: 'shaken',
            sourceKey: `${CONDITIONAL_MISS_PENALTY_PREFIX}${action.name}:${targetId}`,
            sourceId: attackerId,
            anchoredToId: targetId,
            duration: secondary.missPenaltyDuration ?? 'fixed',
            durationRemaining: 2,
            magnitude: -Math.abs(secondary.missAccuracyPenalty),
          });
        }
      }

      if (hasHooks) {
        if (triggeredInjury) {
          // Attacker-side onInjury only runs offensive hooks (e.g. apply_effect/dot on injured
          // target); defender retaliation hooks (e.g. Retributive Lifebond) run on targetHooks.
          const offensiveInjuryHooks = combinedAttackerHooks.filter(
            (h) => h.effect.kind !== 'retaliate',
          );
          if (offensiveInjuryHooks.length > 0) {
            const injuryHooks = dispatchHooks(
              state,
              attackerId,
              targetId,
              'onInjury',
              offensiveInjuryHooks,
              { isCrit: outcome.degree === 'Crit' },
            );
            applyHookPayloads(state, injuryHooks);
          }
        }
        if (outcome.degree === 'Crit') {
          const critHooks = dispatchHooks(
            state,
            attackerId,
            targetId,
            'onCrit',
            combinedAttackerHooks,
            { isCrit: true },
          );
          applyHookPayloads(state, critHooks);
          const hitHooks = dispatchHooks(
            state,
            attackerId,
            targetId,
            'onHit',
            combinedAttackerHooks,
            { isCrit: true, damageDealt: bd.finalDamage },
          );
          applyHookPayloads(state, hitHooks);
        } else if (outcome.degree === 'Hit') {
          const hitHooks = dispatchHooks(
            state,
            attackerId,
            targetId,
            'onHit',
            combinedAttackerHooks,
            { isCrit: false, damageDealt: bd.finalDamage },
          );
          applyHookPayloads(state, hitHooks);
        } else {
          const missHooks = dispatchHooks(
            state,
            attackerId,
            targetId,
            'onMiss',
            combinedAttackerHooks,
            { isCrit: false },
          );
          applyHookPayloads(state, missHooks);
        }
      }

      const targetHooks = getCombatantHooks(targetState, targetSnapshot);
      if (targetHooks.length > 0) {
        const defenderRetaliations: RetaliationHookPayload[] = [];
        const attackedResult = dispatchHooks(
          state,
          targetId,
          attackerId,
          'onAttacked',
          targetHooks,
          { isCrit: outcome.degree === 'Crit' },
        );
        applyHookPayloads(state, attackedResult);
        defenderRetaliations.push(...attackedResult.retaliations);

        // Hook polarity invariant: attacker hooks dispatch with (actorId=attackerId, targetId=targetId);
        // defender hooks (onAttacked, onDamageTaken, onInjury, etc.) dispatch with (actorId=targetId, targetId=attackerId).
        if (bd.finalDamage > 0) {
          const defDmgResult = dispatchHooks(
            state,
            targetId,
            attackerId,
            'onDamageTaken',
            targetHooks,
            { isCrit: outcome.degree === 'Crit', damageDealt: bd.finalDamage },
          );
          applyHookPayloads(state, defDmgResult);
          defenderRetaliations.push(...defDmgResult.retaliations);
        }

        if (triggeredInjury) {
          const defInjuryResult = dispatchHooks(
            state,
            targetId,
            attackerId,
            'onInjury',
            targetHooks,
            { isCrit: outcome.degree === 'Crit' },
          );
          applyHookPayloads(state, defInjuryResult);
          defenderRetaliations.push(...defInjuryResult.retaliations);
        }

        if (outcome.degree !== 'Miss') {
          const beingHitResult = dispatchHooks(
            state,
            targetId,
            attackerId,
            'onBeingHit',
            targetHooks,
            { isCrit: outcome.degree === 'Crit' },
          );
          applyHookPayloads(state, beingHitResult);
          defenderRetaliations.push(...beingHitResult.retaliations);
        } else {
          const missAgainstSelfResult = dispatchHooks(
            state,
            targetId,
            attackerId,
            'onMissAgainstSelf',
            targetHooks,
            { isCrit: false },
          );
          applyHookPayloads(state, missAgainstSelfResult);
          defenderRetaliations.push(...missAgainstSelfResult.retaliations);
        }

        const triggeredResult = dispatchHooks(
          state,
          targetId,
          attackerId,
          'onTriggered',
          targetHooks,
          { isCrit: outcome.degree === 'Crit' },
        );
        applyHookPayloads(state, triggeredResult);
        defenderRetaliations.push(...triggeredResult.retaliations);

        if (defenderRetaliations.length > 0) {
          executeRetaliations(state, defenderRetaliations);
        }
      }

      if (state.verbose) {
        const attackerName = attackerSnapshot.name;
        const targetName = targetSnapshot.name;
        const typeStr = action.areaRank !== null ? 'area' : 'strike';
        const hitStr = missChanceFailed
          ? 'misses (dazzled)'
          : hit
            ? outcome.degree === 'Crit'
              ? `crits (x${1 + outcome.critCount})`
              : 'hits'
            : 'misses';
        const defenseStr = action.defenses.join(', ') || 'armor_defense';
        console.log(
          `Round ${state.round}: ${attackerName} uses ${action.name} (${typeStr}) vs ${defenseStr} → ${hitStr} ${targetName} for ${bd.finalDamage} damage`,
        );
      }
    }
  }

  // Apply Desperate Exertion non-cost -2 stamina loss post-resolution.
  if (effectiveUseDesperateExertion && !attackerState.defeated) {
    applyNonCostStaminaLoss(attackerState, 2);
    if (attackerState.defeated) {
      handleCreatureDeath(attackerId, state);
    }
  }

  if (actionHit) {
    teamStats.actionHits++;
  }
}

function getPotentialTargets(teamName: string, state: FightState): string[] {
  const potentialTargets: string[] = [];
  for (const otherTeamName in state.aliveIdsByTeam) {
    if (otherTeamName !== teamName) {
      for (const id of state.aliveIdsByTeam[otherTeamName]) {
        const c = state.combatants[id];
        if (c && c.defeated && c.phoenixResurrect?.pending) {
          continue;
        }
        potentialTargets.push(id);
      }
    }
  }
  return potentialTargets;
}

/** Locks stamina invested into a target by Invested Blow. */
export function lockInvestedStamina(
  attackerState: FightState['combatants'][string],
  targetId: string,
  amount: number = 2,
): void {
  attackerState.investedTargetIds ??= [];
  if (!attackerState.investedTargetIds.includes(targetId)) {
    attackerState.investedTargetIds.push(targetId);
  }
  attackerState.investedStaminaLock = (attackerState.investedStaminaLock ?? 0) + amount;
}

/** Unlocks any attacker's Invested Blow stamina lock tied to a defeated target. */
export function unlockInvestedStaminaOnDefeat(
  state: FightState,
  defeatedId: string,
  amountPerTarget: number = 2,
): void {
  for (const combatant of Object.values(state.combatants)) {
    const ids = combatant.investedTargetIds;
    if (!ids || ids.length === 0) {
      continue;
    }
    const idx = ids.indexOf(defeatedId);
    if (idx === -1) {
      continue;
    }
    ids.splice(idx, 1);
    combatant.investedStaminaLock = Math.max(
      0,
      (combatant.investedStaminaLock ?? 0) - amountPerTarget,
    );
  }
}

/** Updates Feral Frenzy points at end of turn, bounded strictly to `0..4`. */
export function updateFrenzyPointsAtTurnEnd(
  combatant: FightState['combatants'][string],
  attackedOtherCreature: boolean,
): number {
  const current = combatant.frenzyPoints ?? 0;
  const next = Math.max(0, Math.min(4, current + (attackedOtherCreature ? 1 : -1)));
  combatant.frenzyPoints = next;
  return next;
}

/** Spends 3 Feral Frenzy points to grant a bonus strike. Returns true if spent. */
export function spendFrenzyPointsForBonusStrike(
  combatant: FightState['combatants'][string],
): boolean {
  const current = combatant.frenzyPoints ?? 0;
  if (current < 3) {
    return false;
  }
  combatant.frenzyPoints = current - 3;
  combatant.bonusAttacksRemaining += 1;
  return true;
}

export function handleCreatureDeath(combatantId: string, state: FightState): void {
  const snapshot = state.snapshots[combatantId];
  const combatant = state.combatants[combatantId];
  combatant.defeated = true;

  // Soul of the Phoenix: keep combatantId inside aliveIdsByTeam so checkVictory does not
  // end the fight prematurely and the turn loop still visits it to resurrect next turn.
  if (combatant.phoenixResurrect && !combatant.phoenixResurrect.pending) {
    combatant.phoenixResurrect.pending = true;
    return;
  }

  const teamAlive = state.aliveIdsByTeam[snapshot.teamName];
  const index = teamAlive.indexOf(combatantId);
  if (index > -1) {
    teamAlive.splice(index, 1);
  }

  clearSourceBoundEffects(state, combatantId);
  clearEngagementOnDefeat(state, combatantId);
  clearSourceZones(state, combatantId);
  clearDelayedEffectsForTarget(state, combatantId);
  unlockInvestedStaminaOnDefeat(state, combatantId);
}

export function getDefaultAttack(attacker: Creature, rankOffset: number = 0): SimulatorReadyAttack {
  const power = Math.max(attacker.mundane_power, attacker.magical_power);
  const rank = Math.floor((attacker.level + 2) / 3) + rankOffset;
  const halfPower = Math.floor(power / 2);

  // Default medium damage scaling
  const damageTable: Record<number, DicePool> = {
    [-1]: DicePool.flat(halfPower),
    0: DicePool.xdyPlus(1, 4, halfPower),
    1: DicePool.xdyPlus(1, 6, halfPower),
    2: DicePool.xdyPlus(1, 10, halfPower),
    3: DicePool.xdyPlus(1, 8, power),
    4: DicePool.xdyPlus(halfPower, 6, 0),
    5: DicePool.xdyPlus(halfPower + 1, 6, 0),
    6: DicePool.xdyPlus(halfPower + 1, 8, 0),
    7: DicePool.xdyPlus(halfPower + 1, 10, 0),
  };

  return {
    name: 'Default attack',
    defenses: ['armor_defense'],
    areaRank: null,
    accuracyModifier: 0,
    damage: damageTable[rank] || DicePool.empty(),
    cooldown: 0,
    halfOnMiss: false,
    usageTime: 'standard',
  };
}

export function getDefaultEliteAttack(attacker: Creature): SimulatorReadyAttack {
  return {
    ...getDefaultAttack(attacker, -2),
    areaRank: 2, // Standard elite area rank
    name: 'Elite Area Sweep',
    usageTime: 'elite',
  };
}

export function checkVictory(state: FightState): CombatStepResult {
  const teamsWithAlive = Object.entries(state.aliveIdsByTeam).filter(
    ([, members]) => members.length > 0,
  );

  if (teamsWithAlive.length === 1) {
    return { status: CombatStepStatus.Victory, winner: teamsWithAlive[0][0] };
  }
  if (teamsWithAlive.length === 0) {
    return { status: CombatStepStatus.Draw, winner: null };
  }
  return { status: CombatStepStatus.Ongoing, winner: null };
}

export interface HitDegreeResult {
  degree: HitDegree;
  critCount: number;
  total: number;
  effectiveDefense: number;
  roll: D10RollResult;
}

export function calculateHitDegree(
  attackerId: string,
  defenderId: string,
  action: AttackActionSpec,
  state: FightState,
  preRolledRoll?: D10RollResult,
): HitDegreeResult {
  const attackerSnapshot = state.snapshots[attackerId];
  const defenderSnapshot = state.snapshots[defenderId];
  const ctx = deriveAttackContext(state, attackerId, defenderId, action, false);

  const roll = preRolledRoll ?? rollD10WithMode(state.rng, ctx.explosionPredicate, ctx.rollMode);
  const attackerState = state.combatants[attackerId];
  const penaltyMods = getTargetScopedPenaltyMods(attackerState, defenderId);
  const totalAccuracy = computeContextAccuracy(
    attackerSnapshot,
    action,
    ctx,
    penaltyMods.length > 0 ? penaltyMods : undefined,
  );
  const defResult = resolveContextDefense(ctx, defenderSnapshot, action.defenses);
  const critOnlyBonus = action.critAccuracyBonus + ctx.critOnlyBonus;

  const total = roll.total + totalAccuracy;
  const outcome = capOutcomeForCannotCrit(
    evaluateOutcome(total, defResult.effectiveDefense, critOnlyBonus),
    action.cannotCrit,
  );

  return {
    degree: outcome.degree,
    critCount: outcome.critCount,
    total,
    effectiveDefense: defResult.effectiveDefense,
    roll,
  };
}

export function calculateDamageDealt(
  hitDegree: HitDegree,
  critCount: number,
  action: AttackActionSpec,
  attackerId: string,
  defenderId: string,
  state: FightState,
  preRolledBase?: PreRolledBaseDamage,
  missMargin: number = 0,
): DamageBreakdownResult {
  const attackerSnapshot = state.snapshots[attackerId];
  const defenderSnapshot = state.snapshots[defenderId];
  const normalizedTags = action.tags.map((t) => normalizeTagString(String(t)));
  const tagResult = evaluateTagDefenses(normalizedTags, defenderSnapshot.tagDefenses);

  const powerBonus =
    action.powerMultiplier > 0
      ? floorAwayFromZero(getRelevantPower(attackerSnapshot, action) * action.powerMultiplier)
      : 0;

  return computeDamageBreakdown({
    degree: hitDegree,
    critCount,
    baseDice: action.damageDice,
    weaponMultiplier: action.weaponMultiplier,
    globalMultiplier: action.globalMultiplier,
    powerBonus,
    extraDamageDice: action.extraDamageDice,
    extraDamageFlat: action.extraDamageFlat,
    isIndirectDamage: action.isIndirectDamage,
    halfOnMiss: action.halfOnMiss,
    impactMissThreshold: action.impactMissThreshold,
    missMargin,
    isImmune: tagResult.isImmune,
    isResistant: tagResult.isResistant,
    rng: state.rng,
    preRolledBase,
  });
}

export function applyDamageAndEffects(
  targetId: string,
  damage: number,
  hitDegree: HitDegree,
  action: AttackActionSpec,
  state: FightState,
  attackerId: string,
): { woundsTaken: number; triggeredInjury: boolean } {
  const targetSnapshot = state.snapshots[targetId];
  const targetState = state.combatants[targetId];

  const { woundsTaken, triggeredInjury } = applyDamageToCombatant(
    targetState,
    targetSnapshot,
    damage,
    action.isSubdual,
    state.rng,
  );

  if (damage > 0 && attackerId !== targetId) {
    targetState.lastDamagedByIds ??= [];
    if (!targetState.lastDamagedByIds.includes(attackerId)) {
      targetState.lastDamagedByIds.push(attackerId);
    }
  }
  if (woundsTaken > 0) {
    targetState.gainedVitalWoundSinceLastTurn = true;
    if (state.teamStats[targetSnapshot.teamName]) {
      state.teamStats[targetSnapshot.teamName].vitalWoundsTaken += woundsTaken;
    }
  }
  const attackerStateForHistory = state.combatants[attackerId];
  if (hitDegree !== 'Miss' && attackerStateForHistory) {
    attackerStateForHistory.lastTurnHitTargetIds ??= [];
    if (!attackerStateForHistory.lastTurnHitTargetIds.includes(targetId)) {
      attackerStateForHistory.lastTurnHitTargetIds.push(targetId);
    }
  }

  if (targetState.defeated) {
    handleCreatureDeath(targetId, state);
    if (state.verbose) {
      console.log(`Round ${state.round}: ${targetSnapshot.name} is defeated`);
    }
  }

  if (hitDegree !== 'Miss' && action.debuffsToApply) {
    for (const debuff of action.debuffsToApply) {
      if (debuff.requirement === 'injured' && !triggeredInjury) {
        continue;
      }

      const effect: Omit<ActiveEffect, 'order'> = {
        instanceId: `${debuff.type}_${state.nextEffectOrder}`,
        effectId: debuff.type as EffectId,
        sourceKey: debuff.type,
        sourceId: attackerId,
        duration: debuff.duration,
        durationRemaining: debuff.durationRemaining,
      };
      const applied = applyEffect(state, targetId, effect);

      if (applied && state.verbose) {
        console.log(`Round ${state.round}: ${targetSnapshot.name} gains ${debuff.type}`);
      }
    }
  }

  return { woundsTaken, triggeredInjury };
}

function resolveTriggeredDelayedEffects(
  state: FightState,
  combatantId: string,
  phase: 'start' | 'end',
): void {
  const triggeredDelayed = tickDelayedEffects(state, combatantId, state.rng, phase);
  for (const entry of triggeredDelayed) {
    if (entry.reactiveAttack) {
      const sourceState = state.combatants[entry.sourceId];
      const sourceSnapshot = state.snapshots[entry.sourceId];
      if (!sourceState || !sourceSnapshot || sourceState.defeated) {
        continue;
      }
      const ra = entry.reactiveAttack;
      const aliveIds = state.teamOrder.flatMap((team) => state.aliveIdsByTeam[team] ?? []);
      const rawTargets = ra.enemiesOnly
        ? aliveIds.filter((id) => {
            const snap = state.snapshots[id];
            const rt = state.combatants[id];
            return Boolean(snap && rt && !rt.defeated && snap.teamName !== sourceSnapshot.teamName);
          })
        : ra.isArea
          ? aliveIds.filter((id) => {
              const snap = state.snapshots[id];
              const rt = state.combatants[id];
              return Boolean(
                snap &&
                rt &&
                !rt.defeated &&
                (id === entry.targetId || snap.teamName !== sourceSnapshot.teamName),
              );
            })
          : [entry.targetId];
      const targetIds =
        ra.targetLimit !== undefined ? rawTargets.slice(0, ra.targetLimit) : rawTargets;
      if (targetIds.length === 0) {
        continue;
      }
      const fullHpBonus =
        ra.fullHpAccuracyBonus && sourceState.hp >= sourceSnapshot.maxHp
          ? ra.fullHpAccuracyBonus
          : 0;
      const reactiveAction: AttackActionSpec = {
        name: 'Delayed Reactive Attack',
        kind: 'attack',
        sourceKind: 'spell',
        rank: sourceSnapshot.rank,
        usageTime: 'triggered',
        cooldown: 0,
        staminaCost: 0,
        isMagical: ra.isMagical ?? true,
        isBrawling: false,
        isStrike: false,
        isRanged: false,
        isProjectile: false,
        defenses: [...ra.defenses],
        areaRank: ra.isArea ? sourceSnapshot.rank : null,
        weaponAccuracy: 0,
        scalingAccuracyBonus: 0,
        accuracyModifier: (ra.accuracyModifier ?? 0) + fullHpBonus,
        critAccuracyBonus: 0,
        damageDice: entry.dice ?? DicePool.empty(),
        weaponMultiplier: 1,
        globalMultiplier: 1,
        powerMultiplier: 0,
        extraDamageDice: DicePool.empty(),
        extraDamageFlat: entry.flat ? (ra.doubleExtraDamage ? entry.flat * 2 : entry.flat) : 0,
        isIndirectDamage: false,
        isSubdual: entry.isSubdual ?? false,
        halfOnMiss: ra.halfOnMiss ?? false,
        impactMissThreshold: 0,
        sweepingCount: 0,
        isReactive: true,
        debuffsToApply: [],
        hooks: [],
        tags: [],
      };
      const reactiveResult = executeReactiveAttack(
        state,
        entry.sourceId,
        targetIds,
        reactiveAction,
        { isReactive: true, depth: 1 },
      );
      if (!reactiveResult.blockedByChaining) {
        for (const [tid, res] of Object.entries(reactiveResult.resolutions)) {
          recordSourceDpr(state, entry.sourceTeamName, entry.sourceId, 'delayed', (dpr) =>
            applyBreakdownToDpr(dpr, res.breakdown),
          );
          if (ra.injuryEffectId && res.triggeredInjury) {
            const targetState = state.combatants[tid];
            if (targetState && !targetState.defeated) {
              applyEffect(state, tid, {
                instanceId: `delayed:${entry.entryId}:${ra.injuryEffectId}:${state.nextEffectOrder}`,
                effectId: ra.injuryEffectId,
                sourceKey: `delayed:${entry.entryId}:${ra.injuryEffectId}`,
                sourceId: entry.sourceId,
                duration: 'fixed',
              });
            }
          }
        }
      }
      for (const defeatedId of reactiveResult.defeatedIds) {
        handleCreatureDeath(defeatedId, state);
      }
      continue;
    }

    const targetState = state.combatants[entry.targetId];
    const targetSnapshot = state.snapshots[entry.targetId];
    if (!targetState || !targetSnapshot || targetState.defeated) {
      continue;
    }
    const dmg = (entry.dice ? rollDicePool(entry.dice, state.rng).total : 0) + (entry.flat ?? 0);
    if (dmg > 0) {
      const { woundsTaken } = applyDamageToCombatant(
        targetState,
        targetSnapshot,
        dmg,
        entry.isSubdual ?? false,
        state.rng,
      );
      if (woundsTaken > 0 && state.teamStats[targetSnapshot.teamName]) {
        state.teamStats[targetSnapshot.teamName].vitalWoundsTaken += woundsTaken;
      }
      recordSourceDpr(state, entry.sourceTeamName, entry.sourceId, 'delayed', (dpr) => {
        dpr.delayedDamage += dmg;
        dpr.totalDamage += dmg;
      });
    }
    if (!targetState.defeated && entry.effectsToApply) {
      for (const eff of entry.effectsToApply) {
        applyEffect(state, entry.targetId, {
          instanceId: `delayed:${entry.entryId}:${eff.effectId}:${state.nextEffectOrder}`,
          effectId: eff.effectId,
          sourceKey: `delayed:${entry.entryId}:${eff.effectId}`,
          sourceId: entry.sourceId,
          duration: eff.duration,
          magnitude: eff.magnitude,
        });
      }
    }
    if (targetState.defeated) {
      handleCreatureDeath(entry.targetId, state);
    }
  }
}

function resolveZoneDetonations(
  state: FightState,
  detonatedZones: ReturnType<typeof damageFireVulnerableZones>,
): void {
  for (const zone of detonatedZones) {
    const sourceSnapshot = state.snapshots[zone.sourceId];
    const targetIds =
      zone.detonationAttack && sourceSnapshot ? resolveZoneTargets(state, zone) : [];
    if (!zone.detonationAttack || !sourceSnapshot || targetIds.length === 0) {
      continue;
    }
    const action = buildZoneDetonationAttack(zone, sourceSnapshot.rank);
    const res = executeReactiveAttack(state, zone.sourceId, targetIds, action, {
      isReactive: true,
      depth: 1,
    });
    if (!res.blockedByChaining) {
      for (const r of Object.values(res.resolutions)) {
        recordSourceDpr(state, zone.teamName, zone.sourceId, `zone:${zone.name}`, (d) =>
          applyBreakdownToDpr(d, r.breakdown),
        );
      }
    }
    for (const defeatedId of res.defeatedIds) {
      handleCreatureDeath(defeatedId, state);
    }
  }
}

export function handleEndOfTurn(attackerId: string, state: FightState): void {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  attackerState.lastDamagedByIds = [];
  attackerState.gainedVitalWoundSinceLastTurn = false;

  const endHooks = getCombatantHooks(attackerState, attackerSnapshot);
  if (endHooks.length > 0) {
    const endResult = dispatchHooks(state, attackerId, attackerId, 'onTurnEnd', endHooks);
    applyHookPayloads(state, endResult);
  }

  // 0. Tick delayed damage effects triggered by this combatant's turn end.
  resolveTriggeredDelayedEffects(state, attackerId, 'end');

  // 0b. Tick active zones owned by this combatant and apply DoTs/effects to zone targets.
  const zoneResult = tickZones(state, attackerId);
  resolveZoneDetonations(state, zoneResult.detonatedZones);
  for (const zone of zoneResult.activeZones) {
    const hasDot = Boolean(zone.dotDice) || Boolean(zone.dotFlat);
    const hasEffects = Boolean(zone.effectsToApply && zone.effectsToApply.length > 0);
    if (!hasDot && !hasEffects) {
      continue;
    }
    const rawTargets = resolveZoneTargets(state, zone);
    const zoneTargets = zone.oncePerTurnPerTarget ? [...new Set(rawTargets)] : rawTargets;
    for (const targetId of zoneTargets) {
      const targetState = state.combatants[targetId];
      const targetSnapshot = state.snapshots[targetId];
      if (!targetState || !targetSnapshot || targetState.defeated) {
        continue;
      }
      if (hasDot) {
        const dmg =
          (zone.dotDice ? rollDicePool(zone.dotDice, state.rng).total : 0) + (zone.dotFlat ?? 0);
        if (dmg > 0) {
          const { woundsTaken } = applyDamageToCombatant(
            targetState,
            targetSnapshot,
            dmg,
            false,
            state.rng,
          );
          if (woundsTaken > 0 && state.teamStats[targetSnapshot.teamName]) {
            state.teamStats[targetSnapshot.teamName].vitalWoundsTaken += woundsTaken;
          }
          recordSourceDpr(state, zone.teamName, zone.sourceId, `zone:${zone.name}`, (dpr) => {
            dpr.zoneDamage += dmg;
            dpr.totalDamage += dmg;
          });
        }
      }
      if (!targetState.defeated && zone.effectsToApply) {
        for (const eff of zone.effectsToApply) {
          applyEffect(state, targetId, {
            instanceId: `zone:${zone.zoneId}:${eff.effectId}:${state.nextEffectOrder}`,
            effectId: eff.effectId,
            sourceKey: `zone:${zone.zoneId}:${eff.effectId}`,
            sourceId: zone.sourceId,
            duration: eff.duration,
            magnitude: eff.magnitude,
          });
        }
      }
      if (targetState.defeated) {
        handleCreatureDeath(targetId, state);
      }
    }
  }

  // 1. Tick DoTs and self-applied fixed/poison expirations via effects.ts.
  const dotResult = tickEndOfTurnEffects(state, attackerId);
  if (dotResult.dotEvents.length > 0) {
    for (const event of dotResult.dotEvents) {
      const dmg = event.damage;
      if (dmg <= 0) {
        continue;
      }
      const sourceSnapshot = event.sourceId ? state.snapshots[event.sourceId] : undefined;
      if (sourceSnapshot && state.teamStats[sourceSnapshot.teamName]) {
        recordSourceDpr(
          state,
          sourceSnapshot.teamName,
          event.sourceId!,
          `dot:${event.effectId}`,
          (dpr) => {
            dpr.dotDamage += dmg;
            dpr.totalDamage += dmg;
          },
        );
      }
    }
  }

  if (attackerState.defeated) {
    handleCreatureDeath(attackerId, state);
    if (state.verbose) {
      console.log(`Round ${state.round}: ${attackerSnapshot.name} is defeated by ongoing damage`);
    }
  }

  // 1b. Vital Regeneration: if unpenalized and carrying vital wounds, spend stamina to remove 1.
  if (
    !attackerState.defeated &&
    attackerState.vitalRegen &&
    attackerState.stamina.penalty === 0 &&
    attackerState.vitalWounds.wounds.length > 0
  ) {
    removeVitalWounds(attackerState, attackerSnapshot, 1);
    spendStaminaCost(attackerState, attackerState.vitalRegen.staminaCost);
  }

  // 2. Elite Cleanse
  if (!attackerState.defeated && attackerSnapshot.elite) {
    const roll = state.rng.rollDie(10);
    if (roll === 10) {
      removeDebuffs(attackerId, state, 2);
    } else if (roll >= 6) {
      removeDebuffs(attackerId, state, 1);
    }
  }

  // 3. Expire source-linked fixed/poison-duration effects applied by this attacker on other combatants
  //    (attacker's own effects were already decremented by tickEndOfTurnEffects).
  //    Pause expiry of OTHER effects on combatants carrying stasis/frozen.
  for (const [targetId, targetState] of Object.entries(state.combatants)) {
    if (targetId === attackerId) {
      continue;
    }
    const isTargetPaused = targetState.effects.some(
      (e) => e.effectId === 'stasis' || e.effectId === 'frozen',
    );
    const effects = targetState.effects;
    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      const isTimed = effect.duration === 'fixed' || effect.duration === 'poison';
      const isStasisOrFrozen = effect.effectId === 'stasis' || effect.effectId === 'frozen';
      if (
        effect.sourceId === attackerId &&
        isTimed &&
        effect.durationRemaining !== undefined &&
        (!isTargetPaused || isStasisOrFrozen)
      ) {
        effect.durationRemaining--;
        if (effect.durationRemaining <= 0) {
          if (effect.effectId === 'stasis') {
            targetState.stasisImmuneUntilShortRest = true;
          }
          effects.splice(i, 1);
          if (state.verbose) {
            const targetName = state.snapshots[targetId].name;
            console.log(`Round ${state.round}: Debuff ${effect.effectId} expires on ${targetName}`);
          }
        }
      }
    }
  }

  attackerState.usedMagicalActionLastTurn = usedMagicalActionThisTurn.get(attackerState) ?? false;
  usedMagicalActionThisTurn.delete(attackerState);
  if (attackerState.pendingOneShotEnhancements?.length) {
    const kept: NonNullable<CombatantRuntimeState['pendingOneShotEnhancements']> = [];
    for (const enh of attackerState.pendingOneShotEnhancements) {
      if (enh.expiresEndOfTurn) {
        if (enh.dismissOnUse) {
          dismissSourceAttunement(attackerState, enh.sourceKey);
        }
      } else {
        kept.push(enh);
      }
    }
    attackerState.pendingOneShotEnhancements = kept.length > 0 ? kept : undefined;
  }
  updateFrenzyPointsAtTurnEnd(attackerState, Boolean(attackerState.lastTurnAttacked));
}

export function removeDebuffs(combatantId: string, state: FightState, count: number): void {
  const removed = removeConditions(state.combatants[combatantId], count);
  if (state.verbose) {
    const name = state.snapshots[combatantId].name;
    for (const effect of removed) {
      console.log(`Round ${state.round}: ${name} removes condition ${effect.effectId}`);
    }
  }
}
