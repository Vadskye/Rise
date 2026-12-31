import { expect, it } from 'vitest';
import { StockCharacters } from '@src/character_sheet/stock_characters';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import {
  loadAllMonsters,
  getMonster,
  createCharacter,
  createTeam,
  createScenario,
  cloneMonster,
  createCreature,
  buildSnapshotForCreature,
  CombatScenario,
  CombatSimulationResult,
} from '@src/combat/combat_scenario';
import { executeTeamTurn } from '@src/combat/combat_turn';
import type { AttackActionSpec, DprAttribution } from '@src/combat/combat_types';
import {
  adaptActiveAbilityToActionSpec,
  buildWeaponSnapshots,
  enrichCompiledAttackFromAbility,
} from '@src/combat/ability_adapter';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import { applyEffect } from '@src/combat/effects';
import { DicePool } from '@src/core_mechanics/dice_pool';

function sumAdditiveDpr(dpr: DprAttribution): number {
  return (
    dpr.baseDamage +
    dpr.power +
    dpr.extraDice +
    dpr.extraFlat +
    dpr.damagePenalties +
    dpr.critBonus +
    dpr.featBonus +
    dpr.archetypeBonus +
    dpr.materialBonus +
    dpr.augmentBonus +
    dpr.buffDebuffDelta +
    dpr.halfOnMiss +
    dpr.dotDamage +
    dpr.zoneDamage +
    dpr.delayedDamage
  );
}

function assertExpectedWinRate(result: CombatSimulationResult, teamName: string, expected: number) {
  const actual = result.winRates[teamName];
  expect(
    Math.abs(actual - expected) <= 20,
    `${teamName} win rate should be ~${expected}% (actual: ${actual.toFixed(2)}%)`,
  ).toBeTruthy();
}

function assertExpectedTurnsCount(result: CombatSimulationResult, expected: number) {
  const actual = result.averageTurns;
  const tolerance = Math.max(expected * 0.2, 1.0);
  expect(
    Math.abs(actual - expected) <= tolerance,
    `Average turns should be ~${expected} (actual: ${actual.toFixed(2)}, tolerance: ${tolerance.toFixed(2)})`,
  ).toBeTruthy();
}

loadAllMonsters();

clearAllCharacterSheets();
const stock = new StockCharacters();
stock.addAllCharacters();

it('Can create a monster', () => {
  const ankheg = getMonster('Ankheg');
  expect(ankheg.name).toBe('Ankheg');
});

it('Can create a custom character', () => {
  const hero = createCharacter('Hero', 5, 'fighter');
  expect(hero.name).toBe('Hero');
  expect(hero.level).toBe(5);
  expect(hero.base_class).toBe('fighter');
});

it('CombatScenario can simulate a fight and report statistics', () => {
  const ankheg = getMonster('Ankheg');
  const wasp = getMonster('Giant Wasp');

  const team1 = createTeam('Wasp Team', [wasp]);
  const team2 = createTeam('Ankheg Team', [ankheg]);

  const scenario = createScenario([team1, team2]);
  const result = scenario.simulate(50, { seed: 1 });

  assertExpectedTurnsCount(result, 1.5);
  assertExpectedWinRate(result, 'Ankheg Team', 100);
  assertExpectedWinRate(result, 'Wasp Team', 0);
});

it('CombatScenario can simulate 1 Ankheg vs 10 Carrion Crows', () => {
  const ankheg = getMonster('Ankheg');
  const crows = [];

  for (let i = 0; i < 10; i++) {
    crows.push(cloneMonster('Carrion Crow'));
  }

  const crowTeam = createTeam('Crows', crows);
  const ankhegTeam = createTeam('Ankheg', [ankheg]);

  const scenario = createScenario([crowTeam, ankhegTeam]);
  const result = scenario.simulate(50, { seed: 1 });

  assertExpectedTurnsCount(result, 2);
  assertExpectedWinRate(result, 'Ankheg', 5);
  assertExpectedWinRate(result, 'Crows', 95);
});

