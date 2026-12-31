import type { AreaSizeCode } from '@src/compiler/ast';
import { normalizeTagString } from '@src/core_mechanics/tag_utils';
import {
  evaluateActionLegality,
  evaluateAttackAdjustments,
  evaluateTargetLegality,
  type AttackAdjustmentResult,
} from '@src/combat/ability_behaviors';
import { canPayStaminaCost, canUseDesperateExertion } from '@src/combat/action_economy';
import {
  computeContextAccuracy,
  deriveAttackContext,
  DerivedAttackContext,
  isHalfOnMissSuppressed,
  resolveContextDefense,
} from '@src/combat/combat_context';
import {
  combineDualStrike,
  evaluateConditionalMultiplier,
  evaluateOutcome,
  evaluateSecondaryConditionalExtraDamage,
  evaluateUnconditionalExtraDamage,
  floorAwayFromZero,
} from '@src/combat/combat_math';
import { isAttackAction } from '@src/combat/combat_types';
import type {
  AttackActionSpec,
  CombatActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  EffectId,
  ExplosionPredicate,
  FightState,
  HealActionSpec,
  SelfBuffActionSpec,
  StaminaPolicy,
  ZoneActionSpec,
} from '@src/combat/combat_types';
import type { DicePool } from '@src/core_mechanics/dice_pool';

/**
 * Result of scoring a combat action across candidate targets.
 */
export interface ScoredAction {
  action: CombatActionSpec;
  targetIds: string[];
  expectedValue: number;
  useDesperateExertion: boolean;
  useDualStrike: boolean;
}

export interface ScoredAttackAction extends ScoredAction {
  action: AttackActionSpec;
}

export interface ActionScoringOptions {
  staminaPolicy?: StaminaPolicy;
  staminaReserve?: number;
  allowDesperateExertion?: boolean;
}

const PMF_LENGTH = 31; // indices 0..30; index 0 is always 0
const MAX_CAPPED_EXPLOSIONS = 2;
const DESPERATE_EXERTION_ACCURACY_BONUS = 2;
const DESPERATE_EXERTION_STAMINA_COST_HEURISTIC = 1.5;
const DESPERATE_EXERTION_UNCONSCIOUS_PENALTY = 1000;

const pmfCache = new Map<string, readonly number[]>();

const SELF_PREBUFF_EFFECT_IDS = new Set<EffectId>([
  'empowered',
  'focused',
  'honed',
  'maximized',
  'primed',
  'braced',
  'shielded',
  'fortified',
  'steeled',
]);

const SEVERE_DEBUFF_NAMES = new Set<string>([
  'unconscious',
  'panicked',
  'dazed',
  'confused',
  'unaware',
  'prone',
  'grappled',
  'sickened',
  'exposed',
]);

function computePredicateMask(predicateFn: (roll: number) => boolean): number {
  let mask = 0;
  for (let roll = 1; roll <= 10; roll++) {
    if (predicateFn(roll)) {
      mask |= 1 << (roll - 1);
    }
  }
  return mask;
}

/**
 * Computes the exact discrete probability mass function (PMF) over capped-d10 totals (1..30).
 * Index equals the roll total; index 0 is always 0.
 * Memoized by predicate signature into frozen fixed-length arrays (zero per-target allocations).
 */
export function buildD10Pmf(
  predicate: ExplosionPredicate,
  rollMode: 'normal' | 'focused' | 'distracted',
  minimumDieRoll?: number,
): readonly number[] {
  const minRoll =
    minimumDieRoll !== undefined && minimumDieRoll > 1
      ? Math.min(10, Math.floor(minimumDieRoll))
      : 1;
  const maxExp = predicate.suppressed
    ? 0
    : Math.min(
        MAX_CAPPED_EXPLOSIONS,
        Math.max(0, predicate.maxExplosions ?? MAX_CAPPED_EXPLOSIONS),
      );
  const firstMask = maxExp === 0 ? 0 : computePredicateMask(predicate.firstDie);
  const bonusMask = maxExp <= 1 ? 0 : computePredicateMask(predicate.bonusDie);
  const key = `${maxExp}|${firstMask}|${bonusMask}|${rollMode}|${minRoll}`;

  const cached = pmfCache.get(key);
  if (cached) {
    return cached;
  }

  const normal = new Float64Array(PMF_LENGTH);
  for (let r1 = 1; r1 <= 10; r1++) {
    // Parity with combat_turn.ts rollD10WithMode: clamp the base die roll up to minimumDieRoll.
    const effR1 = r1 < minRoll ? minRoll : r1;
    const explodes1 = maxExp >= 1 && ((firstMask >> (effR1 - 1)) & 1) === 1;
    if (!explodes1) {
      normal[effR1] += 0.1;
      continue;
    }

    for (let r2 = 1; r2 <= 10; r2++) {
      const explodes2 = maxExp >= 2 && ((bonusMask >> (r2 - 1)) & 1) === 1;
      if (!explodes2) {
        normal[effR1 + r2] += 0.01;
        continue;
      }

      for (let r3 = 1; r3 <= 10; r3++) {
        normal[effR1 + r2 + r3] += 0.001;
      }
    }
  }

  const result = new Array<number>(PMF_LENGTH).fill(0);
  if (rollMode === 'normal') {
    for (let k = 1; k < PMF_LENGTH; k++) {
      result[k] = normal[k];
    }
  } else {
    const cdf = new Float64Array(PMF_LENGTH);
    for (let k = 1; k < PMF_LENGTH; k++) {
      cdf[k] = cdf[k - 1] + normal[k];
    }

    if (rollMode === 'focused') {
      // P(max <= k) = F(k)^2  =>  P(max = k) = F(k)^2 - F(k-1)^2
      for (let k = 1; k < PMF_LENGTH; k++) {
        const prev = cdf[k - 1];
        const curr = cdf[k];
        const prob = curr * curr - prev * prev;
        result[k] = prob > 0 ? prob : 0;
      }
    } else {
      // distracted: P(min >= k) = (1 - F(k-1))^2  =>  P(min = k) = (1 - F(k-1))^2 - (1 - F(k))^2
      for (let k = 1; k < PMF_LENGTH; k++) {
        const survPrev = 1 - cdf[k - 1];
        const survCurr = 1 - cdf[k];
        const prob = survPrev * survPrev - survCurr * survCurr;
        result[k] = prob > 0 ? prob : 0;
      }
    }
  }

  const frozen = Object.freeze(result);
  pmfCache.set(key, frozen);
  return frozen;
}

