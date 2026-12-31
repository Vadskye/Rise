import {
  EMPTY_DICE_POOL,
  evaluateConditionalMultiplierPredicate,
} from '@src/combat/ability_behaviors';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  ConditionalSecondaryDefense,
  DamageBreakdown,
  DamageMultiplier,
  DualStrikeSpec,
  HitDegree,
  ModifierEntry,
  SeededRng,
  TagDefenseMap,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { rollDicePool } from '@src/combat/dice';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import { DicePool } from '@src/core_mechanics/dice_pool';

/**
 * Rise rounding rule (calculation_guidelines.tex): round down, away from zero for negatives.
 * E.g. floorAwayFromZero(2.5) === 2, floorAwayFromZero(-2.5) === -3.
 */
export function floorAwayFromZero(value: number): number {
  const result = Math.floor(value);
  return result === 0 ? 0 : result;
}

/**
 * Adds unrounded halves of values together before flooring (calculation_guidelines.tex).
 * E.g. sumUnroundedHalves(5, 5) === 5 rather than 2 + 2 = 4.
 */
export function sumUnroundedHalves(...values: number[]): number {
  let sum = 0;
  for (const value of values) {
    sum += value;
  }
  return floorAwayFromZero(sum / 2);
}

/**
 * Resolves modifiers with non-stacking by sourceKey (enhancement shares key 'enhancement')
 * and canonical min/max cap order (calculation_guidelines.tex):
 * 1. Within the same sourceKey, keep the largest positive bonus and worst negative penalty.
 * 2. Sum all uncapped modifiers first.
 * 3. Apply capped bonuses (value > 0 && maxTotal !== undefined) only if the uncapped total
 *    is still strictly below their maxTotal; cap the combined result at the lowest applicable maxTotal.
 * 4. Apply minTotal last (if any).
 */
