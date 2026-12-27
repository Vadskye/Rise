import { SimulatorReadyAttack } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';
import { selectBestAction } from '@src/combat/action_ai';
import {
  applyNonCostStaminaLoss,
  clearEngagementOnDefeat,
  consumeTurnAction,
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
import type {
  ActiveEffect,
  AttackActionSpec,
  D10RollResult,
  EffectId,
  ExplosionPredicate,
  FightState,
  HitDegree,
  ModifierEntry,
  SeededRng,
} from '@src/combat/combat_types';
import { createSeededRng, rollD10WithPredicate } from '@src/combat/dice';
import {
  applyEffect,
  clearExposedOnAttack,
  clearSourceBoundEffects,
  dispatchHooks,
  removeConditions,
  tickEndOfTurnEffects,
  tickStartOfTurnEffects,
} from '@src/combat/effects';
import { applyDamageToCombatant, resetNegativeHpAtTurnStart } from '@src/combat/vital_wounds';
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

const DOT_EFFECT_IDS = new Set<EffectId>(['bleed', 'burn', 'corrode']);

function getRelevantPower(
  attackerSnapshot: FightState['snapshots'][string],
  action: AttackActionSpec,
): number {
  if (action.useHigherPower) {
    return Math.max(attackerSnapshot.mundanePower, attackerSnapshot.magicalPower);
  }
  return action.isMagical ? attackerSnapshot.magicalPower : attackerSnapshot.mundanePower;
}

function combineDicePools(base: DicePool, addition: DicePool): DicePool {
  if (addition.dice.length === 0 && addition.flatModifier === 0) {
    return base;
  }
  const expandedDice: { size: number }[] = [];
  for (let i = 0; i < addition.multiplier; i++) {
    for (const die of addition.dice) {
      expandedDice.push({ size: die.size });
    }
  }
  let flat = addition.flatModifier * addition.multiplier;
  if (addition.weak) {
    flat *= 0.5;
  }
  flat = Math.floor(flat);
  return base.addDice(expandedDice).addModifier(flat);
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
  dpr.buffDebuffDelta += bd.buffDebuffDelta;
  dpr.halfOnMiss += bd.halfOnMiss;
  dpr.totalDamage += bd.finalDamage;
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
      return selectAndExecuteAction(attackerId, teamName, state, standardActions);
    }
  }

  return checkVictory(state);
}

function selectAndExecuteAction(
  attackerId: string,
  teamName: string,
  state: FightState,
  availableActions: readonly AttackActionSpec[],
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

  // Deterministic non-grid engagement: melee attackers spend a move action to engage.
  if (!action.isRanged && attackerState.turnActions.move) {
    tryEngageMeleeTarget(state, attackerId, scored.targetIds[0]);
  }

  consumeTurnAction(attackerState, action.usageTime);

  if (action.cooldown > 0) {
    attackerState.cooldowns[action.name] = action.cooldown;
  }

  if (!attackerSnapshot.isMonster && action.staminaCost > 0) {
    spendStaminaCost(attackerState, action.staminaCost);
  }

  resolveAttack(attackerId, scored.targetIds, action, state, teamName, scored.useDesperateExertion);

  return checkVictory(state);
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

  const hasHooks = action.hooks.length > 0;
  let hookExtraDice = DicePool.empty();
  let hookExtraFlat = 0;
  let hookFeatBonus = 0;
  let hookArchetypeBonus = 0;
  let hookBuffDelta = 0;
  let hookCritAccMods: ModifierEntry[] = [];
  let hookExplosionMinFirst = 10;
  let hookExplosionMinBonus = 10;

  if (hasHooks && targets.length > 0) {
    const rollHooks = dispatchHooks(state, attackerId, targets[0], 'onAttackRoll', action.hooks);
    hookExtraDice = rollHooks.extraDamageDice;
    hookExtraFlat = rollHooks.extraDamageBySource.misc;
    hookFeatBonus = rollHooks.extraDamageBySource.feat;
    hookArchetypeBonus = rollHooks.extraDamageBySource.archetype;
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

    const missChanceFailed = ctx.dazzledMissChance > 0 && state.rng.next() < ctx.dazzledMissChance;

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

    const { triggeredInjury } = applyDamageAndEffects(
      targetId,
      bd.finalDamage,
      outcome.degree,
      action,
      state,
      attackerId,
    );

    if (hasHooks) {
      if (bd.finalDamage > 0) {
        dispatchHooks(state, attackerId, targetId, 'onDamageTaken', action.hooks, {
          isCrit: outcome.degree === 'Crit',
        });
      }
      if (triggeredInjury) {
        dispatchHooks(state, attackerId, targetId, 'onInjury', action.hooks, {
          isCrit: outcome.degree === 'Crit',
        });
      }
      if (outcome.degree === 'Crit') {
        dispatchHooks(state, attackerId, targetId, 'onCrit', action.hooks, { isCrit: true });
        dispatchHooks(state, attackerId, targetId, 'onHit', action.hooks, { isCrit: true });
      } else if (outcome.degree === 'Hit') {
        dispatchHooks(state, attackerId, targetId, 'onHit', action.hooks, { isCrit: false });
      } else {
        dispatchHooks(state, attackerId, targetId, 'onMiss', action.hooks, { isCrit: false });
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

  // Snapshot DoT source IDs before ticking so DoT damage can be attributed to the applying team.
  const dotSources: string[] = [];
  for (const effect of attackerState.effects) {
    if (DOT_EFFECT_IDS.has(effect.effectId) && effect.dotDice) {
      dotSources.push(effect.sourceId);
    }
  }

  // 1. Tick DoTs and self-applied fixed expirations via effects.ts.
  const dotResult = tickEndOfTurnEffects(state, attackerId);
  if (dotResult.dotEvents.length > 0) {
    for (let i = 0; i < dotResult.dotEvents.length; i++) {
      const dmg = dotResult.dotEvents[i].damage;
      if (dmg <= 0) {
        continue;
      }
      const sourceId = dotSources[i];
      const sourceSnapshot = sourceId ? state.snapshots[sourceId] : undefined;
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

  // 3. Expire source-linked fixed-duration effects applied by this attacker on other combatants
  //    (attacker's own fixed-duration effects were already decremented by tickEndOfTurnEffects).
  for (const [targetId, targetState] of Object.entries(state.combatants)) {
    if (targetId === attackerId) {
      continue;
    }
    const effects = targetState.effects;
    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      if (effect.sourceId === attackerId && effect.durationRemaining !== undefined) {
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
