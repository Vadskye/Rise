import { beforeEach, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { createCreature, createScenario, createTeam } from '@src/combat/combat_scenario';
import {
  applyDamageAndEffects,
  calculateHitDegree,
  handleEndOfTurn,
  removeDebuffs,
} from '@src/combat/combat_turn';
import type { AttackActionSpec, FightState } from '@src/combat/combat_types';
import { DicePool } from '@src/core_mechanics/dice_pool';

beforeEach(() => {
  clearAllCharacterSheets();
});

function makeAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    name: 'Test Attack',
    usageTime: 'standard',
    isMagical: false,
    isBrawling: false,
    isStrike: false,
    isRanged: false,
    isProjectile: false,
    defenses: ['armor_defense'],
    areaRank: null,
    tags: [],
    rank: 1,
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: 0,
    critAccuracyBonus: 0,
    damageDice: DicePool.flat(0),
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
    cooldown: 0,
    staminaCost: 0,
    debuffsToApply: [],
    hooks: [],
    sourceKind: 'default',
    ...overrides,
  };
}

function makeSimpleState(
  teamA: ReturnType<typeof createCreature>[],
  teamB: ReturnType<typeof createCreature>[] = [],
): FightState {
  const teams = [createTeam('Team A', teamA)];
  if (teamB.length > 0) {
    teams.push(createTeam('Team B', teamB));
  }
  return createScenario(teams).initializeFightState(false, 42);
}

it('removeDebuffs removes specified number of condition effects', () => {
  const creature = createCreature('Test Creature');
  const state = makeSimpleState([creature]);
  state.combatants[creature.id].effects = [
    {
      instanceId: '1',
      effectId: 'dazed',
      sourceKey: 'dazed',
      sourceId: 'source',
      order: 1,
      duration: 'condition',
    },
    {
      instanceId: '2',
      effectId: 'sickened',
      sourceKey: 'sickened',
      sourceId: 'source',
      order: 2,
      duration: 'condition',
    },
    {
      instanceId: '3',
      effectId: 'dazzled',
      sourceKey: 'dazzled',
      sourceId: 'source',
      order: 3,
      duration: 'condition',
    },
  ];

  removeDebuffs(creature.id, state, 2);

  expect(state.combatants[creature.id].effects.length, 'Should have 1 effect left').toBe(1);
  expect(
    state.combatants[creature.id].effects[0].effectId,
    'Remaining effect should be the last one',
  ).toBe('dazzled');
});

it('removeDebuffs handles removing more debuffs than present', () => {
  const creature = createCreature('Test Creature');
  const state = makeSimpleState([creature]);
  state.combatants[creature.id].effects = [
    {
      instanceId: '1',
      effectId: 'dazed',
      sourceKey: 'dazed',
      sourceId: 'source',
      order: 1,
      duration: 'condition',
    },
  ];

  removeDebuffs(creature.id, state, 5);

  expect(state.combatants[creature.id].effects.length, 'Should have 0 effects left').toBe(0);
});

it('handleEndOfTurn expires brief conditions applied by attacker', () => {
  const attacker = createCreature('Attacker');
  const target = createCreature('Target');
  const state = makeSimpleState([attacker], [target]);
  state.combatants[target.id].effects = [
    {
      instanceId: '1',
      effectId: 'dazed',
      sourceKey: 'dazed',
      sourceId: attacker.id,
      order: 1,
      duration: 'fixed',
      durationRemaining: 1,
    },
    {
      instanceId: '2',
      effectId: 'sickened',
      sourceKey: 'sickened',
      sourceId: 'other',
      order: 2,
      duration: 'fixed',
      durationRemaining: 1,
    },
    {
      instanceId: '3',
      effectId: 'dazzled',
      sourceKey: 'dazzled',
      sourceId: attacker.id,
      order: 3,
      duration: 'fixed',
      durationRemaining: 2,
    },
  ];

  handleEndOfTurn(attacker.id, state);

  const targetEffects = state.combatants[target.id].effects;
  expect(targetEffects.length, 'Should have 2 effects left').toBe(2);
  expect(
    targetEffects.some((c) => c.effectId === 'dazed'),
    'Dazed should be removed',
  ).toBe(false);
  expect(
    targetEffects.some((c) => c.effectId === 'sickened'),
    'Sickened should remain',
  ).toBe(true);
  expect(
    targetEffects.find((c) => c.effectId === 'sickened')!.durationRemaining,
    'Sickened duration should not change',
  ).toBe(1);
  expect(
    targetEffects.some((c) => c.effectId === 'dazzled'),
    'Dazzled should remain',
  ).toBe(true);
  expect(
    targetEffects.find((c) => c.effectId === 'dazzled')!.durationRemaining,
    'Dazzled duration should be decremented',
  ).toBe(1);
});