function getRelevantPower(snapshot: CombatantSnapshot, action: AttackActionSpec): number {
  if (action.useHigherPower) {
    return Math.max(snapshot.mundanePower, snapshot.magicalPower);
  }
  return action.isMagical ? snapshot.magicalPower : snapshot.mundanePower;
}

function expectedPoolDamage(pool: DicePool, diceMultiplier: number, maximized: boolean): number {
  if (diceMultiplier <= 0) {
    return 0;
  }
  if (pool.dice.length === 0 && pool.flatModifier === 0) {
    return 0;
  }
  const effectivePool = maximized || pool.maximized ? pool.maximize() : pool;
  return effectivePool.averageDamage() * diceMultiplier;
}

function hasActiveEffect(combatant: CombatantRuntimeState, effectId: string): boolean {
  const normalized = effectId.toLowerCase();
  return combatant.effects.some((effect) => effect.effectId.toLowerCase() === normalized);
}

function isTargetImmuneToDebuff(targetSnapshot: CombatantSnapshot, debuffName: string): boolean {
  const immune = targetSnapshot.tagDefenses.immune;
  if (immune.size === 0) {
    return false;
  }
  const normalized = normalizeTagString(debuffName);
  if (immune.has(normalized)) {
    return true;
  }
  if (
    (normalized === 'frightened' || normalized === 'panicked' || normalized === 'goaded') &&
    immune.has('emotion')
  ) {
    return true;
  }
  return false;
}

