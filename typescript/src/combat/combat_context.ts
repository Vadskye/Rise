import { normalizeTagString } from '@src/core_mechanics/tag_utils';
import { EMPTY_DICE_POOL, evaluateTargetLegality } from '@src/combat/ability_behaviors';
import { isProjectilePenaltyActive, isProneRangedBonusActive } from '@src/combat/action_economy';
import { evaluateTagDefenses, resolveDefense, computeTotalAccuracy } from '@src/combat/combat_math';
import type { DefenseResolutionResult } from '@src/combat/combat_math';
import type {
  AttackActionSpec,
  CombatantSnapshot,
  ExplosionPredicate,
  FightState,
  ModifierEntry,
} from '@src/combat/combat_types';
import { deriveEffectModifiers } from '@src/combat/effects';
import { getVitalWoundModifiers } from '@src/combat/vital_wounds';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';

const DAZZLED_MISS_CHANCE = 0.2;
const BLINDED_MISS_CHANCE = 0.5;
const INVISIBLE_MISS_CHANCE = 0.5;
const DEAFENED_FAILURE_CHANCE = 0.2;

/**
 * Single source of truth consumed identically by combat_turn.ts and action_ai.ts.
 * Holds context/effect/wound/stamina/engagement deltas relative to AttackActionSpec
 * so innate action fields (weaponAccuracy, accuracyModifier, critAccuracyBonus,
 * extraDamageFlat, extraDamageDice) are never double-counted.
 */
export interface DerivedAttackContext {
  accuracyModifiers: ModifierEntry[];
  defenseModifiers: ModifierEntry[];
  critOnlyBonus: number;
  explosionPredicate: ExplosionPredicate;
  rollMode: 'normal' | 'focused' | 'distracted';
  extraDamageFlat: number;
  extraDamageDice: DicePool;
  damagePenalties: number;
  isMaximized: boolean;
  isSteeled: boolean;
  isImmune: boolean;
  isResistant: boolean;
  isVulnerable: boolean;
  isTargetImmuneByEffect: boolean; /* true when target has stasis or frozen */
  dazzledMissChance: number; /* 0.2 for targeted attacks while dazzled, else 0 */
  missChance: number; /* 0..1 max-wins across dazzled, blinded, and target invisible */
  failureChance: number; /* 0..1 max-wins across deafened and failure chance effect */
  cannotTarget: boolean; /* true when panicked vs fear source */
  /** Defense-specific modifiers keyed by RiseDefense (Vital Wounds, shielded, fortified, grappled, prone, slowed, fear, unsteady). */
  perDefenseModifiers: Partial<Record<RiseDefense, ModifierEntry[]>>;
  /** True when attacker's hands are occupied (e.g., grappled humanoid), blocking Heavy and Dual Strikes. */
  blocksHeavyAndDualStrikes: boolean;
  /** Pure DR multiplier taken by target (0.5 halves remaining positive damage, min 1). */
  damageMultiplierTaken: 0.5 | 1;
  /** Evasion miss-damage suppression scope on area attacks against target. */
  evasionNoMissDamage: 'none' | 'armor_or_reflex' | 'any_defense';
  /** True when target has cover (zeroes halfOnMiss on missed Armor/Brawn attacks). */
  hasCover: boolean;
}

/**
 * Shared AI/resolution invariant: returns true when missed-attack `halfOnMiss` damage
 * is zeroed by cover (Armor/Brawn) or accelerated evasion (area attacks matching defense set).
 */
export function isHalfOnMissSuppressed(
  ctx: Pick<DerivedAttackContext, 'evasionNoMissDamage' | 'hasCover'>,
  action: Pick<AttackActionSpec, 'areaRank' | 'defenses'>,
): boolean {
  if (ctx.hasCover && action.defenses.some((d) => d === 'armor_defense' || d === 'brawn')) {
    return true;
  }
  if (action.areaRank !== null) {
    if (ctx.evasionNoMissDamage === 'any_defense') {
      return true;
    }
    if (
      ctx.evasionNoMissDamage === 'armor_or_reflex' &&
      action.defenses.some((d) => d === 'armor_defense' || d === 'reflex')
    ) {
      return true;
    }
  }
  return false;
}

function pushPerDefense(
  map: Partial<Record<RiseDefense, ModifierEntry[]>>,
  defense: RiseDefense,
  entry: ModifierEntry,
): void {
  const existing = map[defense];
  if (existing) {
    existing.push(entry);
  } else {
    map[defense] = [entry];
  }
}

