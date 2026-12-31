import { describe, expect, it } from 'vitest';
import {
  combineDualStrike,
  computeDamageBreakdown,
  computeTotalAccuracy,
  evaluateOutcome,
  evaluateTagDefenses,
  floorAwayFromZero,
  getRelevantPower,
  resolveDefense,
  resolveModifiers,
  rollSharedBaseDamage,
  sumUnroundedHalves,
} from '@src/combat/combat_math';
import type {
  DamageBreakdown,
  ModifierEntry,
  TagDefenseMap,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { DicePool } from '@src/core_mechanics/dice_pool';

function makeWeapon(overrides: Partial<WeaponSnapshot> & { name: string }): WeaponSnapshot {
  const rawTags = overrides.rawTags ?? [];
  return {
    accuracy: 0,
    damageDice: DicePool.d6(),
    powerMultiplier: 0.5,
    rawTags,
    isHeavy: rawTags.includes('Heavy'),
    isLight: rawTags.includes('Light'),
    isImpact: rawTags.includes('Impact'),
    isKeen: rawTags.includes('Keen'),
    isRanged: rawTags.some(
      (t) => typeof t === 'object' && (t.kind === 'Projectile' || t.kind === 'Thrown'),
    ),
    isProjectile: rawTags.some((t) => typeof t === 'object' && t.kind === 'Projectile'),
    isThrown: rawTags.some((t) => typeof t === 'object' && t.kind === 'Thrown'),
    isNatural: false,
    sweepingCount: 0,
    enhancementBonus: 0,
    critAccuracyBonus: rawTags.includes('Keen') ? 2 : 0,
    ...overrides,
  };
}

function assertAdditiveInvariant(breakdown: DamageBreakdown) {
  const sum =
    breakdown.baseDamage +
    breakdown.power +
    breakdown.extraDice +
    breakdown.extraFlat +
    breakdown.damagePenalties +
    breakdown.critBonus +
    breakdown.featBonus +
    breakdown.archetypeBonus +
    breakdown.materialBonus +
    breakdown.augmentBonus +
    breakdown.buffDebuffDelta +
    breakdown.halfOnMiss;
  expect(sum).toBe(breakdown.finalDamage);
}

describe('rounding rules (calculation_guidelines.tex)', () => {
  it('floors positive and negative numbers away from zero', () => {
    expect(floorAwayFromZero(2.5)).toBe(2);
    expect(floorAwayFromZero(-2.5)).toBe(-3);
    expect(floorAwayFromZero(-2.1)).toBe(-3);
    expect(floorAwayFromZero(-2.0)).toBe(-2);
    expect(Object.is(floorAwayFromZero(-0.0), 0)).toBe(true);
  });

  it('adds unrounded halves before flooring', () => {
    expect(sumUnroundedHalves(5, 5)).toBe(5);
    expect(sumUnroundedHalves(3, 5)).toBe(4);
    expect(sumUnroundedHalves(3, 4)).toBe(3);
  });
});

describe('resolveModifiers', () => {
  it('does not stack bonuses or penalties with the same sourceKey or enhancement kind', () => {
    const entries: ModifierEntry[] = [
      { sourceKey: 'bless', sourceKind: 'ability', value: 1 },
      { sourceKey: 'bless', sourceKind: 'ability', value: 3 },
      { sourceKey: 'sword_enh', sourceKind: 'enhancement', value: 2 },
      { sourceKey: 'spell_enh', sourceKind: 'enhancement', value: 1 },
      { sourceKey: 'fear', sourceKind: 'condition', value: -2 },
      { sourceKey: 'fear', sourceKind: 'condition', value: -4 },
      { sourceKey: 'misc_bonus', sourceKind: 'misc', value: 1 },
    ];
    // 3 (bless) + 2 (enhancement) - 4 (fear) + 1 (misc) = 2
    expect(resolveModifiers(entries)).toBe(2);
  });

  it('sums uncapped modifiers first, applies capped bonuses up to lowest maxTotal, and applies minTotal last', () => {
    // Uncapped total 3, capped +4 (max 6) and +2 (max 5) -> lowest cap 5.
    expect(
      resolveModifiers([
        { sourceKey: 'base', sourceKind: 'misc', value: 3 },
        { sourceKey: 'capA', sourceKind: 'ability', value: 4, maxTotal: 6 },
        { sourceKey: 'capB', sourceKind: 'ability', value: 2, maxTotal: 5 },
      ]),
    ).toBe(5);

    // Uncapped total 6 already exceeds capA (max 5): ignore capA completely (neither clamp to 5 nor lower capB's cap).
    expect(
      resolveModifiers([
        { sourceKey: 'base', sourceKind: 'misc', value: 6 },
        { sourceKey: 'capA', sourceKind: 'ability', value: 2, maxTotal: 5 },
        { sourceKey: 'capB', sourceKind: 'ability', value: 2, maxTotal: 8 },
      ]),
    ).toBe(8);

    // minTotal applied last after negative modifiers.
    expect(
      resolveModifiers([
        { sourceKey: 'pen', sourceKind: 'condition', value: -5 },
        { sourceKey: 'floor', sourceKind: 'ability', value: 2, minTotal: 0 },
      ]),
    ).toBe(0);
  });

  it('handles length 1 and 2 fast paths identically to general non-stacking and cap/floor rules', () => {
    // Length 1: uncapped, capped above 0, capped at/below 0, and minTotal floor
    expect(resolveModifiers([{ sourceKey: 'a', sourceKind: 'ability', value: 3 }])).toBe(3);
    expect(
      resolveModifiers([{ sourceKey: 'a', sourceKind: 'ability', value: 5, maxTotal: 4 }]),
    ).toBe(4);
    expect(
      resolveModifiers([{ sourceKey: 'a', sourceKind: 'ability', value: 2, maxTotal: 0 }]),
    ).toBe(0);
    expect(
      resolveModifiers([{ sourceKey: 'a', sourceKind: 'condition', value: -3, minTotal: -1 }]),
    ).toBe(-1);

    // Length 2: same sourceKey non-stacking (bonuses & penalties)
    expect(
      resolveModifiers([
        { sourceKey: 'bless', sourceKind: 'ability', value: 2 },
        { sourceKey: 'bless', sourceKind: 'ability', value: 4 },
      ]),
    ).toBe(4);
    expect(
      resolveModifiers([
        { sourceKey: 'fear', sourceKind: 'condition', value: -2 },
        { sourceKey: 'fear', sourceKind: 'condition', value: -5 },
      ]),
    ).toBe(-5);

    // Length 2: enhancement key sharing
    expect(
      resolveModifiers([
        { sourceKey: 'sword', sourceKind: 'enhancement', value: 2 },
        { sourceKey: 'spell', sourceKind: 'enhancement', value: 3 },
      ]),
    ).toBe(3);

    // Length 2: distinct keys with maxTotal and minTotal
    expect(
      resolveModifiers([
        { sourceKey: 'a', sourceKind: 'misc', value: 2 },
        { sourceKey: 'b', sourceKind: 'ability', value: 4, maxTotal: 5 },
      ]),
    ).toBe(5);
    expect(
      resolveModifiers([
        { sourceKey: 'a', sourceKind: 'misc', value: 6 },
        { sourceKey: 'b', sourceKind: 'ability', value: 2, maxTotal: 5 },
      ]),
    ).toBe(6);
    expect(
      resolveModifiers([
        { sourceKey: 'pen', sourceKind: 'condition', value: -4 },
        { sourceKey: 'floor', sourceKind: 'ability', value: 1, minTotal: -2 },
      ]),
    ).toBe(-2);
  });
});

describe('accuracy, defenses, and outcome precedence', () => {
  it('computes total accuracy from all Rise components', () => {
    const total = computeTotalAccuracy({
      baseAccuracy: 7,
      weaponAccuracy: 1,
      strikeAccuracyBonus: 2,
      attackModifier: -3,
      scalingAccuracyBonus: 2,
      modifiers: [
        { sourceKey: 'haste', sourceKind: 'ability', value: 2 },
        { sourceKey: 'enhancement', sourceKind: 'enhancement', value: 1 },
      ],
    });
    expect(total).toBe(12);
  });

  it('resolves multi-defense as max and enforces Immune > Vulnerable > Resistant', () => {
    const defenses = {
      armor_defense: 12,
      brawn: 15,
      fortitude: 14,
      reflex: 11,
      mental: 10,
    };

    const maxCheck = resolveDefense({
      defenses: ['armor_defense', 'brawn', 'reflex'],
      targetDefenses: defenses,
    });
    expect(maxCheck.effectiveDefense).toBe(15);

    const tagMap: TagDefenseMap = {
      immune: new Set(['poison']),
      resistant: new Set(['fire']),
      vulnerable: new Set(['fire']),
    };
    expect(evaluateTagDefenses(['fire'], tagMap)).toEqual({
      isImmune: false,
      isResistant: false,
      isVulnerable: true,
    });
    expect(evaluateTagDefenses(['fire', 'poison'], tagMap)).toEqual({
      isImmune: true,
      isResistant: false,
      isVulnerable: false,
    });

    expect(
      resolveDefense({
        defenses: ['armor_defense'],
        targetDefenses: defenses,
        isResistant: true,
      }).effectiveDefense,
    ).toBe(16);
    expect(
      resolveDefense({
        defenses: ['armor_defense'],
        targetDefenses: defenses,
        isResistant: true,
        isVulnerable: true,
      }).effectiveDefense,
    ).toBe(8);
  });

  it('checks Miss -> Crit -> Hit order so crit-only bonuses cannot turn a miss into a hit', () => {
    // 14 vs 15 is a miss even with +6 crit-only bonus (Keen + Honed).
    expect(evaluateOutcome(14, 15, 6)).toEqual({ degree: 'Miss', critCount: 0 });
    // 15 vs 15 with +10 crit-only bonus turns Hit into Crit (critCount 1).
    expect(evaluateOutcome(15, 15, 10)).toEqual({ degree: 'Crit', critCount: 1 });
    // Multi-crits increment per +10 above defense.
    expect(evaluateOutcome(35, 15, 0)).toEqual({ degree: 'Crit', critCount: 2 });
    expect(evaluateOutcome(45, 15, 0)).toEqual({ degree: 'Crit', critCount: 3 });
    expect(evaluateOutcome(24, 15, 0)).toEqual({ degree: 'Hit', critCount: 0 });
  });
});

describe('computeDamageBreakdown', () => {
  it('applies weaponMultiplier to dice only and keeps additive partition exact', () => {
    const rng = createSeededRng(1);
    const { breakdown } = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(5),
      weaponMultiplier: 2,
      powerBonus: 3,
      extraDamageFlat: 2,
      damagePenalties: -1,
      rng,
    });
    expect(breakdown.baseDamage).toBe(10);
    expect(breakdown.power).toBe(3);
    expect(breakdown.extraFlat).toBe(2);
    expect(breakdown.damagePenalties).toBe(-1);
    expect(breakdown.finalDamage).toBe(14);
    assertAdditiveInvariant(breakdown);
  });

  it('matches calculation_guidelines.tex double/triple crit and double-damage maneuver scaling', () => {
    const base = DicePool.flat(10);
    const rng = createSeededRng(42);

    const normal = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: base,
      rng,
    }).breakdown;
    const crit = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 1,
      baseDice: base,
      rng,
    }).breakdown;
    const doubleDmg = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: base,
      globalMultiplier: 2,
      rng,
    }).breakdown;
    const doubleCrit = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 2,
      baseDice: base,
      rng,
    }).breakdown;
    const critPlusDouble = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 1,
      baseDice: base,
      globalMultiplier: 2,
      rng,
    }).breakdown;
    const tripleCritPlusDouble = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 2,
      baseDice: base,
      globalMultiplier: 2,
      rng,
    }).breakdown;

    expect(normal.finalDamage).toBe(10);
    expect(crit.finalDamage).toBe(20);
    expect(doubleDmg.finalDamage).toBe(20);
    expect(doubleCrit.finalDamage).toBe(30);
    expect(critPlusDouble.finalDamage).toBe(40);
    expect(tripleCritPlusDouble.finalDamage).toBe(60);

    for (const b of [normal, crit, doubleDmg, doubleCrit, critPlusDouble, tripleCritPlusDouble]) {
      assertAdditiveInvariant(b);
    }
  });

  it('rolls extra dice per target on top of a shared multi-target base damage roll', () => {
    const rng = createSeededRng(7);
    const baseDice = DicePool.d6();
    const extraDice = DicePool.d4();
    const shared = rollSharedBaseDamage(baseDice, extraDice, 1, 1, rng);

    const hitTarget = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice,
      extraDamageDice: extraDice,
      powerBonus: 3,
      preRolledBase: shared,
      rng,
    }).breakdown;
    const critTarget = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 2,
      baseDice,
      extraDamageDice: extraDice,
      powerBonus: 3,
      preRolledBase: shared,
      rng,
    }).breakdown;

    expect(hitTarget.baseDamage).toBe(shared.baseDiceTotal);
    expect(hitTarget.extraDice).toBe(shared.extraDiceTotal);
    expect(critTarget.baseDamage).toBe(shared.baseDiceTotal);
    expect(critTarget.extraDice).toBe(shared.extraDiceTotal);
    expect(critTarget.finalDamage).toBeGreaterThan(hitTarget.finalDamage);
    assertAdditiveInvariant(hitTarget);
    assertAdditiveInvariant(critTarget);
  });

  it('handles halfOnMiss (including 1 -> 0), Impact/Impact+, Resistant, and miss-chance bypass', () => {
    const rng = createSeededRng(3);

    // 1 damage halved on miss becomes 0 (no second min-1 floor).
    const oneHalved = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(1),
      halfOnMiss: true,
      rng,
    }).breakdown;
    expect(oneHalved.finalDamage).toBe(0);
    expect(oneHalved.halfOnMiss).toBe(0);
    assertAdditiveInvariant(oneHalved);

    // Impact: miss by 5 deals half, miss by 6 deals 0.
    const impactHit = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(11),
      impactMissThreshold: 5,
      missMargin: 5,
      rng,
    });
    expect(impactHit.impactTriggered).toBe(true);
    expect(impactHit.breakdown.finalDamage).toBe(5);
    assertAdditiveInvariant(impactHit.breakdown);

    const impactMiss = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(11),
      impactMissThreshold: 5,
      missMargin: 6,
      rng,
    });
    expect(impactMiss.impactTriggered).toBe(false);
    expect(impactMiss.breakdown.finalDamage).toBe(0);

    // Impact+: miss by 8 deals half, miss by 9 deals 0.
    expect(
      computeDamageBreakdown({
        degree: 'Miss',
        critCount: 0,
        baseDice: DicePool.flat(10),
        impactMissThreshold: 8,
        missMargin: 8,
        rng,
      }).breakdown.finalDamage,
    ).toBe(5);
    expect(
      computeDamageBreakdown({
        degree: 'Miss',
        critCount: 0,
        baseDice: DicePool.flat(10),
        impactMissThreshold: 8,
        missMargin: 9,
        rng,
      }).breakdown.finalDamage,
    ).toBe(0);

    // Resistant negates half-on-miss / Impact.
    expect(
      computeDamageBreakdown({
        degree: 'Miss',
        critCount: 0,
        baseDice: DicePool.flat(10),
        impactMissThreshold: 8,
        missMargin: 3,
        isResistant: true,
        rng,
      }).breakdown.finalDamage,
    ).toBe(0);

    // Miss chance failure (e.g. dazzled) bypasses halfOnMiss and Impact.
    expect(
      computeDamageBreakdown({
        degree: 'Miss',
        critCount: 0,
        baseDice: DicePool.flat(10),
        halfOnMiss: true,
        impactMissThreshold: 5,
        missMargin: 1,
        missChanceFailed: true,
        rng,
      }).breakdown.finalDamage,
    ).toBe(0);
  });

  it('handles Steeled, Immune, indirect damage suppression, penalties before doubling, min-1 hit floor, and orthogonal explosionBonus', () => {
    const rng = createSeededRng(9);

    // Steeled removes crit damage while keeping globalMultiplier.
    const steeled = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 2,
      baseDice: DicePool.flat(10),
      globalMultiplier: 2,
      isSteeled: true,
      rng,
    }).breakdown;
    expect(steeled.critBonus).toBe(0);
    expect(steeled.finalDamage).toBe(20);
    assertAdditiveInvariant(steeled);

    // Immune zeroes all damage.
    const immune = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 1,
      baseDice: DicePool.flat(10),
      isImmune: true,
      rng,
    }).breakdown;
    expect(immune.finalDamage).toBe(0);
    assertAdditiveInvariant(immune);

    // Indirect damage (DoT/poison/fling) suppresses extra damage and maximized.
    const indirect = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.d6(),
      extraDamageDice: DicePool.d10(),
      extraDamageFlat: 5,
      isIndirectDamage: true,
      maximized: true,
      rng,
    }).breakdown;
    expect(indirect.extraDice).toBe(0);
    expect(indirect.extraFlat).toBe(0);
    expect(indirect.finalDamage).toBeLessThanOrEqual(6);
    assertAdditiveInvariant(indirect);

    // Damage penalty applies before crit doubling: (10 - 2) * 2 = 16.
    const penalizedCrit = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 1,
      baseDice: DicePool.flat(10),
      damagePenalties: -2,
      rng,
    }).breakdown;
    expect(penalizedCrit.finalDamage).toBe(16);
    expect(penalizedCrit.damagePenalties).toBe(-2);
    expect(penalizedCrit.critBonus).toBe(8);
    assertAdditiveInvariant(penalizedCrit);

    // Min 1 damage on hit before defender effects (cat bite 2 - 4 = -2 -> 1).
    const minOne = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(2),
      powerBonus: -4,
      rng,
    }).breakdown;
    expect(minOne.finalDamage).toBe(1);
    assertAdditiveInvariant(minOne);

    // explosionBonus is orthogonal and never added to the additive partition.
    const withExplosion = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 1,
      baseDice: DicePool.flat(10),
      explosionBonus: 10,
      rng,
    }).breakdown;
    expect(withExplosion.finalDamage).toBe(20);
    expect(withExplosion.explosionBonus).toBe(10);
    assertAdditiveInvariant(withExplosion);
  });

  it('tracks materialBonus and augmentBonus additively across hit, crit, 0.5x global, halfOnMiss, and min-1 floor', () => {
    const rng = createSeededRng(7);

    // 1. Normal hit
    const hit = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(6),
      materialBonus: 3,
      augmentBonus: 2,
      rng,
    }).breakdown;
    expect(hit.materialBonus).toBe(3);
    expect(hit.augmentBonus).toBe(2);
    expect(hit.finalDamage).toBe(11);
    assertAdditiveInvariant(hit);

    // 2. Crit (doubled flat bonuses contribute to critBonus)
    const crit = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 1,
      baseDice: DicePool.flat(6),
      materialBonus: 3,
      augmentBonus: 2,
      rng,
    }).breakdown;
    expect(crit.materialBonus).toBe(3);
    expect(crit.augmentBonus).toBe(2);
    expect(crit.critBonus).toBe(11);
    expect(crit.finalDamage).toBe(22);
    assertAdditiveInvariant(crit);

    // 3. 0.5x global multiplier (rounding residual absorbed into baseDamage)
    const halved = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(5),
      globalMultiplier: 0.5,
      materialBonus: 3,
      augmentBonus: 1,
      rng,
    }).breakdown;
    expect(halved.materialBonus).toBe(1);
    expect(halved.augmentBonus).toBe(0);
    expect(halved.finalDamage).toBe(4);
    assertAdditiveInvariant(halved);

    // 4. halfOnMiss (all additive buckets zeroed, halfDamage recorded in halfOnMiss)
    const missHalf = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(5),
      materialBonus: 3,
      augmentBonus: 2,
      halfOnMiss: true,
      rng,
    }).breakdown;
    expect(missHalf.materialBonus).toBe(0);
    expect(missHalf.augmentBonus).toBe(0);
    expect(missHalf.halfOnMiss).toBe(5);
    expect(missHalf.finalDamage).toBe(5);
    assertAdditiveInvariant(missHalf);

    // 5. Min-1 floor lift
    const floored = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(2),
      damagePenalties: -10,
      materialBonus: 3,
      augmentBonus: 2,
      rng,
    }).breakdown;
    expect(floored.materialBonus).toBe(3);
    expect(floored.augmentBonus).toBe(2);
    expect(floored.finalDamage).toBe(1);
    assertAdditiveInvariant(floored);
  });

  it('orders missChanceFailed -> isResistant/evasionNoMissDamage -> damageMultiplierTaken: 0.5 (never lifting 0 to 1)', () => {
    const rng = createSeededRng(7);

    // Hit with damageMultiplierTaken: 0.5 halves remaining positive damage (min 1)
    const hitHalved = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(10),
      damageMultiplierTaken: 0.5,
      rng,
    }).breakdown;
    expect(hitHalved.finalDamage).toBe(5);
    assertAdditiveInvariant(hitHalved);

    const hitMinOne = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(1),
      damageMultiplierTaken: 0.5,
      rng,
    }).breakdown;
    expect(hitMinOne.finalDamage).toBe(1);
    assertAdditiveInvariant(hitMinOne);

    // Miss with halfOnMiss + damageMultiplierTaken: 0.5: floor(10/2)=5 -> max(1, floor(5*0.5))=2
    const missHalved = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(10),
      halfOnMiss: true,
      damageMultiplierTaken: 0.5,
      rng,
    }).breakdown;
    expect(missHalved.halfOnMiss).toBe(2);
    expect(missHalved.finalDamage).toBe(2);

    // Miss with halfOnMiss yielding raw 1 -> max(1, floor(1*0.5)) = 1
    const missRawOne = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(2),
      halfOnMiss: true,
      damageMultiplierTaken: 0.5,
      rng,
    }).breakdown;
    expect(missRawOne.finalDamage).toBe(1);

    // Miss with halfOnMiss yielding raw 0 (1 halved -> 0) stays 0 (never lifted to 1)
    const missRawZero = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(1),
      halfOnMiss: true,
      damageMultiplierTaken: 0.5,
      rng,
    }).breakdown;
    expect(missRawZero.finalDamage).toBe(0);

    // Miss with evasionNoMissDamage stays 0 even with damageMultiplierTaken: 0.5
    const missEvaded = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(10),
      halfOnMiss: true,
      evasionNoMissDamage: true,
      damageMultiplierTaken: 0.5,
      rng,
    }).breakdown;
    expect(missEvaded.finalDamage).toBe(0);

    // Miss with isResistant stays 0 even with damageMultiplierTaken: 0.5
    const missResistant = computeDamageBreakdown({
      degree: 'Miss',
      critCount: 0,
      baseDice: DicePool.flat(10),
      halfOnMiss: true,
      isResistant: true,
      damageMultiplierTaken: 0.5,
      rng,
    }).breakdown;
    expect(missResistant.finalDamage).toBe(0);
  });
});

