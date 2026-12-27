import { describe, expect, it } from 'vitest';

import { allCombatStyles } from '@src/abilities/combat_styles';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { compileActiveAbility } from '@src/compiler/lower/action_lower';
import { extractSpatialRiders } from '@src/compiler/lower/action_support_lower';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { buildAbilityIndex } from '@src/compiler/resolve_functions_like';

function findManeuverUnit(styleName: string, maneuverName: string) {
  const index = buildAbilityIndex({ combatStyles: allCombatStyles });
  const style = allCombatStyles.find((s) => s.name === styleName);
  const maneuver = style?.maneuvers.find((m) => m.name === maneuverName);
  if (!maneuver) {
    throw new Error(`Missing maneuver "${maneuverName}" in style "${styleName}".`);
  }
  const { unit } = extractAbilityUnit('maneuver', maneuver, index);
  if (!unit) {
    throw new Error(`Could not extract unit for "${maneuverName}".`);
  }
  return unit;
}

describe('maneuver_movement_geometry patterns', () => {
  it('tolerates the "targets against all creatures" typo in Deathseeking Flurry and +', () => {
    for (const name of ['Deathseeking Flurry', 'Deathseeking Flurry+'] as const) {
      const unit = findManeuverUnit('Flurry of Blows', name);
      expect(unit.normalizedText).toContain('targets against all creatures');
      const compiled = compileActiveAbility(unit);
      expect(compiled.kind, name).toBe('attack');
    }
  });

  it('compiles Shrapnel Blast and + with surface_blast spatial rider', () => {
    for (const name of ['Shrapnel Blast', 'Shrapnel Blast+'] as const) {
      const compiled = compileActiveAbility(findManeuverUnit('Brute Force', name));
      expect(compiled.kind, name).toBe('attack');
      if (compiled.kind !== 'attack') {
        return;
      }
      expect(compiled.spatialRiders).toEqual([{ kind: 'surface_blast', feetPerDamage: 1 }]);
    }
  });

  it('compiles Wild Swing and + with random_target spatial rider', () => {
    for (const name of ['Wild Swing', 'Wild Swing+'] as const) {
      const compiled = compileActiveAbility(findManeuverUnit('Brute Force', name));
      expect(compiled.kind, name).toBe('attack');
      if (compiled.kind !== 'attack') {
        return;
      }
      expect(compiled.spatialRiders).toEqual([{ kind: 'random_target', candidateCount: 2 }]);
    }
  });

  it('compiles Flash Sweep, Flash Flurry, and Flash Charge with invisible movement_path riders', () => {
    for (const name of ['Flash Sweep', 'Flash Flurry', 'Flash Charge'] as const) {
      const compiled = compileActiveAbility(findManeuverUnit('Mobile Hunter', name));
      expect(compiled.kind, name).toBe('attack');
      if (compiled.kind !== 'attack') {
        return;
      }
      expect(compiled.spatialRiders).toEqual([
        { kind: 'movement_path', mode: 'line', invisibleDuringMove: true },
      ]);
    }
  });

  it('compiles Rain of Arrows and + with delayed volley area, range, multiplier, and halfOnMiss', () => {
    const base = compileActiveAbility(findManeuverUnit('Flurry of Blows', 'Rain of Arrows'));
    expect(base.kind).toBe('attack');
    if (base.kind === 'attack') {
      expect(base.areaShape).toBe('radius');
      expect(base.areaSize).toBe('small');
      expect(base.range).toBe('long');
      expect(base.options.halfOnMiss).toBe(true);
    }

    const plus = compileActiveAbility(findManeuverUnit('Flurry of Blows', 'Rain of Arrows+'));
    expect(plus.kind).toBe('attack');
    if (plus.kind === 'attack') {
      expect(plus.areaShape).toBe('radius');
      expect(plus.areaSize).toBe('med');
      expect(plus.range).toBe('long');
      expect(plus.options.globalMultiplier).toBe(3);
      expect(plus.options.halfOnMiss).toBe(true);
    }
  });

  it('compiles Leap Slam, Charge, Boneshatter, Quivering Palm, and remaining Step 3 maneuvers', () => {
    const cases: readonly (readonly [string, string, 'attack' | 'self_buff'])[] = [
      ['Brute Force', 'Boneshatter', 'attack'],
      ['Brute Force', 'Boneshatter+', 'attack'],
      ['Dirty Fighting', 'Quivering Palm', 'attack'],
      ['Dirty Fighting', 'Quivering Palm+', 'attack'],
      ['Mobile Hunter', 'Momentous Impact', 'attack'],
      ['Mobile Hunter', 'Reaping Harvest', 'attack'],
      ['Mobile Hunter', 'Reaping Harvest+', 'attack'],
      ['Mobile Hunter', 'Mighty Charge', 'attack'],
      ['Mobile Hunter', 'Push Through', 'attack'],
      ['Mobile Hunter', 'Charge', 'attack'],
      ['Mobile Hunter', 'Fall Back', 'attack'],
      ['Mobile Hunter', 'Fall Back+', 'attack'],
      ['Mobile Hunter', 'Carve the Air', 'attack'],
      ['Mobile Hunter', 'Carve the Air+', 'attack'],
      ['Mobile Hunter', 'Unbalancing Backstep', 'self_buff'],
      ['Mobile Hunter', 'Fearsome Charge', 'attack'],
      ['Mobile Hunter', 'Eyeflash Charge', 'attack'],
      ['Mobile Hunter', 'Frenzied Charge', 'attack'],
      ['Mobile Hunter', 'Leap Slam', 'attack'],
      ['Mobile Hunter', 'Leap Slam+', 'attack'],
    ];

    for (const [styleName, maneuverName, expectedKind] of cases) {
      const compiled = compileActiveAbility(findManeuverUnit(styleName, maneuverName));
      expect(compiled.kind, `${styleName}: ${maneuverName}`).toBe(expectedKind);
    }

    const leapPlus = compileActiveAbility(findManeuverUnit('Mobile Hunter', 'Leap Slam+'));
    expect(leapPlus.kind).toBe('attack');
    if (leapPlus.kind === 'attack') {
      expect(leapPlus.defenses).toEqual(['brawn']);
      expect(leapPlus.damageDice?.toString()).toBe('3d8');
      expect(leapPlus.spatialRiders).toEqual([{ kind: 'movement_path', mode: 'move_and_strike' }]);
    }

    const qp = compileActiveAbility(findManeuverUnit('Dirty Fighting', 'Quivering Palm'));
    expect(qp.kind).toBe('attack');
    if (qp.kind === 'attack') {
      expect(qp.damageDice?.toString()).toBe('3d6');
      expect(qp.powerMultiplier).toBe(1);
    }
  });

  it('deduplicates movement_path, random_target, and surface_blast riders in extractSpatialRiders', () => {
    const parsed = parseActiveAbility(
      'Make a strike. You can move in a straight line, reducing your available movement as normal. During this movement, you move too quickly to be seen, making you invisible.',
      'test:dedup',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }

    const extracted = extractSpatialRiders({
      ...parsed.ability,
      spatialRiders: [
        { kind: 'movement_path', mode: 'line' },
        { kind: 'movement_path', mode: 'charge', invisibleDuringMove: true },
        { kind: 'random_target', candidateCount: 2 },
        { kind: 'random_target', candidateCount: 3 },
        { kind: 'surface_blast', feetPerDamage: 1 },
        { kind: 'surface_blast', feetPerDamage: 2 },
      ],
    });
    expect(extracted).toEqual([
      { kind: 'movement_path', mode: 'charge', invisibleDuringMove: true },
      { kind: 'random_target', candidateCount: 3 },
      { kind: 'surface_blast', feetPerDamage: 2 },
    ]);
  });

  it('maintains parameter invariance across candidate counts, feet per damage, defenses, and dice', () => {
    for (const count of [2, 3, 5] as const) {
      const parsed = parseActiveAbility(
        `Make a strike. Randomly determine which of the ${count} targets is the real target of the strike.`,
        `test:wild:${count}`,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.spatialRiders).toEqual([
          { kind: 'random_target', candidateCount: count },
        ]);
      }
    }

    for (const feet of [1, 2, 5] as const) {
      const parsed = parseActiveAbility(
        `Make a strike. The length of the line is equal to ${feet} foot per point of damage you dealt to the surface, rounded to the nearest 5 foot increment.`,
        `test:shrapnel:${feet}`,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.spatialRiders).toEqual([
          { kind: 'surface_blast', feetPerDamage: feet },
        ]);
      }
    }

    for (const def of ['armor', 'brawn', 'fortitude', 'reflex', 'mental'] as const) {
      const parsed = parseActiveAbility(
        `Make a strike. Injury: If your attack result hits the target's ${def} defense, it immediately takes the damage from the strike again.`,
        `test:boneshatter:${def}`,
      );
      expect(parsed.ok).toBe(true);
    }

    for (const [dice, perDie, perPower] of [
      ['2d6', '1d6', 2],
      ['3d10', '1d10', 2],
      ['4d8', '1d8', 3],
    ] as const) {
      const parsed = parseActiveAbility(
        `Make a strike. Injury: The target takes ${dice} damage plus ${perDie} per ${perPower} power.`,
        `test:qp:${dice}`,
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.ability.damageFormula?.dice.toString()).toBe(dice);
        expect(parsed.ability.damageFormula?.powerPerDie?.die.toString()).toBe(perDie);
        expect(parsed.ability.damageFormula?.powerPerDie?.powerPer).toBe(perPower);
      }
    }
  });

  it('rejects malformed geometry and charge clauses cleanly', () => {
    const badRange = parseActiveAbility(
      'Choose a Small radius within Galactic range. Make a strike.',
      'test:bad_range',
    );
    expect(badRange.ok).toBe(false);

    const badDefense = parseActiveAbility(
      "Make a strike. Injury: If your attack result hits the target's charisma defense, it immediately takes the damage from the strike again.",
      'test:bad_def',
    );
    expect(badDefense.ok).toBe(false);
  });
});
