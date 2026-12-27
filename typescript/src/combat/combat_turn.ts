import { SimulatorReadyAttack } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';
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
  resolveContextDefense,
} from '@src/combat/combat_context';
import {
  computeDamageBreakdown,
  DamageBreakdownResult,
  evaluateOutcome,
  evaluateTagDefenses,
  floorAwayFromZero,
  PreRolledBaseDamage,
  rollSharedBaseDamage,
} from '@src/combat/combat_math';
import { isAttackAction } from '@src/combat/combat_types';
import type {
  ActiveEffect,
  AttackActionSpec,
  CombatActionSpec,
  D10RollResult,
  EffectId,
  ExplosionPredicate,
  FightState,
  HitDegree,
  ModifierEntry,
  SeededRng,
} from '@src/combat/combat_types';
import { createSeededRng, rollD10WithPredicate, rollDicePool } from '@src/combat/dice';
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
  dispatchHooks,
  type HookDispatchResult,
  type RetaliationHookPayload,
} from '@src/combat/hook_dispatch';
import { applyDamageToCombatant, resetNegativeHpAtTurnStart } from '@src/combat/vital_wounds';
import {
  absorbDamageWithBarriers,
  clearSourceZones,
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
  if (action.useHigherPower) {
    return Math.max(attackerSnapshot.mundanePower, attackerSnapshot.magicalPower);
  }
  return action.isMagical ? attackerSnapshot.magicalPower : attackerSnapshot.mundanePower;
}

function rollD10WithMode(
  rng: SeededRng,
  predicate: ExplosionPredicate,
  rollMode: 'normal' | 'focused' | 'distracted',
): D10RollResult {
  const first = rollD10WithPredicate(rng, predicate);
  if (rollMode === 'normal') {
    return first;
  }
  const second = rollD10WithPredicate(rng, predicate);
  if (rollMode === 'focused') {
    return second.total > first.total ? second : first;
  }
  return second.total < first.total ? second : first;
}

