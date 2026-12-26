import { expect, it } from 'vitest';
import { createCreature } from '@src/combat/combat_scenario';
import {
  removeDebuffs,
  handleEndOfTurn,
  calculateHitDegree,
  applyDamageAndEffects,
} from './combat_turn';
import { FightState } from '@src/combat/combat_scenario';
import { Creature } from '@src/character_sheet/creature';
import { SimulatorReadyAttack } from '@src/abilities/active_abilities';

it('removeDebuffs removes specified number of debuffs', () => {
  const creature = createCreature('Test Creature');
  const state: Partial<FightState> = {
    debuffs: {
      [creature.id]: [
        { type: 'dazed', sourceId: 'source', duration: 'condition' },
        { type: 'poisoned', sourceId: 'source', duration: 'condition' },
        { type: 'blinded', sourceId: 'source', duration: 'condition' },
      ],
    },
    verbose: false,
    round: 1,
  };

  removeDebuffs(creature, state as FightState, 2);

  expect(state.debuffs![creature.id].length, 'Should have 1 debuff left').toBe(1);
  expect(state.debuffs![creature.id][0].type, 'Remaining debuff should be the last one').toBe(
    'blinded',
  );
});

it('removeDebuffs handles removing more debuffs than present', () => {
  const creature = createCreature('Test Creature');
  const state: Partial<FightState> = {
    debuffs: {
      [creature.id]: [{ type: 'dazed', sourceId: 'source', duration: 'condition' }],
    },
    verbose: false,
    round: 1,
  };

  removeDebuffs(creature, state as FightState, 5);

  expect(state.debuffs![creature.id].length, 'Should have 0 debuffs left').toBe(0);
});

it('handleEndOfTurn expires brief conditions applied by attacker', () => {
  const attacker = createCreature('Attacker');
  const target = createCreature('Target');
  const state: Partial<FightState> = {
    debuffs: {
      [target.id]: [
        { type: 'dazed', sourceId: attacker.id, durationRemaining: 1 },
        { type: 'poisoned', sourceId: 'other', durationRemaining: 1 },
        { type: 'blinded', sourceId: attacker.id, durationRemaining: 2 },
      ],
    },
    aliveMembersByTeam: {
      'Team A': [attacker],
      'Team B': [target],
    },
    verbose: false,
    round: 1,
  };

  handleEndOfTurn(attacker, state as FightState);

  const targetDebuffs = state.debuffs![target.id];
  expect(targetDebuffs.length, 'Should have 2 debuffs left').toBe(2);

  // Dazed should be removed (duration was 1 -> 0)
  expect(
    targetDebuffs.some((c) => c.type === 'dazed'),
    'Dazed should be removed',
  ).toBeFalsy();

  // Poisoned should remain (sourceId was 'other')
  expect(
    targetDebuffs.some((c) => c.type === 'poisoned'),
    'Poisoned should remain',
  ).toBeTruthy();
  expect(
    targetDebuffs.find((c) => c.type === 'poisoned')!.durationRemaining,
    'Poisoned duration should not change',
  ).toBe(1);

  // Blinded should remain (duration was 2 -> 1)
  expect(
    targetDebuffs.some((c) => c.type === 'blinded'),
    'Blinded should remain',
  ).toBeTruthy();
  expect(
    targetDebuffs.find((c) => c.type === 'blinded')!.durationRemaining,
    'Blinded duration should be decremented',
  ).toBe(1);
});