function computeDebuffAndHookBonus(
  attackerSnapshot: CombatantSnapshot,
  attackerState: CombatantRuntimeState,
  targetSnapshot: CombatantSnapshot,
  targetState: CombatantRuntimeState,
  action: AttackActionSpec,
  hitProb: number,
  critProb: number,
  nonCritHitDamage: number,
): number {
  let bonus = 0;
  const targetAlreadyInjured = targetState.hp <= targetSnapshot.injuryPoint;
  const hitWouldInjure = targetState.hp - nonCritHitDamage <= targetSnapshot.injuryPoint;

  // Debuffs parsed from ActiveAbility text.
  for (const debuff of action.debuffsToApply) {
    const normalized = normalizeTagString(debuff.type);
    if (!normalized || isTargetImmuneToDebuff(targetSnapshot, normalized)) {
      continue;
    }

    if (debuff.requirement === 'injured') {
      if (targetAlreadyInjured) {
        const executeWeight = SEVERE_DEBUFF_NAMES.has(normalized) ? 8 : 5;
        bonus += hitProb * executeWeight;
      } else if (hitWouldInjure) {
        bonus += hitProb * 1.5;
      }
      continue;
    }

    if (hasActiveEffect(targetState, normalized)) {
      continue;
    }

    if (normalized === 'exposed') {
      // Exposed sets up a strong payoff (+4 effective accuracy on the next attack).
      bonus += hitProb * 4.5;
    } else if (SEVERE_DEBUFF_NAMES.has(normalized)) {
      bonus += hitProb * 3.5;
    } else {
      bonus += hitProb * 2.5;
    }
  }

  // Structured Phase 5 hook payloads.
  for (const entry of action.hooks) {
    const effect = entry.effect;
    if (effect.kind === 'apply_effect') {
      if (effect.self) {
        if (
          SELF_PREBUFF_EFFECT_IDS.has(effect.effectId) &&
          !hasActiveEffect(attackerState, effect.effectId)
        ) {
          bonus += 4;
        }
        continue;
      }

      if (isTargetImmuneToDebuff(targetSnapshot, effect.effectId)) {
        continue;
      }
      if (effect.injuredOnly && !targetAlreadyInjured) {
        continue;
      }

      const scale = entry.trigger === 'onCrit' ? critProb : entry.trigger === 'onHit' ? hitProb : 1;
      if (effect.injuredOnly && targetAlreadyInjured) {
        bonus += scale * (SEVERE_DEBUFF_NAMES.has(effect.effectId) ? 9 : 6);
      } else if (!hasActiveEffect(targetState, effect.effectId)) {
        bonus +=
          scale *
          (effect.effectId === 'exposed'
            ? 4.5
            : SEVERE_DEBUFF_NAMES.has(effect.effectId)
              ? 3.5
              : 2.5);
      }
    } else if (effect.kind === 'dot') {
      const avgDot = expectedPoolDamage(effect.dice, 1, false);
      const triggerProb = entry.trigger === 'onCrit' ? critProb : hitProb;
      const critFactor =
        effect.doubleOnCrit && entry.trigger === 'onHit'
          ? 1 + critProb / Math.max(hitProb, 1e-9)
          : 1;
      // Estimate ~1.5 ticks before removal or combat end.
      bonus += triggerProb * avgDot * critFactor * 1.5;
    }
  }

  // Explicit prebuff hint bonus when attacker's hint lists this ability and no matching effect is active.
  if (attackerSnapshot.simHints.prebuffAbilityNames?.includes(action.name)) {
    const hasBuffAlready = action.hooks.some(
      (hook) =>
        hook.effect.kind === 'apply_effect' &&
        hook.effect.self &&
        hasActiveEffect(attackerState, hook.effect.effectId),
    );
    if (!hasBuffAlready) {
      bonus += 5;
    }
  }

  return bonus;
}

interface TargetEvEvaluation {
  expectedValue: number;
  cannotTarget: boolean;
  isImmune: boolean;
}

const CONDITIONAL_MISS_PENALTY_PREFIX = 'conditional_miss_penalty:';

function buildMinOfTwoPmf(base: readonly number[]): number[] {
  const out = new Array<number>(base.length).fill(0);
  let tail = 1;
  for (let k = 1; k < base.length; k++) {
    const p = base[k];
    if (p > 0) {
      const nextTail = Math.max(0, tail - p);
      out[k] = tail * tail - nextTail * nextTail;
      tail = nextTail;
    }
  }
  return out;
}

function canAffordRerollStamina(
  currentStamina: number,
  rerollCost: number,
  policy: StaminaPolicy,
): boolean {
  if (rerollCost <= 0) {
    return true;
  }
  if (policy === 'spendNone') {
    return false;
  }
  return (
    currentStamina >= rerollCost || (policy === 'burnNegative' && currentStamina - rerollCost >= -4)
  );
}