it('CombatScenario can simulate 1 Ankheg vs 1 Ankheg', () => {
  const ankheg = getMonster('Ankheg');
  const ankhegs = [];

  for (let i = 0; i < 1; i++) {
    ankhegs.push(cloneMonster('Ankheg'));
  }

  const ankhegTeam = createTeam('Ankheg Team 1', ankhegs);
  const ankhegTeam2 = createTeam('Ankheg Team 2', [ankheg]);

  const scenario = createScenario([ankhegTeam, ankhegTeam2]);
  const result = scenario.simulate(50, { seed: 1 });

  // Canonical Phase 2 baseline: mutual Grappling Bite inflicts grappled (-2 Armor/Reflex),
  // accelerating Spew Acid and follow-up bites from ~4.28 to ~2.75 turns.
  assertExpectedTurnsCount(result, 2.75);
  assertExpectedWinRate(result, 'Ankheg Team 1', 50.0);
  assertExpectedWinRate(result, 'Ankheg Team 2', 50.0);
});

it('CombatScenario can simulate 5 Carrion Crows vs 10 Giant Wasps', () => {
  const crows = [];
  const wasps = [];

  for (let i = 0; i < 5; i++) {
    crows.push(cloneMonster('Carrion Crow'));
  }

  for (let i = 0; i < 10; i++) {
    wasps.push(cloneMonster('Giant Wasp'));
  }

  const crowTeam = createTeam('Crows', crows);
  const waspTeam = createTeam('Wasps', wasps);

  const scenario = createScenario([crowTeam, waspTeam]);
  const result = scenario.simulate(50, { seed: 1 });

  assertExpectedTurnsCount(result, 4.1);
  assertExpectedWinRate(result, 'Crows', 0);
  assertExpectedWinRate(result, 'Wasps', 100);
});

it('Creatures have independent sheets', () => {
  const c1 = createCreature('C1');
  const c2 = createCreature('C2');

  c1.setProperties({ level: 10 });
  c2.setProperties({ level: 20 });

  expect(c1.level).toBe(10);
  expect(c2.level).toBe(20);
  expect(c1.level).not.toBe(c2.level);
});

it('CombatScenario can simulate teams of multiple monsters', () => {
  // Team A: 2 Carrion Crows, 2 Wargs
  const teamA_members = [
    cloneMonster('Carrion Crow'),
    cloneMonster('Carrion Crow'),
    cloneMonster('Warg'),
    cloneMonster('Warg'),
  ];
  const teamA = createTeam('A-Team', teamA_members);

  // Team B: 1 Ankheg, 1 Giant Wasp
  const teamB_members = [cloneMonster('Ankheg'), cloneMonster('Giant Wasp')];
  const teamB = createTeam('B-Team', teamB_members);

  const scenario = createScenario([teamA, teamB]);
  const result = scenario.simulate(50, { seed: 1 });

  assertExpectedTurnsCount(result, 2.1);
  assertExpectedWinRate(result, 'A-Team', 0);
  assertExpectedWinRate(result, 'B-Team', 100);
  expect(
    result.averageHpPercentRemaining['A-Team'] >= 0,
    'A-Team should have avg HP remaining',
  ).toBeTruthy();
  expect(
    result.averageHpPercentRemaining['B-Team'] >= 0,
    'B-Team should have avg HP remaining',
  ).toBeTruthy();
});

it('Elite monsters hit multiple targets with area attack', () => {
  // Create an elite level 4 monster (Ankheg-like)
  const elite = createCreature('Elite', (c) => {
    c.setRequiredProperties({
      alignment: 'neutral',
      base_class: 'brute',
      elite: true,
      creature_origin: 'natural',
      creature_types: ['humanoid'],
      level: 4,
      size: 'large',
    });
    c.setBaseAttributes([6, 0, 0, 0, 16, 0]); // Strength 6 for mundane power 10, Perception 16 for accuracy 20
    c.setProperties({
      hit_points: 100,
    });
  });

  // Create 3 weak targets
  const targets = [];
  for (let i = 0; i < 3; i++) {
    targets.push(
      createCreature(`Target ${i}`, (c) => {
        c.setProperties({
          hit_points: 5,
          armor_defense: 0,
        });
      }),
    );
  }

  const team1 = createTeam('Elite Team', [elite]);
  const team2 = createTeam('Target Team', targets);

  const scenario = createScenario([team1, team2]);

  // If no area attack, it takes 3 turns to kill 3 targets (1 target/turn).
  // With area attack, it kills them all in one turn.
  const result = scenario.simulate(1, { seed: 1 });
  assertExpectedTurnsCount(result, 1.0);
  assertExpectedWinRate(result, 'Elite Team', 100);
});

