import { describe, expect, it } from 'vitest';
import { allCombatStyles } from '@src/abilities/combat_styles';
import { unbreakableDefense } from '@src/abilities/combat_styles/unbreakable_defense';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';
import {
  buildAbilityIndex,
  lookupAbility,
  resolveFunctionsLike,
  UNIVERSAL_ABILITIES,
  type ResolvableAbility,
} from '@src/compiler/resolve_functions_like';

describe('resolve_functions_like', () => {
  const realIndex = buildAbilityIndex({
    combatStyles: allCombatStyles,
    mysticSpheres: allMysticSpheres,
  });

  it('defines UNIVERSAL_ABILITIES with strictly trip and grapple from Combat.tex', () => {
    expect(Object.keys(UNIVERSAL_ABILITIES).sort()).toEqual(['grapple', 'trip']);

    expect(UNIVERSAL_ABILITIES.trip.name).toBe('Trip');
    expect(UNIVERSAL_ABILITIES.trip.usageTime).toBe('Standard action');
    expect(UNIVERSAL_ABILITIES.trip.attack?.hit).toBe('The target becomes \\prone.');

    expect(UNIVERSAL_ABILITIES.grapple.name).toBe('Grapple');
    expect(UNIVERSAL_ABILITIES.grapple.tags).toEqual(['Brawling', 'Physical', 'Size-Based']);
    expect(UNIVERSAL_ABILITIES.grapple.attack?.crit).toContain('control the grapple');

    const tripCaller = allCombatStyles
      .flatMap((s) => s.maneuvers)
      .find((m) => m.name === 'Stay Down');
    expect(tripCaller).toBeDefined();
    const tripRes = resolveFunctionsLike(realIndex, 'maneuver', tripCaller!);
    expect(tripRes.ok).toBe(true);
    if (tripRes.ok) {
      expect(tripRes.baseKind).toBe('ability');
      expect(tripRes.base).toBe(UNIVERSAL_ABILITIES.trip);
      expect(tripRes.exceptThatChain).toHaveLength(1);
    }

    const grappleCaller = allCombatStyles
      .flatMap((s) => s.maneuvers)
      .find((m) => m.name === 'Takedown');
    expect(grappleCaller).toBeDefined();
    const grappleRes = resolveFunctionsLike(realIndex, 'maneuver', grappleCaller!);
    expect(grappleRes.ok).toBe(true);
    if (grappleRes.ok) {
      expect(grappleRes.baseKind).toBe('ability');
      expect(grappleRes.base).toBe(UNIVERSAL_ABILITIES.grapple);
    }
  });

  it('disambiguates rain of arrows and static shock between maneuver and spell', () => {
    const rainPlus = allCombatStyles
      .flatMap((s) => s.maneuvers)
      .find((m) => m.name === 'Rain of Arrows+');
    const mightyRain = allMysticSpheres
      .flatMap((s) => s.spells)
      .find((s) => s.name === 'Mighty Rain of Arrows');
    expect(rainPlus).toBeDefined();
    expect(mightyRain).toBeDefined();

    const rainManeuverRes = resolveFunctionsLike(realIndex, 'maneuver', rainPlus!);
    const rainSpellRes = resolveFunctionsLike(realIndex, 'spell', mightyRain!);
    expect(rainManeuverRes.ok).toBe(true);
    expect(rainSpellRes.ok).toBe(true);
    if (rainManeuverRes.ok && rainSpellRes.ok) {
      expect(rainManeuverRes.baseKind).toBe('maneuver');
      expect(rainManeuverRes.base.rank).toBe(3);
      expect(rainManeuverRes.base.effect).toContain('volley of projectiles');

      expect(rainSpellRes.baseKind).toBe('spell');
      expect(rainSpellRes.base.rank).toBe(4);
      expect(rainSpellRes.base.attack?.targeting).toContain('cylinder-shaped');
    }

    const staticShockManeuver = allCombatStyles
      .flatMap((s) => s.maneuvers)
      .find((m) => m.name === 'Static Shock');
    const mightyStaticShock = allMysticSpheres
      .flatMap((s) => s.spells)
      .find((s) => s.name === 'Mighty Static Shock');
    expect(staticShockManeuver).toBeDefined();
    expect(mightyStaticShock).toBeDefined();

    const staticSpellRes = resolveFunctionsLike(realIndex, 'spell', mightyStaticShock!);
    expect(staticSpellRes.ok).toBe(true);
    if (staticSpellRes.ok) {
      expect(staticSpellRes.baseKind).toBe('spell');
      expect(staticSpellRes.base.rank).toBe(1);
      expect(staticSpellRes.base.attack?.hit).toContain('\\damagerankone');
      expect(staticSpellRes.base).not.toBe(staticShockManeuver);
    }
  });

  it('resolves Flamboyant Parry, Redirecting Parry, and Reflective Parry to maneuver Parry', () => {
    const parry = unbreakableDefense.maneuvers.find((m) => m.name === 'Parry');
    expect(parry).toBeDefined();

    for (const name of ['Flamboyant Parry', 'Redirecting Parry', 'Reflective Parry']) {
      const maneuver = unbreakableDefense.maneuvers.find((m) => m.name === name);
      expect(maneuver, `${name} should exist in unbreakableDefense`).toBeDefined();
      expect(maneuver?.functionsLike?.abilityType).toBeUndefined();

      const res = resolveFunctionsLike(realIndex, 'maneuver', maneuver!);
      expect(res.ok, `${name} should resolve cleanly`).toBe(true);
      if (res.ok) {
        expect(res.baseKind).toBe('maneuver');
        expect(res.base).toBe(parry);
      }
    }
  });

  it('performs case-insensitive maneuver lookup without global state', () => {
    const lower = lookupAbility(realIndex, 'maneuver', 'parry');
    const mixed = lookupAbility(realIndex, 'maneuver', '  PaRrY ');
    const upper = lookupAbility(realIndex, 'maneuver', 'PARRY');

    expect(lower).toBeDefined();
    expect(lower?.name).toBe('Parry');
    expect(mixed).toBe(lower);
    expect(upper).toBe(lower);
    expect(lookupAbility(realIndex, 'spell', 'parry')).toBeUndefined();
  });

  it('preserves chained exceptThat in base-to-leaf order and accumulates mass/oneYear', () => {
    const base: ResolvableAbility = {
      name: 'Spark',
      effect: 'Deal 1d4 electricity damage.',
    };
    const mid: ResolvableAbility = {
      name: 'Arc Spark',
      functionsLike: {
        name: 'spark',
        exceptThat: 'it chains to a second target.',
        oneYear: true,
      },
    };
    const leaf: ResolvableAbility = {
      name: 'Mass Arc Spark',
      functionsLike: {
        name: 'ARC SPARK',
        exceptThat: 'it affects all enemies in range.',
        mass: true,
      },
    };

    const index = buildAbilityIndex({
      mysticSpheres: [{ spells: [base, mid, leaf] }],
    });
    const res = resolveFunctionsLike(index, 'spell', leaf);

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.base).toBe(base);
      expect(res.baseKind).toBe('spell');
      expect(res.exceptThatChain).toEqual([
        'it chains to a second target.',
        'it affects all enemies in range.',
      ]);
      expect(res.mass).toBe(true);
      expect(res.oneYear).toBe(true);
      expect(res.resolutionPath).toEqual([
        'spell:mass arc spark',
        'spell:arc spark',
        'spell:spark',
      ]);
    }
    expect(mid.functionsLike?.mass).toBeUndefined();
    expect(base.effect).toBe('Deal 1d4 electricity damage.');
  });

  it('returns loud MISSING_BASE_ABILITY diagnostics for missing bases and cycles', () => {
    const missingCaller: ResolvableAbility = {
      name: 'Ghost Strike',
      functionsLike: { name: 'Nonexistent Move' },
    };
    const missingRes = resolveFunctionsLike(realIndex, 'maneuver', missingCaller);
    expect(missingRes.ok).toBe(false);
    if (!missingRes.ok) {
      expect(missingRes.reasonCode).toBe('MISSING_BASE_ABILITY');
      expect(missingRes.cycle).toBe(false);
      expect(missingRes.missingKind).toBe('maneuver');
      expect(missingRes.missingName).toBe('Nonexistent Move');
    }

    const cycleA: ResolvableAbility = {
      name: 'Loop A',
      functionsLike: { name: 'loop b' },
    };
    const cycleB: ResolvableAbility = {
      name: 'Loop B',
      functionsLike: { name: 'loop a' },
    };
    const cycleIndex = buildAbilityIndex({
      combatStyles: [{ maneuvers: [cycleA, cycleB] }],
    });
    const cycleRes = resolveFunctionsLike(cycleIndex, 'maneuver', cycleA);
    expect(cycleRes.ok).toBe(false);
    if (!cycleRes.ok) {
      expect(cycleRes.reasonCode).toBe('MISSING_BASE_ABILITY');
      expect(cycleRes.cycle).toBe(true);
      expect(cycleRes.resolutionPath).toEqual([
        'maneuver:loop a',
        'maneuver:loop b',
        'maneuver:loop a',
      ]);
    }
  });
});