function recordDpr(
  teamStats: FightState['teamStats'][string],
  bd: DamageBreakdownResult['breakdown'],
): void {
  const dpr = teamStats.dpr;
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
  if (healed > 0 && allowOnHealHook && targetSnapshot.hooks.length > 0) {
    const onHealResult = dispatchHooks(state, targetId, targetId, 'onHeal', targetSnapshot.hooks);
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
  const result = dispatchHooks(state, combatantId, combatantId, 'onShortRest', snapshot.hooks);
  applyHookPayloads(state, result);
  return result;
}

export function executeTeamTurn(teamName: string, state: FightState): CombatStepResult {
  const attackers = [...state.aliveIdsByTeam[teamName]];
  for (const attackerId of attackers) {
    const combatant = state.combatants[attackerId];
    const snapshot = state.snapshots[attackerId];
    if (combatant.defeated) {
      continue;
    }

    // 1. Start-of-turn lifecycle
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

    if (snapshot.hooks.length > 0) {
      const startResult = dispatchHooks(
        state,
        attackerId,
        attackerId,
        'onTurnStart',
        snapshot.hooks,
      );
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
    resolveAttack(
      attackerId,
      scored.targetIds,
      action,
      state,
      teamName,
      scored.useDesperateExertion,
    );
  } else if (action.kind === 'self_buff') {
    for (const effectSpec of action.effectsToApply) {
      applyEffect(state, attackerId, {
        instanceId: `${action.name}:${effectSpec.effectId}:${state.nextEffectOrder}`,
        effectId: effectSpec.effectId,
        sourceKey: `${action.name}:${effectSpec.effectId}`,
        sourceId: attackerId,
        duration: effectSpec.duration,
        durationRemaining: effectSpec.durationRemaining,
        magnitude: effectSpec.magnitude,
        targetTag: effectSpec.targetTag,
      });
    }
    if (action.speedBonus) {
      attackerState.speedDelta += action.speedBonus;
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
    const weapon = actorSnapshot.weapons[0];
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
      halfOnMiss: false,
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
    for (const defeatedId of reactiveResult.defeatedIds) {
      handleCreatureDeath(defeatedId, state);
    }
  }
}

/**
 * Resolves a single attack action against one or more targets using the unified
 * deriveAttackContext() pipeline (0% math drift with action_ai.ts).
 */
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

  const attackerHooks = attackerSnapshot.hooks;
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

  const effectiveExtraDice =
    hookExtraDice.dice.length > 0 || hookExtraDice.flatModifier !== 0
      ? combineDicePools(action.extraDamageDice, hookExtraDice)
      : action.extraDamageDice;

  const firstTargetId = targets[0];
  const initialCtx =
    firstTargetId !== undefined
      ? deriveAttackContext(state, attackerId, firstTargetId, action, false)
      : null;

  // Multi-target attacks roll shared base damage ONCE (Combat.tex; crit extra dice roll per target).
  const preRolledBase = rollSharedBaseDamage(
    action.damageDice,
    effectiveExtraDice,
    action.weaponMultiplier,
    action.globalMultiplier,
    state.rng,
    {
      maximized: initialCtx?.isMaximized ?? false,
      isIndirectDamage: action.isIndirectDamage,
    },
  );

  const powerBonus =
    action.powerMultiplier > 0
      ? floorAwayFromZero(getRelevantPower(attackerSnapshot, action) * action.powerMultiplier)
      : 0;

  const extraAccMods: ModifierEntry[] = [];
  if (useDesperateExertion) {
    extraAccMods.push({
      sourceKey: 'desperate_exertion',
      sourceKind: 'misc',
      value: 2,
    });
  }
  const hookCritAccTotal = hookCritAccMods.reduce((sum, entry) => sum + entry.value, 0);

  teamStats.attacks++;
  let actionHit = false;

  for (const targetId of targets) {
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

    const roll = rollD10WithMode(state.rng, explosionPredicate, ctx.rollMode);

    // Exposed applies to this attack and clears immediately when attacked (Reference.tex L221-222).
    clearExposedOnAttack(targetState);

    const totalAccuracy = computeContextAccuracy(
      attackerSnapshot,
      action,
      ctx,
      extraAccMods.length > 0 ? extraAccMods : undefined,
    );
    const defResult = resolveContextDefense(ctx, targetSnapshot, action.defenses);
    const critOnlyBonus = action.critAccuracyBonus + ctx.critOnlyBonus + hookCritAccTotal;
    const total = roll.total + totalAccuracy;

    const outcome = missChanceFailed
      ? { degree: 'Miss' as const, critCount: 0 }
      : evaluateOutcome(total, defResult.effectiveDefense, critOnlyBonus);

    const hit = outcome.degree !== 'Miss';
    if (hit) {
      teamStats.hits++;
      actionHit = true;
    }

    const missMargin = outcome.degree === 'Miss' ? defResult.effectiveDefense - total : 0;
    const extraFlatCombined = action.extraDamageFlat + ctx.extraDamageFlat + hookExtraFlat;

    // Save RNG state before rolling crit extra dice so counterfactual stays non-intrusive.
    const counterfactualRngState =
      roll.explosions > 0 && !missChanceFailed && !defResult.isImmune ? state.rng.getState() : -1;

    const damageResult = computeDamageBreakdown({
      degree: outcome.degree,
      critCount: outcome.critCount,
      baseDice: action.damageDice,
      weaponMultiplier: action.weaponMultiplier,
      globalMultiplier: action.globalMultiplier,
      powerBonus,
      extraDamageDice: effectiveExtraDice,
      extraDamageFlat: extraFlatCombined,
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
      isSteeled: ctx.isSteeled,
      maximized: ctx.isMaximized,
      rng: state.rng,
      preRolledBase,
    });

    // Orthogonal counterfactual explosionBonus (miss->hit, miss->crit, or hit->crit).
    if (counterfactualRngState !== -1) {
      const noExplosionTotal = total - roll.explosionBonus;
      const noExplosionOutcome = evaluateOutcome(
        noExplosionTotal,
        defResult.effectiveDefense,
        critOnlyBonus,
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
          globalMultiplier: action.globalMultiplier,
          powerBonus,
          extraDamageDice: effectiveExtraDice,
          extraDamageFlat: extraFlatCombined,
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
          isSteeled: ctx.isSteeled,
          maximized: ctx.isMaximized,
          rng: counterfactualRng,
          preRolledBase,
        });
        damageResult.breakdown.explosionBonus =
          damageResult.breakdown.finalDamage - noExplosionDamage.breakdown.finalDamage;
      }
    }

    const bd = damageResult.breakdown;
    recordDpr(teamStats, bd);

    const barrierResult = absorbDamageWithBarriers(state, targetSnapshot.teamName, bd.finalDamage);
    const { triggeredInjury } = applyDamageAndEffects(
      targetId,
      barrierResult.remainingDamage,
      outcome.degree,
      action,
      state,
      attackerId,
    );

    if (hasHooks) {
      if (bd.finalDamage > 0) {
        const dmgTakenHooks = dispatchHooks(
          state,
          attackerId,
          targetId,
          'onDamageTaken',
          combinedAttackerHooks,
          { isCrit: outcome.degree === 'Crit' },
        );
        applyHookPayloads(state, dmgTakenHooks);
      }
      if (triggeredInjury) {
        const injuryHooks = dispatchHooks(
          state,
          attackerId,
          targetId,
          'onInjury',
          combinedAttackerHooks,
          { isCrit: outcome.degree === 'Crit' },
        );
        applyHookPayloads(state, injuryHooks);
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
          { isCrit: true },
        );
        applyHookPayloads(state, hitHooks);
      } else if (outcome.degree === 'Hit') {
        const hitHooks = dispatchHooks(
          state,
          attackerId,
          targetId,
          'onHit',
          combinedAttackerHooks,
          { isCrit: false },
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

    if (targetSnapshot.hooks.length > 0) {
      const defenderRetaliations: RetaliationHookPayload[] = [];
      const attackedResult = dispatchHooks(
        state,
        targetId,
        attackerId,
        'onAttacked',
        targetSnapshot.hooks,
        { isCrit: outcome.degree === 'Crit' },
      );
      applyHookPayloads(state, attackedResult);
      defenderRetaliations.push(...attackedResult.retaliations);

      if (outcome.degree !== 'Miss') {
        const beingHitResult = dispatchHooks(
          state,
          targetId,
          attackerId,
          'onBeingHit',
          targetSnapshot.hooks,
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
          targetSnapshot.hooks,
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
        targetSnapshot.hooks,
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

  // Apply Desperate Exertion non-cost -2 stamina loss post-resolution.
  if (useDesperateExertion && !attackerState.defeated) {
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
      potentialTargets.push(...state.aliveIdsByTeam[otherTeamName]);
    }
  }
  return potentialTargets;
}

export function handleCreatureDeath(combatantId: string, state: FightState): void {
  const snapshot = state.snapshots[combatantId];
  const combatant = state.combatants[combatantId];
  combatant.defeated = true;

  const teamAlive = state.aliveIdsByTeam[snapshot.teamName];
  const index = teamAlive.indexOf(combatantId);
  if (index > -1) {
    teamAlive.splice(index, 1);
  }

  clearSourceBoundEffects(state, combatantId);
  clearEngagementOnDefeat(state, combatantId);
  clearSourceZones(state, combatantId);
  clearDelayedEffectsForTarget(state, combatantId);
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
  const totalAccuracy = computeContextAccuracy(attackerSnapshot, action, ctx);
  const defResult = resolveContextDefense(ctx, defenderSnapshot, action.defenses);
  const critOnlyBonus = action.critAccuracyBonus + ctx.critOnlyBonus;

  const total = roll.total + totalAccuracy;
  const outcome = evaluateOutcome(total, defResult.effectiveDefense, critOnlyBonus);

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

  if (woundsTaken > 0 && state.teamStats[targetSnapshot.teamName]) {
    state.teamStats[targetSnapshot.teamName].vitalWoundsTaken += woundsTaken;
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

export function handleEndOfTurn(attackerId: string, state: FightState): void {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];

  if (attackerSnapshot.hooks.length > 0) {
    const endResult = dispatchHooks(
      state,
      attackerId,
      attackerId,
      'onTurnEnd',
      attackerSnapshot.hooks,
    );
    applyHookPayloads(state, endResult);
  }

  // 0. Tick delayed damage effects triggered by this combatant's turn end.
  const triggeredDelayed = tickDelayedEffects(state, attackerId, state.rng);
  for (const entry of triggeredDelayed) {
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
      if (state.teamStats[entry.sourceTeamName]) {
        const dpr = state.teamStats[entry.sourceTeamName].dpr;
        dpr.extraFlat += dmg;
        dpr.totalDamage += dmg;
      }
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

  // 0b. Tick active zones owned by this combatant and apply DoTs/effects to zone targets.
  const zoneResult = tickZones(state, attackerId);
  for (const zone of zoneResult.activeZones) {
    const hasDot = Boolean(zone.dotDice) || Boolean(zone.dotFlat);
    const hasEffects = Boolean(zone.effectsToApply && zone.effectsToApply.length > 0);
    if (!hasDot && !hasEffects) {
      continue;
    }
    const zoneTargets = resolveZoneTargets(state, zone);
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
          if (state.teamStats[zone.teamName]) {
            const dpr = state.teamStats[zone.teamName].dpr;
            dpr.extraFlat += dmg;
            dpr.totalDamage += dmg;
          }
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
        const dpr = state.teamStats[sourceSnapshot.teamName].dpr;
        dpr.extraFlat += dmg;
        dpr.totalDamage += dmg;
      }
    }
  }

  if (attackerState.defeated) {
    handleCreatureDeath(attackerId, state);
    if (state.verbose) {
      console.log(`Round ${state.round}: ${attackerSnapshot.name} is defeated by ongoing damage`);
    }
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
          effects.splice(i, 1);
          if (state.verbose) {
            const targetName = state.snapshots[targetId].name;
            console.log(`Round ${state.round}: Debuff ${effect.effectId} expires on ${targetName}`);
          }
        }
      }
    }
  }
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