// The *goal* of Rise is to make these are equivalent, but in practice that's not true yet, as the test assertions capture.
it('One elite Ankheg is equivalent to four non-elite Ankhegs', () => {
  const eliteAnkheg = cloneMonster('Ankheg');

  const normalAnkhegs = [];
  for (let i = 0; i < 4; i++) {
    const ank = cloneMonster('Ankheg');
    ank.setProperties({
      elite: false,
    });
    normalAnkhegs.push(ank);
  }

  const eliteTeam = createTeam('Elite Ankheg', [eliteAnkheg]);
  const normalTeam = createTeam('Normal Ankhegs', normalAnkhegs);

  const scenario = createScenario([eliteTeam, normalTeam]);
  // This scenario is particularly flaky due to its complexity
  const result = scenario.simulate(100, { seed: 1 });

  assertExpectedTurnsCount(result, 2.85);
  assertExpectedWinRate(result, 'Elite Ankheg', 60);
  assertExpectedWinRate(result, 'Normal Ankhegs', 40);
});

it('One elite frostweb spider is equivalent to four non-elite frostweb spiders', () => {
  const eliteSpider = cloneMonster('Frostweb Spider');

  const normalSpiders = [];
  for (let i = 0; i < 4; i++) {
    const spider = cloneMonster('Frostweb Spider');
    spider.setProperties({
      elite: false,
    });
    normalSpiders.push(spider);
  }

  const eliteTeam = createTeam('Elite Frostweb Spider', [eliteSpider]);
  const normalTeam = createTeam('Normal Frostweb Spiders', normalSpiders);

  const scenario = createScenario([eliteTeam, normalTeam]);
  const result = scenario.simulate(50, { seed: 1 });

  assertExpectedTurnsCount(result, 5.5);
  assertExpectedWinRate(result, 'Elite Frostweb Spider', 68);
  assertExpectedWinRate(result, 'Normal Frostweb Spiders', 32);
});

it('Characters with equipped weapons use weapon stats for accuracy and damage', () => {
  const barbarian = stock.getCharacter('Barbarian')!;
  const target = stock.getCharacter('Target Dummy')!;

  const team1 = createTeam('Barbarian Team', [barbarian]);
  const team2 = createTeam('Target Team', [target]);

  const scenario = createScenario([team1, team2]);
  const result = scenario.simulate(50, { seed: 1 });

  // Barbarian has 1 accuracy vs defense 1, which is 100% hit and 10% crit
  expect(result.averageHitRates['Barbarian Team'], 'Barbarian should hit 100% of the time').toBe(
    100,
  );
  // 1.1x hit damage per turn, 3 power, so 1d8+3 damage per hit (~12.1–14.1 turns depending on seed).
  // Updated from 10.8 -> 14.12 after removing legacy permanent Rage +2 accuracy_with_strikes (.tex-wins).
  assertExpectedTurnsCount(result, 14.12);
});

// This is demonstrating correct behavior. Now that maneuver details are parsed, high level characters
// use the correct multipliers for their maneuvers.
it('High level characters use correct multipliers for maneuvers', () => {
  const barbarian = stock.getCharacter('Barbarian 20')!;
  const target = stock.getCharacter('Target Dummy 1000')!;

  const team1 = createTeam('Barbarian Team', [barbarian]);
  const team2 = createTeam('Target Team', [target]);

  const scenario = createScenario([team1, team2]);
  const result = scenario.simulate(50, { seed: 1 });

  expect(result.averageHitRates['Barbarian Team'], 'Barbarian should hit 100% of the time').toBe(
    100,
  );
  // 11 accuracy vs defense 0 means 100% crits. Since the combat simulator ignores double crits,
  // we can assume double damage.
  // A max rank weapon mult maneuver has 13 power, 6x weapon damage, extra damage equal to power.
  // Damage on a normal hit is 6d8 + 26 = 53. Damage per attack is 106.
  // So expected turns is 1000 / 106 = 9.43.
  assertExpectedTurnsCount(result, 9.43);
});

