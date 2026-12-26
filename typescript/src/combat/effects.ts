import type {
  ActiveEffect,
  CombatHookEffect,
  CombatHookKind,
  CombatantRuntimeState,
  CombatantSnapshot,
  EffectId,
  FightState,
  ModifierEntry,
} from '@src/combat/combat_types';
import { rollDicePool } from '@src/combat/dice';
import { applyDamageToCombatant } from '@src/combat/vital_wounds';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';

export type ApplyEffectInput = Omit<ActiveEffect, 'order'> & { order?: number };

export interface DerivedEffectModifiers {
  accuracyModifiers: ModifierEntry[];
  /** Shared defense modifiers applying to all 5 defenses. */
  defenseModifiers: ModifierEntry[];
  /** Defense-specific modifiers keyed by RiseDefense. */
  perDefenseModifiers: Partial<Record<RiseDefense, ModifierEntry[]>>;
  critOnlyBonus: number;
  extraDamageFlat: number;
  /** Signed damage penalty (0 or negative, e.g. -rank when sickened). Applied before doubling/halving. */
  damagePenalties: number;
  rollMode: 'normal' | 'focused' | 'distracted';
  primed: boolean;
  suppressExplosions: boolean;
  isMaximized: boolean;
  isSteeled: boolean;
  dazzled: boolean;
  handsOccupied: boolean;
  blocksHeavyAndDualStrikes: boolean;
  cannotTargetIds: Set<string>;
}

export interface DotEvent {
  effectId: 'bleed' | 'burn' | 'corrode';
  damage: number;
}

export interface EndOfTurnEffectsResult {
  dotDamage: number;
  dotEvents: DotEvent[];
}

export interface HookDispatchOptions {
  isCrit?: boolean;
  sourceKeyPrefix?: string;
}

export interface HookDispatchResult {
  appliedEffects: { targetId: string; effectId: EffectId }[];
  extraDamageDice: DicePool;
  extraDamageFlat: number;
  extraDamageBySource: {
    feat: number;
    archetype: number;
    buff: number;
    misc: number;
  };
  explosionExpansions: { minDie: number; scope: 'first' | 'bonus' | 'both' }[];
  critAccuracyModifiers: ModifierEntry[];
  repeatAttacks: { accuracyPenalty: number }[];
  staminaChanges: { combatantId: string; delta: number; isCost: boolean }[];
}

const EMOTION_EFFECT_IDS = new Set<EffectId>(['frightened', 'panicked', 'goaded']);
const SOURCE_BOUND_EFFECT_IDS = new Set<EffectId>(['frightened', 'panicked', 'goaded']);
const DOT_EFFECT_IDS = new Set<EffectId>(['bleed', 'burn', 'corrode']);

function getCombatantOrThrow(state: FightState, combatantId: string): CombatantRuntimeState {
  const combatant = state.combatants[combatantId];
  if (!combatant) {
    throw new Error(`Unknown combatant ID in FightState: "${combatantId}"`);
  }
  return combatant;
}

function getSnapshotOrThrow(state: FightState, combatantId: string): CombatantSnapshot {
  const snapshot = state.snapshots[combatantId];
  if (!snapshot) {
    throw new Error(`Unknown combatant snapshot ID in FightState: "${combatantId}"`);
  }
  return snapshot;
}

function pushPerDefenseModifier(
  map: Partial<Record<RiseDefense, ModifierEntry[]>>,
  defenses: readonly RiseDefense[],
  entry: ModifierEntry,
): void {
  for (const defense of defenses) {
    const existing = map[defense];
    if (existing) {
      existing.push(entry);
    } else {
      map[defense] = [entry];
    }
  }
}

function isTargetImmuneToEffect(
  snapshot: CombatantSnapshot,
  effect: Pick<ActiveEffect, 'effectId' | 'duration'>,
): boolean {
  const immune = snapshot.tagDefenses.immune;
  if (immune.size === 0) {
    return false;
  }

  const normalizedId = effect.effectId.toLowerCase();
  if (immune.has(normalizedId)) {
    return true;
  }

  // Reference.tex L234, L239, L289: frightened, panicked, and goaded are always Emotion effects.
  if (EMOTION_EFFECT_IDS.has(effect.effectId) && immune.has('emotion')) {
    return true;
  }

  // Reference.tex L266-267: creatures may be immune to gaining conditions.
  if (effect.duration === 'condition' && (immune.has('condition') || immune.has('conditions'))) {
    return true;
  }

  return false;
}

