/**
 * Pure ability behavior inspection registry.
 * Invariant: zero closures in IR/`FightState`, and type-only imports from `./combat_types`
 * to prevent circular runtime dependencies with `effects.ts` or `combat_math.ts`.
 */
import type { RiseSize } from '@src/character_sheet/rise_data';
import type { AttackConditionalMultiplier } from '@src/compiler/ast';
import { DicePool } from '@src/core_mechanics/dice_pool';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  EffectId,
  FightState,
} from './combat_types';

export const BEHAVIOR_CAP_LEGALITY = 1 << 0;
export const BEHAVIOR_CAP_TARGET = 1 << 1;
export const BEHAVIOR_CAP_ADJUST = 1 << 2;
export const BEHAVIOR_CAP_DEFENSE_ELIGIBILITY = 1 << 3;

export interface AttackLegalityResult {
  readonly allowed: boolean;
  readonly reason?: string;
}

export interface AttackAdjustmentResult {
  readonly accuracyBonus: number;
  readonly weaponMultiplierOverride?: number;
  readonly globalMultiplierOverride?: number;
  readonly extraDamageDice?: DicePool;
  readonly extraDamageFlat?: number;
  readonly minimumDieRoll?: number;
  readonly suppressExtraDamage?: boolean;
  readonly doubleExtraDamage?: boolean;
  readonly blocksHeavyOrDual?: boolean;
}

export interface DefenseEligibilityResult {
  readonly canTrigger: boolean;
  readonly reason?: string;
}

export interface AbilityBehaviorContext {
  readonly state: FightState;
  readonly actorId: string;
  readonly targetId?: string;
  readonly action: AttackActionSpec;
}

export interface AbilityBehavior {
  readonly unitKey: string;
  canUseAction?(ctx: Omit<AbilityBehaviorContext, 'targetId'>): AttackLegalityResult;
  canTargetDefender?(ctx: Required<AbilityBehaviorContext>): AttackLegalityResult;
  getAttackAdjustments?(ctx: Required<AbilityBehaviorContext>): Partial<AttackAdjustmentResult>;
  canTriggerDefense?(
    state: FightState,
    defenderId: string,
    trigger: 'onTurnEnd' | 'onConditionApplied' | 'onIncomingAction',
    context?: { readonly effectId?: EffectId; readonly isMagicalAction?: boolean },
  ): DefenseEligibilityResult;
}

export function computeCapabilityMask(behavior: AbilityBehavior): number {
  let mask = 0;
  if (typeof behavior.canUseAction === 'function') {
    mask |= BEHAVIOR_CAP_LEGALITY;
  }
  if (typeof behavior.canTargetDefender === 'function') {
    mask |= BEHAVIOR_CAP_TARGET;
  }
  if (typeof behavior.getAttackAdjustments === 'function') {
    mask |= BEHAVIOR_CAP_ADJUST;
  }
  if (typeof behavior.canTriggerDefense === 'function') {
    mask |= BEHAVIOR_CAP_DEFENSE_ELIGIBILITY;
  }
  return mask;
}

export type ConditionalMultiplierRequirement = AttackConditionalMultiplier['requires'];
export type ExtraDamageRequirement = NonNullable<AttackActionSpec['extraDamageRequires']>;

export type ConditionalMultiplierPredicate = (
  attackerSnapshot: CombatantSnapshot,
  attackerState: CombatantRuntimeState,
  targetSnapshot: CombatantSnapshot,
  targetState: CombatantRuntimeState,
) => boolean;

export type ExtraDamagePredicate = (
  state: FightState,
  actorId: string,
  targetId: string,
) => boolean;

function isTargetUnawareOrUnconscious(targetState: CombatantRuntimeState | undefined): boolean {
  return (
    targetState?.effects.some((e) => e.effectId === 'unaware' || e.effectId === 'unconscious') ??
    false
  );
}

function doubleDicePool(pool: DicePool): DicePool {
  if (pool.dice.length === 0 && pool.flatModifier === 0) {
    return pool;
  }
  return new DicePool(
    [...pool.dice, ...pool.dice].sort((a, b) => a.size - b.size),
    pool.flatModifier * 2,
    pool.maximized,
    pool.multiplier,
    pool.weak,
  );
}

const conditionalMultiplierPredicates: Readonly<
  Record<ConditionalMultiplierRequirement, ConditionalMultiplierPredicate>