describe('combineDualStrike (Combat.tex L607-660)', () => {
  it('matches canonical Combat.tex Dual Strike examples', () => {
    const broadsword = makeWeapon({
      name: 'broadsword',
      accuracy: 1,
      damageDice: DicePool.d6(),
      rawTags: ['Versatile Grip'],
    });
    const smallsword = makeWeapon({
      name: 'smallsword',
      accuracy: 1,
      damageDice: DicePool.d4(),
      rawTags: ['Light'],
    });
    const bs = combineDualStrike(broadsword, smallsword, 3, false);
    expect(bs.combinedAccuracyModifier).toBe(1);
    expect(bs.combinedDamageDice.toString()).toBe('1d4+1d6');
    expect(bs.isLightCombined).toBe(false);

    const kama = makeWeapon({
      name: 'kama',
      accuracy: 0,
      damageDice: DicePool.d4(),
      rawTags: ['Keen', 'Light'],
    });
    const dualKama = combineDualStrike(kama, kama, 2, false);
    expect(dualKama.combinedAccuracyModifier).toBe(0);
    expect(dualKama.combinedDamageDice.toString()).toBe('2d4');
    expect(dualKama.critAccuracyBonus).toBe(4);
    expect(dualKama.isLightCombined).toBe(true);

    const warhammer = makeWeapon({
      name: 'warhammer',
      accuracy: -1,
      damageDice: DicePool.d8(),
      rawTags: ['Impact', 'Versatile Grip'],
    });
    const lightHammer = makeWeapon({
      name: 'light hammer',
      accuracy: 0,
      damageDice: DicePool.d4(),
      rawTags: ['Impact', 'Light'],
    });
    const wh = combineDualStrike(warhammer, lightHammer, 2, false);
    expect(wh.combinedAccuracyModifier).toBe(-2);
    expect(wh.impactMissThreshold).toBe(8);

    const claw = makeWeapon({
      name: 'claw',
      accuracy: 1,
      damageDice: DicePool.d4(),
      rawTags: ['Light'],
      isNatural: true,
    });
    const dualClaws = combineDualStrike(claw, claw, 2, false);
    expect(dualClaws.combinedAccuracyModifier).toBe(2);
    expect(dualClaws.combinedDamageDice.toString()).toBe('2d4');
    expect(dualClaws.isLightCombined).toBe(true);

    // Two non-Light fists take the full -3 Dual Strike penalty.
    const fist = makeWeapon({
      name: 'fist',
      accuracy: 0,
      damageDice: DicePool.d6(),
      rawTags: [],
      isNatural: true,
    });
    const dualFists = combineDualStrike(fist, fist, 2, false);
    expect(dualFists.combinedAccuracyModifier).toBe(-3);
    expect(dualFists.combinedDamageDice.toString()).toBe('2d6');
    expect(dualFists.isLightCombined).toBe(false);
  });

  it('enforces dex >= 2, no shield, projectile matching, non-stacking enhancement, heavy penalty, higher power mult, and Subdual intersection', () => {
    const heavyA = makeWeapon({
      name: 'greatsword',
      accuracy: 0,
      damageDice: DicePool.d8(),
      powerMultiplier: 1,
      rawTags: ['Heavy', 'Subdual'],
      enhancementBonus: 2,
    });
    const lightB = makeWeapon({
      name: 'smallsword',
      accuracy: 1,
      damageDice: DicePool.d4(),
      powerMultiplier: 0.5,
      rawTags: ['Light'],
      enhancementBonus: 1,
    });
    const combined = combineDualStrike(heavyA, lightB, 2, false, true);
    // 0 + 1 - 3 + 2 (one Light) - 1 (one Heavy) + 2 (max enhancement) = 1
    expect(combined.combinedAccuracyModifier).toBe(1);
    expect(combined.powerMultiplier).toBe(1);
    expect(combined.isSubdual).toBe(false);
    expect(combined.isSplitStrike).toBe(true);

    const bow = makeWeapon({
      name: 'longbow',
      rawTags: [{ kind: 'Projectile', close: 90, long: 270 }],
    });
    expect(() => combineDualStrike(lightB, lightB, 1, false)).toThrow(/Dexterity/);
    expect(() => combineDualStrike(lightB, lightB, 2, true)).toThrow(/shield/);
    expect(() => combineDualStrike(bow, lightB, 2, false)).toThrow(/Projectile/);
  });
});

