import { evaluateDefenseEligibility } from '@src/combat/ability_behaviors';
import type {
  ActiveEffect,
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
  blinded: boolean;
  invisible: boolean;
  deafened: boolean;
  failureChance: number;
  blocksActions: boolean;
  isImmuneByEffect: boolean;
  mustAttack: boolean;
  resistantTags: Set<string>;
  vulnerableTags: Set<string>;
  resistantAll: boolean;
  vulnerableAll: boolean;
  handsOccupied: boolean;
  blocksHeavyAndDualStrikes: boolean;
  cannotTargetIds: Set<string>;
  damageMultiplierTaken: 0.5 | 1;
  missChanceAllAttacks: number;
  missChanceTargetedOnly: number;
  missChanceTargetedVisual: number;
  evasionNoMissDamage: 'none' | 'armor_or_reflex' | 'any_defense';
  hasCover: boolean;
}

export interface DotEvent {
  effectId: 'bleed' | 'burn' | 'corrode' | 'poisoned';
  damage: number;
  sourceId: string;
}

export interface EndOfTurnEffectsResult {
  dotDamage: number;
  dotEvents: DotEvent[];
}

const EMOTION_EFFECT_IDS = new Set<EffectId>(['frightened', 'panicked', 'goaded']);
const SOURCE_BOUND_EFFECT_IDS = new Set<EffectId>(['frightened', 'panicked', 'goaded']);
export const DOT_EFFECT_IDS = new Set<EffectId>(['bleed', 'burn', 'corrode', 'poisoned']);

export function getCombatantOrThrow(state: FightState, combatantId: string): CombatantRuntimeState {
  const combatant = state.combatants[combatantId];
  if (!combatant) {
    throw new Error(`Unknown combatant ID in FightState: "${combatantId}"`);
  }
  return combatant;
}