function evaluateTargetEv(
  attackerSnapshot: CombatantSnapshot,
  attackerState: CombatantRuntimeState,
  targetSnapshot: CombatantSnapshot,
  targetState: CombatantRuntimeState,
  action: AttackActionSpec,
  ctx: DerivedAttackContext,
  accuracyBonus: number = 0,
  policy: StaminaPolicy = 'spendToHalf',
  adjustments?: AttackAdjustmentResult,
): TargetEvEvaluation {
  if (ctx.cannotTarget) {
    return { expectedValue: -Infinity, cannotTarget: true, isImmune: false };
  }
  if (ctx.isImmune) {
    return { expectedValue: 0, cannotTarget: false, isImmune: true };
  }

  const rerollCost = action.rerollStaminaCost ?? 0;
  const usesReplaceReroll =
    action.rerollMode === 'replace_with_bonus' &&
    canAffordRerollStamina(attackerState.stamina.current, rerollCost, policy);
  const rerollAccBonus = usesReplaceReroll ? (action.rerollAccuracyBonus ?? 0) : 0;

  const extraMods = [];
  if (accuracyBonus !== 0) {
    extraMods.push({
      sourceKey: 'ai_eval_bonus',
      sourceKind: 'misc' as const,
      value: accuracyBonus,
    });
  }
  if (adjustments && adjustments.accuracyBonus !== 0) {
    extraMods.push({
      sourceKey: 'ability_behavior_adjustment',
      sourceKind: 'misc' as const,
      value: adjustments.accuracyBonus,
    });
  }
  if (rerollAccBonus !== 0) {
    extraMods.push({
      sourceKey: 'reroll_bonus',
      sourceKind: 'misc' as const,
      value: rerollAccBonus,
    });
  }
  for (const effect of attackerState.effects) {
    if (
      effect.sourceKey.startsWith(CONDITIONAL_MISS_PENALTY_PREFIX) &&
      effect.anchoredToId === targetSnapshot.id &&
      effect.magnitude !== undefined &&
      effect.magnitude !== 0
    ) {
      extraMods.push({
        sourceKey: effect.sourceKey,
        sourceKind: 'condition' as const,
        value: effect.magnitude,
      });
    }
  }
  const totalAccuracy = computeContextAccuracy(
    attackerSnapshot,
    action,
    ctx,
    extraMods.length > 0 ? extraMods : undefined,
  );
  const defResult = resolveContextDefense(ctx, targetSnapshot, action.defenses);
  const effectiveDefense = defResult.effectiveDefense;
  const critOnlyBonus = action.critAccuracyBonus + ctx.critOnlyBonus;

  const basePmf = buildD10Pmf(ctx.explosionPredicate, ctx.rollMode, adjustments?.minimumDieRoll);
  const pmf = action.rerollMode === 'lower' ? buildMinOfTwoPmf(basePmf) : basePmf;

  const weaponMultiplier = adjustments?.weaponMultiplierOverride ?? action.weaponMultiplier ?? 1;
  const condMultiplier = evaluateConditionalMultiplier(
    action,
    attackerSnapshot,
    attackerState,
    targetSnapshot,
    targetState,
  );
  const globalMultiplier =
    (adjustments?.globalMultiplierOverride ?? action.globalMultiplier ?? 1) * condMultiplier;
  const intGlobal =
    Number.isInteger(globalMultiplier) && globalMultiplier >= 1 ? globalMultiplier : 1;
  const globalScale = intGlobal !== globalMultiplier ? globalMultiplier : 1;

  const relevantPower = getRelevantPower(attackerSnapshot, action);
  const unconditionalExtra = evaluateUnconditionalExtraDamage(relevantPower, action);
  const powerBonus =
    action.powerMultiplier > 0 ? floorAwayFromZero(relevantPower * action.powerMultiplier) : 0;
  const maximized = action.isIndirectDamage ? false : ctx.isMaximized;

  const adjExtraDice = adjustments?.suppressExtraDamage
    ? undefined
    : (adjustments?.extraDamageDice ?? action.extraDamageDice);
  const adjExtraFlat = adjustments?.suppressExtraDamage
    ? 0
    : (adjustments?.extraDamageFlat ?? action.extraDamageFlat);

  const baseAvg = expectedPoolDamage(action.damageDice, weaponMultiplier * intGlobal, maximized);
  const extraDiceAvg = action.isIndirectDamage
    ? 0
    : (adjExtraDice ? expectedPoolDamage(adjExtraDice, intGlobal, maximized) : 0) +
      expectedPoolDamage(unconditionalExtra.extraDice, intGlobal, maximized) +
      expectedPoolDamage(ctx.extraDamageDice, intGlobal, maximized);
  const extraFlatTotal = action.isIndirectDamage
    ? 0
    : (adjExtraFlat + unconditionalExtra.flatBonus + ctx.extraDamageFlat) * intGlobal;
  const powerTotal = powerBonus * intGlobal;
  const penaltiesTotal = ctx.damagePenalties * intGlobal;

  const nonCritUnscaled = baseAvg + extraDiceAvg + extraFlatTotal + powerTotal + penaltiesTotal;
  const nonCritDamage = Math.max(1, nonCritUnscaled * globalScale);
  const secondary = action.conditionalExtra;
  const secondaryDefense = secondary
    ? resolveContextDefense(ctx, targetSnapshot, [secondary.defense]).effectiveDefense
    : Infinity;

  // Miss chance (dazzled, blinded, target invisible) bypasses halfOnMiss and Impact.
  // Failure chance (deafened, etc.) suppresses ALL effects including halfOnMiss and debuffs.
  const successFactor = (1 - ctx.failureChance) * (1 - ctx.missChance);
  const impactThreshold = action.impactMissThreshold ?? 0;

  let expectedDamage = 0;
  let hitProb = 0;
  let critProb = 0;

  for (let rollTotal = 1; rollTotal < PMF_LENGTH; rollTotal++) {
    const prob = pmf[rollTotal];
    if (prob === 0) {
      continue;
    }

    const total = rollTotal + totalAccuracy;
    const rawOutcome = evaluateOutcome(total, effectiveDefense, critOnlyBonus);
    const outcome =
      action.cannotCrit && rawOutcome.degree === 'Crit'
        ? { degree: 'Hit' as const, critCount: 0 }
        : rawOutcome;

    if (outcome.degree === 'Miss') {
      const missMargin = effectiveDefense - total;
      const impactTriggered =
        impactThreshold > 0 && missMargin > 0 && missMargin <= impactThreshold;
      const getsHalfOnMiss =
        !ctx.isResistant &&
        !isHalfOnMissSuppressed(ctx, action) &&
        (action.halfOnMiss || impactTriggered);
      if (getsHalfOnMiss) {
        const rawHalfDmg = Math.floor(nonCritDamage / 2);
        const halfDmg =
          ctx.damageMultiplierTaken === 0.5 && rawHalfDmg > 0
            ? Math.max(1, Math.floor(rawHalfDmg * 0.5))
            : rawHalfDmg;
        expectedDamage += prob * successFactor * halfDmg;
      }
      continue;
    }

    const effectiveProb = prob * successFactor;
    hitProb += effectiveProb;

    if (outcome.degree === 'Crit') {
      critProb += effectiveProb;
    }

    const effectiveCritCount =
      outcome.degree === 'Crit' && !ctx.isSteeled && outcome.critCount > 0 ? outcome.critCount : 0;
    const secondaryHit = secondary ? total >= secondaryDefense : false;
    // Secondary-defense conditional extra damage (e.g. Fake Out+) is excluded from globalMultiplier scaling.
    const secondaryEval = action.isIndirectDamage
      ? undefined
      : evaluateSecondaryConditionalExtraDamage(relevantPower, secondary, secondaryHit, true);
    const secondaryExtra = secondaryEval
      ? secondaryEval.flatBonus +
        (secondaryEval.extraDice.dice.length === 0 && secondaryEval.extraDice.flatModifier === 0
          ? 0
          : expectedPoolDamage(secondaryEval.extraDice, 1, ctx.isMaximized))
      : 0;
    const preTakenMultDamage =
      (effectiveCritCount > 0
        ? Math.max(1, nonCritUnscaled * (1 + effectiveCritCount) * globalScale)
        : nonCritDamage) + secondaryExtra;
    const outcomeDamage =
      ctx.damageMultiplierTaken === 0.5 && preTakenMultDamage > 0
        ? Math.max(1, Math.floor(preTakenMultDamage * 0.5))
        : preTakenMultDamage;

    expectedDamage += effectiveProb * outcomeDamage;
  }

  const strikeCount = Math.max(1, action.strikeCount ?? 1);
  const effectBonus = computeDebuffAndHookBonus(
    attackerSnapshot,
    attackerState,
    targetSnapshot,
    targetState,
    action,
    hitProb,
    critProb,
    nonCritDamage,
  );
  const rerollPenalty =
    usesReplaceReroll && rerollCost > 0 ? staminaPenaltyForPolicy(rerollCost, policy) : 0;

  return {
    expectedValue: expectedDamage * strikeCount + effectBonus - rerollPenalty,
    cannotTarget: false,
    isImmune: false,
  };
}