function clonePerDefenseModifiers(
  source: Partial<Record<RiseDefense, ModifierEntry[]>>,
): Partial<Record<RiseDefense, ModifierEntry[]>> {
  const cloned: Partial<Record<RiseDefense, ModifierEntry[]>> = {};
  for (const [defense, entries] of Object.entries(source) as [RiseDefense, ModifierEntry[]][]) {
    if (entries && entries.length > 0) {
      cloned[defense] = [...entries];
    }
  }
  return cloned;
}

const explosionPredicateCache = new Map<number, ExplosionPredicate>();

/**
 * Returns a frozen, cached ExplosionPredicate for (firstMin, bonusMin, primed, suppressed)
 * with precomputed 10-bit masks. Avoids allocating closures on hot paths.
 */
export function getCachedExplosionPredicate(
  firstMin: number,
  bonusMin: number,
  primed: boolean,
  suppressed: boolean,
): ExplosionPredicate {
  const fMin = Math.max(1, Math.min(10, Math.floor(firstMin)));
  const bMin = Math.max(1, Math.min(10, Math.floor(bonusMin)));
  const key = (((primed ? 1 : 0) * 2 + (suppressed ? 1 : 0)) * 11 + fMin) * 11 + bMin;
  const cached = explosionPredicateCache.get(key);
  if (cached) {
    return cached;
  }
  const firstMask = primed ? 0x3ff : (0x3ff << (fMin - 1)) & 0x3ff;
  const bonusMask = (0x3ff << (bMin - 1)) & 0x3ff;
  const predicate: ExplosionPredicate = Object.freeze({
    firstDie: primed ? () => true : (roll: number) => roll >= fMin,
    bonusDie: (roll: number) => roll >= bMin,
    maxExplosions: 2,
    suppressed,
    firstMask,
    bonusMask,
  });
  explosionPredicateCache.set(key, predicate);
  return predicate;
}

function buildExplosionPredicate(
  action: AttackActionSpec,
  primed: boolean,
  suppressed: boolean,
): ExplosionPredicate {
  if (action.hooks.length === 0) {
    return getCachedExplosionPredicate(10, 10, primed, suppressed);
  }
  let firstMin = 10;
  let bonusMin = 10;

  for (const hook of action.hooks) {
    if (hook.trigger === 'onAttackRoll' && hook.effect.kind === 'expand_explosion') {
      if (hook.effect.scope === 'first' || hook.effect.scope === 'both') {
        firstMin = Math.min(firstMin, hook.effect.minDie);
      }
      if (hook.effect.scope === 'bonus' || hook.effect.scope === 'both') {
        bonusMin = Math.min(bonusMin, hook.effect.minDie);
      }
    }
  }

  return getCachedExplosionPredicate(firstMin, bonusMin, primed, suppressed);
}

/**
 * Unifies snapshot tag defenses, Vital Wound penalties, negative Stamina penalties,
 * engagement modifiers (Projectile -4 per adjacent target, Prone +4 vs non-adjacent ranged),
 * and active effects for both attacker and target into one DerivedAttackContext.
 */