export function resolveModifiers(entries: readonly ModifierEntry[]): number {
  const len = entries.length;
  if (len === 0) {
    return 0;
  }
  if (len === 1) {
    const entry = entries[0];
    let total = entry.value;
    if (entry.value > 0 && entry.maxTotal !== undefined) {
      total = 0 < entry.maxTotal ? Math.min(entry.value, entry.maxTotal) : 0;
    }
    if (entry.minTotal !== undefined && entry.minTotal > total) {
      total = entry.minTotal;
    }
    return total === 0 ? 0 : total;
  }
  if (len === 2) {
    const a = entries[0];
    const b = entries[1];
    const keyA = a.sourceKind === 'enhancement' ? 'enhancement' : a.sourceKey;
    const keyB = b.sourceKind === 'enhancement' ? 'enhancement' : b.sourceKey;
    if (keyA === keyB && ((a.value > 0 && b.value > 0) || (a.value < 0 && b.value < 0))) {
      let win = a;
      if (a.value > 0) {
        if (
          b.value > a.value ||
          (b.value === a.value &&
            (b.maxTotal === undefined || (a.maxTotal !== undefined && b.maxTotal < a.maxTotal)))
        ) {
          win = b;
        }
      } else if (
        b.value < a.value ||
        (b.value === a.value &&
          b.minTotal !== undefined &&
          (a.minTotal === undefined || b.minTotal > a.minTotal))
      ) {
        win = b;
      }
      let total =
        win.value > 0 && win.maxTotal !== undefined
          ? 0 < win.maxTotal
            ? Math.min(win.value, win.maxTotal)
            : 0
          : win.value;
      if (a.minTotal !== undefined && a.minTotal > total) {
        total = a.minTotal;
      }
      if (b.minTotal !== undefined && b.minTotal > total) {
        total = b.minTotal;
      }
      return total === 0 ? 0 : total;
    }
    let uncappedTotal = 0;
    let capA: number | undefined;
    let capB: number | undefined;
    if (a.value > 0 && a.maxTotal !== undefined) {
      capA = a.maxTotal;
    } else {
      uncappedTotal += a.value;
    }
    if (b.value > 0 && b.maxTotal !== undefined) {
      capB = b.maxTotal;
    } else {
      uncappedTotal += b.value;
    }
    let total = uncappedTotal;
    const appA = capA !== undefined && uncappedTotal < capA;
    const appB = capB !== undefined && uncappedTotal < capB;
    if (appA && appB) {
      const lowestCap = capA! < capB! ? capA! : capB!;
      total = Math.min(uncappedTotal + a.value + b.value, lowestCap);
    } else if (appA) {
      total = Math.min(uncappedTotal + a.value, capA!);
    } else if (appB) {
      total = Math.min(uncappedTotal + b.value, capB!);
    }
    if (a.minTotal !== undefined && a.minTotal > total) {
      total = a.minTotal;
    }
    if (b.minTotal !== undefined && b.minTotal > total) {
      total = b.minTotal;
    }
    return total === 0 ? 0 : total;
  }

  const bestBonusByKey = new Map<string, ModifierEntry>();
  const worstPenaltyByKey = new Map<string, ModifierEntry>();
  const minTotals: number[] = [];

  for (const entry of entries) {
    const key = entry.sourceKind === 'enhancement' ? 'enhancement' : entry.sourceKey;

    if (entry.value > 0) {
      const prev = bestBonusByKey.get(key);
      if (
        !prev ||
        entry.value > prev.value ||
        (entry.value === prev.value &&
          (entry.maxTotal === undefined ||
            (prev.maxTotal !== undefined && entry.maxTotal < prev.maxTotal)))
      ) {
        bestBonusByKey.set(key, entry);
      }
      if (entry.minTotal !== undefined) {
        minTotals.push(entry.minTotal);
      }
    } else if (entry.value < 0) {
      const prev = worstPenaltyByKey.get(key);
      if (
        !prev ||
        entry.value < prev.value ||
        (entry.value === prev.value &&
          entry.minTotal !== undefined &&
          (prev.minTotal === undefined || entry.minTotal > prev.minTotal))
      ) {
        worstPenaltyByKey.set(key, entry);
      }
      if (entry.minTotal !== undefined) {
        minTotals.push(entry.minTotal);
      }
    } else if (entry.minTotal !== undefined) {
      minTotals.push(entry.minTotal);
    }
  }

  let uncappedTotal = 0;
  const cappedBonuses: { value: number; maxTotal: number }[] = [];

  for (const entry of bestBonusByKey.values()) {
    if (entry.maxTotal !== undefined) {
      cappedBonuses.push({ value: entry.value, maxTotal: entry.maxTotal });
    } else {
      uncappedTotal += entry.value;
    }
  }

  for (const entry of worstPenaltyByKey.values()) {
    uncappedTotal += entry.value;
  }

  let total = uncappedTotal;

  // Ignore any capped bonus whose maxTotal is already met or exceeded by the uncapped total.
  const applicableCapped = cappedBonuses.filter((b) => uncappedTotal < b.maxTotal);
  if (applicableCapped.length > 0) {
    let lowestCap = applicableCapped[0].maxTotal;
    let cappedSum = 0;
    for (const bonus of applicableCapped) {
      if (bonus.maxTotal < lowestCap) {
        lowestCap = bonus.maxTotal;
      }
      cappedSum += bonus.value;
    }
    total = Math.min(uncappedTotal + cappedSum, lowestCap);
  }

  if (minTotals.length > 0) {
    let floorValue = minTotals[0];
    for (const minTotal of minTotals) {
      if (minTotal > floorValue) {
        floorValue = minTotal;
      }
    }
    total = Math.max(total, floorValue);
  }

  return total === 0 ? 0 : total;
}

export interface AccuracyCalculationInput {
  baseAccuracy: number;
  weaponAccuracy: number;
  strikeAccuracyBonus: number;
  attackModifier: number;
  scalingAccuracyBonus: number;
  modifiers?: readonly ModifierEntry[];
}

export function computeTotalAccuracy(input: AccuracyCalculationInput): number {
  const extra = input.modifiers ? resolveModifiers(input.modifiers) : 0;
  return (
    input.baseAccuracy +
    input.weaponAccuracy +
    input.strikeAccuracyBonus +
    input.attackModifier +
    input.scalingAccuracyBonus +
    extra
  );
}

export interface TagDefenseCheckResult {
  isImmune: boolean;
  isResistant: boolean;
  isVulnerable: boolean;
}

/**
 * Checks lowercase tag strings against a combatant's normalized TagDefenseMap.
 * Vulnerable overrides Resistant; Immune overrides both (Reference.tex).
 */