it('CombatScenario.fromSnapshots runs deterministic seeded fights and preserves simHints', () => {
  const ankheg = cloneMonster('Ankheg');
  const wasp = cloneMonster('Giant Wasp');

  const ankhegSnapshot = buildSnapshotForCreature(ankheg, 'Ankheg Team', {
    staminaPolicy: 'spendToZero',
    preferDualStrike: true,
  });
  const waspSnapshot = buildSnapshotForCreature(wasp, 'Wasp Team', {
    staminaPolicy: 'spendNone',
  });

  const scenario = CombatScenario.fromSnapshots([
    { name: 'Ankheg Team', members: [ankhegSnapshot] },
    { name: 'Wasp Team', members: [waspSnapshot] },
  ]);

  const firstState = scenario.initializeFightState(false, 42);
  expect(firstState.snapshots[ankhegSnapshot.id].simHints).toEqual({
    staminaPolicy: 'spendToZero',
    preferDualStrike: true,
  });
  expect(firstState.snapshots[waspSnapshot.id].simHints).toEqual({
    staminaPolicy: 'spendNone',
  });

  const run1 = scenario.simulate(25, { seed: 42 });
  const run2 = scenario.simulate(25, { seed: 42 });
  expect(run1).toEqual(run2);
  expect(run1.winRates['Ankheg Team']).toBe(100);
});

it('records turnsPercentiles, drawRate, and reconciles per-combatant and per-ability DPR to team DPR', () => {
  const ankheg = cloneMonster('Ankheg');
  const wasp1 = cloneMonster('Giant Wasp');
  const wasp2 = cloneMonster('Giant Wasp');

  const scenario = CombatScenario.fromSnapshots([
    { name: 'Ankheg Team', members: [buildSnapshotForCreature(ankheg, 'Ankheg Team')] },
    {
      name: 'Wasp Team',
      members: [
        buildSnapshotForCreature(wasp1, 'Wasp Team'),
        buildSnapshotForCreature(wasp2, 'Wasp Team'),
      ],
    },
  ]);

  const result = scenario.simulate(25, { seed: 7 });
  expect(result.turnsPercentiles).toBeDefined();
  const p = result.turnsPercentiles!;
  expect(p.min).toBeGreaterThanOrEqual(1);
  expect(p.min).toBeLessThanOrEqual(p.median);
  expect(p.median).toBeLessThanOrEqual(p.p90);
  expect(p.p90).toBeLessThanOrEqual(p.max);
  expect(result.drawRate).toBe(0);

  for (const teamName of ['Ankheg Team', 'Wasp Team']) {
    const teamDpr = result.averageDprByTeam![teamName];
    expect(teamDpr.totalDamage).toBeCloseTo(sumAdditiveDpr(teamDpr), 6);

    const combatantSum = Object.values(result.averageDprByCombatant![teamName]).reduce(
      (acc, d) => acc + d.totalDamage,
      0,
    );
    expect(combatantSum).toBeCloseTo(teamDpr.totalDamage, 6);

    const abilitySum = Object.values(result.averageDprByAbility![teamName]).reduce(
      (acc, d) => acc + d.totalDamage,
      0,
    );
    expect(abilitySum).toBeCloseTo(teamDpr.totalDamage, 6);
  }
});

