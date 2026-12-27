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
  const result = scenario.simulate(50);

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
  const result = scenario.simulate(50);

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
  const result = scenario.simulate(50);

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
  const result = scenario.simulate(50);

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
  const result = scenario.simulate(50);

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
  const result = scenario.simulate(1);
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
  const result = scenario.simulate(100);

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
  const result = scenario.simulate(50);

  assertExpectedTurnsCount(result, 5);
  assertExpectedWinRate(result, 'Elite Frostweb Spider', 62);
  assertExpectedWinRate(result, 'Normal Frostweb Spiders', 38);
});

it('Characters with equipped weapons use weapon stats for accuracy and damage', () => {
  const barbarian = stock.getCharacter('Barbarian')!;
  const target = stock.getCharacter('Target Dummy')!;

  const team1 = createTeam('Barbarian Team', [barbarian]);
  const team2 = createTeam('Target Team', [target]);

  const scenario = createScenario([team1, team2]);
  const result = scenario.simulate(50);

  // Barbarian has 1 accuracy vs defense 1, which is 100% hit and 10% crit
  expect(result.averageHitRates['Barbarian Team'], 'Barbarian should hit 100% of the time').toBe(
    100,
  );
  // 1.1x hit damage per turn, 3 power, so 1d8+3 damage per hit. That's 8.25 damage per turn, which is 12.1 turns to kill.
  assertExpectedTurnsCount(result, 10.8);
});

// This is demonstrating correct behavior. Now that maneuver details are parsed, high level characters
// use the correct multipliers for their maneuvers.
it('High level characters use correct multipliers for maneuvers', () => {
  const barbarian = stock.getCharacter('Barbarian 20')!;
  const target = stock.getCharacter('Target Dummy 1000')!;

  const team1 = createTeam('Barbarian Team', [barbarian]);
  const team2 = createTeam('Target Team', [target]);

  const scenario = createScenario([team1, team2]);
  const result = scenario.simulate(50);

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

  const run1 = scenario.simulate(25, false, { seed: 42 });
  const run2 = scenario.simulate(25, false, { seed: 42 });
  expect(run1).toEqual(run2);
  expect(run1.winRates['Ankheg Team']).toBe(100);
});