> = {
  injured: (_attackerSnapshot, _attackerState, targetSnapshot, targetState) =>
    targetState.hp <= targetSnapshot.injuryPoint,
  prone: (_attackerSnapshot, _attackerState, _targetSnapshot, targetState) =>
    targetState.effects.some((e) => e.effectId === 'prone'),
  damaged_you_since_last_turn: (_attackerSnapshot, attackerState, targetSnapshot) =>
    attackerState.lastDamagedByIds?.includes(targetSnapshot.id) ?? false,
  hit_last_turn: (_attackerSnapshot, attackerState, targetSnapshot) =>
    attackerState.lastTurnHitTargetIds?.includes(targetSnapshot.id) ?? false,
  moved_straight_20ft: () => false, // Non-grid simulator does not track straight-line movement.
  no_attack_and_healed_last_turn: (_attackerSnapshot, attackerState) =>
    !attackerState.lastTurnAttacked && Boolean(attackerState.lastTurnHealed),
  vulnerable_or_injured: (_attackerSnapshot, _attackerState, targetSnapshot, targetState) =>
    targetState.hp <= targetSnapshot.injuryPoint ||
    targetState.effects.some((e) => e.effectId === 'vulnerable'),
};

const extraDamagePredicates: Readonly<Record<ExtraDamageRequirement, ExtraDamagePredicate>> = {
  prone: (state, _actorId, targetId) =>
    state.combatants[targetId]?.effects.some((e) => e.effectId === 'prone') ?? false,
  hit_last_turn: (state, actorId, targetId) =>
    state.combatants[actorId]?.lastTurnHitTargetIds?.includes(targetId) ?? false,
  moved_straight_20ft: () => false, // Non-grid simulator does not track straight-line movement.
  unaware_or_ally: (state, actorId, targetId) => {
    if (isTargetUnawareOrUnconscious(state.combatants[targetId])) {
      return true;
    }
    const actorTeam = state.snapshots[actorId]?.teamName;
    if (!actorTeam) {
      return false;
    }
    return (
      state.aliveIdsByTeam[actorTeam]?.some(
        (id) => id !== actorId && !state.combatants[id]?.defeated,
      ) ?? false
    );
  },
};

/**
 * Frozen predicate registry housing all conditional multiplier and extra-damage evaluators.
 */
export const PREDICATE_BEHAVIORS: Readonly<{
  conditionalMultiplier: Readonly<
    Record<ConditionalMultiplierRequirement, ConditionalMultiplierPredicate>
  >;
  extraDamage: Readonly<Record<ExtraDamageRequirement, ExtraDamagePredicate>>;
}> = Object.freeze({
  conditionalMultiplier: Object.freeze(conditionalMultiplierPredicates),
  extraDamage: Object.freeze(extraDamagePredicates),
});

export function evaluateConditionalMultiplierPredicate(
  requires: ConditionalMultiplierRequirement,
  attackerSnapshot: CombatantSnapshot,
  attackerState: CombatantRuntimeState,
  targetSnapshot: CombatantSnapshot,
  targetState: CombatantRuntimeState,
): boolean {
  const predicate = PREDICATE_BEHAVIORS.conditionalMultiplier[requires];
  return predicate(attackerSnapshot, attackerState, targetSnapshot, targetState);
}

const SIZE_ORDER: Readonly<Record<RiseSize, number>> = Object.freeze({
  fine: -3,
  diminutive: -2,
  tiny: -1,
  small: 0,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
  colossal: 5,
});

function createBodyBludgeonBehavior(unitKey: string, isPlus: boolean): AbilityBehavior {
  return {
    unitKey,
    canTargetDefender({ state, actorId, targetId }) {
      const targetSnapshot = state.snapshots[targetId];
      if (!targetSnapshot || SIZE_ORDER[targetSnapshot.size] < SIZE_ORDER.medium) {
        return {
          allowed: false,
          reason: `${isPlus ? 'Body Bludgeon+' : 'Body Bludgeon'} requires a Medium or larger target.`,
        };
      }
      const targetState = state.combatants[targetId];
      const isGrappledByActor =
        targetState?.effects.some(
          (e) => e.effectId === 'grappled' && (!e.sourceId || e.sourceId === actorId),
        ) ?? false;
      if (!isGrappledByActor) {
        return {
          allowed: false,
          reason: `${isPlus ? 'Body Bludgeon+' : 'Body Bludgeon'} requires a target grappled by the attacker.`,
        };
      }
      return { allowed: true };
    },
    getAttackAdjustments({ state, targetId }) {
      const targetSize = state.snapshots[targetId]?.size ?? 'small';
      const sizeStepsAboveSmall = Math.max(0, SIZE_ORDER[targetSize]);
      const extraDamageDice =
        sizeStepsAboveSmall > 0 ? DicePool.xdy(2 * sizeStepsAboveSmall, 6) : DicePool.empty();
      return {
        extraDamageDice,
        ...(isPlus ? { weaponMultiplierOverride: 3 } : {}),
      };
    },
  };
}

