import { beforeEach, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { createCreature, createScenario, createTeam } from '@src/combat/combat_scenario';
import {
  applyDamageAndEffects,
  calculateHitDegree,
  executeAttackerAction,
  handleCreatureDeath,
  handleEndOfTurn,
  removeDebuffs,
  resolveAttack,
  triggerShortRestHooks,
} from '@src/combat/combat_turn';
import type {
  AttackActionSpec,
  CombatantSnapshot,
  FightState,
  HealActionSpec,
  SelfBuffActionSpec,
} from '@src/combat/combat_types';
import { queueDelayedDamage } from '@src/combat/delayed_effects';
import { applyEffect } from '@src/combat/effects';
import { spawnZone } from '@src/combat/zones';
import { DicePool } from '@src/core_mechanics/dice_pool';

beforeEach(() => {
  clearAllCharacterSheets();
});

function makeAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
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

it('handleEndOfTurn triggers delayed fireball on turn 2 and drops cleanly on target death', () => {
  const caster = createCreature('Caster');
  const target = createCreature('Target', (c) => {
    c.setProperties({ hit_points: 30 });
  });
  const state = makeSimpleState([caster], [target]);
  const initialHp = state.combatants[target.id].hp;

  queueDelayedDamage(state, {
    sourceId: caster.id,
    sourceTeamName: 'Team A',
    targetId: target.id,
    turnsRemaining: 2,
    tickOn: 'source_turn_end',
    flat: 12,
    sourceBucket: 'misc',
  });

  // Turn 1: should not trigger yet.
  handleEndOfTurn(caster.id, state);
  expect(state.combatants[target.id].hp, 'Delayed damage should not fire on turn 1').toBe(
    initialHp,
  );
  expect(state.delayedEffects.length, 'Delayed entry should remain queued after turn 1').toBe(1);

  // Turn 2: fires for 12 damage.
  handleEndOfTurn(caster.id, state);
  expect(state.combatants[target.id].hp, 'Delayed fireball should deal 12 damage on turn 2').toBe(
    initialHp - 12,
  );
  expect(state.delayedEffects.length, 'Delayed entry should be cleared after firing').toBe(0);

  // Now queue another delayed effect and kill the target before it fires.
  queueDelayedDamage(state, {
    sourceId: caster.id,
    sourceTeamName: 'Team A',
    targetId: target.id,
    turnsRemaining: 1,
    tickOn: 'source_turn_end',
    flat: 10,
    sourceBucket: 'misc',
  });
  handleCreatureDeath(target.id, state);
  expect(state.delayedEffects.length, 'Target death should clear queued delayed effects').toBe(0);
  expect(() => handleEndOfTurn(caster.id, state)).not.toThrow();
});

it('enraged forces standard attack while still allowing minor self_buff', () => {
  const berserker = createCreature('Berserker', (c) => {
    c.setProperties({ accuracy: 10, hit_points: 40 });
  });
  const enemy = createCreature('Enemy', (c) => {
    c.setProperties({ hit_points: 40, armor_defense: 10 });
  });
  const state = makeSimpleState([berserker], [enemy]);

  const minorBuff: SelfBuffActionSpec = {
    kind: 'self_buff',
    name: 'Battle Focus',
    usageTime: 'minor',
    cooldown: 0,
    staminaCost: 0,
    isMagical: false,
    tags: [],
    rank: 1,
    hooks: [],
    sourceKind: 'maneuver',
    effectsToApply: [{ effectId: 'focused', duration: 'condition' }],
  };
  const standardHeal: HealActionSpec = {
    kind: 'heal',
    name: 'Second Wind',
    usageTime: 'standard',
    cooldown: 0,
    staminaCost: 0,
    isMagical: false,
    tags: [],
    rank: 1,
    hooks: [],
    sourceKind: 'maneuver',
    flat: 20,
    removeVitalWounds: 1,
    targetScope: 'self',
  };
  const strike = makeAction({
    name: 'Rage Strike',
    isStrike: true,
    damageDice: DicePool.flat(5),
  });

  state.combatants[berserker.id].hp = 10;
  state.combatants[berserker.id].vitalWounds.wounds.push('accuracy_minus_1');
  const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
  snapshots[berserker.id] = {
    ...snapshots[berserker.id],
    actions: [minorBuff, standardHeal, strike],
  };

  applyEffect(state, berserker.id, {
    instanceId: 'enraged-1',
    effectId: 'enraged',
    sourceKey: 'enraged',
    sourceId: enemy.id,
    duration: 'condition',
  });

  executeAttackerAction(berserker.id, 'Team A', state);

  expect(
    state.combatants[berserker.id].effects.some((e) => e.effectId === 'focused'),
    'Minor self_buff should still execute while enraged',
  ).toBe(true);
  expect(
    state.combatants[berserker.id].hp,
    'Standard heal should be suppressed by enraged when a standard attack exists',
  ).toBe(10);
  expect(
    state.combatants[enemy.id].hp,
    'Standard attack should have been executed against the enemy',
  ).toBeLessThan(state.snapshots[enemy.id].maxHp);
});

it('heal action restores HP and fires onHeal hook payloads', () => {
  const cleric = createCreature('Cleric', (c) => {
    c.setProperties({ hit_points: 40 });
  });
  const enemy = createCreature('Enemy', (c) => {
    c.setProperties({ hit_points: 40 });
  });
  const state = makeSimpleState([cleric], [enemy]);

  const healAction: HealActionSpec = {
    kind: 'heal',
    name: 'Mend Wounds',
    usageTime: 'standard',
    cooldown: 0,
    staminaCost: 0,
    isMagical: true,
    tags: [],
    rank: 1,
    hooks: [],
    sourceKind: 'spell',
    flat: 12,
    targetScope: 'self',
  };

  state.combatants[cleric.id].hp = 15;
  const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
  snapshots[cleric.id] = {
    ...snapshots[cleric.id],
    actions: [healAction],
    hooks: [
      {
        trigger: 'onHeal',
        effect: { kind: 'modify_speed', delta: 5, duration: 'condition' },
      },
    ],
  };

  executeAttackerAction(cleric.id, 'Team A', state);

  expect(state.combatants[cleric.id].hp, 'Heal should restore 12 HP').toBe(27);
  expect(
    state.combatants[cleric.id].speedDelta,
    'onHeal hook should apply speed delta when HP is restored',
  ).toBe(5);
});

it('barrier zone absorbs attack damage before target HP decreases and triggerShortRestHooks runs', () => {
  const attacker = createCreature('Attacker', (c) => {
    c.setProperties({ accuracy: 20 });
  });
  const defender = createCreature('Defender', (c) => {
    c.setProperties({ hit_points: 40, armor_defense: 10 });
  });
  const state = makeSimpleState([attacker], [defender]);

  spawnZone(state, state.snapshots[defender.id], {
    name: 'Aegis Wall',
    kind: 'barrier',
    targetScope: 'all_allies',
    sustainedOrAttuned: true,
    hp: 6,
    maxHp: 6,
    hooks: [],
  });

  const action = makeAction({
    name: 'Heavy Blow',
    damageDice: DicePool.flat(10),
    powerMultiplier: 0,
    halfOnMiss: true,
  });

  const initialHp = state.combatants[defender.id].hp;
  resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

  // With accuracy 20 vs defense 10, attack hits or crits for >= 10 damage.
  // Barrier absorbs 6, so HP loss is 6 less than total damage dealt.
  const totalDpr = state.teamStats['Team A'].dpr.totalDamage;
  expect(totalDpr, 'Attack should deal at least 10 damage').toBeGreaterThanOrEqual(10);
  expect(state.zones.length, '6 HP barrier should be destroyed').toBe(0);
  expect(
    initialHp - state.combatants[defender.id].hp,
    'Defender HP loss should be reduced by barrier absorption',
  ).toBe(totalDpr - 6);

  // Smoke check for triggerShortRestHooks.
  const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
  snapshots[defender.id] = {
    ...snapshots[defender.id],
    hooks: [
      {
        trigger: 'onShortRest',
        effect: { kind: 'heal', flat: 5, self: true },
      },
    ],
  };
  const hpBeforeRest = state.combatants[defender.id].hp;
  const restResult = triggerShortRestHooks(state, defender.id);
  expect(restResult.heals.length, 'triggerShortRestHooks should dispatch onShortRest').toBe(1);
  expect(state.combatants[defender.id].hp, 'Short rest heal should restore 5 HP').toBe(
    Math.min(snapshots[defender.id].maxHp, hpBeforeRest + 5),
  );
});