export function evaluateTagDefenses(
  normalizedTags: readonly string[],
  tagDefenses: TagDefenseMap,
): TagDefenseCheckResult {
  let isImmune = false;
  let isResistant = false;
  let isVulnerable = false;

  for (const raw of normalizedTags) {
    const tag = raw.trim().toLowerCase();
    if (!tag) {
      continue;
    }
    if (tagDefenses.immune.has(tag)) {
      isImmune = true;
    }
    if (tagDefenses.resistant.has(tag)) {
      isResistant = true;
    }
    if (tagDefenses.vulnerable.has(tag)) {
      isVulnerable = true;
    }
  }

  return {
    isImmune,
    isResistant: !isImmune && !isVulnerable && isResistant,
    isVulnerable: !isImmune && isVulnerable,
  };
}

export interface DefenseResolutionInput {
  defenses: readonly RiseDefense[];
  targetDefenses: Readonly<Record<RiseDefense, number>>;
  defenseModifiers?: readonly ModifierEntry[];
  perDefenseModifiers?: Partial<Record<RiseDefense, readonly ModifierEntry[]>>;
  isImmune?: boolean;
  isResistant?: boolean;
  isVulnerable?: boolean;
}

export interface DefenseResolutionResult {
  effectiveDefense: number;
  isImmune: boolean;
  effectiveResistant: boolean;
  effectiveVulnerable: boolean;
}

/**
 * Resolves the effective defense for an attack.
 * Multi-defense attacks must hit ALL listed defenses -> Math.max.
 * Resistant adds +4, Vulnerable applies -4 and overrides Resistant, Immune overrides both.
 */
export function resolveDefense(input: DefenseResolutionInput): DefenseResolutionResult {
  const isImmune = Boolean(input.isImmune);
  const effectiveVulnerable = !isImmune && Boolean(input.isVulnerable);
  const effectiveResistant = !isImmune && !effectiveVulnerable && Boolean(input.isResistant);

  const defensesToCheck: readonly RiseDefense[] =
    input.defenses.length > 0 ? input.defenses : ['armor_defense'];
  const sharedMods = input.defenseModifiers ?? [];

  let maxDefense = -Infinity;
  if (defensesToCheck.length === 1) {
    const defense = defensesToCheck[0];
    const specificMods = input.perDefenseModifiers?.[defense];
    if (!specificMods || specificMods.length === 0) {
      const modTotal = sharedMods.length > 0 ? resolveModifiers(sharedMods) : 0;
      maxDefense = input.targetDefenses[defense] + modTotal;
    } else {
      const combinedMods = sharedMods.length > 0 ? [...sharedMods, ...specificMods] : specificMods;
      maxDefense = input.targetDefenses[defense] + resolveModifiers(combinedMods);
    }
  } else {
    for (const defense of defensesToCheck) {
      const specificMods = input.perDefenseModifiers?.[defense] ?? [];
      const combinedMods = specificMods.length > 0 ? [...sharedMods, ...specificMods] : sharedMods;
      const modTotal = combinedMods.length > 0 ? resolveModifiers(combinedMods) : 0;
      const value = input.targetDefenses[defense] + modTotal;
      if (value > maxDefense) {
        maxDefense = value;
      }
    }
  }

  if (effectiveVulnerable) {
    maxDefense -= 4;
  } else if (effectiveResistant) {
    maxDefense += 4;
  }

  return {
    effectiveDefense: maxDefense,
    isImmune,
    effectiveResistant,
    effectiveVulnerable,
  };
}

/**
 * Evaluates attack outcome in strict Miss -> Crit -> Hit order (Combat.tex).
 * Crit-only bonuses (e.g. Keen, Honed) cannot turn a miss into a hit.
 * Multi-crits increment by 1 for each +10 above defense.
 */
export function evaluateOutcome(
  total: number,
  defense: number,
  critOnlyBonus: number = 0,
): { degree: HitDegree; critCount: number } {
  if (total < defense) {
    return { degree: 'Miss', critCount: 0 };
  }

  const critCount = Math.floor((total + critOnlyBonus - defense) / 10);
  if (critCount >= 1) {
    return { degree: 'Crit', critCount };
  }

  return { degree: 'Hit', critCount: 0 };
}

export interface PreRolledBaseDamage {
  baseDiceTotal: number;
  extraDiceTotal: number;
}