function createRainOfArrowsBehavior(unitKey: string, isPlus: boolean): AbilityBehavior {
  return {
    unitKey,
    canUseAction({ action }) {
      if (!action.isProjectile) {
        return {
          allowed: false,
          reason: `${isPlus ? 'Rain of Arrows+' : 'Rain of Arrows'} requires a Projectile weapon.`,
        };
      }
      return { allowed: true };
    },
    ...(isPlus
      ? {
          getAttackAdjustments({ action }) {
            return action.weaponMultiplier === 3 ? {} : { weaponMultiplierOverride: 3 };
          },
        }
      : {}),
  };
}

function createRicochetBehavior(unitKey: string, isPlus: boolean): AbilityBehavior {
  return {
    unitKey,
    canUseAction({ state, actorId, action }) {
      const weapons = state.snapshots[actorId]?.weapons;
      if (!weapons || weapons.length === 0) {
        return {
          allowed: false,
          reason: `${isPlus ? 'Ricochet+' : 'Ricochet'} requires a thrown weapon.`,
        };
      }
      const isThrown =
        action.weaponIndex !== undefined
          ? Boolean(weapons[action.weaponIndex]?.isThrown)
          : weapons.some((w) => w.isThrown);
      if (!isThrown) {
        return {
          allowed: false,
          reason: `${isPlus ? 'Ricochet+' : 'Ricochet'} requires a thrown weapon.`,
        };
      }
      return { allowed: true };
    },
  };
}

function hasLightOrCompactWeapon(
  state: FightState,
  actorId: string,
  action: AttackActionSpec,
): boolean {
  const weapons = state.snapshots[actorId]?.weapons;
  if (!weapons || weapons.length === 0) {
    return false;
  }
  const matches = (w: (typeof weapons)[number]): boolean =>
    w.isLight || w.rawTags.some((t) => String(t).toLowerCase() === 'compact');
  return action.weaponIndex !== undefined
    ? Boolean(weapons[action.weaponIndex] && matches(weapons[action.weaponIndex]))
    : weapons.some(matches);
}

function getAssassinationMultiplier(
  attackerState: CombatantRuntimeState | undefined,
  defaultRank: number,
): number | undefined {
  const effect = attackerState?.effects.find(
    (e) => e.sourceKey === 'assassination' || e.sourceKey.startsWith('assassination:'),
  );
  if (!effect) {
    return undefined;
  }
  if (effect.magnitude !== undefined && effect.magnitude >= 2) {
    return effect.magnitude;
  }
  return defaultRank >= 7 ? 3 : 2;
}