describe('getRelevantPower', () => {
  it('selects mundanePower or magicalPower based on isMagical', () => {
    const snapshot = { mundanePower: 3, magicalPower: 7, strength: 4 };
    expect(getRelevantPower(snapshot, { isMagical: false, useHigherPower: false })).toBe(3);
    expect(getRelevantPower(snapshot, { isMagical: true, useHigherPower: false })).toBe(7);
  });

  it('uses the higher of mundanePower and magicalPower when useHigherPower is true', () => {
    expect(
      getRelevantPower(
        { mundanePower: 8, magicalPower: 5, strength: 4 },
        { isMagical: true, useHigherPower: true },
      ),
    ).toBe(8);
    expect(
      getRelevantPower(
        { mundanePower: 4, magicalPower: 9, strength: 4 },
        { isMagical: false, useHigherPower: true },
      ),
    ).toBe(9);
  });

  it('adds floored strength scaled by hybridPowerStrengthFactor to magicalPower', () => {
    const snapshot = { mundanePower: 10, magicalPower: 4, strength: 5 };
    expect(
      getRelevantPower(snapshot, {
        isMagical: false,
        useHigherPower: true,
        hybridPowerStrengthFactor: 0.5,
      }),
    ).toBe(6); // 4 + floor(5 * 0.5) = 6; hybrid takes precedence over useHigherPower/isMagical
    expect(
      getRelevantPower(snapshot, {
        isMagical: false,
        useHigherPower: false,
        hybridPowerStrengthFactor: 1,
      }),
    ).toBe(9); // 4 + floor(5 * 1) = 9
  });

  it('falls back to 0 strength when omitted and floors negative scaled strength away from zero', () => {
    expect(
      getRelevantPower(
        { mundanePower: 2, magicalPower: 5, strength: undefined as unknown as number },
        { isMagical: true, useHigherPower: false, hybridPowerStrengthFactor: 1 },
      ),
    ).toBe(5);
    expect(
      getRelevantPower(
        { mundanePower: 2, magicalPower: 5, strength: -3 },
        { isMagical: true, useHigherPower: false, hybridPowerStrengthFactor: 0.5 },
      ),
    ).toBe(3); // 5 + floor(-1.5) = 3
  });
});
