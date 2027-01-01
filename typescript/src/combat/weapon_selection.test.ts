import { describe, expect, it } from 'vitest';
import type { AttackActionSpec, CombatantSnapshot, WeaponSnapshot } from '@src/combat/combat_types';
import {
  rebindUnboundStrikeActions,
  scoreWeaponSnapshot,
  selectBestWeaponIndex,
} from '@src/combat/weapon_selection';
import { DicePool } from '@src/core_mechanics/dice_pool';

function makeWeapon(overrides: Partial<WeaponSnapshot> & { name: string }): WeaponSnapshot {
  return {
    accuracy: 0,
    damageDice: DicePool.xdy(1, 6),
    powerMultiplier: 1,
    rawTags: [],
    isHeavy: false,
    isLight: false,
    isImpact: false,
    isKeen: false,
    isRanged: false,
    isProjectile: false,
    isThrown: false,
    isNatural: false,
    sweepingCount: 0,
    enhancementBonus: 0,
    critAccuracyBonus: 0,
    ...overrides,
  };
}

function makeStrikeAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Test Strike',
    usageTime: 'standard',
    cooldown: 0,
    staminaCost: 0,
    isMagical: false,
    tags: [],
    rank: 1,
    hooks: [],
    sourceKind: 'maneuver',
    isBrawling: false,
    isStrike: true,
    isRanged: false,
    isProjectile: false,
    defenses: ['armor_defense'],
    areaRank: null,
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: 0,
    critAccuracyBonus: 0,
    damageDice: DicePool.empty(),
    weaponMultiplier: 1,
    globalMultiplier: 1,
    powerMultiplier: 1,
    extraDamageDice: DicePool.empty(),
    extraDamageFlat: 0,
    isIndirectDamage: false,
    isSubdual: false,
    halfOnMiss: false,
    impactMissThreshold: 0,
    sweepingCount: 0,
    debuffsToApply: [],
    ...overrides,
  };
}

function makeSnapshot(
  weapons: readonly WeaponSnapshot[],
  actions: readonly AttackActionSpec[],
  mundanePower = 0,
): CombatantSnapshot {
  return {
    id: 'test-1',
    name: 'Test',
    teamName: 'Party',
    isMonster: false,
    elite: false,
    level: 5,
    rank: 2,
    size: 'medium',
    dexterity: 2,
    hasShield: false,
    maxHp: 40,
    injuryPoint: 20,
    maxStamina: 6,
    maxAttunementPoints: 2,
    baseAccuracy: 6,
    brawlingAccuracy: 5,
    strikeAccuracyBonus: 0,
    mundanePower,
    magicalPower: 0,
    defenses: {
      armor_defense: 14,
      brawn: 12,
      fortitude: 12,
      reflex: 12,
      mental: 11,
    },
    weaponDiceIncrement: 0,
    vitalRollsBonus: 0,
    speed: 30,
    tagDefenses: {
      immune: new Set(),
      resistant: new Set(),
      vulnerable: new Set(),
    },
    weapons,
    actions,
    hooks: [],
    targetPreference: 'Random',
    simHints: {},
  };
}