const ARCHETYPE_BEHAVIORS: readonly AbilityBehavior[] = [
  {
    unitKey: 'archetype:banestrike',
    canUseAction({ action }) {
      return action.isStrike
        ? { allowed: true }
        : { allowed: false, reason: 'Banestrike requires a strike.' };
    },
    getAttackAdjustments({ state, actorId, targetId, action }) {
      const targetSnapshot = state.snapshots[targetId];
      const targetState = state.combatants[targetId];
      if (!targetSnapshot || !targetState || action.conditionalMultiplier) {
        return {};
      }
      const isVulnOrInjured =
        targetState.hp <= targetSnapshot.injuryPoint ||
        targetState.effects.some((e) => e.effectId === 'vulnerable');
      if (!isVulnOrInjured) {
        return {};
      }
      const attackerState = state.combatants[actorId];
      if (!attackerState) {
        return {};
      }
      return { globalMultiplierOverride: action.rank >= 7 ? 3 : 2 };
    },
  },
  {
    unitKey: 'archetype:perfect_blow',
    canUseAction({ action }) {
      if (!action.isStrike || action.isRanged) {
        return { allowed: false, reason: 'Perfect Blow requires a melee strike.' };
      }
      return { allowed: true };
    },
    getAttackAdjustments({ action }) {
      const rank = action.rank ?? 3;
      const mult = rank >= 7 ? 8 : rank >= 6 ? 5 : rank >= 4 ? 3 : 2;
      return {
        minimumDieRoll: 5,
        ...(action.weaponMultiplier === 1 ? { weaponMultiplierOverride: mult } : {}),
      };
    },
  },
  {
    unitKey: 'archetype:invested_blow',
    canUseAction({ state, actorId, action }) {
      const weapons = state.snapshots[actorId]?.weapons;
      if (!weapons || weapons.length === 0) {
        return { allowed: false, reason: 'Invested Blow requires a non-Heavy weapon.' };
      }
      const hasNonHeavy =
        action.weaponIndex !== undefined
          ? Boolean(weapons[action.weaponIndex] && !weapons[action.weaponIndex].isHeavy)
          : weapons.some((w) => !w.isHeavy);
      if (!hasNonHeavy) {
        return { allowed: false, reason: 'Invested Blow cannot use a Heavy weapon.' };
      }
      return { allowed: true };
    },
    getAttackAdjustments({ action }) {
      return action.globalMultiplier === 1
        ? { globalMultiplierOverride: action.rank >= 7 ? 3 : 2 }
        : {};
    },
  },
  {
    unitKey: 'archetype:feral_frenzy',
    canUseAction({ action }) {
      if (!action.isStrike) {
        return { allowed: false, reason: 'Feral Frenzy requires a melee or thrown strike.' };
      }
      return { allowed: true };
    },
  },
  {
    unitKey: 'archetype:sneak_attack',
    canUseAction({ state, actorId, action }) {
      if (!hasLightOrCompactWeapon(state, actorId, action)) {
        return {
          allowed: false,
          reason: 'Sneak Attack requires a Light or Compact weapon.',
        };
      }
      return { allowed: true };
    },
    getAttackAdjustments({ state, actorId, targetId, action }) {
      const attackerState = state.combatants[actorId];
      const targetState = state.combatants[targetId];
      const isUnaware =
        isTargetUnawareOrUnconscious(targetState) ||
        (attackerState?.ambushStartUnawareIds?.includes(targetId) ?? false);
      if (!isUnaware) {
        return {};
      }
      let mult = 2;
      const assMult = getAssassinationMultiplier(attackerState, action.rank);
      if (assMult !== undefined) {
        mult *= assMult;
      }
      return { globalMultiplierOverride: mult };
    },
  },
  {
    unitKey: 'archetype:assassination',
    getAttackAdjustments({ state, targetId, action }) {
      const targetState = state.combatants[targetId];
      if (!isTargetUnawareOrUnconscious(targetState)) {
        return {};
      }
      return { globalMultiplierOverride: action.rank >= 7 ? 3 : 2 };
    },
  },
];

const FEAT_BEHAVIORS: readonly AbilityBehavior[] = [
  {
    unitKey: 'feat:shred_magic',
    canUseAction({ action }) {
      return action.isStrike
        ? { allowed: true }
        : { allowed: false, reason: 'Shred Magic requires a strike.' };
    },
    getAttackAdjustments({ state, targetId }) {
      const targetSnapshot = state.snapshots[targetId];
      const targetState = state.combatants[targetId];
      if (!targetSnapshot || !targetState) {
        return {};
      }
      let trueFlags = 0;
      if (targetSnapshot.hasMagicalAbilities) {
        trueFlags += 1;
      }
      if (targetState.attunements.some((a) => a.isMagical)) {
        trueFlags += 1;
      }
      if ((targetState.sustainedMagicalAbilityNames?.length ?? 0) > 0) {
        trueFlags += 1;
      }
      if (targetState.usedMagicalActionLastTurn) {
        trueFlags += 1;
      }
      return trueFlags > 0 ? { accuracyBonus: trueFlags * 2 } : {};
    },
  },
  {
    unitKey: 'feat:shield_slam',
    canUseAction({ state, actorId }) {
      if (!state.snapshots[actorId]?.hasShield) {
        return { allowed: false, reason: 'Shield Slam requires a shield.' };
      }
      return { allowed: true };
    },
    getAttackAdjustments({ state, actorId, targetId, action }) {
      const attackerSnapshot = state.snapshots[actorId];
      const targetSnapshot = state.snapshots[targetId];
      if (!attackerSnapshot || !targetSnapshot) {
        return {};
      }
      const attackerArmor = attackerSnapshot.defenses.armor_defense;
      const targetArmor = targetSnapshot.defenses.armor_defense;
      if (attackerArmor > targetArmor) {
        const mult = attackerSnapshot.level >= 18 || action.rank >= 7 ? 3 : 2;
        return { globalMultiplierOverride: mult };
      }
      return {};
    },
  },
  {
    unitKey: 'feat:aim',
    getAttackAdjustments({ state, actorId }) {
      const attackerState = state.combatants[actorId];
      if (!attackerState) {
        return {};
      }
      const isSustainingAim =
        attackerState.sustainedAbilityNames.some((n) => n.toLowerCase() === 'aim') ||
        attackerState.effects.some((e) => e.effectId === 'focused');
      return isSustainingAim ? { accuracyBonus: 1 } : {};
    },
  },
];