export interface DamageBreakdownInput {
  degree: HitDegree;
  critCount: number;
  baseDice: DicePool;
  weaponMultiplier?: number;
  globalMultiplier?: number;
  powerBonus?: number;
  extraDamageDice?: DicePool;
  extraDamageFlat?: number;
  /** Extra flat damage excluded from globalMultiplier scaling (e.g. Fake Out+ secondary check). */
  unscaledExtraFlat?: number;
  /** Extra dice excluded from globalMultiplier scaling (e.g. Fake Out+ 1d6 per 2 power). */
  unscaledExtraDice?: DicePool;
  /** Signed damage penalty (e.g. -rank when sickened). Applied before doubling/halving. */
  damagePenalties?: number;
  featBonus?: number;
  archetypeBonus?: number;
  materialBonus?: number;
  augmentBonus?: number;
  buffDebuffDelta?: number;
  isIndirectDamage?: boolean;
  halfOnMiss?: boolean;
  impactMissThreshold?: 0 | 5 | 8;
  /** effectiveDefense - totalAccuracy (positive when missing). */
  missMargin?: number;
  missChanceFailed?: boolean;
  isImmune?: boolean;
  isResistant?: boolean;
  /** When true, zeroes halfOnMiss/Impact damage on missed attacks (evasion or cover). */
  evasionNoMissDamage?: boolean;
  /** Target-side damage multiplier (0.5 halves remaining positive damage, floor >= 1). */
  damageMultiplierTaken?: 0.5 | 1;
  isSteeled?: boolean;
  maximized?: boolean;
  rng: SeededRng;
  /** Shared non-crit base roll for multi-target attacks; crits still roll extra dice per target. */
  preRolledBase?: PreRolledBaseDamage;
  extraMultipliers?: readonly DamageMultiplier[];
  /** Orthogonal counterfactual delta: actualDamage - damageWithoutExplosionBonus. */
  explosionBonus?: number;
}

export interface DamageBreakdownResult {
  breakdown: DamageBreakdown;
  impactTriggered: boolean;
}

function emptyBreakdown(
  multipliers: DamageMultiplier[] = [],
  explosionBonus: number = 0,
): DamageBreakdown {
  return {
    baseDamage: 0,
    power: 0,
    extraDice: 0,
    extraFlat: 0,
    damagePenalties: 0,
    multipliers,
    critBonus: 0,
    explosionBonus,
    featBonus: 0,
    archetypeBonus: 0,
    materialBonus: 0,
    augmentBonus: 0,
    buffDebuffDelta: 0,
    halfOnMiss: 0,
    finalDamage: 0,
  };
}

/**
 * Rolls one set of base weapon/spell dice and extra dice for a shared multi-target base roll.
 */
export function rollSharedBaseDamage(
  baseDice: DicePool,
  extraDamageDice: DicePool,
  weaponMultiplier: number,
  globalMultiplier: number,
  rng: SeededRng,
  options?: { maximized?: boolean; isIndirectDamage?: boolean },
): PreRolledBaseDamage {
  const intGlobal =
    Number.isInteger(globalMultiplier) && globalMultiplier >= 1 ? globalMultiplier : 1;
  const maximized = options?.isIndirectDamage ? false : Boolean(options?.maximized);
  const baseRoll = rollDicePool(baseDice, rng, {
    maximized,
    diceMultiplier: weaponMultiplier * intGlobal,
  });
  const extraRoll = options?.isIndirectDamage
    ? { total: 0 }
    : rollDicePool(extraDamageDice, rng, {
        maximized,
        diceMultiplier: intGlobal,
      });

  return {
    baseDiceTotal: baseRoll.total,
    extraDiceTotal: extraRoll.total,
  };
}

/**
 * Computes canonical Rise damage and an additive DamageBreakdown whose components sum strictly
 * to finalDamage. explosionBonus is stored orthogonally and never added to the additive partition.
 */