it('calculateHitDegree returns correct hit degree', () => {
  const attacker = createCreature('Attacker');
  attacker.setProperties({ accuracy: 5 });

  const defender = createCreature('Defender');
  defender.setProperties({ armor_defense: 10 });

  const attack: Partial<SimulatorReadyAttack> = {
    name: 'Test Attack',
    defenses: ['armor_defense'],
    accuracyModifier: 0,
    cooldown: 0,
    halfOnMiss: false,
    usageTime: 'standard',
    areaRank: null,
  };

  const originalRandom = Math.random;

  // Case 1: Miss (Roll 1 -> total 6 < 10)
  Math.random = () => 0.0; // Roll 1
  let result = calculateHitDegree(
    attacker,
    defender,
    attack as SimulatorReadyAttack,
    {} as FightState,
  );
  expect(result.degree, 'Should miss').toBe('Miss');

  // Case 2: Hit (Roll 5 -> total 10 >= 10)
  Math.random = () => 0.4; // Roll 5 (0.4 * 10 = 4, floor is 4 + 1 = 5)
  result = calculateHitDegree(attacker, defender, attack as SimulatorReadyAttack, {} as FightState);
  expect(result.degree, 'Should hit').toBe('Hit');

  // Case 3: Crit (Roll 10 + 5 -> total 20 >= 20)
  let rollCount = 0;
  Math.random = () => {
    rollCount++;
    if (rollCount === 1) {
      return 0.99;
    } // Roll 10
    return 0.4; // Roll 5
  };
  result = calculateHitDegree(attacker, defender, attack as SimulatorReadyAttack, {} as FightState);
  expect(result.degree, 'Should crit on exploding roll').toBe('Crit');

  Math.random = originalRandom;
});

it('applyDamageAndEffects reduces HP and handles death', () => {
  const target = createCreature('Target');
  target.setProperties({ hit_points: 10 });

  const state: Partial<FightState> = {
    hp: { [target.id]: 10 },
    aliveMembersByTeam: {
      'Team A': [target],
    },
    memberToTeam: {
      [target.id]: { name: 'Team A', members: [target] },
    },
    debuffs: {},
    verbose: false,
    round: 1,
  };

  const dummyAttack: Partial<SimulatorReadyAttack> = {};
  const dummyAttacker: Partial<Creature> = { id: 'attacker' };

  applyDamageAndEffects(
    target,
    5,
    'Hit',
    dummyAttack as SimulatorReadyAttack,
    state as FightState,
    dummyAttacker as Creature,
  );
  expect(state.hp![target.id], 'HP should be reduced').toBe(5);
  expect(state.aliveMembersByTeam!['Team A'].length, 'Target should still be alive').toBe(1);

  applyDamageAndEffects(
    target,
    5,
    'Hit',
    dummyAttack as SimulatorReadyAttack,
    state as FightState,
    dummyAttacker as Creature,
  );
  expect(state.hp![target.id], 'HP should be 0').toBe(0);
  expect(
    state.aliveMembersByTeam!['Team A'].length,
    'Target should be dead and removed from team',
  ).toBe(0);
});

it('applyDamageAndEffects applies debuffs and updates stats', () => {
  const target = createCreature('Target');
  target.setProperties({ hit_points: 10, armor_defense: 10 });

  const state: Partial<FightState> = {
    hp: { [target.id]: 10 },
    aliveMembersByTeam: {
      'Team A': [target],
    },
    memberToTeam: {
      [target.id]: { name: 'Team A', members: [target] },
    },
    debuffs: {},
    verbose: false,
    round: 1,
  };

  const attack: Partial<SimulatorReadyAttack> = {
    debuffsToApply: [{ type: 'dazed', duration: 'condition' }],
  };
  const attacker: Partial<Creature> = { id: 'attacker' };

  applyDamageAndEffects(
    target,
    0,
    'Hit',
    attack as SimulatorReadyAttack,
    state as FightState,
    attacker as Creature,
  );

  expect(state.debuffs![target.id], 'Should have debuffs for target').toBeTruthy();
  expect(state.debuffs![target.id].length, 'Should have 1 debuff').toBe(1);
  expect(state.debuffs![target.id][0].type, 'Debuff should be dazed').toBe('dazed');

  const updatedProps = target
    .getSheetForTesting()
    .getPropertyValues(['armor_defense_debuff_modifier']);
  expect(
    updatedProps.armor_defense_debuff_modifier,
    'Armor defense debuff modifier should be -2',
  ).toBe(-2);
});