describe('weapon_selection', () => {
  it('scores Stanky loadout weapons and selects heavy pick over shield, crossbow, and shorthammer', () => {
    const standardShield = makeWeapon({
      name: 'standard shield',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 0.5,
    });
    const heavyPick = makeWeapon({
      name: 'heavy pick',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 10),
      powerMultiplier: 1,
      isHeavy: true,
    });
    const crossbow = makeWeapon({
      name: 'crossbow',
      accuracy: 1,
      damageDice: DicePool.xdy(1, 8),
      powerMultiplier: 0.5,
      isRanged: true,
      isProjectile: true,
    });
    const shorthammer = makeWeapon({
      name: 'shorthammer',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
    });

    const weapons = [standardShield, heavyPick, crossbow, shorthammer];
    expect(selectBestWeaponIndex(weapons, { mundanePower: 4 })).toBe(1);
    expect(scoreWeaponSnapshot(heavyPick, 4)).toBe(5.5 + 4 + 0);
    expect(scoreWeaponSnapshot(standardShield, 4)).toBe(3.5 + 2 + 0);
    expect(scoreWeaponSnapshot(crossbow, 4)).toBe(4.5 + 2 + 1.5);
    expect(scoreWeaponSnapshot(shorthammer, 4)).toBe(3.5 + 4 + 0);
  });

  it('respects the 1.5 accuracy-vs-damage threshold', () => {
    const highDmg = makeWeapon({
      name: 'warhammer',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 8), // avg 4.5
    });
    const accByOne = makeWeapon({
      name: 'rapier',
      accuracy: 1,
      damageDice: DicePool.xdy(1, 6), // avg 3.5; 3.5 + 1.5 = 5.0 > 4.5
    });
    expect(selectBestWeaponIndex([highDmg, accByOne])).toBe(1);

    const muchHigherDmg = makeWeapon({
      name: 'greatsword',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 10), // avg 5.5 > 5.0
    });
    expect(selectBestWeaponIndex([muchHigherDmg, accByOne])).toBe(0);

    // Exact tie: 1d10 (5.5) vs 1d4+1? 1d4 avg 2.5 + 2*1.5 = 5.5 -> lowest index wins for non-shields
    const tieByAcc = makeWeapon({
      name: 'dagger',
      accuracy: 2,
      damageDice: DicePool.xdy(1, 4), // avg 2.5 + 3.0 = 5.5
    });
    expect(selectBestWeaponIndex([muchHigherDmg, tieByAcc])).toBe(0);
    expect(selectBestWeaponIndex([tieByAcc, muchHigherDmg])).toBe(0);
  });

  it('breaks ties in favor of the first non-shield weapon', () => {
    const shield = makeWeapon({
      name: 'standard shield',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
    });
    const mace = makeWeapon({
      name: 'mace',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
    });

    expect(selectBestWeaponIndex([shield, mace], { mundanePower: 2 })).toBe(1);
    expect(selectBestWeaponIndex([mace, shield], { mundanePower: 2 })).toBe(0);
  });

  it('handles excludeProjectile and empty arrays', () => {
    expect(selectBestWeaponIndex([])).toBe(-1);

    const bow = makeWeapon({
      name: 'longbow',
      accuracy: 2,
      damageDice: DicePool.xdy(1, 10),
      isRanged: true,
      isProjectile: true,
    });
    const dagger = makeWeapon({
      name: 'dagger',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 4),
    });

    expect(selectBestWeaponIndex([bow], { excludeProjectile: true })).toBe(-1);
    expect(selectBestWeaponIndex([bow, dagger], { excludeProjectile: true })).toBe(1);
    expect(selectBestWeaponIndex([bow, dagger], { excludeProjectile: false })).toBe(0);
  });

  it('flips selection when Weapon Focus boosts a lighter weapon and rebinds auto strikes', () => {
    const heavyPick = makeWeapon({
      name: 'heavy pick',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 10), // avg 5.5
      powerMultiplier: 1,
    });
    const focusedShorthammer = makeWeapon({
      name: 'shorthammer',
      accuracy: 2, // e.g. Weapon Focus +2 flips: 3.5 + 3.0 = 6.5 > 5.5
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
      isImpact: true,
    });

    const autoStrike = makeStrikeAction({
      name: 'Auto Strike',
      weaponIndex: 0,
      weaponBinding: 'auto',
      weaponAccuracy: 0,
      damageDice: heavyPick.damageDice,
      tags: ['Keen'],
    });
    const explicitStrike = makeStrikeAction({
      name: 'Explicit Strike',
      weaponIndex: 0,
      weaponBinding: 'explicit',
      weaponAccuracy: 0,
      damageDice: heavyPick.damageDice,
    });

    const snap = makeSnapshot([heavyPick, focusedShorthammer], [autoStrike, explicitStrike], 4);
    const rebound = rebindUnboundStrikeActions(snap);

    const reboundAuto = rebound.actions[0] as AttackActionSpec;
    expect(reboundAuto.weaponIndex).toBe(1);
    expect(reboundAuto.weaponAccuracy).toBe(2);
    expect(reboundAuto.damageDice.toString()).toBe('1d6');
    expect(reboundAuto.impactMissThreshold).toBe(5);
    expect(reboundAuto.critAccuracyBonus).toBe(2);

    const reboundExplicit = rebound.actions[1] as AttackActionSpec;
    expect(reboundExplicit.weaponIndex).toBe(0);
    expect(reboundExplicit.weaponAccuracy).toBe(0);
    expect(reboundExplicit.damageDice.toString()).toBe('1d10');
  });

  it('syncs mutated weapon stats even when bestIdx stays unchanged and avoids double-counting Keen', () => {
    const keenBlade = makeWeapon({
      name: 'kama',
      accuracy: 1,
      damageDice: DicePool.xdy(1, 8),
      isKeen: true,
      critAccuracyBonus: 2,
      sweepingCount: 1,
      isRanged: true,
      isProjectile: true,
      rawTags: ['Keen', 'Subdual'],
    });

    const autoStrike = makeStrikeAction({
      name: 'Auto Keen Strike',
      weaponIndex: 0,
      weaponBinding: 'auto',
      weaponAccuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      critAccuracyBonus: 0,
      tags: ['Keen'],
    });

    const rebound = rebindUnboundStrikeActions(makeSnapshot([keenBlade], [autoStrike]));
    const action = rebound.actions[0] as AttackActionSpec;
    expect(action.weaponIndex).toBe(0);
    expect(action.weaponAccuracy).toBe(1);
    expect(action.damageDice.toString()).toBe('1d8');
    expect(action.critAccuracyBonus).toBe(2); // NOT 4
    expect(action.sweepingCount).toBe(1);
    expect(action.isRanged).toBe(true);
    expect(action.isProjectile).toBe(true);
    expect(action.isSubdual).toBe(true);
  });

  it('keeps sweepingCount at 0 when ignoreSweeping is set even with a Sweeping weapon', () => {
    const sweepingBlade = makeWeapon({
      name: 'greatsword',
      sweepingCount: 2,
      rawTags: [{ kind: 'Sweeping', count: 2 }],
    });
    const noSweepStrike = makeStrikeAction({
      name: 'Wild Swing',
      weaponBinding: 'auto',
      sweepingCount: 1,
      ignoreSweeping: true,
    });
    const rebound = rebindUnboundStrikeActions(makeSnapshot([sweepingBlade], [noSweepStrike]));
    const action = rebound.actions[0] as AttackActionSpec;
    expect(action.sweepingCount).toBe(0);
    expect(action.ignoreSweeping).toBe(true);
  });

  it('preserves action-level Keen/Impact/Subdual fields without tags and avoids Keen double-count', () => {
    const keenPick = makeWeapon({
      name: 'heavy pick',
      damageDice: DicePool.xdy(1, 10),
      isKeen: true,
      critAccuracyBonus: 2,
      rawTags: ['Keen'],
    });
    const plainClub = makeWeapon({
      name: 'club',
      damageDice: DicePool.xdy(1, 6),
      rawTags: [],
    });

    const actions = [
      makeStrikeAction({
        name: 'Keen Blow',
        weaponBinding: 'auto',
        critAccuracyBonus: 2,
      }),
      makeStrikeAction({
        name: 'Impact Blow',
        weaponBinding: 'auto',
        impactMissThreshold: 5,
      }),
      makeStrikeAction({
        name: 'Subdual Blow',
        weaponBinding: 'auto',
        isSubdual: true,
      }),
    ];

    const onKeen = rebindUnboundStrikeActions(makeSnapshot([keenPick], actions))
      .actions as AttackActionSpec[];
    expect(onKeen[0].critAccuracyBonus).toBe(2); // NOT 4
    expect(onKeen[1].impactMissThreshold).toBe(5);
    expect(onKeen[2].isSubdual).toBe(true);

    const onPlain = rebindUnboundStrikeActions(makeSnapshot([plainClub], actions))
      .actions as AttackActionSpec[];
    expect(onPlain[0].critAccuracyBonus).toBe(2);
    expect(onPlain[1].impactMissThreshold).toBe(5);
    expect(onPlain[2].isSubdual).toBe(true);
  });

  it('filters unbound strikes by requireMelee and requireShield', () => {
    const heavyCrossbow = makeWeapon({
      name: 'heavy crossbow',
      accuracy: 2,
      damageDice: DicePool.xdy(2, 8),
      powerMultiplier: 0.5,
      isRanged: true,
      isProjectile: true,
    });
    const longsword = makeWeapon({
      name: 'longsword',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 8),
      powerMultiplier: 1,
    });
    const shield = makeWeapon({
      name: 'standard shield',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 0.5,
    });

    const actions = [
      makeStrikeAction({ name: 'Any Strike', weaponBinding: 'auto' }),
      makeStrikeAction({ name: 'Melee Strike', weaponBinding: 'auto', requireMelee: true }),
      makeStrikeAction({ name: 'Shield Slam', weaponBinding: 'auto', requireShield: true }),
    ];

    const rebound = rebindUnboundStrikeActions(
      makeSnapshot([heavyCrossbow, longsword, shield], actions, 2),
    ).actions as AttackActionSpec[];

    expect(rebound[0].weaponIndex).toBe(0); // highest score overall (heavy crossbow)
    expect(rebound[1].weaponIndex).toBe(1); // excludes projectile (longsword)
    expect(rebound[2].weaponIndex).toBe(2); // shield only (heavy shield)

    // Without a shield equipped, requireShield leaves the action unbound.
    const noShield = rebindUnboundStrikeActions(
      makeSnapshot(
        [heavyCrossbow, longsword],
        [makeStrikeAction({ name: 'Shield Slam', weaponBinding: 'auto', requireShield: true })],
        2,
      ),
    ).actions as AttackActionSpec[];
    expect(noShield[0].weaponIndex).toBeUndefined();
  });
});