function hasHandsForHeavyOrDual(snapshot: CombatantSnapshot): boolean {
  if (!snapshot.isMonster) {
    return true;
  }
  return snapshot.weapons.some((weapon) => !weapon.isNatural);
}

/**
 * Applies an active effect to a combatant.
 *
 * Precedence & tracking semantics:
 * - Rejects effects the target is immune to (by effectId, 'emotion' for fear/goad,
 *   or 'condition'/'conditions' for condition-duration effects).
 * - Duplicate `duration === 'condition'` instances of the same `effectId` are tracked
 *   separately (non-stacking in derivation; each instance requires its own removal per
 *   calculation_guidelines.tex L12-13).
 * - Conflicting entries sharing the same non-empty `sourceKey` are replaced by the newer
 *   effect ("most recent takes precedence", Combat.tex L1233-1240), except when both are
 *   `duration === 'condition'` with the same `effectId`.
 * - Assigns monotonically increasing `order = state.nextEffectOrder++`.
 * - Marks `exposed` with `clearsOnNextAttack = true` (Reference.tex L221-222).
 */
export function applyEffect(
  state: FightState,
  targetId: string,
  effect: ApplyEffectInput,
): boolean {
  const combatant = getCombatantOrThrow(state, targetId);
  const snapshot = getSnapshotOrThrow(state, targetId);

  if (isTargetImmuneToEffect(snapshot, effect)) {
    return false;
  }

  const order = state.nextEffectOrder++;
  const incoming: ActiveEffect = {
    ...effect,
    order,
    ...(effect.effectId === 'exposed' ? { clearsOnNextAttack: true } : {}),
  };

  if (incoming.sourceKey.length > 0) {
    combatant.effects = combatant.effects.filter((existing) => {
      if (existing.sourceKey !== incoming.sourceKey) {
        return true;
      }
      // Keep duplicate condition instances of the same effectId separate so each must be removed.
      if (
        existing.duration === 'condition' &&
        incoming.duration === 'condition' &&
        existing.effectId === incoming.effectId
      ) {
        return true;
      }
      // Most recent takes precedence: replace older conflicting effect with same sourceKey.
      return false;
    });
  }

  combatant.effects.push(incoming);
  return true;
}

/**
 * Removes all `exposed` effects from a combatant after it is attacked (Reference.tex L221-222).
 * Returns the number of entries removed.
 */
export function clearExposedOnAttack(combatant: CombatantRuntimeState): number {
  const before = combatant.effects.length;
  combatant.effects = combatant.effects.filter(
    (effect) => effect.effectId !== 'exposed' && !effect.clearsOnNextAttack,
  );
  return before - combatant.effects.length;
}

/**
 * Derives canonical combat modifiers from a combatant's active effects (Reference.tex).
 * Note: For `frightened`, `panicked`, and `goaded`, source comparison uses
 * `effect.anchoredToId ?? effect.sourceId`.
 */