function isMetallicWeaponAndTarget(
  state: FightState,
  actorId: string,
  targetId: string,
  action: AttackActionSpec,
): boolean {
  const actor = state.combatants[actorId];
  const target = state.combatants[targetId];
  const targetSnap = state.snapshots[targetId];
  if (!actor || !target || !targetSnap) {
    return false;
  }
  const hasMetallicWeapon =
    action.tags.some((t) => String(t).toLowerCase() === 'metal') ||
    actor.effects.some((e) => e.targetTag?.toLowerCase() === 'metal');
  const isMetallicTarget =
    targetSnap.tags?.some((t) => String(t).toLowerCase() === 'metal') === true ||
    target.effects.some((e) => e.targetTag?.toLowerCase() === 'metal');
  return hasMetallicWeapon && isMetallicTarget;
}

function createMagneticBladeBehavior(unitKey: string, bonus: number): AbilityBehavior {
  return {
    unitKey,
    getAttackAdjustments({ state, actorId, targetId, action }) {
      return isMetallicWeaponAndTarget(state, actorId, targetId, action)
        ? { accuracyBonus: bonus }
        : { accuracyBonus: 0 };
    },
  };
}

const REGISTERED_BEHAVIORS: readonly AbilityBehavior[] = [
  createBodyBludgeonBehavior('maneuver:body bludgeon', false),
  createBodyBludgeonBehavior('maneuver:body bludgeon+', true),
  createRainOfArrowsBehavior('maneuver:rain of arrows', false),
  createRainOfArrowsBehavior('maneuver:rain of arrows+', true),
  createRicochetBehavior('maneuver:ricochet', false),
  createRicochetBehavior('maneuver:ricochet+', true),
  createMagneticBladeBehavior('spell:magnetic blade', 1),
  createMagneticBladeBehavior('spell:empowered magnetic blade', 2),
  ...ARCHETYPE_BEHAVIORS,
  ...FEAT_BEHAVIORS,
];

const registryMap = new Map<string, AbilityBehavior>();
const capabilityMaskMap = new Map<string, number>();

for (const behavior of REGISTERED_BEHAVIORS) {
  registryMap.set(behavior.unitKey, behavior);
  capabilityMaskMap.set(behavior.unitKey, computeCapabilityMask(behavior));
}

export const ABILITY_BEHAVIOR_REGISTRY: ReadonlyMap<string, AbilityBehavior> = registryMap;
const CAPABILITY_MASKS: ReadonlyMap<string, number> = capabilityMaskMap;

export function getAbilityBehavior(unitKey: string | undefined): AbilityBehavior | undefined {
  if (!unitKey) {
    return undefined;
  }
  return ABILITY_BEHAVIOR_REGISTRY.get(unitKey);
}

export function getBehaviorCapabilities(unitKey: string | undefined): number {
  if (!unitKey) {
    return 0;
  }
  return CAPABILITY_MASKS.get(unitKey) ?? 0;
}

export const EMPTY_DICE_POOL: DicePool = Object.freeze(
  new DicePool(Object.freeze([]) as unknown as { size: number }[]),
) as unknown as DicePool;

const ALLOWED_LEGALITY: AttackLegalityResult = Object.freeze({ allowed: true });