const CONE_MAX_TARGETS: Partial<Record<AreaSizeCode, number>> = {
  small: 2,
  med: 4,
  large: 6,
};

function resolveMaxTargets(action: AttackActionSpec): number {
  if (action.areaShape === 'cone' && action.areaSize !== undefined) {
    const coneTargets = CONE_MAX_TARGETS[action.areaSize];
    if (coneTargets !== undefined) {
      return coneTargets;
    }
  }
  if (action.areaRank !== null) {
    return 1 + action.areaRank;
  }
  if (action.sweepingCount > 0) {
    return 1 + action.sweepingCount;
  }
  return 1;
}

function buildDualStrikeAction(
  attackerSnapshot: CombatantSnapshot,
  action: AttackActionSpec,
): AttackActionSpec | null {
  if (
    action.cannotDualStrike ||
    !action.isStrike ||
    action.isMagical ||
    action.sourceKind === 'spell' ||
    action.sourceKind === 'cantrip'
  ) {
    return null;
  }
  if (
    attackerSnapshot.weapons.length < 2 ||
    attackerSnapshot.dexterity < 2 ||
    attackerSnapshot.hasShield
  ) {
    return null;
  }

  const primary = attackerSnapshot.weapons[0];
  const secondary = attackerSnapshot.weapons[1];
  if (primary.isProjectile !== secondary.isProjectile) {
    return null;
  }

  const dual = combineDualStrike(
    primary,
    secondary,
    attackerSnapshot.dexterity,
    attackerSnapshot.hasShield,
    false,
  );

  return {
    ...action,
    weaponAccuracy: dual.combinedAccuracyModifier,
    damageDice: dual.combinedDamageDice,
    powerMultiplier: dual.powerMultiplier,
    impactMissThreshold: dual.impactMissThreshold,
    critAccuracyBonus: dual.critAccuracyBonus,
    isSubdual: dual.isSubdual,
    isProjectile: primary.isProjectile && secondary.isProjectile,
    isRanged: primary.isRanged && secondary.isRanged,
  };
}

function staminaPenaltyForPolicy(cost: number, policy: StaminaPolicy): number {
  if (cost <= 0) {
    return 0;
  }
  switch (policy) {
    case 'spendToHalf':
    case 'reserve':
      return cost * 0.25;
    case 'spendToZero':
    case 'burnNegative':
      return cost * 0.05;
    case 'spendNone':
      return Infinity;
  }
}