export function deriveEffectModifiers(
  combatant: CombatantRuntimeState,
  snapshot: CombatantSnapshot,
  targetId: string,
  isReactive: boolean,
  isRangedNonAdjacent: boolean,
): DerivedEffectModifiers {
  const accuracyModifiers: ModifierEntry[] = [];
  const defenseModifiers: ModifierEntry[] = [];
  const perDefenseModifiers: Partial<Record<RiseDefense, ModifierEntry[]>> = {};
  const cannotTargetIds = new Set<string>();

  let critOnlyBonus = 0;
  let extraDamageFlat = 0;
  let damagePenalties = 0;
  let primed = false;
  let suppressExplosions = false;
  let isMaximized = false;
  let isSteeled = false;
  let dazzled = false;
  let handsOccupied = false;
  let blocksHeavyAndDualStrikes = false;

  let latestFocusedOrder = -1;
  let latestDistractedOrder = -1;
  let latestGoad: ActiveEffect | undefined;

  let hasBraced = false;
  let hasShielded = false;
  let hasFortified = false;
  let hasHoned = false;
  let hasExposed = false;
  let hasDazedOrConfused = false;
  let hasGrappled = false;
  let hasProne = false;
  let hasSlowed = false;
  let hasUnaware = false;
  let hasUnconscious = false;
  let hasUnsteady = false;

  const frightenedSources = new Set<string>();
  let fearMentalPenalty = 0;

  for (const effect of combatant.effects) {
    switch (effect.effectId) {
      case 'braced':
        hasBraced = true;
        break;
      case 'shielded':
        hasShielded = true;
        break;
      case 'fortified':
        hasFortified = true;
        break;
      case 'empowered':
        // Reference.tex L208: empowered does not improve reactive attacks.
        if (!isReactive) {
          const amount = effect.magnitude ?? snapshot.rank;
          if (amount > extraDamageFlat) {
            extraDamageFlat = amount;
          }
        }
        break;
      case 'focused':
        // Reference.tex L227: focused does not improve reactive attacks.
        if (!isReactive && effect.order > latestFocusedOrder) {
          latestFocusedOrder = effect.order;
        }
        break;
      case 'honed':
        hasHoned = true;
        break;
      case 'maximized':
        // Reference.tex L279: maximized does not improve reactive attacks.
        if (!isReactive) {
          isMaximized = true;
        }
        break;
      case 'primed':
        // Reference.tex L294: primed does not improve reactive attacks.
        if (!isReactive) {
          primed = true;
        }
        break;
      case 'steeled':
        isSteeled = true;
        break;
      case 'exposed':
        hasExposed = true;
        break;
      case 'sickened': {
        suppressExplosions = true;
        const penalty = -(effect.magnitude ?? snapshot.rank);
        if (penalty < damagePenalties) {
          damagePenalties = penalty;
        }
        break;
      }
      case 'dazed':
      case 'confused':
        hasDazedOrConfused = true;
        break;
      case 'grappled':
        hasGrappled = true;
        break;
      case 'prone':
        hasProne = true;
        break;
      case 'slowed':
        hasSlowed = true;
        break;
      case 'frightened': {
        const source = effect.anchoredToId ?? effect.sourceId;
        frightenedSources.add(source);
        if (-2 < fearMentalPenalty) {
          fearMentalPenalty = -2;
        }
        break;
      }
      case 'panicked': {
        const source = effect.anchoredToId ?? effect.sourceId;
        cannotTargetIds.add(source);
        if (-4 < fearMentalPenalty) {
          fearMentalPenalty = -4;
        }
        break;
      }
      case 'goaded':
        if (!latestGoad || effect.order > latestGoad.order) {
          latestGoad = effect;
        }
        break;
      case 'dazzled':
        dazzled = true;
        break;
      case 'distracted':
        if (effect.order > latestDistractedOrder) {
          latestDistractedOrder = effect.order;
        }
        break;
      case 'unaware':
        hasUnaware = true;
        break;
      case 'unconscious':
        hasUnconscious = true;
        break;
      case 'unsteady':
        hasUnsteady = true;
        break;
      case 'bleed':
      case 'burn':
      case 'corrode':
        // DoTs are processed at end of turn in tickEndOfTurnEffects.
        break;
    }
  }

  if (hasBraced) {
    defenseModifiers.push({
      sourceKey: 'buff:braced',
      sourceKind: 'condition',
      value: 2,
    });
  }
  if (hasShielded) {
    pushPerDefenseModifier(perDefenseModifiers, ['armor_defense'], {
      sourceKey: 'buff:shielded',
      sourceKind: 'condition',
      value: 2,
    });
  }
  if (hasFortified) {
    pushPerDefenseModifier(perDefenseModifiers, ['brawn', 'fortitude', 'mental'], {
      sourceKey: 'buff:fortified',
      sourceKind: 'condition',
      value: 2,
    });
  }
  if (hasHoned) {
    critOnlyBonus += 4;
  }
  if (hasExposed) {
    defenseModifiers.push({
      sourceKey: 'condition:exposed',
      sourceKind: 'condition',
      value: -4,
    });
  }
  if (hasDazedOrConfused) {
    // Reference.tex L175, L188: dazed and confused do not stack.
    defenseModifiers.push({
      sourceKey: 'condition:dazed_confused',
      sourceKind: 'condition',
      value: -2,
    });
  }
  if (hasGrappled) {
    pushPerDefenseModifier(perDefenseModifiers, ['armor_defense', 'reflex'], {
      sourceKey: 'condition:grappled',
      sourceKind: 'condition',
      value: -2,
    });
    if (hasHandsForHeavyOrDual(snapshot)) {
      handsOccupied = true;
      blocksHeavyAndDualStrikes = true;
    }
  }
  if (hasProne) {
    pushPerDefenseModifier(perDefenseModifiers, ['armor_defense', 'reflex'], {
      sourceKey: 'condition:prone',
      sourceKind: 'condition',
      value: -2,
    });
    if (isRangedNonAdjacent) {
      defenseModifiers.push({
        sourceKey: 'condition:prone_ranged',
        sourceKind: 'condition',
        value: 4,
      });
    }
  }
  if (hasSlowed) {
    pushPerDefenseModifier(perDefenseModifiers, ['armor_defense', 'reflex'], {
      sourceKey: 'condition:slowed',
      sourceKind: 'condition',
      value: -2,
    });
  }
  if (fearMentalPenalty < 0) {
    // Reference.tex L231, L286: frightened (-2) and panicked (-4) do not stack on Mental defense.
    pushPerDefenseModifier(perDefenseModifiers, ['mental'], {
      sourceKey: 'condition:fear',
      sourceKind: 'condition',
      value: fearMentalPenalty,
    });
  }
  if (frightenedSources.has(targetId)) {
    accuracyModifiers.push({
      sourceKey: 'condition:frightened_acc',
      sourceKind: 'condition',
      value: -2,
    });
  }
  if (latestGoad) {
    // Reference.tex L237: most recent goaded effect takes precedence.
    const goadSource = latestGoad.anchoredToId ?? latestGoad.sourceId;
    if (targetId !== goadSource) {
      accuracyModifiers.push({
        sourceKey: 'condition:goaded',
        sourceKind: 'condition',
        value: -2,
      });
    }
  }
  if (hasUnconscious) {
    // Reference.tex L345: unconscious implies helpless (-8 Armor/Brawn/Reflex) and unaware (-4 all).
    defenseModifiers.push({
      sourceKey: 'condition:unaware_unsteady',
      sourceKind: 'condition',
      value: -4,
    });
    pushPerDefenseModifier(perDefenseModifiers, ['armor_defense', 'brawn', 'reflex'], {
      sourceKey: 'condition:unaware_unsteady',
      sourceKind: 'condition',
      value: -8,
    });
  } else if (hasUnaware) {
    defenseModifiers.push({
      sourceKey: 'condition:unaware_unsteady',
      sourceKind: 'condition',
      value: -4,
    });
  }
  if (hasUnsteady) {
    accuracyModifiers.push({
      sourceKey: 'condition:unsteady_acc',
      sourceKind: 'condition',
      value: -2,
    });
    pushPerDefenseModifier(perDefenseModifiers, ['armor_defense', 'brawn', 'reflex'], {
      sourceKey: 'condition:unaware_unsteady',
      sourceKind: 'condition',
      value: -2,
    });
  }

  let rollMode: 'normal' | 'focused' | 'distracted' = 'normal';
  if (latestFocusedOrder >= 0 || latestDistractedOrder >= 0) {
    // Combat.tex L1233-1240: most recent conflicting effect takes precedence.
    rollMode = latestFocusedOrder > latestDistractedOrder ? 'focused' : 'distracted';
  }

  return {
    accuracyModifiers,
    defenseModifiers,
    perDefenseModifiers,
    critOnlyBonus,
    extraDamageFlat,
    damagePenalties,
    rollMode,
    primed,
    suppressExplosions,
    isMaximized,
    isSteeled,
    dazzled,
    handsOccupied,
    blocksHeavyAndDualStrikes,
    cannotTargetIds,
  };
}