export function deriveAttackContext(
  state: FightState,
  attackerId: string,
  targetId: string,
  action: AttackActionSpec,
  isReactive: boolean = false,
): DerivedAttackContext {
  const attackerSnapshot = state.snapshots[attackerId];
  const attackerState = state.combatants[attackerId];
  const targetSnapshot = state.snapshots[targetId];
  const targetState = state.combatants[targetId];

  if (!attackerSnapshot || !attackerState) {
    throw new Error(`Unknown attacker ID in FightState: "${attackerId}"`);
  }
  if (!targetSnapshot || !targetState) {
    throw new Error(`Unknown target ID in FightState: "${targetId}"`);
  }

  const hasTags = action.tags.length > 0;
  const normalizedTags = hasTags ? action.tags.map((tag) => normalizeTagString(String(tag))) : [];
  const tagResult = hasTags
    ? evaluateTagDefenses(normalizedTags, targetSnapshot.tagDefenses)
    : undefined;

  // Derive attacker effects against targetId (isReactive suppresses empowered/focused/maximized/primed).
  // Pass isRangedNonAdjacent = false for attacker since prone ranged cover only applies to the target.
  const attackerEffects = deriveEffectModifiers(
    attackerState,
    attackerSnapshot,
    targetId,
    isReactive,
    false,
  );

  // Derive target effects against attackerId. Pass isReactive = false so defensive buffs are preserved.
  // Pass isRangedNonAdjacent = false here and apply Prone +4 explicitly via isProneRangedBonusActive
  // so the +4 bonus is never double-counted.
  const targetEffects = deriveEffectModifiers(
    targetState,
    targetSnapshot,
    attackerId,
    false,
    false,
  );

  const accuracyModifiers: ModifierEntry[] =
    attackerEffects.accuracyModifiers.length > 0 ? [...attackerEffects.accuracyModifiers] : [];
  if (attackerState.vitalWounds.wounds.length > 0) {
    const attackerVw = getVitalWoundModifiers(attackerState.vitalWounds.wounds);
    if (attackerVw.accuracy !== 0) {
      accuracyModifiers.push({
        sourceKey: 'vital_wounds_accuracy',
        sourceKind: 'vital_wound',
        value: attackerVw.accuracy,
      });
    }
  }
  if (attackerState.stamina.penalty < 0) {
    accuracyModifiers.push({
      sourceKey: 'stamina_penalty',
      sourceKind: 'stamina',
      value: attackerState.stamina.penalty,
    });
  }
  if (action.isProjectile && isProjectilePenaltyActive(attackerState, targetId)) {
    accuracyModifiers.push({
      sourceKey: 'projectile_engaged',
      sourceKind: 'weapon_tag',
      value: -4,
    });
  }
  // Sympathetic Link: +2 enhancement bonus to accuracy on Compulsion/Emotion attacks
  // when the attacker is not immune to the ability's tags.
  if (
    hasTags &&
    attackerState.sympatheticLink &&
    (normalizedTags.includes('compulsion') || normalizedTags.includes('emotion'))
  ) {
    const attackerTagImmunities = new Set(
      (attackerState.tagImmunities ?? []).map((t) => t.toLowerCase()),
    );
    const immuneToAttackTag = normalizedTags.some(
      (tag) => attackerSnapshot.tagDefenses.immune.has(tag) || attackerTagImmunities.has(tag),
    );
    if (!immuneToAttackTag) {
      accuracyModifiers.push({
        sourceKey: 'effect:sympathetic_link',
        sourceKind: 'enhancement',
        value: 2,
      });
    }
  }

  const defenseModifiers: ModifierEntry[] =
    targetEffects.defenseModifiers.length > 0 ? [...targetEffects.defenseModifiers] : [];
  const perDefenseModifiers: Partial<Record<RiseDefense, ModifierEntry[]>> =
    targetState.effects.length > 0
      ? clonePerDefenseModifiers(targetEffects.perDefenseModifiers)
      : {};

  if (targetState.vitalWounds.wounds.length > 0) {
    const targetVw = getVitalWoundModifiers(targetState.vitalWounds.wounds);
    if (targetVw.defenses !== 0) {
      defenseModifiers.push({
        sourceKey: 'vital_wounds_defenses',
        sourceKind: 'vital_wound',
        value: targetVw.defenses,
      });
    }
    if (targetVw.brawn !== 0) {
      pushPerDefense(perDefenseModifiers, 'brawn', {
        sourceKey: 'vital_wounds_brawn',
        sourceKind: 'vital_wound',
        value: targetVw.brawn,
      });
    }
    if (targetVw.fortitude !== 0) {
      pushPerDefense(perDefenseModifiers, 'fortitude', {
        sourceKey: 'vital_wounds_fortitude',
        sourceKind: 'vital_wound',
        value: targetVw.fortitude,
      });
    }
    if (targetVw.reflex !== 0) {
      pushPerDefense(perDefenseModifiers, 'reflex', {
        sourceKey: 'vital_wounds_reflex',
        sourceKind: 'vital_wound',
        value: targetVw.reflex,
      });
    }
    if (targetVw.mental !== 0) {
      pushPerDefense(perDefenseModifiers, 'mental', {
        sourceKey: 'vital_wounds_mental',
        sourceKind: 'vital_wound',
        value: targetVw.mental,
      });
    }
  }
  // Demotivate: stacking penalty to Mental defense (clamped at -10).
  if (targetState.stackingMentalPenalty && targetState.stackingMentalPenalty < 0) {
    pushPerDefense(perDefenseModifiers, 'mental', {
      sourceKey: 'effect:stacking_mental_penalty',
      sourceKind: 'condition',
      value: targetState.stackingMentalPenalty,
    });
  }

  if (isProneRangedBonusActive(attackerState, targetState, targetId, action)) {
    defenseModifiers.push({
      sourceKey: 'condition:prone_ranged',
      sourceKind: 'condition',
      value: 4,
    });
  }

  // Part 1 ranged defense bonus (e.g. Wind Screen / Greater Wind Screen / Zephyr Shield).
  // Applies only to ranged strikes; melee strikes receive +0.
  if (action.isRanged) {
    let bestRangedBonus = 0;
    for (const eff of targetState.effects) {
      if (!eff.suppressed && eff.rangedDefenseBonus && eff.rangedDefenseBonus > bestRangedBonus) {
        bestRangedBonus = eff.rangedDefenseBonus;
      }
    }
    if (bestRangedBonus > 0) {
      defenseModifiers.push({
        sourceKey: 'effect:ranged_defense_bonus',
        sourceKind: 'enhancement',
        value: bestRangedBonus,
      });
    }
  }

  // Part 1 magic defense bonus (e.g. Resist Magic).
  // Applies only when the incoming action is magical; non-magical actions receive +0.
  if (action.isMagical) {
    let bestMagicBonus = 0;
    for (const eff of targetState.effects) {
      if (!eff.suppressed && eff.magicDefenseBonus && eff.magicDefenseBonus > bestMagicBonus) {
        bestMagicBonus = eff.magicDefenseBonus;
      }
    }
    if (bestMagicBonus > 0) {
      defenseModifiers.push({
        sourceKey: 'effect:magic_defense_bonus',
        sourceKind: 'enhancement',
        value: bestMagicBonus,
      });
    }
  }

  // Shared AI/resolution invariant: action.cannotExplode suppresses explosions in both combat_turn.ts and action_ai.ts.
  const explosionPredicate = buildExplosionPredicate(
    action,
    attackerEffects.primed,
    attackerEffects.suppressExplosions || Boolean(action.cannotExplode),
  );

  // Read-only scan over active zones for cover, concealment, and ranged strike penalties.
  let zoneGrantsCover = false;
  let zoneGrantsConcealment = false;
  let zoneRangedPenalty = 0;
  if (state.zones.length > 0) {
    for (const zone of state.zones) {
      if (zone.teamName === targetSnapshot.teamName) {
        if (zone.grantCoverToTeam) {
          zoneGrantsCover = true;
        }
        if (zone.grantConcealmentToTeam) {
          zoneGrantsConcealment = true;
        }
      }
      if (action.isRanged && zone.rangedStrikePenalty) {
        zoneRangedPenalty += zone.rangedStrikePenalty;
      }
    }
  }
  const hasCover = targetEffects.hasCover || zoneGrantsCover;
  if (zoneGrantsCover && !targetEffects.hasCover) {
    // Non-stacking +2 to Armor and Brawn only (matches buff:cover in effects.ts).
    pushPerDefense(perDefenseModifiers, 'armor_defense', {
      sourceKey: 'zone:cover',
      sourceKind: 'condition',
      value: 2,
    });
    pushPerDefense(perDefenseModifiers, 'brawn', {
      sourceKey: 'zone:cover',
      sourceKind: 'condition',
      value: 2,
    });
  }
  if (zoneRangedPenalty !== 0) {
    accuracyModifiers.push({
      sourceKey: 'zone:ranged_penalty',
      sourceKind: 'condition',
      value: zoneRangedPenalty,
    });
  }

  // Dazzled (0.2), Blinded (0.5), target Invisible (0.5), and Blur (0.2, bypassed by Visual immunity)
  // apply ONLY on targeted (non-area) attacks. `missChanceAllAttacks` (e.g. Blink, Shadow Cloak)
  // applies to both targeted and area attacks.
  const isTargeted = action.areaRank === null;
  const attackerImmuneToVisual = attackerSnapshot.tagDefenses.immune.has('visual');
  const dazzledMissChance = attackerEffects.dazzled && isTargeted ? DAZZLED_MISS_CHANCE : 0;
  const blurMissChance =
    isTargeted && !attackerImmuneToVisual ? targetEffects.missChanceTargetedVisual : 0;
  const zoneConcealmentMissChance = isTargeted && zoneGrantsConcealment ? 0.2 : 0;
  const missChance = isTargeted
    ? Math.max(
        dazzledMissChance,
        attackerEffects.blinded ? BLINDED_MISS_CHANCE : 0,
        targetEffects.invisible ? INVISIBLE_MISS_CHANCE : 0,
        targetEffects.missChanceTargetedOnly,
        targetEffects.missChanceAllAttacks,
        blurMissChance,
        zoneConcealmentMissChance,
      )
    : targetEffects.missChanceAllAttacks;

  // Deafened adds 0.2 failure chance on verbal spells/cantrips; max-wins with failure chance effect.
  const deafenedFailureChance =
    attackerEffects.deafened &&
    (action.sourceKind === 'spell' || action.sourceKind === 'cantrip') &&
    action.hasVerbalComponent !== false
      ? DEAFENED_FAILURE_CHANCE
      : 0;
  const failureChance = Math.max(deafenedFailureChance, attackerEffects.failureChance);

  // Deafened grants immunity to Auditory-tagged attacks; stasis/frozen grant full immunity;
  // active tagImmunities (e.g. Unwavering Faith) block matching attack tags.
  const isAuditoryImmune = hasTags && targetEffects.deafened && normalizedTags.includes('auditory');
  const isTargetImmuneByEffect = targetEffects.isImmuneByEffect;
  let isImmuneByTagImmunities = false;
  if (hasTags && targetState.tagImmunities && targetState.tagImmunities.length > 0) {
    const activeTagImmunitySet = new Set(targetState.tagImmunities.map((t) => t.toLowerCase()));
    isImmuneByTagImmunities = normalizedTags.some((tag) => activeTagImmunitySet.has(tag));
  }

  const effectResistant =
    targetEffects.resistantAll ||
    (hasTags && normalizedTags.some((tag) => targetEffects.resistantTags.has(tag)));
  const effectVulnerable =
    targetEffects.vulnerableAll ||
    (hasTags && normalizedTags.some((tag) => targetEffects.vulnerableTags.has(tag)));
  const targetLegalityAllowed = action.unitKey
    ? evaluateTargetLegality(state, attackerId, targetId, action).allowed
    : true;

  return {
    accuracyModifiers,
    defenseModifiers,
    critOnlyBonus: attackerEffects.critOnlyBonus,
    explosionPredicate,
    rollMode: attackerEffects.rollMode,
    extraDamageFlat: attackerEffects.extraDamageFlat,
    extraDamageDice: EMPTY_DICE_POOL,
    damagePenalties: attackerEffects.damagePenalties,
    isMaximized: attackerEffects.isMaximized,
    isSteeled: targetEffects.isSteeled,
    isImmune:
      Boolean(tagResult?.isImmune) ||
      isAuditoryImmune ||
      isTargetImmuneByEffect ||
      isImmuneByTagImmunities,
    isResistant: Boolean(tagResult?.isResistant) || effectResistant,
    isVulnerable: Boolean(tagResult?.isVulnerable) || effectVulnerable,
    isTargetImmuneByEffect,
    dazzledMissChance,
    missChance,
    failureChance,
    cannotTarget: attackerEffects.cannotTargetIds.has(targetId) || !targetLegalityAllowed,
    perDefenseModifiers,
    blocksHeavyAndDualStrikes: attackerEffects.blocksHeavyAndDualStrikes,
    damageMultiplierTaken: targetEffects.damageMultiplierTaken,
    evasionNoMissDamage: targetEffects.evasionNoMissDamage,
    hasCover,
  };
}