function scoreVariant(
  state: FightState,
  attackerId: string,
  action: AttackActionSpec,
  validCandidates: readonly string[],
  accuracyBonus: number,
  policy: StaminaPolicy,
  isDualStrike: boolean,
  useDesperateExertion: boolean,
): ScoredAttackAction {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];

  const evaluated: { targetId: string; ev: number }[] = [];
  let sawImmune = false;

  for (const targetId of validCandidates) {
    const targetSnapshot = state.snapshots[targetId];
    const targetState = state.combatants[targetId];
    if (!targetSnapshot || !targetState || targetState.defeated) {
      continue;
    }

    if (!evaluateTargetLegality(state, attackerId, targetId, action).allowed) {
      continue;
    }

    const ctx = deriveAttackContext(state, attackerId, targetId, action, false);
    const isCritImmune =
      ctx.isSteeled ||
      targetSnapshot.tagDefenses.immune.has('critical hit') ||
      targetSnapshot.tagDefenses.immune.has('critical hits');
    const adjustments = evaluateAttackAdjustments(
      state,
      attackerId,
      targetId,
      action,
      action.extraDamageDice,
      action.extraDamageFlat,
      isCritImmune,
    );
    const result = evaluateTargetEv(
      attackerSnapshot,
      attackerState,
      targetSnapshot,
      targetState,
      action,
      ctx,
      accuracyBonus,
      policy,
      adjustments,
    );

    if (result.cannotTarget) {
      continue;
    }
    if (result.isImmune) {
      sawImmune = true;
      continue;
    }

    evaluated.push({ targetId, ev: result.expectedValue });
  }

  if (evaluated.length === 0) {
    return {
      action,
      targetIds: [],
      expectedValue: sawImmune ? 0 : -Infinity,
      useDesperateExertion,
      useDualStrike: isDualStrike,
    };
  }

  evaluated.sort((a, b) => b.ev - a.ev);

  const maxTargets = resolveMaxTargets(action);
  const chosen = evaluated.slice(0, maxTargets);

  let totalEv = 0;
  for (const entry of chosen) {
    totalEv += entry.ev;
  }

  totalEv -= staminaPenaltyForPolicy(action.staminaCost, policy);
  if (useDesperateExertion) {
    totalEv -= DESPERATE_EXERTION_STAMINA_COST_HEURISTIC;
    if (attackerState.stamina.current - 2 <= -5) {
      totalEv -= DESPERATE_EXERTION_UNCONSCIOUS_PENALTY;
    }
  }

  return {
    action,
    targetIds: chosen.map((entry) => entry.targetId),
    expectedValue: totalEv,
    useDesperateExertion,
    useDualStrike: isDualStrike,
  };
}

/**
 * Scores an AttackActionSpec across candidate targets using exact discrete capped-d10 PMFs
 * and deriveAttackContext() (zero math drift with combat_turn.ts).
 */
export function scoreActionForTargets(
  state: FightState,
  attackerId: string,
  action: AttackActionSpec,
  candidates: readonly string[],
  options?: ActionScoringOptions,
): ScoredAttackAction {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  if (!attackerSnapshot || !attackerState) {
    throw new Error(`Unknown attacker ID in FightState: "${attackerId}"`);
  }

  const policy: StaminaPolicy =
    options?.staminaPolicy ?? attackerSnapshot.simHints.staminaPolicy ?? 'spendToHalf';
  const reserve = options?.staminaReserve ?? attackerSnapshot.simHints.staminaReserve ?? 0;
  const allowDesperateExertion =
    policy === 'spendNone'
      ? false
      : (options?.allowDesperateExertion ??
        attackerSnapshot.simHints.allowDesperateExertion ??
        false);

  if (
    (attackerState.cooldowns[action.name] ?? 0) > 0 ||
    !canPayStaminaCost(attackerState.stamina, action.staminaCost, policy, reserve) ||
    !evaluateActionLegality(state, attackerId, action).allowed
  ) {
    return {
      action,
      targetIds: [],
      expectedValue: -Infinity,
      useDesperateExertion: false,
      useDualStrike: false,
    };
  }

  const validCandidates = candidates.filter((id) => {
    const target = state.combatants[id];
    const snapshot = state.snapshots[id];
    return Boolean(target && snapshot && !target.defeated);
  });

  if (validCandidates.length === 0) {
    return {
      action,
      targetIds: [],
      expectedValue: -Infinity,
      useDesperateExertion: false,
      useDualStrike: false,
    };
  }

  const firstCtx = deriveAttackContext(state, attackerId, validCandidates[0], action, false);
  const canTryDual = !firstCtx.blocksHeavyAndDualStrikes && !action.cannotDualStrike;
  const dualAction = canTryDual ? buildDualStrikeAction(attackerSnapshot, action) : null;
  const preferDual = Boolean(attackerSnapshot.simHints.preferDualStrike);

  const canTryDe =
    !action.cannotDesperateExertion &&
    canUseDesperateExertion(attackerState.stamina, policy, allowDesperateExertion, reserve);

  let best = scoreVariant(state, attackerId, action, validCandidates, 0, policy, false, false);

  if (canTryDe) {
    const deSingle = scoreVariant(
      state,
      attackerId,
      action,
      validCandidates,
      DESPERATE_EXERTION_ACCURACY_BONUS,
      policy,
      false,
      true,
    );
    if (deSingle.expectedValue > best.expectedValue) {
      best = deSingle;
    }
  }

  if (dualAction) {
    const dualNormal = scoreVariant(
      state,
      attackerId,
      dualAction,
      validCandidates,
      0,
      policy,
      true,
      false,
    );
    if (
      dualNormal.expectedValue > best.expectedValue ||
      (preferDual &&
        dualNormal.expectedValue === best.expectedValue &&
        !best.useDualStrike &&
        dualNormal.expectedValue > 0)
    ) {
      best = dualNormal;
    }

    if (canTryDe) {
      const deDual = scoreVariant(
        state,
        attackerId,
        dualAction,
        validCandidates,
        DESPERATE_EXERTION_ACCURACY_BONUS,
        policy,
        true,
        true,
      );
      if (deDual.expectedValue > best.expectedValue) {
        best = deDual;
      }
    }
  }

  return best;
}