/**
 * Breaks `frightened`, `panicked`, and `goaded` effects whose source (`anchoredToId ?? sourceId`)
 * was defeated (Reference.tex L232, L238, L287). Returns the total count removed.
 */
export function clearSourceBoundEffects(state: FightState, defeatedId: string): number {
  let removed = 0;

  for (const combatant of Object.values(state.combatants)) {
    const before = combatant.effects.length;
    combatant.effects = combatant.effects.filter((effect) => {
      if (!SOURCE_BOUND_EFFECT_IDS.has(effect.effectId)) {
        return true;
      }
      const source = effect.anchoredToId ?? effect.sourceId;
      return source !== defeatedId;
    });
    removed += before - combatant.effects.length;
  }

  return removed;
}

/**
 * Processes start-of-turn effect transitions: clears `exposed` on the afflicted target's turn
 * (Reference.tex L221-222).
 */
export function tickStartOfTurnEffects(state: FightState, combatantId: string): void {
  const combatant = getCombatantOrThrow(state, combatantId);
  combatant.effects = combatant.effects.filter((effect) => effect.effectId !== 'exposed');
}

/**
 * Processes end-of-turn effects:
 * 1. Applies DoTs (`bleed`/`burn`/`corrode`) using `rollDicePool(effect.dotDice, state.rng)`
 *    with no extra damage (and before expiring any DoT whose fixed duration ends this turn,
 *    per Reference.tex L156, L163, L182).
 * 2. Decrements `durationRemaining` on `duration === 'fixed'` effects and removes those reaching 0.
 */