export function getSnapshotOrThrow(state: FightState, combatantId: string): CombatantSnapshot {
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

  if (
    combatant.effects.some(
      (existing) => existing.effectId === 'stasis' || existing.effectId === 'frozen',
    )
  ) {
    return false;
  }

  // Temporal Stasis post-expiry short-rest immunity.
  if (effect.effectId === 'stasis' && combatant.stasisImmuneUntilShortRest) {
    return false;
  }

  if (isTargetImmuneToEffect(snapshot, effect)) {
    return false;
  }

  // Part 1 active-effect condition immunity (e.g. Blessing of Freedom -> immune to 'slowed').
  // Only blocks the specific listed EffectIds; other conditions still apply normally.
  if (
    effect.duration === 'condition' &&
    combatant.effects.some(
      (existing) => !existing.suppressed && existing.conditionImmunity?.includes(effect.effectId),
    )
  ) {
    return false;
  }

  if (effect.duration === 'condition') {
    let dismissSourceKey: string | undefined;
    for (const existing of combatant.effects) {
      for (const hook of existing.hooks ?? []) {
        if (
          hook.effect.kind === 'prevent_next_condition' &&
          evaluateDefenseEligibility(
            state,
            targetId,
            hook.effect.dismissSourceKey,
            'onConditionApplied',
            {
              effectId: effect.effectId,
            },
          ).canTrigger
        ) {
          dismissSourceKey = hook.effect.dismissSourceKey;
          break;
        }
      }
      if (dismissSourceKey !== undefined) {
        break;
      }
    }
    if (dismissSourceKey === undefined) {
      for (const hook of snapshot.hooks) {
        if (
          hook.effect.kind === 'prevent_next_condition' &&
          evaluateDefenseEligibility(
            state,
            targetId,
            hook.effect.dismissSourceKey,
            'onConditionApplied',
            {
              effectId: effect.effectId,
            },
          ).canTrigger
        ) {
          dismissSourceKey = hook.effect.dismissSourceKey;
          break;
        }
      }
    }
    if (dismissSourceKey !== undefined) {
      combatant.effects = combatant.effects.filter(
        (existing) =>
          existing.sourceKey !== dismissSourceKey &&
          !(existing.hooks ?? []).some(
            (h) =>
              h.effect.kind === 'prevent_next_condition' &&
              h.effect.dismissSourceKey === dismissSourceKey,
          ),
      );
      return false;
    }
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

/** Shared empty singleton; callers must not mutate returned arrays or Sets. */
const EMPTY_EFFECT_MODIFIERS: Readonly<DerivedEffectModifiers> = Object.freeze({
  accuracyModifiers: Object.freeze([]) as unknown as ModifierEntry[],
  defenseModifiers: Object.freeze([]) as unknown as ModifierEntry[],
  perDefenseModifiers: Object.freeze({}),
  critOnlyBonus: 0,
  extraDamageFlat: 0,
  damagePenalties: 0,
  rollMode: 'normal',
  primed: false,
  suppressExplosions: false,
  isMaximized: false,
  isSteeled: false,
  dazzled: false,
  blinded: false,
  invisible: false,
  deafened: false,
  failureChance: 0,
  blocksActions: false,
  isImmuneByEffect: false,
  mustAttack: false,
  resistantTags: new Set<string>(),
  vulnerableTags: new Set<string>(),
  resistantAll: false,
  vulnerableAll: false,
  handsOccupied: false,
  blocksHeavyAndDualStrikes: false,
  cannotTargetIds: new Set<string>(),
  damageMultiplierTaken: 1,
  missChanceAllAttacks: 0,
  missChanceTargetedOnly: 0,
  missChanceTargetedVisual: 0,
  evasionNoMissDamage: 'none',
  hasCover: false,
});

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
  if (combatant.effects.length === 0) {
    return EMPTY_EFFECT_MODIFIERS as DerivedEffectModifiers;
  }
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
  let blinded = false;
  let invisible = false;
  let deafened = false;
  let failureChance = 0;
  let blocksActions = false;
  let isImmuneByEffect = false;
  let mustAttack = false;
  const resistantTags = new Set<string>();
  const vulnerableTags = new Set<string>();
  let resistantAll = false;
  let vulnerableAll = false;
  let handsOccupied = false;
  let blocksHeavyAndDualStrikes = false;
  let damageMultiplierTaken: 0.5 | 1 = 1;
  let missChanceAllAttacks = 0;
  let missChanceTargetedOnly = 0;
  let missChanceTargetedVisual = 0;
  let evasionNoMissDamage: 'none' | 'armor_or_reflex' | 'any_defense' = 'none';
  let hasCover = false;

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
    if (effect.suppressed) {
      continue;
    }
    if (effect.damageMultiplierTaken === 0.5) {
      damageMultiplierTaken = 0.5;
    }
    if (effect.missChanceValue !== undefined) {
      if (!effect.missChanceRequiresShadowed || Boolean(combatant.shadowed)) {
        if (effect.missChanceScope === 'targeted_attacks') {
          if (effect.missChanceBypassedByVisualImmunity) {
            if (effect.missChanceValue > missChanceTargetedVisual) {
              missChanceTargetedVisual = effect.missChanceValue;
            }
          } else if (effect.missChanceValue > missChanceTargetedOnly) {
            missChanceTargetedOnly = effect.missChanceValue;
          }
        } else if (effect.missChanceValue > missChanceAllAttacks) {
          missChanceAllAttacks = effect.missChanceValue;
        }
      }
    }
    if (effect.evasionNoMissDamage === 'any_defense') {
      evasionNoMissDamage = 'any_defense';
    } else if (effect.evasionNoMissDamage === 'armor_or_reflex' && evasionNoMissDamage === 'none') {
      evasionNoMissDamage = 'armor_or_reflex';
    }
    if (effect.grantCover) {
      hasCover = true;
    }
    if (effect.defenseModifiers) {
      for (const mod of effect.defenseModifiers) {
        pushPerDefenseModifier(perDefenseModifiers, [mod.defense], {
          sourceKey: `${effect.sourceKey}:${mod.defense}:${mod.sourceKind}`,
          sourceKind: mod.sourceKind,
          value: mod.value,
        });
      }
    }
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
      case 'blinded':
        blinded = true;
        break;
      case 'invisible':
        invisible = true;
        break;
      case 'deafened':
        deafened = true;
        break;
      case 'failure chance': {
        const chance = effect.magnitude ?? 0.2;
        if (chance > failureChance) {
          failureChance = chance;
        }
        break;
      }
      case 'stasis':
      case 'frozen':
        blocksActions = true;
        isImmuneByEffect = true;
        break;
      case 'cannot act':
        blocksActions = true;
        break;
      case 'enraged':
        mustAttack = true;
        break;
      case 'resistant':
        if (effect.targetTag) {
          resistantTags.add(effect.targetTag.trim().toLowerCase());
        } else {
          resistantAll = true;
        }
        break;
      case 'vulnerable':
        if (effect.targetTag) {
          vulnerableTags.add(effect.targetTag.trim().toLowerCase());
        } else {
          vulnerableAll = true;
        }
        break;
      case 'shaken':
        // Documented no-op: enchantment.ts:251 "shaken awake" false positive — no invented penalty.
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
      case 'poisoned':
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
  if (hasCover) {
    // obstacles_and_cover.tex:22-25: non-stacking +2 to Armor and Brawn only.
    pushPerDefenseModifier(perDefenseModifiers, ['armor_defense', 'brawn'], {
      sourceKey: 'buff:cover',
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
    blinded,
    invisible,
    deafened,
    failureChance,
    blocksActions,
    isImmuneByEffect,
    mustAttack,
    resistantTags,
    vulnerableTags,
    resistantAll,
    vulnerableAll,
    handsOccupied,
    blocksHeavyAndDualStrikes,
    cannotTargetIds,
    damageMultiplierTaken,
    missChanceAllAttacks,
    missChanceTargetedOnly,
    missChanceTargetedVisual,
    evasionNoMissDamage,
    hasCover,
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
 * Processes start-of-turn effect transitions: clears `exposed` and any `clearsOnNextAttack`
 * effect on the afflicted target's turn (Reference.tex L221-222).
 */
export function tickStartOfTurnEffects(state: FightState, combatantId: string): void {
  const combatant = getCombatantOrThrow(state, combatantId);
  combatant.effects = combatant.effects.filter(
    (effect) => effect.effectId !== 'exposed' && effect.clearsOnNextAttack !== true,
  );
}

/**
 * Processes end-of-turn effects:
 * 1. Applies DoTs (`bleed`/`burn`/`corrode`/`poisoned`) using `rollDicePool(effect.dotDice, state.rng)`
 *    (or flat `effect.magnitude ?? 0` for `poisoned` without `dotDice`) with no extra damage
 *    and before expiring any DoT whose duration ends this turn (Reference.tex L156, L163, L182).
 *    Skipped while afflicted by `stasis` or `frozen` (damage immunity).
 * 2. Decrements `durationRemaining` on `duration === 'fixed'` and `duration === 'poison'`
 *    effects and removes those reaching 0. While afflicted by `stasis` or `frozen`, other
 *    effects pause expiry while `stasis`/`frozen` itself still decrements.
 */
export function tickEndOfTurnEffects(
  state: FightState,
  combatantId: string,
): EndOfTurnEffectsResult {
  const combatant = getCombatantOrThrow(state, combatantId);
  const snapshot = getSnapshotOrThrow(state, combatantId);

  const isPaused = combatant.effects.some(
    (effect) => effect.effectId === 'stasis' || effect.effectId === 'frozen',
  );

  let dotDamage = 0;
  const dotEvents: DotEvent[] = [];

  if (!isPaused) {
    for (const effect of combatant.effects) {
      if (!DOT_EFFECT_IDS.has(effect.effectId)) {
        continue;
      }
      let damage = 0;
      if (effect.dotDice) {
        const rolled = rollDicePool(effect.dotDice, state.rng);
        damage = Math.max(0, rolled.total);
      } else if (effect.effectId === 'poisoned') {
        damage = Math.max(0, effect.magnitude ?? 0);
      } else {
        continue;
      }
      if (damage > 0) {
        applyDamageToCombatant(combatant, snapshot, damage, false, state.rng);
      }
      dotDamage += damage;
      dotEvents.push({
        effectId: effect.effectId as 'bleed' | 'burn' | 'corrode' | 'poisoned',
        damage,
        sourceId: effect.sourceId,
      });
    }
  }

  const remainingEffects: ActiveEffect[] = [];
  for (const effect of combatant.effects) {
    const isTimed = effect.duration === 'fixed' || effect.duration === 'poison';
    const isStasisOrFrozen = effect.effectId === 'stasis' || effect.effectId === 'frozen';
    if (isTimed && effect.durationRemaining !== undefined && (!isPaused || isStasisOrFrozen)) {
      const nextRemaining = effect.durationRemaining - 1;
      if (nextRemaining <= 0) {
        if (effect.effectId === 'stasis') {
          combatant.stasisImmuneUntilShortRest = true;
        }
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
 * Applies a stacking penalty to Mental defense (e.g. Demotivate: -2 hit / -4 crit),
 * clamped at -10. Negative `delta` worsens the penalty.
 */
export function applyStackingMentalPenalty(
  combatant: CombatantRuntimeState,
  delta: number,
): number {
  const next = Math.max(-10, Math.min(0, (combatant.stackingMentalPenalty ?? 0) + delta));
  combatant.stackingMentalPenalty = next;
  return next;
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

export interface DispelEffectOptions {
  dispelMode: 'suppress' | 'end';
  affectsCurses?: boolean;
  affectsTargetScope?: 'random_active_magic' | 'all_sustained';
}

export interface DispelEffectResult {
  dispelled: ActiveEffect[];
  suppressed: ActiveEffect[];
}

const DISPELLABLE_DURATIONS = new Set<string>(['fixed', 'condition', 'sustained']);

/**
 * Dispels or suppresses active magical effects on `targetId` (non-grid abstraction).
 * Excludes attuned/permanent effects and Curse effects unless `affectsCurses` is true.
 * Clean no-op when the target has 0 eligible active magical effects.
 */
export function dispelActiveMagicEffect(
  state: FightState,
  targetId: string,
  options: DispelEffectOptions,
): DispelEffectResult {
  const target = getCombatantOrThrow(state, targetId);
  const eligible = target.effects.filter((eff) => {
    if (eff.suppressed) {
      return false;
    }
    if (!DISPELLABLE_DURATIONS.has(eff.duration)) {
      return false;
    }
    if (options.affectsTargetScope === 'all_sustained' && eff.duration !== 'sustained') {
      return false;
    }
    const isCurse = eff.isCurse === true || eff.targetTag?.toLowerCase() === 'curse';
    if (isCurse && !options.affectsCurses) {
      return false;
    }
    return true;
  });

  if (eligible.length === 0) {
    return { dispelled: [], suppressed: [] };
  }

  const chosen: ActiveEffect[] =
    options.affectsTargetScope === 'all_sustained'
      ? eligible
      : [eligible[state.rng.rollDie(eligible.length) - 1]];

  const chosenIds = new Set(chosen.map((e) => e.instanceId));
  const dispelled: ActiveEffect[] = [];
  const suppressed: ActiveEffect[] = [];

  // Invariant: removing/suppressing an effect clears matching entries from both
  // `effects` and `sustainedAbilityNames` (plus non-locked `attunements`) so sustain state stays consistent.
  const clearedNames = new Set<string>();
  for (const eff of chosen) {
    const abilityName = eff.sourceKey.split(':')[0];
    if (abilityName) {
      clearedNames.add(abilityName);
    }
    if (options.dispelMode === 'end') {
      dispelled.push(eff);
    } else {
      eff.suppressed = true;
      suppressed.push(eff);
    }
  }

  if (options.dispelMode === 'end') {
    target.effects = target.effects.filter((eff) => !chosenIds.has(eff.instanceId));
  }

  if (clearedNames.size > 0) {
    target.sustainedAbilityNames = target.sustainedAbilityNames.filter(
      (name) => !clearedNames.has(name),
    );
    if (target.sustainedMagicalAbilityNames) {
      target.sustainedMagicalAbilityNames = target.sustainedMagicalAbilityNames.filter(
        (name) => !clearedNames.has(name),
      );
    }
    target.attunements = target.attunements.filter(
      (att) => att.lockedUntilShortRest || !clearedNames.has(att.abilityName),
    );
  }

  return { dispelled, suppressed };
}

export function combineDicePools(base: DicePool, addition: DicePool): DicePool {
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