function resolvePolicyAndReserve(
  attackerSnapshot: CombatantSnapshot,
  options?: ActionScoringOptions,
): { policy: StaminaPolicy; reserve: number } {
  const policy: StaminaPolicy =
    options?.staminaPolicy ?? attackerSnapshot.simHints.staminaPolicy ?? 'spendToHalf';
  const reserve = options?.staminaReserve ?? attackerSnapshot.simHints.staminaReserve ?? 0;
  return { policy, reserve };
}

function scoreSelfBuffAction(
  state: FightState,
  attackerId: string,
  action: SelfBuffActionSpec,
  options?: ActionScoringOptions,
): ScoredAction | null {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  const { policy, reserve } = resolvePolicyAndReserve(attackerSnapshot, options);

  if (
    (attackerState.cooldowns[action.name] ?? 0) > 0 ||
    !canPayStaminaCost(attackerState.stamina, action.staminaCost, policy, reserve)
  ) {
    return null;
  }

  const inactiveEffects = action.effectsToApply.filter(
    (entry) => !hasActiveEffect(attackerState, entry.effectId),
  );
  const hasBonusActions = (action.grantedActions?.length ?? 0) > 0;
  const hasSpeedBonus = (action.speedBonus ?? 0) > 0;

  if (
    action.effectsToApply.length > 0 &&
    inactiveEffects.length === 0 &&
    !hasBonusActions &&
    !hasSpeedBonus
  ) {
    return null;
  }

  const wouldPaySelfDamage =
    Boolean(action.selfDamageFractionMaxHp && action.selfDamageFractionMaxHp > 0) &&
    attackerState.hp > attackerSnapshot.injuryPoint;
  const selfDamage = wouldPaySelfDamage
    ? Math.floor(attackerSnapshot.maxHp * (action.selfDamageFractionMaxHp ?? 0))
    : 0;
  const postCostInjured =
    Math.max(0, attackerState.hp - selfDamage) <= attackerSnapshot.injuryPoint;
  if (action.requireInjured && !postCostInjured) {
    return null;
  }

  let ev = 0;
  for (const entry of inactiveEffects) {
    ev += SELF_PREBUFF_EFFECT_IDS.has(entry.effectId) ? 6 : 4;
  }
  if (hasSpeedBonus) {
    ev += Math.max(1, Math.floor((action.speedBonus ?? 0) / 5));
  }
  for (const slot of action.grantedActions ?? []) {
    ev += slot === 'bonus_attack' ? 8 : 3;
  }

  if (attackerSnapshot.simHints.prebuffAbilityNames?.includes(action.name)) {
    ev += 20;
  }
  if (selfDamage > 0) {
    ev -= (selfDamage / Math.max(1, attackerSnapshot.maxHp)) * 8;
  }

  ev -= staminaPenaltyForPolicy(action.staminaCost, policy);
  if (ev <= 0) {
    return null;
  }

  return {
    action,
    targetIds: [attackerId],
    expectedValue: ev,
    useDesperateExertion: false,
    useDualStrike: false,
  };
}