export function computeDamageBreakdown(input: DamageBreakdownInput): DamageBreakdownResult {
  const explosionBonus = input.explosionBonus ?? 0;

  if (input.isImmune) {
    return { breakdown: emptyBreakdown([], explosionBonus), impactTriggered: false };
  }

  const weaponMultiplier = input.weaponMultiplier ?? 1;
  const globalMultiplier = input.globalMultiplier ?? 1;
  const powerBonus = input.powerBonus ?? 0;
  const isIndirect = Boolean(input.isIndirectDamage);
  const extraFlatInput = isIndirect ? 0 : (input.extraDamageFlat ?? 0);
  const unscaledExtraFlat = isIndirect ? 0 : (input.unscaledExtraFlat ?? 0);
  const unscaledExtraDicePool = isIndirect
    ? DicePool.empty()
    : (input.unscaledExtraDice ?? DicePool.empty());
  const extraDicePool = isIndirect ? DicePool.empty() : (input.extraDamageDice ?? DicePool.empty());
  const damagePenaltiesInput = input.damagePenalties ?? 0;
  const featBonusInput = input.featBonus ?? 0;
  const archetypeBonusInput = input.archetypeBonus ?? 0;
  const materialBonusInput = input.materialBonus ?? 0;
  const augmentBonusInput = input.augmentBonus ?? 0;
  const buffDebuffDeltaInput = input.buffDebuffDelta ?? 0;
  const maximized = isIndirect ? false : Boolean(input.maximized);

  const intGlobal =
    Number.isInteger(globalMultiplier) && globalMultiplier >= 1 ? globalMultiplier : 1;
  const hasFractionalGlobal = intGlobal !== globalMultiplier;

  const multipliers: DamageMultiplier[] = [...(input.extraMultipliers ?? [])];
  if (weaponMultiplier !== 1) {
    multipliers.push({ source: 'ability', scope: 'weapon', factor: weaponMultiplier });
  }
  if (globalMultiplier !== 1) {
    multipliers.push({ source: 'ability', scope: 'global', factor: globalMultiplier });
  }

  const effectiveCritCount =
    input.degree === 'Crit' && !input.isSteeled && input.critCount > 0 ? input.critCount : 0;
  if (effectiveCritCount > 0) {
    multipliers.push({ source: 'critical_hit', scope: 'crit', factor: 1 + effectiveCritCount });
  }

  const impactThreshold = input.impactMissThreshold ?? 0;
  const isMiss = input.degree === 'Miss';
  const impactTriggered =
    isMiss &&
    !input.missChanceFailed &&
    impactThreshold > 0 &&
    input.missMargin !== undefined &&
    input.missMargin > 0 &&
    input.missMargin <= impactThreshold;

  if (isMiss) {
    const getsHalfOnMiss =
      !input.missChanceFailed &&
      !input.isResistant &&
      !input.evasionNoMissDamage &&
      (Boolean(input.halfOnMiss) || impactTriggered);
    if (!getsHalfOnMiss) {
      return { breakdown: emptyBreakdown(multipliers, explosionBonus), impactTriggered: false };
    }
  }

  // Roll (or reuse) base non-crit damage once.
  const baseDiceOnce = input.preRolledBase
    ? input.preRolledBase.baseDiceTotal
    : rollDicePool(input.baseDice, input.rng, {
        maximized,
        diceMultiplier: weaponMultiplier * intGlobal,
      }).total;
  const extraDiceOnce = input.preRolledBase
    ? isIndirect
      ? 0
      : input.preRolledBase.extraDiceTotal
    : rollDicePool(extraDicePool, input.rng, {
        maximized,
        diceMultiplier: intGlobal,
      }).total;

  const unscaledExtraDiceOnce =
    unscaledExtraDicePool.dice.length === 0 && unscaledExtraDicePool.flatModifier === 0
      ? 0
      : rollDicePool(unscaledExtraDicePool, input.rng, {
          maximized,
          diceMultiplier: 1,
        }).total;

  // Non-crit additive components scaled by integer global multiplier (e.g. double-damage maneuver).
  let baseDamage = baseDiceOnce;
  let power = powerBonus * intGlobal;
  // Secondary-defense conditional extra damage (e.g. Fake Out+) is excluded from globalMultiplier scaling.
  let extraDice = extraDiceOnce + unscaledExtraDiceOnce;
  let extraFlat = extraFlatInput * intGlobal + unscaledExtraFlat;
  let damagePenalties = damagePenaltiesInput * intGlobal;
  let featBonus = featBonusInput * intGlobal;
  let archetypeBonus = archetypeBonusInput * intGlobal;
  let materialBonus = materialBonusInput * intGlobal;
  let augmentBonus = augmentBonusInput * intGlobal;
  let buffDebuffDelta = buffDebuffDeltaInput * intGlobal;

  const nonCritUnscaledTotal =
    baseDamage +
    power +
    extraDice +
    extraFlat +
    damagePenalties +
    featBonus +
    archetypeBonus +
    materialBonus +
    augmentBonus +
    buffDebuffDelta;

  if (isMiss) {
    // Half damage on miss (or Impact): floor(max(1, preDefenderDamage) / 2).
    // No second min-1 floor after halving, so 1 halved becomes 0.
    // Then, if target takes half damage from all sources (damageMultiplierTaken: 0.5),
    // halve remaining positive damage with floor >= 1 (never lifting 0 back to 1).
    const preDefender = hasFractionalGlobal
      ? floorAwayFromZero(nonCritUnscaledTotal * globalMultiplier)
      : nonCritUnscaledTotal;
    const rawHalfDamage = Math.floor(Math.max(1, preDefender) / 2);
    const halfDamage =
      input.damageMultiplierTaken === 0.5 && rawHalfDamage > 0
        ? Math.max(1, Math.floor(rawHalfDamage * 0.5))
        : rawHalfDamage;

    return {
      breakdown: {
        baseDamage: 0,
        power: 0,
        extraDice: 0,
        extraFlat: 0,
        damagePenalties: 0,
        multipliers,
        critBonus: 0,
        explosionBonus,
        featBonus: 0,
        archetypeBonus: 0,
        materialBonus: 0,
        augmentBonus: 0,
        buffDebuffDelta: 0,
        halfOnMiss: halfDamage,
        finalDamage: halfDamage,
      },
      impactTriggered,
    };
  }

  // Hit or Crit: roll extra dice for each critical increment (Combat.tex L34).
  let extraCritTotalUnscaled = 0;
  if (effectiveCritCount > 0) {
    const critBaseDice = rollDicePool(input.baseDice, input.rng, {
      maximized,
      diceMultiplier: weaponMultiplier * intGlobal * effectiveCritCount,
    }).total;
    const critExtraDice = rollDicePool(extraDicePool, input.rng, {
      maximized,
      diceMultiplier: intGlobal * effectiveCritCount,
    }).total;
    const critFlat =
      effectiveCritCount *
      intGlobal *
      (powerBonus +
        extraFlatInput +
        damagePenaltiesInput +
        featBonusInput +
        archetypeBonusInput +
        materialBonusInput +
        augmentBonusInput +
        buffDebuffDeltaInput);
    extraCritTotalUnscaled = critBaseDice + critExtraDice + critFlat;
  }

  const nonCritPreFloor = hasFractionalGlobal
    ? floorAwayFromZero((nonCritUnscaledTotal - unscaledExtraFlat) * globalMultiplier) +
      unscaledExtraFlat
    : nonCritUnscaledTotal;
  const fullPreFloor = hasFractionalGlobal
    ? floorAwayFromZero(
        (nonCritUnscaledTotal - unscaledExtraFlat + extraCritTotalUnscaled) * globalMultiplier,
      ) + unscaledExtraFlat
    : nonCritUnscaledTotal + extraCritTotalUnscaled;

  // Minimum 1 damage on hit before defender effects (Combat.tex L106).
  const preDefenderFinal = Math.max(1, fullPreFloor);
  const finalDamage =
    input.damageMultiplierTaken === 0.5 && preDefenderFinal > 0
      ? Math.max(1, Math.floor(preDefenderFinal * 0.5))
      : preDefenderFinal;

  if (hasFractionalGlobal) {
    baseDamage = floorAwayFromZero(baseDamage * globalMultiplier);
    power = floorAwayFromZero(power * globalMultiplier);
    extraDice = floorAwayFromZero(extraDice * globalMultiplier);
    extraFlat =
      floorAwayFromZero(extraFlatInput * intGlobal * globalMultiplier) + unscaledExtraFlat;
    damagePenalties = floorAwayFromZero(damagePenalties * globalMultiplier);
    featBonus = floorAwayFromZero(featBonus * globalMultiplier);
    archetypeBonus = floorAwayFromZero(archetypeBonus * globalMultiplier);
    materialBonus = floorAwayFromZero(materialBonus * globalMultiplier);
    augmentBonus = floorAwayFromZero(augmentBonus * globalMultiplier);
    buffDebuffDelta = floorAwayFromZero(buffDebuffDelta * globalMultiplier);

    const flooredComponentSum =
      baseDamage +
      power +
      extraDice +
      extraFlat +
      damagePenalties +
      featBonus +
      archetypeBonus +
      materialBonus +
      augmentBonus +
      buffDebuffDelta;
    // Absorb rounding residual from per-component halving into baseDamage so sum === nonCritPreFloor.
    baseDamage += nonCritPreFloor - flooredComponentSum;
  }

  const nonCritSum =
    baseDamage +
    power +
    extraDice +
    extraFlat +
    damagePenalties +
    featBonus +
    archetypeBonus +
    materialBonus +
    augmentBonus +
    buffDebuffDelta;

  let critBonus = 0;
  if (effectiveCritCount > 0) {
    critBonus = finalDamage - nonCritSum;
  } else if (finalDamage !== nonCritSum) {
    // Min-1 floor or damageMultiplierTaken: 0.5 adjusted the total; absorb the delta into baseDamage to keep sum invariant exact.
    baseDamage += finalDamage - nonCritSum;
  }

  return {
    breakdown: {
      baseDamage,
      power,
      extraDice,
      extraFlat,
      damagePenalties,
      multipliers,
      critBonus,
      explosionBonus,
      featBonus,
      archetypeBonus,
      materialBonus,
      augmentBonus,
      buffDebuffDelta,
      halfOnMiss: 0,
      finalDamage,
    },
    impactTriggered: false,
  };
}