export function tickEndOfTurnEffects(
  state: FightState,
  combatantId: string,
): EndOfTurnEffectsResult {
  const combatant = getCombatantOrThrow(state, combatantId);
  const snapshot = getSnapshotOrThrow(state, combatantId);

  let dotDamage = 0;
  const dotEvents: DotEvent[] = [];

  for (const effect of combatant.effects) {
    if (!DOT_EFFECT_IDS.has(effect.effectId) || !effect.dotDice) {
      continue;
    }
    const rolled = rollDicePool(effect.dotDice, state.rng);
    const damage = Math.max(0, rolled.total);
    if (damage > 0) {
      applyDamageToCombatant(combatant, snapshot, damage, false, state.rng);
    }
    dotDamage += damage;
    dotEvents.push({
      effectId: effect.effectId as 'bleed' | 'burn' | 'corrode',
      damage,
    });
  }

  const remainingEffects: ActiveEffect[] = [];
  for (const effect of combatant.effects) {
    if (effect.duration === 'fixed' && effect.durationRemaining !== undefined) {
      const nextRemaining = effect.durationRemaining - 1;
      if (nextRemaining <= 0) {
        continue;
      }
      remainingEffects.push({ ...effect, durationRemaining: nextRemaining });
    } else {
      remainingEffects.push(effect);
    }
  }
  combatant.effects = remainingEffects;

  return { dotDamage, dotEvents };
}

/**
 * Removes up to `count` entries with `duration === 'condition'` from a combatant,
 * leaving non-condition effects untouched. Returns the removed entries.
 */
export function removeConditions(combatant: CombatantRuntimeState, count: number): ActiveEffect[] {
  if (count <= 0) {
    return [];
  }

  const removed: ActiveEffect[] = [];
  const kept: ActiveEffect[] = [];

  for (const effect of combatant.effects) {
    if (effect.duration === 'condition' && removed.length < count) {
      removed.push(effect);
    } else {
      kept.push(effect);
    }
  }

  combatant.effects = kept;
  return removed;
}