it('separates dotDamage, zoneDamage, delayedDamage from extraFlat and records retaliation DPR', () => {
  const attacker = cloneMonster('Ankheg');
  const defender = cloneMonster('Giant Wasp');

  const attackerSnap = {
    ...buildSnapshotForCreature(attacker, 'Attackers'),
    maxHp: 500,
    injuryPoint: 250,
    actions: [
      {
        ...buildSnapshotForCreature(attacker, 'Attackers').actions[0],
        name: 'Claw',
        damageDice: DicePool.xdy(1, 4),
        accuracyModifier: 20,
      },
    ],
  };
  const defenderSnap = {
    ...buildSnapshotForCreature(defender, 'Defenders'),
    maxHp: 500,
    injuryPoint: 250,
    hooks: [
      {
        trigger: 'onBeingHit' as const,
        effect: {
          kind: 'retaliate' as const,
          damageDice: DicePool.xdy(1, 4),
          damageFlat: 5,
        },
      },
    ],
  };

  const scenario = CombatScenario.fromSnapshots([
    { name: 'Attackers', members: [attackerSnap] },
    { name: 'Defenders', members: [defenderSnap] },
  ]);
  const state = scenario.initializeFightState(false, 99);

  // Seed a delayed effect triggered on attacker's turn end.
  state.delayedEffects.push({
    entryId: 'delay-1',
    sourceId: attackerSnap.id,
    sourceTeamName: 'Attackers',
    targetId: defenderSnap.id,
    turnsRemaining: 1,
    tickOn: 'source_turn_end',
    flat: 7,
    sourceBucket: 'extraFlat',
  });

  // Seed a zone DoT owned by attacker damaging defender on attacker's turn end.
  state.zones.push({
    zoneId: 'zone-1',
    name: 'Acid Pool',
    sourceId: attackerSnap.id,
    teamName: 'Attackers',
    kind: 'hazard',
    targetScope: 'all_enemies',
    sustainedOrAttuned: false,
    dotFlat: 9,
    hooks: [],
  });

  // Seed a burn DoT on defender sourced by attacker (ticks on defender's turn end).
  applyEffect(state, defenderSnap.id, {
    instanceId: 'dot-1',
    effectId: 'burn',
    sourceKey: 'dot-burn',
    sourceId: attackerSnap.id,
    duration: 'fixed',
    durationRemaining: 2,
    dotDice: DicePool.flat(11),
  });

  executeTeamTurn('Attackers', state);
  executeTeamTurn('Defenders', state);

  const atkStats = state.teamStats['Attackers'];
  expect(atkStats.dpr.delayedDamage).toBe(7);
  expect(atkStats.dpr.zoneDamage).toBe(9);
  expect(atkStats.dpr.dotDamage).toBe(11);
  expect(atkStats.dpr.extraFlat).toBe(0);
  expect(atkStats.dpr.totalDamage).toBeCloseTo(sumAdditiveDpr(atkStats.dpr), 6);
  expect(atkStats.dprByAbility['delayed'].delayedDamage).toBe(7);
  expect(atkStats.dprByAbility['zone:Acid Pool'].zoneDamage).toBe(9);
  expect(atkStats.dprByAbility['dot:burn'].dotDamage).toBe(11);
  expect(atkStats.dprByCombatant[attackerSnap.id].totalDamage).toBeCloseTo(
    atkStats.dpr.totalDamage,
    6,
  );

  // Retaliation DPR should be recorded on Defenders under 'retaliate'.
  const defStats = state.teamStats['Defenders'];
  expect(defStats.dprByAbility['retaliate']).toBeDefined();
  expect(defStats.dprByAbility['retaliate'].totalDamage).toBeGreaterThanOrEqual(0);
  expect(defStats.dpr.totalDamage).toBeCloseTo(sumAdditiveDpr(defStats.dpr), 6);
});

it('reports non-zero drawRate when fights hit the 100-round cap', () => {
  const a = cloneMonster('Ankheg');
  const b = cloneMonster('Ankheg');
  const baseA = buildSnapshotForCreature(a, 'Team A');
  const baseB = buildSnapshotForCreature(b, 'Team B');

  const unkillableA = {
    ...baseA,
    maxHp: 100_000,
    injuryPoint: 50_000,
  };
  const unkillableB = {
    ...baseB,
    maxHp: 100_000,
    injuryPoint: 50_000,
  };

  const scenario = CombatScenario.fromSnapshots([
    { name: 'Team A', members: [unkillableA] },
    { name: 'Team B', members: [unkillableB] },
  ]);
  const result = scenario.simulate(2, { seed: 1 });
  expect(result.averageTurns).toBe(100);
  expect(result.drawRate).toBe(100);
});