/**
 * Combines two weapons into a canonical Dual Strike or Split Strike spec (Combat.tex L607–660).
 */
export function combineDualStrike(
  primary: WeaponSnapshot,
  secondary: WeaponSnapshot,
  dex: number,
  hasShield: boolean,
  isSplitStrike: boolean = false,
): DualStrikeSpec {
  if (dex < 2) {
    throw new Error(`Dual strikes require Dexterity of at least 2 (got ${dex}).`);
  }
  if (hasShield) {
    throw new Error('Cannot make dual strikes while wielding a shield.');
  }
  if (primary.isProjectile !== secondary.isProjectile) {
    throw new Error('Projectile dual strikes require both weapons to have the Projectile tag.');
  }

  const lightBonus =
    primary.isLight && secondary.isLight ? 3 : primary.isLight || secondary.isLight ? 2 : 0;
  const heavyPenalty = (primary.isHeavy ? -1 : 0) + (secondary.isHeavy ? -1 : 0);
  // Enhancement bonuses do not stack across dual-wielded weapons.
  const enhancementBonus = Math.max(primary.enhancementBonus, secondary.enhancementBonus);
  const combinedAccuracyModifier =
    primary.accuracy + secondary.accuracy - 3 + lightBonus + heavyPenalty + enhancementBonus;

  const combinedDice = [...primary.damageDice.dice, ...secondary.damageDice.dice].sort(
    (a, b) => a.size - b.size,
  );
  const combinedDamageDice = new DicePool(
    combinedDice,
    primary.damageDice.flatModifier + secondary.damageDice.flatModifier,
  );

  const powerMultiplier = Math.max(primary.powerMultiplier, secondary.powerMultiplier) as 0.5 | 1;
  const impactMissThreshold: 0 | 5 | 8 =
    primary.isImpact && secondary.isImpact ? 8 : primary.isImpact || secondary.isImpact ? 5 : 0;
  const critAccuracyBonus = primary.critAccuracyBonus + secondary.critAccuracyBonus;
  const isLightCombined = primary.isLight && secondary.isLight;
  const isSubdual = primary.rawTags.includes('Subdual') && secondary.rawTags.includes('Subdual');

  return {
    primaryWeapon: primary,
    secondaryWeapon: secondary,
    isSplitStrike,
    combinedAccuracyModifier,
    combinedDamageDice,
    powerMultiplier,
    impactMissThreshold,
    critAccuracyBonus,
    isLightCombined,
    isSubdual,
  };
}

