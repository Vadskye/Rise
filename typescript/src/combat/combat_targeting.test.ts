import { beforeEach, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { createCreature, createScenario, createTeam } from '@src/combat/combat_scenario';
import { selectTarget } from '@src/combat/combat_targeting';

beforeEach(() => {
  clearAllCharacterSheets();
});

it('Target Selection: Ordered', () => {
  const attacker = createCreature('Attacker');
  attacker.targetPreference = 'Ordered';

  const target1 = createCreature('Target 1');
  const target2 = createCreature('Target 2');

  const scenario = createScenario([
    createTeam('Ally', [attacker]),
    createTeam('Enemy', [target1, target2]),
  ]);
  const selected = selectTarget(
    attacker.id,
    [target1.id, target2.id],
    scenario.initializeFightState(false, 1),
  );

  expect(selected, 'Should select the first target in the list').toBe(target1.id);
});

it('Target Selection: Vulnerable (Defense)', () => {
  const attacker = createCreature('Attacker');
  attacker.targetPreference = 'Vulnerable';

  const tank = createCreature('Tank');
  tank.setProperties({ armor_defense: 25, hit_points: 100 });

  const squishy = createCreature('Squishy');
  squishy.setProperties({ armor_defense: 10, hit_points: 100 });

  const scenario = createScenario([
    createTeam('Ally', [attacker]),
    createTeam('Enemy', [tank, squishy]),
  ]);
  const selected = selectTarget(
    attacker.id,
    [tank.id, squishy.id],
    scenario.initializeFightState(false, 1),
  );

  expect(selected, 'Should select the target with the lowest defense').toBe(squishy.id);
});

it('Target Selection: Vulnerable (HP Tie-break)', () => {
  const attacker = createCreature('Attacker');
  attacker.targetPreference = 'Vulnerable';

  const target1 = createCreature('Target 1');
  target1.setProperties({ armor_defense: 15, hit_points: 100 });

  const target2 = createCreature('Target 2');
  target2.setProperties({ armor_defense: 15, hit_points: 50 });

  const scenario = createScenario([
    createTeam('Ally', [attacker]),
    createTeam('Enemy', [target1, target2]),
  ]);
  const state = scenario.initializeFightState(false, 1);
  state.combatants[target1.id].hp = 100;
  state.combatants[target2.id].hp = 50;

  const selected = selectTarget(attacker.id, [target1.id, target2.id], state);

  expect(selected, 'Should select the target with the lowest HP when defenses are equal').toBe(
    target2.id,
  );
});

it('Target Selection: Random', () => {
  const attacker = createCreature('Attacker');
  attacker.targetPreference = 'Random';

  const targets = [];
  for (let i = 0; i < 10; i++) {
    targets.push(createCreature(`Target ${i}`));
  }
  const targetIds = targets.map((t) => t.id);

  const scenario = createScenario([createTeam('Ally', [attacker]), createTeam('Enemy', targets)]);
  const state = scenario.initializeFightState(false, 42);

  const selections = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const selected = selectTarget(attacker.id, targetIds, state);
    selections.add(selected);
  }

  expect(
    selections.size > 1,
    'Should eventually pick different targets with Random preference',
  ).toBeTruthy();
});