it('tracks per-combatant-turn damage variance (CV%) and standard action counts', () => {
  const a = cloneMonster('Ankheg');
  const b = cloneMonster('Ankheg');
  const scenario = CombatScenario.fromSnapshots([
    { name: 'Team A', members: [buildSnapshotForCreature(a, 'Team A')] },
    { name: 'Team B', members: [buildSnapshotForCreature(b, 'Team B')] },
  ]);
  const result = scenario.simulate(25, { seed: 7 });

  const statsA = result.damageVarianceByTeam?.['Team A'];
  expect(statsA).toBeDefined();
  expect(statsA!.turns).toBeGreaterThan(0);
  expect(statsA!.mean).toBeGreaterThanOrEqual(0);
  expect(statsA!.stdDev).toBeGreaterThanOrEqual(0);
  const expectedCv = statsA!.mean > 0 ? (statsA!.stdDev / statsA!.mean) * 100 : 0;
  expect(statsA!.cvPct).toBeCloseTo(expectedCv, 6);

  const actionsA = result.standardActionCountsByTeam?.['Team A'];
  expect(actionsA).toBeDefined();
  const totalActions = Object.values(actionsA!).reduce((sum, count) => sum + count, 0);
  expect(totalActions).toBeGreaterThan(0);

  const accA = result.standardActionHitRates?.['Team A'];
  expect(accA).toBeDefined();
  expect(accA!).toBeGreaterThanOrEqual(0);
  expect(accA!).toBeLessThanOrEqual(100);
});

it('merges compiled archetype Sneak Attack onto Rogue 11 with unaware_or_ally extra dice and no unconditional 2x globalMult', () => {
  const rogue = stock.getCharacter('Rogue 11');
  expect(rogue).not.toBeNull();
  const snap = buildSnapshotForCreature(rogue!, 'Party');
  const sneak = snap.actions.find((a) => a.name === 'Sneak Attack');
  expect(sneak?.kind).toBe('attack');
  if (sneak?.kind === 'attack') {
    expect(sneak.rank).toBe(4);
    expect(sneak.provenance).toBe('compiled');
    expect(sneak.powerMultiplier).toBe(0.5);
    expect(sneak.weaponMultiplier).toBe(2);
    expect(sneak.globalMultiplier).toBe(1);
    expect(sneak.extraDamageDice.toString()).toBe('1d10');
    expect(sneak.extraDamageRequires).toBe('unaware_or_ally');
  }
});

it('replaces Parent ability when compiled Parent (Variant) actions exist', () => {
  const creature = createCreature('Variant Tester');
  creature.addWeapon('dagger');
  creature.addActiveAbility({
    name: 'Adaptive Blow',
    usageTime: 'standard',
    kind: 'maneuver',
    isMagical: false,
    rank: 2,
    effect: 'Make a strike.',
    roles: [],
  });
  const compiledVariant: CompiledActionIR = {
    kind: 'attack',
    unitKey: 'maneuver:adaptive_blow',
    name: 'Adaptive Blow',
    sourceKind: 'maneuver',
    rank: 2,
    isMagical: false,
    defenses: ['armor_defense'],
    powerMultiplier: 0.5,
    usageTime: 'standard',
    options: {
      isStrike: true,
      variantChoices: [
        { label: 'Keen', addTag: 'keen' },
        { label: 'Impact', addTag: 'impact' },
      ],
    },
    hooks: [],
  };

  const snap = buildSnapshotForCreature(creature, 'Party', undefined, [compiledVariant]);
  expect(snap.actions.some((a) => a.name === 'Adaptive Blow')).toBe(false);
  expect(snap.actions.some((a) => a.name === 'Adaptive Blow (Keen)')).toBe(true);
  expect(snap.actions.some((a) => a.name === 'Adaptive Blow (Impact)')).toBe(true);
});

it('reports provenance compiled for tryCompileAttackAction and legacy for fallback-only abilities', () => {
  const creature = createCreature('Provenance Tester');
  creature.addWeapon('dagger');
  const weapons = buildWeaponSnapshots(creature);

  const compiledSpec = adaptActiveAbilityToActionSpec(
    {
      name: 'Clean Strike',
      usageTime: 'standard',
      kind: 'maneuver',
      isMagical: false,
      rank: 1,
      effect: 'Make a strike.',
      roles: [],
    },
    creature,
    weapons,
  );
  expect(compiledSpec?.provenance).toBe('compiled');

  const fallbackSpec = adaptActiveAbilityToActionSpec(
    {
      name: 'Mystery Bash',
      usageTime: 'standard',
      kind: 'maneuver',
      isMagical: false,
      rank: 1,
      effect: 'A bespoke ability that cannot be compiled strictly.',
      attack: {
        targeting: 'One creature vs Armor Defense',
        hit: '2d6 damage',
      },
      roles: [],
    },
    creature,
    weapons,
  );
  expect(fallbackSpec?.provenance).toBe('legacy');
});