const EMPTY_UNCONDITIONAL_EXTRA: Readonly<{ flatBonus: number; extraDice: DicePool }> =
  Object.freeze({
    flatBonus: 0,
    extraDice: EMPTY_DICE_POOL,
  });

/**
 * Shared AI/resolution helper: evaluates unconditional extra damage derived from power
 * (`extraDamagePowerFactor` and `extraDamagePowerPerDie`) without mutating `powerMultiplier`.
 */
export function evaluateUnconditionalExtraDamage(
  power: number,
  action: Pick<AttackActionSpec, 'extraDamagePowerFactor' | 'extraDamagePowerPerDie'>,
): { flatBonus: number; extraDice: DicePool } {
  if (action.extraDamagePowerFactor === undefined && action.extraDamagePowerPerDie === undefined) {
    return EMPTY_UNCONDITIONAL_EXTRA;
  }
  const flatBonus =
    action.extraDamagePowerFactor !== undefined
      ? floorAwayFromZero(power * action.extraDamagePowerFactor)
      : 0;
  let extraDice = EMPTY_DICE_POOL;
  if (action.extraDamagePowerPerDie && action.extraDamagePowerPerDie.powerDivisor > 0) {
    const count = Math.floor(power / action.extraDamagePowerPerDie.powerDivisor);
    if (count > 0) {
      extraDice = DicePool.xdy(count, action.extraDamagePowerPerDie.dieSize);
    }
  }
  return { flatBonus, extraDice };
}