function scoreZoneAction(
  state: FightState,
  attackerId: string,
  action: ZoneActionSpec,
  candidates: readonly string[],
  options?: ActionScoringOptions,
): ScoredAction | null {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  const { policy, reserve } = resolvePolicyAndReserve(attackerSnapshot, options);

  if (
    (attackerState.cooldowns[action.name] ?? 0) > 0 ||
    !canPayStaminaCost(attackerState.stamina, action.staminaCost, policy, reserve)
  ) {
    return null;
  }

  // Avoid re-spawning the exact same active zone already maintained by this combatant.
  if (state.zones.some((z) => z.sourceId === attackerId && z.name === action.zone.name)) {
    return null;
  }

  const zone = action.zone;
  let ev = 0;
  if (zone.kind === 'barrier' && (zone.hp ?? 0) > 0) {
    ev = (zone.hp ?? 0) * 0.6;
  } else {
    const aliveEnemyCount = candidates.filter((id) => {
      const target = state.combatants[id];
      return Boolean(target && !target.defeated);
    }).length;
    const aliveAllyCount = Object.values(state.snapshots).filter((snap) => {
      const runtime = state.combatants[snap.id];
      return snap.teamName === attackerSnapshot.teamName && runtime && !runtime.defeated;
    }).length;
    const targetCount =
      zone.targetScope === 'all_allies' ? aliveAllyCount : Math.max(1, aliveEnemyCount);

    const avgDot =
      (zone.dotDice ? expectedPoolDamage(zone.dotDice, 1, false) : 0) + (zone.dotFlat ?? 0);
    if (avgDot > 0) {
      ev += targetCount * avgDot * 1.5;
    }
    if (zone.effectsToApply && zone.effectsToApply.length > 0) {
      ev += targetCount * zone.effectsToApply.length * 2.5;
    }
    if (ev === 0) {
      ev = 4;
    }
  }

  ev -= staminaPenaltyForPolicy(action.staminaCost, policy);
  if (ev <= 0) {
    return null;
  }

  return {
    action,
    targetIds: [attackerId],
    expectedValue: ev,
    useDesperateExertion: false,
    useDualStrike: false,
  };
}

function scoreHealAction(
  state: FightState,
  attackerId: string,
  action: HealActionSpec,
  options?: ActionScoringOptions,
): ScoredAction | null {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  const { policy, reserve } = resolvePolicyAndReserve(attackerSnapshot, options);

  if (
    (attackerState.cooldowns[action.name] ?? 0) > 0 ||
    !canPayStaminaCost(attackerState.stamina, action.staminaCost, policy, reserve)
  ) {
    return null;
  }

  const recipientIds =
    action.targetScope === 'self'
      ? [attackerId]
      : Object.values(state.snapshots)
          .filter((snap) => {
            const runtime = state.combatants[snap.id];
            return snap.teamName === attackerSnapshot.teamName && runtime && !runtime.defeated;
          })
          .map((snap) => snap.id);

  const avgHeal =
    (action.dice ? expectedPoolDamage(action.dice, 1, false) : 0) + (action.flat ?? 0);
  const penalty = staminaPenaltyForPolicy(action.staminaCost, policy);

  let best: ScoredAction | null = null;
  for (const recipientId of recipientIds) {
    const recipientSnapshot = state.snapshots[recipientId];
    const recipientState = state.combatants[recipientId];
    if (!recipientSnapshot || !recipientState || recipientState.defeated) {
      continue;
    }

    const missingHp = Math.max(0, recipientSnapshot.maxHp - recipientState.hp);
    const woundCount = recipientState.vitalWounds.wounds.length;
    const effectiveHeal = Math.min(missingHp, avgHeal);
    const removableWounds = Math.min(action.removeVitalWounds ?? 0, woundCount);

    if (effectiveHeal <= 0 && removableWounds <= 0) {
      continue;
    }

    const isInjured = recipientState.hp <= recipientSnapshot.injuryPoint;
    const healWeight = isInjured ? 1.5 : 0.8;
    const ev = effectiveHeal * healWeight + removableWounds * 8 - penalty;

    if (ev > 0 && (!best || ev > best.expectedValue)) {
      best = {
        action,
        targetIds: [recipientId],
        expectedValue: ev,
        useDesperateExertion: false,
        useDualStrike: false,
      };
    }
  }

  return best;
}

/**
 * Scores all provided actions (attacks, self-buffs, zones, and heals) and returns the
 * highest-EV ScoredAction, or null if none are usable.
 */
export function selectBestAction(
  state: FightState,
  attackerId: string,
  actions: readonly CombatActionSpec[],
  candidates: readonly string[],
  options?: ActionScoringOptions,
): ScoredAction | null {
  let best: ScoredAction | null = null;

  for (const action of actions) {
    let scored: ScoredAction | null = null;
    if (isAttackAction(action)) {
      const attackScored = scoreActionForTargets(state, attackerId, action, candidates, options);
      if (attackScored.expectedValue !== -Infinity && attackScored.targetIds.length > 0) {
        scored = attackScored;
      }
    } else if (action.kind === 'self_buff') {
      scored = scoreSelfBuffAction(state, attackerId, action, options);
    } else if (action.kind === 'zone') {
      scored = scoreZoneAction(state, attackerId, action, candidates, options);
    } else if (action.kind === 'heal') {
      scored = scoreHealAction(state, attackerId, action, options);
    }

    if (scored && (!best || scored.expectedValue > best.expectedValue)) {
      best = scored;
    }
  }

  return best;
}