/**
 * Resolves total attack accuracy from a DerivedAttackContext and attacker snapshot.
 */
export function computeContextAccuracy(
  attackerSnapshot: CombatantSnapshot,
  action: AttackActionSpec,
  ctx: DerivedAttackContext,
  extraModifiers?: readonly ModifierEntry[],
): number {
  const mundaneNonProjectileBonus =
    !action.isMagical && !action.isProjectile
      ? (attackerSnapshot.mundaneNonProjectileAccuracy ?? 0)
      : 0;
  const baseAccuracy =
    (action.isBrawling ? attackerSnapshot.brawlingAccuracy : attackerSnapshot.baseAccuracy) +
    mundaneNonProjectileBonus;
  const strikeAccuracyBonus = action.isStrike ? attackerSnapshot.strikeAccuracyBonus : 0;
  const modifiers =
    extraModifiers && extraModifiers.length > 0
      ? [...ctx.accuracyModifiers, ...extraModifiers]
      : ctx.accuracyModifiers;

  return computeTotalAccuracy({
    baseAccuracy,
    weaponAccuracy: action.weaponAccuracy,
    strikeAccuracyBonus,
    attackModifier: action.accuracyModifier,
    scalingAccuracyBonus: action.scalingAccuracyBonus,
    modifiers,
  });
}

/**
 * Resolves effective defense against a DerivedAttackContext using combat_math.resolveDefense.
 */
export function resolveContextDefense(
  ctx: DerivedAttackContext,
  targetSnapshot: CombatantSnapshot,
  listedDefenses: readonly RiseDefense[],
): DefenseResolutionResult {
  return resolveDefense({
    defenses: listedDefenses,
    targetDefenses: targetSnapshot.defenses,
    defenseModifiers: ctx.defenseModifiers,
    perDefenseModifiers: ctx.perDefenseModifiers,
    isImmune: ctx.isImmune,
    isResistant: ctx.isResistant,
    isVulnerable: ctx.isVulnerable,
  });
}