/**
 * Shared AI/resolution helper: evaluates `action.conditionalMultiplier` against combatant state.
 * Returns the multiplier (2 or 3) when satisfied, or 1 otherwise.
 */
export function evaluateConditionalMultiplier(
  action: Pick<AttackActionSpec, 'conditionalMultiplier'>,
  attackerSnapshot: CombatantSnapshot,
  attackerState: CombatantRuntimeState,
  targetSnapshot: CombatantSnapshot,
  targetState: CombatantRuntimeState,
): number {
  const cond = action.conditionalMultiplier;
  if (!cond) {
    return 1;
  }
  const matched = evaluateConditionalMultiplierPredicate(
    cond.requires,
    attackerSnapshot,
    attackerState,
    targetSnapshot,
    targetState,
  );
  return matched ? cond.multiplier : 1;
}

/**
 * Shared AI/resolution helper: evaluates secondary-defense conditional extra damage (e.g. Fake Out+).
 * Explicitly excluded from `globalMultiplier` scaling (`scaleWithGlobal: false`).
 */
export function evaluateSecondaryConditionalExtraDamage(
  power: number,
  secondary: ConditionalSecondaryDefense | undefined,
  secondaryHit: boolean,
  primaryHit: boolean,
  triggeredInjury: boolean = false,
): { flatBonus: number; extraDice: DicePool; scaleWithGlobal: false } {
  if (
    !secondary ||
    !secondaryHit ||
    !primaryHit ||
    (!secondary.extraDamagePowerFactor && !secondary.extraDamagePowerPerDie) ||
    (secondary.triggerOn === 'injury' && !triggeredInjury)
  ) {
    return { flatBonus: 0, extraDice: DicePool.empty(), scaleWithGlobal: false };
  }
  const flatBonus = secondary.extraDamagePowerFactor
    ? floorAwayFromZero(power * secondary.extraDamagePowerFactor)
    : 0;
  let extraDice = DicePool.empty();
  if (secondary.extraDamagePowerPerDie && secondary.extraDamagePowerPerDie.powerDivisor > 0) {
    const count = Math.floor(power / secondary.extraDamagePowerPerDie.powerDivisor);
    if (count > 0) {
      extraDice = DicePool.xdy(count, secondary.extraDamagePowerPerDie.dieSize);
    }
  }
  return { flatBonus, extraDice, scaleWithGlobal: false };
}

/**
 * Resolves the relevant power stat for an attack action.
 * Hybrid attacks add `floor(strength * hybridPowerStrengthFactor)` to `magicalPower`
 * (falling back to 0 Strength when a snapshot omits `strength`).
 */
export function getRelevantPower(
  snapshot: Pick<CombatantSnapshot, 'magicalPower' | 'mundanePower' | 'strength'>,
  action: Pick<AttackActionSpec, 'hybridPowerStrengthFactor' | 'useHigherPower' | 'isMagical'>,
): number {
  if (action.hybridPowerStrengthFactor !== undefined) {
    return (
      snapshot.magicalPower +
      Math.floor((snapshot.strength ?? 0) * action.hybridPowerStrengthFactor)
    );
  }
  if (action.useHigherPower) {
    return Math.max(snapshot.mundanePower, snapshot.magicalPower);
  }
  return action.isMagical ? snapshot.magicalPower : snapshot.mundanePower;
}