it('hydrates compiled attack metadata via enrichCompiledAttackFromAbility', () => {
  const creature = createCharacter('Enrich Tester', 11, 'fighter'); // rank 4 -> excessRank 2 for rank 2 ability
  creature.addWeapon('dagger');
  creature.addWeapon('broadsword');
  const weapons = buildWeaponSnapshots(creature);

  const baseSpec: AttackActionSpec = {
    kind: 'attack',
    unitKey: 'maneuver:test_enrich',
    name: 'Test Enrich',
    usageTime: 'standard',
    cooldown: 0,
    staminaCost: 0,
    isMagical: false,
    tags: [],
    rank: 2,
    hooks: [],
    provenance: 'compiled',
    sourceKind: 'maneuver',
    isBrawling: false,
    isStrike: false,
    isRanged: false,
    isProjectile: false,
    defenses: ['armor_defense'],
    areaRank: null,
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: 0,
    critAccuracyBonus: 0,
    damageDice: DicePool.xdy(1, 4),
    weaponMultiplier: 1,
    globalMultiplier: 1,
    powerMultiplier: 0,
    extraDamageDice: DicePool.empty(),
    extraDamageFlat: 0,
    isIndirectDamage: false,
    isSubdual: false,
    halfOnMiss: false,
    impactMissThreshold: 0,
    sweepingCount: 0,
    debuffsToApply: [],
  };

  const enrichedAcc = enrichCompiledAttackFromAbility(
    baseSpec,
    {
      name: 'Test Enrich',
      usageTime: 'standard',
      kind: 'maneuver',
      isMagical: false,
      rank: 2,
      scaling: 'accuracy',
      tags: ['Brawling'],
      weapon: 'broadsword',
      effect: 'Deals \\damageranktwo damage.',
      roles: [],
    },
    creature,
    weapons,
  );
  expect(enrichedAcc.scalingAccuracyBonus).toBe(2);
  expect(enrichedAcc.isBrawling).toBe(true);
  expect(enrichedAcc.tags).toEqual(['Brawling']);
  expect(enrichedAcc.weaponBinding).toBe('explicit');
  expect(enrichedAcc.weaponIndex).toBe(weapons.findIndex((w) => w.name === 'broadsword'));
  expect(enrichedAcc.damageDice.toString()).not.toBe('1d4');

  const enrichedDmg = enrichCompiledAttackFromAbility(
    baseSpec,
    {
      name: 'Test Enrich',
      usageTime: 'standard',
      kind: 'maneuver',
      isMagical: false,
      rank: 2,
      scaling: 'damage',
      effect: 'Hits hard.',
      roles: [],
    },
    creature,
    weapons,
  );
  expect(enrichedDmg.extraDamageFlat).toBe(4);
});

it('does not let synthetic :natural_weapon overlay suppress an unrelated creature ability', () => {
  const creature = createCreature('Overlay Tester');
  creature.addActiveAbility({
    name: 'Claw',
    usageTime: 'standard',
    kind: 'maneuver',
    isMagical: false,
    rank: 1,
    attack: {
      targeting: 'One creature vs Armor Defense',
      hit: '1d6 damage',
    },
    effect: 'Natural claw attack.',
    roles: [],
  });
  const overlaySpell: CompiledActionIR = {
    kind: 'self_buff',
    unitKey: 'spell:beast_form',
    name: 'Beast Form',
    sourceKind: 'spell',
    usageTime: 'standard',
    durationType: 'attune',
    targetScope: 'self',
    effects: [],
    naturalWeaponOverlay: {
      name: 'Claw',
      damageDice: DicePool.xdy(2, 6),
      powerMultiplier: 0.5,
      tags: [],
    },
  };

  const snap = buildSnapshotForCreature(creature, 'Party', undefined, [overlaySpell]);
  const clawActions = snap.actions.filter((a) => a.name === 'Claw');
  expect(clawActions).toHaveLength(2);
  expect(clawActions.some((a) => a.unitKey === 'spell:beast_form:natural_weapon')).toBe(true);
  expect(clawActions.some((a) => a.provenance === 'legacy')).toBe(true);
});