export function evaluateActionLegality(
  state: FightState,
  actorId: string,
  action: AttackActionSpec,
): AttackLegalityResult {
  const unitKey = action.unitKey;
  if (!unitKey || (getBehaviorCapabilities(unitKey) & BEHAVIOR_CAP_LEGALITY) === 0) {
    return ALLOWED_LEGALITY;
  }
  const behavior = getAbilityBehavior(unitKey);
  if (!behavior?.canUseAction) {
    return ALLOWED_LEGALITY;
  }
  return behavior.canUseAction({ state, actorId, action });
}

export function evaluateTargetLegality(
  state: FightState,
  actorId: string,
  targetId: string,
  action: AttackActionSpec,
): AttackLegalityResult {
  const unitKey = action.unitKey;
  if (!unitKey || (getBehaviorCapabilities(unitKey) & BEHAVIOR_CAP_TARGET) === 0) {
    return ALLOWED_LEGALITY;
  }
  const behavior = getAbilityBehavior(unitKey);
  if (!behavior?.canTargetDefender) {
    return ALLOWED_LEGALITY;
  }
  return behavior.canTargetDefender({ state, actorId, targetId, action });
}

export function evaluateAttackAdjustments(
  state: FightState,
  actorId: string,
  targetId: string,
  action: AttackActionSpec,
  baseExtraDice: DicePool,
  baseExtraFlat: number,
  isCritImmune: boolean,
): AttackAdjustmentResult {
  let suppressExtraDamage = false;
  let doubleExtraDamage = false;
  let extraDamageDice = baseExtraDice;
  let extraDamageFlat = baseExtraFlat;

  if (action.noExtraIfCritImmune && isCritImmune) {
    suppressExtraDamage = true;
    extraDamageDice = EMPTY_DICE_POOL;
    extraDamageFlat = 0;
  } else if (
    action.extraDamageRequires !== undefined &&
    !PREDICATE_BEHAVIORS.extraDamage[action.extraDamageRequires](state, actorId, targetId)
  ) {
    suppressExtraDamage = true;
    extraDamageDice = EMPTY_DICE_POOL;
    extraDamageFlat = 0;
  } else if (
    action.doubleExtraIfFullyUnaware &&
    isTargetUnawareOrUnconscious(state.combatants[targetId])
  ) {
    doubleExtraDamage = true;
    extraDamageDice = doubleDicePool(baseExtraDice);
    extraDamageFlat = baseExtraFlat * 2;
  }

  const defaults: AttackAdjustmentResult = {
    accuracyBonus: 0,
    extraDamageDice,
    extraDamageFlat,
    ...(suppressExtraDamage ? { suppressExtraDamage: true } : {}),
    ...(doubleExtraDamage ? { doubleExtraDamage: true } : {}),
  };

  const unitKey = action.unitKey;
  if (!unitKey || (getBehaviorCapabilities(unitKey) & BEHAVIOR_CAP_ADJUST) === 0) {
    return defaults;
  }
  const behavior = getAbilityBehavior(unitKey);
  if (!behavior?.getAttackAdjustments) {
    return defaults;
  }
  const patch = behavior.getAttackAdjustments({ state, actorId, targetId, action });
  const mergedSuppress = patch.suppressExtraDamage ?? defaults.suppressExtraDamage;
  return {
    ...defaults,
    ...patch,
    accuracyBonus: defaults.accuracyBonus + (patch.accuracyBonus ?? 0),
    extraDamageDice:
      patch.extraDamageDice ?? (mergedSuppress ? EMPTY_DICE_POOL : defaults.extraDamageDice),
    extraDamageFlat: patch.extraDamageFlat ?? (mergedSuppress ? 0 : defaults.extraDamageFlat),
    ...(mergedSuppress !== undefined ? { suppressExtraDamage: mergedSuppress } : {}),
  };
}

export function evaluateDefenseEligibility(
  state: FightState,
  defenderId: string,
  unitKey: string | undefined,
  trigger: 'onTurnEnd' | 'onConditionApplied' | 'onIncomingAction',
  context?: { readonly effectId?: EffectId; readonly isMagicalAction?: boolean },
): DefenseEligibilityResult {
  if (!unitKey || (getBehaviorCapabilities(unitKey) & BEHAVIOR_CAP_DEFENSE_ELIGIBILITY) === 0) {
    return { canTrigger: true };
  }
  const behavior = getAbilityBehavior(unitKey);
  if (!behavior?.canTriggerDefense) {
    return { canTrigger: true };
  }
  return behavior.canTriggerDefense(state, defenderId, trigger, context);
}