it('calculateHitDegree returns correct hit degree and multi-crit count', () => {
  const attacker = createCreature('Attacker', (c) => {
    c.setProperties({ accuracy: 5 });
  });
  const defender = createCreature('Defender', (c) => {
    c.setProperties({ armor_defense: 10 });
  });
  const state = makeSimpleState([attacker], [defender]);
  const action = makeAction();

  // Case 1: Miss (Roll 1 -> total 6 < 10)
  let result = calculateHitDegree(attacker.id, defender.id, action, state, {
    rolls: [1],
    total: 1,
    explosions: 0,
    explosionBonus: 0,
  });
  expect(result.degree, 'Should miss').toBe('Miss');
  expect(result.critCount).toBe(0);

  // Case 2: Hit (Roll 5 -> total 10 >= 10)
  result = calculateHitDegree(attacker.id, defender.id, action, state, {
    rolls: [5],
    total: 5,
    explosions: 0,
    explosionBonus: 0,
  });
  expect(result.degree, 'Should hit').toBe('Hit');
  expect(result.critCount).toBe(0);

  // Case 3: Crit (Roll 10 + 5 -> total 20 >= 20)
  result = calculateHitDegree(attacker.id, defender.id, action, state, {
    rolls: [10, 5],
    total: 15,
    explosions: 1,
    explosionBonus: 5,
  });
  expect(result.degree, 'Should crit on exploding roll').toBe('Crit');
  expect(result.critCount).toBe(1);

  // Case 4: Multi-crit (Roll 10 + 10 + 5 -> total 30 >= 30)
  result = calculateHitDegree(attacker.id, defender.id, action, state, {
    rolls: [10, 10, 5],
    total: 25,
    explosions: 2,
    explosionBonus: 15,
  });
  expect(result.degree, 'Should multi-crit').toBe('Crit');
  expect(result.critCount).toBe(2);
});

it('applyDamageAndEffects reduces HP and defeats monsters at HP <= 0', () => {
  const attacker = createCreature('Attacker');
  const target = createCreature('Target', (c) => {
    c.setProperties({ base_class: 'brute', hit_points: 10 });
  });
  const state = makeSimpleState([target], [attacker]);
  const action = makeAction();

  applyDamageAndEffects(target.id, 5, 'Hit', action, state, attacker.id);
  expect(state.combatants[target.id].hp, 'HP should be reduced').toBe(5);
  expect(state.aliveIdsByTeam['Team A'].length, 'Target should still be alive').toBe(1);

  applyDamageAndEffects(target.id, 5, 'Hit', action, state, attacker.id);
  expect(state.combatants[target.id].hp, 'HP should be 0').toBe(0);
  expect(
    state.aliveIdsByTeam['Team A'].length,
    'Target should be defeated and removed from team',
  ).toBe(0);
});

it('applyDamageAndEffects records debuffs in FightState without mutating character sheet', () => {
  const attacker = createCreature('Attacker', (c) => {
    c.setProperties({ accuracy: 5 });
  });
  const target = createCreature('Target', (c) => {
    c.setProperties({ hit_points: 10, armor_defense: 10 });
  });
  const state = makeSimpleState([target], [attacker]);
  const action = makeAction({
    debuffsToApply: [{ type: 'dazed', duration: 'condition' }],
  });

  applyDamageAndEffects(target.id, 0, 'Hit', action, state, attacker.id);

  const targetEffects = state.combatants[target.id].effects;
  expect(targetEffects.length, 'Should have 1 effect in FightState').toBe(1);
  expect(targetEffects[0].effectId, 'Effect should be dazed').toBe('dazed');

  // Verify zero mutation of the character sheet.
  const sheetProps = target
    .getSheetForTesting()
    .getPropertyValues(['armor_defense_debuff_modifier']);
  expect(
    sheetProps.armor_defense_debuff_modifier,
    'Character sheet should NOT be mutated during combat',
  ).toBeUndefined();

  // Verify dazed applies -2 defense penalty inside FightState resolution.
  const hitResult = calculateHitDegree(attacker.id, target.id, makeAction(), state, {
    rolls: [3],
    total: 3,
    explosions: 0,
    explosionBonus: 0,
  });
  expect(
    hitResult.effectiveDefense,
    'Dazed should reduce effective defense by 2 in FightState',
  ).toBe(8);
  expect(hitResult.degree, 'Total 8 vs effective defense 8 should hit').toBe('Hit');
});