function combineDicePools(base: DicePool, addition: DicePool): DicePool {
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

/**
 * Executes serializable `CombatHookEffect` payloads matching `trigger`.
 * Used by Phase 5 compiled abilities to plug directly into the combat engine without closures.
 */
export function dispatchHooks(
  state: FightState,
  actorId: string,
  targetId: string,
  trigger: CombatHookKind,
  hooks: readonly { trigger: CombatHookKind; effect: CombatHookEffect }[],
  options?: HookDispatchOptions,
): HookDispatchResult {
  const sourceKeyPrefix = options?.sourceKeyPrefix ?? `hook:${trigger}`;
  const appliedEffects: { targetId: string; effectId: EffectId }[] = [];
  let extraDamageDice = DicePool.empty();
  let extraDamageFlat = 0;
  const extraDamageBySource = {
    feat: 0,
    archetype: 0,
    buff: 0,
    misc: 0,
  };
  const explosionExpansions: { minDie: number; scope: 'first' | 'bonus' | 'both' }[] = [];
  const critAccuracyModifiers: ModifierEntry[] = [];
  const repeatAttacks: { accuracyPenalty: number }[] = [];
  const staminaChanges: { combatantId: string; delta: number; isCost: boolean }[] = [];

  let hookIndex = 0;
  for (const entry of hooks) {
    if (entry.trigger !== trigger) {
      continue;
    }
    hookIndex += 1;
    const effect = entry.effect;

    switch (effect.kind) {
      case 'apply_effect': {
        if (effect.injuredOnly) {
          const target = getCombatantOrThrow(state, targetId);
          const targetSnapshot = getSnapshotOrThrow(state, targetId);
          if (target.hp > targetSnapshot.injuryPoint) {
            break;
          }
        }
        const recipientId = effect.self ? actorId : targetId;
        const applied = applyEffect(state, recipientId, {
          instanceId: `${sourceKeyPrefix}:${effect.effectId}:${state.nextEffectOrder}`,
          effectId: effect.effectId,
          sourceKey: `${sourceKeyPrefix}:${effect.effectId}:${hookIndex}`,
          sourceId: actorId,
          duration: effect.duration,
          magnitude: effect.value,
        });
        if (applied) {
          appliedEffects.push({ targetId: recipientId, effectId: effect.effectId });
        }
        break;
      }
      case 'extra_damage': {
        if (effect.dice) {
          extraDamageDice = combineDicePools(extraDamageDice, effect.dice);
        }
        if (effect.flat) {
          extraDamageFlat += effect.flat;
          extraDamageBySource[effect.source] += effect.flat;
        }
        break;
      }
      case 'expand_explosion':
        explosionExpansions.push({ minDie: effect.minDie, scope: effect.scope });
        break;
      case 'crit_accuracy':
        critAccuracyModifiers.push({
          sourceKey: effect.sourceKey,
          sourceKind: 'ability',
          value: effect.bonus,
        });
        break;
      case 'repeat_attack':
        repeatAttacks.push({ accuracyPenalty: effect.accuracyPenalty ?? 0 });
        break;
      case 'dot': {
        const dotDice =
          options?.isCrit && effect.doubleOnCrit
            ? effect.dice.multiply(effect.dice.multiplier * 2)
            : effect.dice;
        const applied = applyEffect(state, targetId, {
          instanceId: `${sourceKeyPrefix}:${effect.effectId}:${state.nextEffectOrder}`,
          effectId: effect.effectId,
          sourceKey: `${sourceKeyPrefix}:${effect.effectId}:${hookIndex}`,
          sourceId: actorId,
          duration: 'condition',
          dotDice,
        });
        if (applied) {
          appliedEffects.push({ targetId, effectId: effect.effectId });
        }
        break;
      }
      case 'modify_stamina': {
        const actor = getCombatantOrThrow(state, actorId);
        actor.stamina.current = Math.min(
          actor.stamina.effectiveMax,
          actor.stamina.current + effect.delta,
        );
        actor.stamina.penalty =
          actor.stamina.current >= 0 ? 0 : Math.max(-4, actor.stamina.current);
        if (!effect.isCost && actor.stamina.current <= -5) {
          actor.defeated = true;
        }
        staminaChanges.push({
          combatantId: actorId,
          delta: effect.delta,
          isCost: effect.isCost,
        });
        break;
      }
    }
  }

  return {
    appliedEffects,
    extraDamageDice,
    extraDamageFlat,
    extraDamageBySource,
    explosionExpansions,
    critAccuracyModifiers,
    repeatAttacks,
    staminaChanges,
  };
}
