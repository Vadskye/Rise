import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { createCreature, createScenario, createTeam } from '@src/combat/combat_scenario';
import {
  applyDamageAndEffects,
  calculateHitDegree,
  checkVictory,
  CombatStepStatus,
  executeAttackerAction,
  executeTeamTurn,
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
  SeededRng,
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

function makeFixedRollRng(rolls: readonly number[]): SeededRng {
  let index = 0;
  return {
    next: () => 0.5,
    rollDie: (sides: number) => {
      const value = rolls[index] ?? rolls[rolls.length - 1] ?? 1;
      index++;
      return Math.min(sides, Math.max(1, value));
    },
    getState: () => index,
  };
}

describe('starter-build mini-slice extensions', () => {
  it('rerollMode lower keeps the lower of two post-roll draws', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 5 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    state.rng = makeFixedRollRng([8, 2]);
    const action = makeAction({
      rerollMode: 'lower',
      damageDice: DicePool.flat(6),
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    // First roll 8+5=13 (hit), reroll 2+5=7 (miss); lower is kept.
    expect(state.teamStats['Team A'].hits, 'Lower reroll should miss').toBe(0);
    expect(state.combatants[defender.id].hp).toBe(40);
  });

  it('replace_with_bonus spends stamina and keeps reroll as written', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 4 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    state.combatants[attacker.id].stamina.current = 3;
    // First roll 9 (would hit), reroll 1 (+4 bonus -> 1+4+4=9, misses as written).
    state.rng = makeFixedRollRng([9, 1]);
    const action = makeAction({
      rerollMode: 'replace_with_bonus',
      rerollStaminaCost: 1,
      rerollAccuracyBonus: 4,
      damageDice: DicePool.flat(6),
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    expect(state.combatants[attacker.id].stamina.current).toBe(2);
    expect(state.teamStats['Team A'].hits, 'Reroll should replace first roll as written').toBe(0);
  });

  it('replace_with_bonus skips reroll when stamina is insufficient without burnNegative', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 4 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    state.combatants[attacker.id].stamina.current = 0;
    state.rng = makeFixedRollRng([5, 9]);
    const action = makeAction({
      rerollMode: 'replace_with_bonus',
      rerollStaminaCost: 1,
      rerollAccuracyBonus: 4,
      damageDice: DicePool.flat(6),
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    expect(state.combatants[attacker.id].stamina.current).toBe(0);
    expect(state.teamStats['Team A'].hits, 'First roll 5+4=9 misses without reroll').toBe(0);
  });

  it('replace_with_bonus spends negative stamina under burnNegative policy', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 4 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    state.combatants[attacker.id].stamina.current = 0;
    const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
    snapshots[attacker.id] = {
      ...snapshots[attacker.id],
      simHints: { ...snapshots[attacker.id].simHints, staminaPolicy: 'burnNegative' },
    };
    state.rng = makeFixedRollRng([2, 3]);
    const action = makeAction({
      rerollMode: 'replace_with_bonus',
      rerollStaminaCost: 1,
      rerollAccuracyBonus: 4,
      damageDice: DicePool.flat(6),
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    // Reroll 3 + accuracy 4 + bonus 4 - negative stamina penalty 1 = 10 (hits).
    expect(state.combatants[attacker.id].stamina.current).toBe(-1);
    expect(state.teamStats['Team A'].hits).toBe(1);
  });

  it('cannotDesperateExertion skips bonus accuracy and post-resolution stamina loss', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 4 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    state.combatants[attacker.id].stamina.current = 5;
    state.rng = makeFixedRollRng([5]);
    const action = makeAction({
      cannotDesperateExertion: true,
      damageDice: DicePool.flat(6),
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A', true);

    expect(state.combatants[attacker.id].stamina.current).toBe(5);
    expect(state.teamStats['Team A'].hits, 'Roll 5+4=9 misses without DE +2 bonus').toBe(0);
  });

  it('cannotCrit caps a rolled 10 explosion to Hit and zeroes critCount', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 10 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    const action = makeAction({
      cannotCrit: true,
      damageDice: DicePool.flat(6),
    });

    const hitDegree = calculateHitDegree(attacker.id, defender.id, action, state, {
      rolls: [10, 5],
      total: 15,
      explosions: 1,
      explosionBonus: 5,
    });
    expect(hitDegree.degree).toBe('Hit');
    expect(hitDegree.critCount).toBe(0);

    state.rng = makeFixedRollRng([10, 5]);
    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');
    expect(state.teamStats['Team A'].dpr.critBonus).toBe(0);
    expect(state.teamStats['Team A'].dpr.totalDamage).toBe(6);
  });

  it('strikeCount 2 resolves two separate attack rolls', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 10 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    state.rng = makeFixedRollRng([5, 6]);
    const action = makeAction({
      strikeCount: 2,
      damageDice: DicePool.flat(4),
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    expect(state.teamStats['Team A'].attacks).toBe(2);
    expect(state.teamStats['Team A'].hits).toBe(2);
    expect(state.teamStats['Team A'].dpr.totalDamage).toBe(8);
  });

  it('Blood Trance self_buff pays quarter maxHp when above injuryPoint and applies gated effects', () => {
    const warrior = createCreature('Warrior', (c) => {
      c.setProperties({ hit_points: 40, injury_point: 20 });
    });
    const enemy = createCreature('Enemy', (c) => {
      c.setProperties({ hit_points: 40 });
    });
    const state = makeSimpleState([warrior], [enemy]);
    const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
    const injuryPoint = snapshots[warrior.id].injuryPoint;
    const bloodTrance: SelfBuffActionSpec = {
      kind: 'self_buff',
      name: 'Blood Trance',
      usageTime: 'standard',
      cooldown: 0,
      staminaCost: 0,
      isMagical: false,
      tags: ['Blood'],
      rank: 3,
      hooks: [],
      sourceKind: 'maneuver',
      selfDamageFractionMaxHp: 0.25,
      requireInjured: true,
      effectsToApply: [
        { effectId: 'primed', duration: 'fixed', durationRemaining: 2 },
        { effectId: 'empowered', duration: 'fixed', durationRemaining: 2 },
      ],
    };
    snapshots[warrior.id] = {
      ...snapshots[warrior.id],
      actions: [bloodTrance],
    };
    // Just above injuryPoint so paying 25% maxHp drops HP <= injuryPoint.
    state.combatants[warrior.id].hp = injuryPoint + 2;

    executeAttackerAction(warrior.id, 'Team A', state);

    expect(state.combatants[warrior.id].hp).toBe(
      injuryPoint + 2 - Math.floor(snapshots[warrior.id].maxHp * 0.25),
    );
    expect(state.combatants[warrior.id].effects.map((e) => e.effectId)).toEqual([
      'primed',
      'empowered',
    ]);
  });

  it('Blood Trance self_buff skips self-HP cost when already at or below injuryPoint', () => {
    const warrior = createCreature('Warrior', (c) => {
      c.setProperties({ hit_points: 40, injury_point: 20 });
    });
    const enemy = createCreature('Enemy', (c) => {
      c.setProperties({ hit_points: 40 });
    });
    const state = makeSimpleState([warrior], [enemy]);
    const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
    const injuryPoint = snapshots[warrior.id].injuryPoint;
    const bloodTrance: SelfBuffActionSpec = {
      kind: 'self_buff',
      name: 'Blood Trance',
      usageTime: 'standard',
      cooldown: 0,
      staminaCost: 0,
      isMagical: false,
      tags: ['Blood'],
      rank: 3,
      hooks: [],
      sourceKind: 'maneuver',
      selfDamageFractionMaxHp: 0.25,
      requireInjured: true,
      effectsToApply: [{ effectId: 'empowered', duration: 'fixed', durationRemaining: 2 }],
    };
    snapshots[warrior.id] = {
      ...snapshots[warrior.id],
      actions: [bloodTrance],
    };
    // Inclusive injured boundary: hp === injuryPoint.
    state.combatants[warrior.id].hp = injuryPoint;

    executeAttackerAction(warrior.id, 'Team A', state);

    expect(state.combatants[warrior.id].hp).toBe(injuryPoint);
    expect(state.combatants[warrior.id].effects.some((e) => e.effectId === 'empowered')).toBe(true);
  });

  it('Fire Shield self_buff attaches onAttacked retaliation hook onto ActiveEffect', () => {
    const mage = createCreature('Mage', (c) => {
      c.setProperties({
        hit_points: 40,
        accuracy: 5,
        armor_defense: 10,
        magical_power: 0,
        mundane_power: 0,
      });
    });
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ hit_points: 40, accuracy: 5, armor_defense: 5, reflex: 5 });
    });
    const state = makeSimpleState([mage], [attacker]);
    const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
    const fireShield: SelfBuffActionSpec = {
      kind: 'self_buff',
      name: 'Fire Shield',
      usageTime: 'standard',
      cooldown: 0,
      staminaCost: 0,
      isMagical: true,
      tags: ['Fire'],
      rank: 1,
      hooks: [
        {
          trigger: 'onAttacked',
          effect: {
            kind: 'retaliate',
            damageDice: DicePool.flat(5),
            isMagical: true,
            defenses: ['armor_defense', 'reflex'],
          },
        },
      ],
      sourceKind: 'spell',
      effectsToApply: [{ effectId: 'empowered', duration: 'fixed', durationRemaining: 2 }],
    };
    snapshots[mage.id] = {
      ...snapshots[mage.id],
      actions: [fireShield],
    };

    executeAttackerAction(mage.id, 'Team A', state);
    expect(state.combatants[mage.id].effects[0].hooks?.length).toBe(1);

    state.rng = makeFixedRollRng([6, 8]);
    resolveAttack(
      attacker.id,
      [mage.id],
      makeAction({ damageDice: DicePool.flat(3) }),
      state,
      'Team B',
    );

    expect(
      state.combatants[attacker.id].hp,
      'Fire Shield onAttacked hook should retaliate against attacker',
    ).toBeLessThan(snapshots[attacker.id].maxHp);
  });

  it('conditionalExtra deals half-power extra damage when secondary defense hits', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 5, mundane_power: 6 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, reflex: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
    snapshots[attacker.id] = { ...snapshots[attacker.id], mundanePower: 6 };
    state.rng = makeFixedRollRng([6]);
    const action = makeAction({
      damageDice: DicePool.flat(4),
      conditionalExtra: {
        defense: 'reflex',
        extraDamagePowerFactor: 0.5,
        missAccuracyPenalty: 2,
      },
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    // Roll 6+5=11 hits both Armor (10) and Reflex (10): 4 base + floor(6*0.5)=3 extra = 7.
    expect(state.teamStats['Team A'].dpr.totalDamage).toBe(7);
    expect(state.combatants[attacker.id].effects.length).toBe(0);
  });

  it('conditionalExtra applies target-scoped anchoredToId miss penalty when secondary defense misses', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 5, mundane_power: 6 });
    });
    const nimbleTarget = createCreature('Nimble', (c) => {
      c.setProperties({ armor_defense: 10, reflex: 15, hit_points: 40 });
    });
    const otherTarget = createCreature('Other', (c) => {
      c.setProperties({ armor_defense: 10, reflex: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [nimbleTarget, otherTarget]);
    const snapshots = state.snapshots as Record<string, CombatantSnapshot>;
    snapshots[attacker.id] = { ...snapshots[attacker.id], mundanePower: 6 };
    state.rng = makeFixedRollRng([6]);
    const action = makeAction({
      damageDice: DicePool.flat(4),
      conditionalExtra: {
        defense: 'reflex',
        extraDamagePowerFactor: 0.5,
        missAccuracyPenalty: 2,
      },
    });

    resolveAttack(attacker.id, [nimbleTarget.id], action, state, 'Team A');

    const penaltyEffect = state.combatants[attacker.id].effects.find(
      (e) => e.anchoredToId === nimbleTarget.id,
    );
    expect(penaltyEffect?.magnitude).toBe(-2);

    const fixedRoll = { rolls: [5], total: 5, explosions: 0, explosionBonus: 0 };
    const vsNimble = calculateHitDegree(
      attacker.id,
      nimbleTarget.id,
      makeAction(),
      state,
      fixedRoll,
    );
    const vsOther = calculateHitDegree(attacker.id, otherTarget.id, makeAction(), state, fixedRoll);
    expect(vsNimble.total, 'Penalty should apply against anchored target').toBe(8);
    expect(vsOther.total, 'Penalty should not apply against other targets').toBe(10);
  });

  it('extraDamageRequires prone suppresses extra damage unless target is prone', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 10 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    const action = makeAction({
      extraDamageRequires: 'prone',
      damageDice: DicePool.flat(4),
      extraDamageFlat: 5,
    });

    state.rng = makeFixedRollRng([5]);
    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');
    expect(state.teamStats['Team A'].dpr.totalDamage, 'Standing target takes no extra damage').toBe(
      4,
    );

    applyEffect(state, defender.id, {
      instanceId: 'prone:1',
      effectId: 'prone',
      sourceKey: 'prone',
      sourceId: attacker.id,
      duration: 'condition',
    });
    state.rng = makeFixedRollRng([5]);
    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');
    expect(state.teamStats['Team A'].dpr.totalDamage, 'Prone target takes +5 extra damage').toBe(
      13,
    );
  });

  it('noExtraIfCritImmune suppresses extra damage on steeled target', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 10 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [defender]);
    applyEffect(state, defender.id, {
      instanceId: 'steeled:1',
      effectId: 'steeled',
      sourceKey: 'steeled',
      sourceId: defender.id,
      duration: 'fixed',
      durationRemaining: 2,
    });
    state.rng = makeFixedRollRng([5]);
    const action = makeAction({
      noExtraIfCritImmune: true,
      damageDice: DicePool.flat(4),
      extraDamageFlat: 6,
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    expect(state.teamStats['Team A'].dpr.totalDamage).toBe(4);
  });

  it('doubleExtraIfFullyUnaware doubles extra damage flat and dice on unaware target', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 10 });
    });
    const defender = createCreature('Defender', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 60 });
    });
    const state = makeSimpleState([attacker], [defender]);
    applyEffect(state, defender.id, {
      instanceId: 'unaware:1',
      effectId: 'unaware',
      sourceKey: 'unaware',
      sourceId: attacker.id,
      duration: 'condition',
    });
    state.rng = makeFixedRollRng([5]);
    const action = makeAction({
      doubleExtraIfFullyUnaware: true,
      damageDice: DicePool.flat(4),
      extraDamageFlat: 5,
    });

    resolveAttack(attacker.id, [defender.id], action, state, 'Team A');

    expect(state.teamStats['Team A'].dpr.totalDamage).toBe(14);
  });

  it('tracks usedMagicalActionLastTurn across turns via handleEndOfTurn', () => {
    const caster = createCreature('Caster', (c) => {
      c.setProperties({ accuracy: 10, armor_defense: 10, hit_points: 40 });
    });
    const target = createCreature('Target', (c) => {
      c.setProperties({ accuracy: 0, armor_defense: 10, hit_points: 80 });
    });
    const state = makeSimpleState([caster], [target]);
    const spell = makeAction({
      name: 'Arcane Bolt',
      isMagical: true,
      usageTime: 'standard',
      damageDice: DicePool.flat(4),
    });
    (state.snapshots as Record<string, CombatantSnapshot>)[caster.id] = {
      ...state.snapshots[caster.id],
      actions: [spell],
    };
    state.rng = makeFixedRollRng([5]);

    expect(state.combatants[caster.id].usedMagicalActionLastTurn).toBe(false);
    executeAttackerAction(caster.id, 'Team A', state);
    // Mid-turn flag must not flip until end of turn.
    expect(state.combatants[caster.id].usedMagicalActionLastTurn).toBe(false);
    handleEndOfTurn(caster.id, state);
    expect(state.combatants[caster.id].usedMagicalActionLastTurn).toBe(true);

    // Next turn uses a mundane action -> resets at end of turn.
    state.combatants[caster.id].turnActions.standard = true;
    (state.snapshots as Record<string, CombatantSnapshot>)[caster.id] = {
      ...state.snapshots[caster.id],
      actions: [
        makeAction({
          name: 'Sword Swing',
          isMagical: false,
          usageTime: 'standard',
          damageDice: DicePool.flat(4),
        }),
      ],
    };
    state.rng = makeFixedRollRng([5]);
    executeAttackerAction(caster.id, 'Team A', state);
    expect(state.combatants[caster.id].usedMagicalActionLastTurn).toBe(true);
    handleEndOfTurn(caster.id, state);
    expect(state.combatants[caster.id].usedMagicalActionLastTurn).toBe(false);
  });
});

describe('Step 3: Negation, Reroll & Phoenix Hooks', () => {
  it('absorb magic decrements 2->1->0 before hit/miss while greater absorb magic only on defense-beating hits', () => {
    const caster = createCreature('Caster', (c) => {
      c.setProperties({ accuracy: 5, hit_points: 40, armor_defense: 15, mental: 15 });
    });
    const mage = createCreature('Mage', (c) => {
      c.setProperties({ accuracy: 5, hit_points: 40, armor_defense: 15, mental: 15 });
    });
    const state = makeSimpleState([caster], [mage]);
    const magicAttack = makeAction({
      name: 'Arcane Bolt',
      isMagical: true,
      damageDice: DicePool.flat(10),
    });

    // Absorb Magic (onHitOnly: false): consumes charge even on a low roll that would miss.
    state.combatants[mage.id].negateMagicAttacks = {
      remaining: 2,
      sourceKey: 'spell:absorb magic',
      onHitOnly: false,
    };
    state.rng = makeFixedRollRng([1]);
    resolveAttack(caster.id, [mage.id], magicAttack, state, 'Team A');
    expect(state.combatants[mage.id].negateMagicAttacks?.remaining).toBe(1);
    expect(state.combatants[mage.id].hp).toBe(state.snapshots[mage.id].maxHp);

    state.rng = makeFixedRollRng([1]);
    resolveAttack(caster.id, [mage.id], magicAttack, state, 'Team A');
    expect(state.combatants[mage.id].negateMagicAttacks).toBeUndefined();
    expect(state.combatants[mage.id].hp).toBe(state.snapshots[mage.id].maxHp);

    // Greater Absorb Magic (onHitOnly: true): miss does NOT consume charge; hit consumes charge & negates damage.
    state.combatants[mage.id].negateMagicAttacks = {
      remaining: 2,
      sourceKey: 'spell:greater absorb magic',
      onHitOnly: true,
    };
    state.rng = makeFixedRollRng([2]); // 2+5=7 < 15 (Miss)
    resolveAttack(caster.id, [mage.id], magicAttack, state, 'Team A');
    expect(state.combatants[mage.id].negateMagicAttacks?.remaining).toBe(2);

    state.rng = makeFixedRollRng([10, 5]); // explodes to beat defense 15 (Hit)
    resolveAttack(caster.id, [mage.id], magicAttack, state, 'Team A');
    expect(state.combatants[mage.id].negateMagicAttacks?.remaining).toBe(1);
    expect(state.combatants[mage.id].hp).toBe(state.snapshots[mage.id].maxHp);
  });

  it('blessing of precision rerolls on miss and dismisses only on hit/crit', () => {
    const hero = createCreature('Hero', (c) => {
      c.setProperties({ accuracy: 5, hit_points: 40 });
    });
    const foe = createCreature('Foe', (c) => {
      c.setProperties({ armor_defense: 12, hit_points: 40 });
    });
    const state = makeSimpleState([hero], [foe]);
    state.combatants[hero.id].rerollOnMiss = {
      sourceKey: 'spell:blessing of precision',
      dismissOnHit: true,
    };

    // Miss then reroll misses again -> remains armed.
    state.rng = makeFixedRollRng([2, 3]);
    resolveAttack(hero.id, [foe.id], makeAction({ damageDice: DicePool.flat(6) }), state, 'Team A');
    expect(state.combatants[hero.id].rerollOnMiss).toBeDefined();
    expect(state.combatants[foe.id].hp).toBe(state.snapshots[foe.id].maxHp);

    // Miss then reroll hits -> deals damage and dismisses.
    state.rng = makeFixedRollRng([2, 8]); // 8+5=13 >= 12 (Hit)
    resolveAttack(hero.id, [foe.id], makeAction({ damageDice: DicePool.flat(6) }), state, 'Team A');
    expect(state.combatants[hero.id].rerollOnMiss).toBeUndefined();
    expect(state.combatants[foe.id].hp).toBe(state.snapshots[foe.id].maxHp - 6);
  });

  it('soul of the phoenix resurrects even when last standing ally (clamps vital rolls <=0 to 1, -3 stamina)', () => {
    const phoenix = createCreature('Phoenix', (c) => {
      c.setProperties({ hit_points: 30, armor_defense: 10 });
    });
    const foe = createCreature('Foe', (c) => {
      c.setProperties({ hit_points: 30, armor_defense: 10 });
    });
    const state = makeSimpleState([phoenix], [foe]);
    const pState = state.combatants[phoenix.id];
    const startStamina = pState.stamina.current;
    pState.phoenixResurrect = {
      sourceKey: 'spell:soul of the phoenix',
      staminaCost: 3,
    };
    pState.vitalWounds.wounds = ['immediate_death', 'dying', 'accuracy_minus_1'];
    pState.vitalWounds.isDead = true;
    pState.vitalWounds.isDying = true;

    // Kill the sole ally on Team A.
    handleCreatureDeath(phoenix.id, state);
    expect(pState.defeated).toBe(true);
    expect(pState.phoenixResurrect?.pending).toBe(true);
    expect(state.aliveIdsByTeam['Team A']).toContain(phoenix.id);
    expect(checkVictory(state).status).toBe(CombatStepStatus.Ongoing);

    // Start of Team A's next turn resurrects the phoenix before any defeated skip.
    executeTeamTurn('Team A', state);
    expect(pState.defeated).toBe(false);
    expect(pState.hp).toBe(state.snapshots[phoenix.id].maxHp);
    expect(pState.phoenixResurrect).toBeUndefined();
    expect(pState.stamina.current).toBe(startStamina - 3);
    expect(pState.vitalWounds.isDead).toBe(false);
    expect(pState.vitalWounds.isDying).toBe(false);
    expect(pState.vitalWounds.wounds).toEqual([
      'unconscious_while_injured',
      'unconscious_while_injured',
      'accuracy_minus_1',
    ]);
  });
});

describe('Step 4: One-Shot Enhancements (R4) & Misc R6', () => {
  it('bloodfuel adds +1d8 extra damage, strips Life tag, costs 2 HP, and dismisses', () => {
    const caster = createCreature('Caster', (c) => {
      c.setProperties({ accuracy: 10, hit_points: 40 });
    });
    const foe = createCreature('Foe', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([caster], [foe]);
    const cState = state.combatants[caster.id];
    cState.attunements.push({
      abilityName: 'spell:bloodfuel',
      points: 1,
      deep: false,
      lockedUntilShortRest: false,
    });
    cState.pendingOneShotEnhancements = [
      {
        sourceKey: 'spell:bloodfuel',
        appliesTo: 'non_attunable_spell',
        extraDamageDice: DicePool.xdyPlus(1, 8, 0),
        stripTag: 'Life',
        selfHpLoss: 2,
        dismissOnUse: true,
      },
    ];
    const lifeSpell = makeAction({
      name: 'Life Lance',
      isMagical: true,
      tags: ['Life'],
      damageDice: DicePool.flat(4),
    });

    state.rng = makeFixedRollRng([5, 6]); // d20=5 (hits 10), 1d8=6
    resolveAttack(caster.id, [foe.id], lifeSpell, state, 'Team A');

    expect(cState.pendingOneShotEnhancements).toBeUndefined();
    expect(cState.attunements.map((a) => a.abilityName)).not.toContain('spell:bloodfuel');
    expect(cState.hp).toBe(state.snapshots[caster.id].maxHp - 2);
    expect(lifeSpell.tags).toEqual(['Life']); // caller's spec is not mutated
    expect(state.combatants[foe.id].hp).toBeLessThan(state.snapshots[foe.id].maxHp - 4);
  });

  it('charged blade + unerring blade stack and consume together on a strike, ignored by non-strike', () => {
    const hero = createCreature('Hero', (c) => {
      c.setProperties({ accuracy: 5, hit_points: 40 });
    });
    const foe = createCreature('Foe', (c) => {
      c.setProperties({ armor_defense: 15, hit_points: 40 });
    });
    const state = makeSimpleState([hero], [foe]);
    const hState = state.combatants[hero.id];
    hState.attunements.push(
      {
        abilityName: 'spell:charged blade',
        points: 1,
        deep: false,
        lockedUntilShortRest: false,
      },
      {
        abilityName: 'spell:unerring blade',
        points: 1,
        deep: false,
        lockedUntilShortRest: false,
      },
    );
    hState.pendingOneShotEnhancements = [
      {
        sourceKey: 'spell:charged blade',
        appliesTo: 'strike',
        extraDamageDice: DicePool.xdyPlus(1, 6, 0),
        addTag: 'Electricity',
        dismissOnUse: true,
      },
      {
        sourceKey: 'spell:unerring blade',
        appliesTo: 'strike',
        accuracyBonus: 4,
        dismissOnUse: true,
      },
    ];

    // Non-strike attack leaves both armed.
    state.rng = makeFixedRollRng([2]);
    resolveAttack(
      hero.id,
      [foe.id],
      makeAction({ name: 'Shove', tags: [], damageDice: DicePool.flat(4) }),
      state,
      'Team A',
    );
    expect(hState.pendingOneShotEnhancements).toHaveLength(2);

    // Strike: rollSharedBaseDamage rolls 1d6 extra damage (5) first, then d10 attack roll (6) + acc 5 + unerring 4 = 15 (hits def 15!).
    state.rng = makeFixedRollRng([5, 6]);
    resolveAttack(
      hero.id,
      [foe.id],
      makeAction({
        name: 'Slash',
        tags: ['strike' as unknown as AttackActionSpec['tags'][number]],
        damageDice: DicePool.flat(4),
      }),
      state,
      'Team A',
    );
    expect(hState.pendingOneShotEnhancements).toBeUndefined();
    expect(hState.attunements.map((a) => a.abilityName)).not.toContain('spell:charged blade');
    expect(hState.attunements.map((a) => a.abilityName)).not.toContain('spell:unerring blade');
    expect(state.combatants[foe.id].hp).toBe(state.snapshots[foe.id].maxHp - 9);
  });

  it('enhance magic -- echo queues a source_turn_start repeat', () => {
    const caster = createCreature('Caster', (c) => {
      c.setProperties({ accuracy: 8, hit_points: 40 });
    });
    const foe = createCreature('Foe', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([caster], [foe]);
    const cState = state.combatants[caster.id];
    cState.attunements.push({
      abilityName: 'spell:enhance magic -- echo',
      points: 1,
      deep: false,
      lockedUntilShortRest: false,
    });
    cState.pendingOneShotEnhancements = [
      {
        sourceKey: 'spell:enhance magic -- echo',
        appliesTo: 'non_attunable_spell',
        repeatNextTurn: true,
        dismissOnUse: true,
      },
    ];

    state.rng = makeFixedRollRng([5]);
    resolveAttack(
      caster.id,
      [foe.id],
      makeAction({ name: 'Arcane Dart', isMagical: true, damageDice: DicePool.flat(5) }),
      state,
      'Team A',
    );

    expect(cState.pendingOneShotEnhancements).toBeUndefined();
    expect(state.delayedEffects).toHaveLength(1);
    expect(state.delayedEffects[0]).toMatchObject({
      sourceId: caster.id,
      targetId: foe.id,
      turnsRemaining: 1,
      tickOn: 'source_turn_start',
    });
    expect(state.delayedEffects[0].reactiveAttack).toBeDefined();
  });

  it('illusory twin intercepts exactly 1 targeted attack then dismisses', () => {
    const attacker = createCreature('Attacker', (c) => {
      c.setProperties({ accuracy: 10, hit_points: 40 });
    });
    const illusionist = createCreature('Illusionist', (c) => {
      c.setProperties({ armor_defense: 10, hit_points: 40 });
    });
    const state = makeSimpleState([attacker], [illusionist]);
    const iState = state.combatants[illusionist.id];
    iState.attunements.push({
      abilityName: 'spell:illusory twin',
      points: 1,
      deep: false,
      lockedUntilShortRest: false,
    });
    iState.illusoryTwinActive = { sourceKey: 'spell:illusory twin' };

    const strike = makeAction({ name: 'Slash', damageDice: DicePool.flat(8) });

    // First targeted attack is intercepted and destroys the twin.
    state.rng = makeFixedRollRng([8]);
    resolveAttack(attacker.id, [illusionist.id], strike, state, 'Team A');
    expect(iState.illusoryTwinActive).toBeUndefined();
    expect(iState.attunements.map((a) => a.abilityName)).not.toContain('spell:illusory twin');
    expect(iState.hp).toBe(state.snapshots[illusionist.id].maxHp);

    // Second targeted attack hits normally.
    state.rng = makeFixedRollRng([8]);
    resolveAttack(attacker.id, [illusionist.id], strike, state, 'Team A');
    expect(iState.hp).toBe(state.snapshots[illusionist.id].maxHp - 8);
  });

  it('handleEndOfTurn clears unspent expiresEndOfTurn enhancements', () => {
    const hero = createCreature('Hero', (c) => {
      c.setProperties({ hit_points: 40 });
    });
    const foe = createCreature('Foe', (c) => {
      c.setProperties({ hit_points: 40 });
    });
    const state = makeSimpleState([hero], [foe]);
    const hState = state.combatants[hero.id];
    hState.pendingOneShotEnhancements = [
      {
        sourceKey: 'spell:divine power',
        appliesTo: 'any_attack',
        extraDamageDice: DicePool.xdyPlus(1, 6, 0),
        expiresEndOfTurn: true,
        dismissOnUse: true,
      },
      {
        sourceKey: 'spell:unerring blade',
        appliesTo: 'strike',
        accuracyBonus: 4,
        dismissOnUse: true,
      },
    ];

    handleEndOfTurn(hero.id, state);
    expect(hState.pendingOneShotEnhancements).toHaveLength(1);
    expect(hState.pendingOneShotEnhancements?.[0]?.sourceKey).toBe('spell:unerring blade');
  });

  it('resolveAttack samples uniformly across randomTargetCount slots and misses empty slots', () => {
    const hero = createCreature('Hero', (c) => {
      c.setProperties({ hit_points: 40 });
    });
    const foeA = createCreature('FoeA', (c) => {
      c.setProperties({ hit_points: 40 });
    });
    const foeB = createCreature('FoeB', (c) => {
      c.setProperties({ hit_points: 40 });
    });
    const state = makeSimpleState([hero], [foeA, foeB]);
    const strike = makeAction({
      damageDice: DicePool.xdyPlus(1, 6, 4),
      randomTargetCount: 2,
      ignoreSweeping: true,
    });

    // Slot 0 hits foeA only.
    let call = 0;
    state.rng = {
      next: () => (call++ === 0 ? 0.1 : 0.8),
      rollDie: () => 5,
      getState: () => 0,
    };
    resolveAttack(hero.id, [foeA.id, foeB.id], strike, state, 'Team A');
    expect(state.combatants[foeA.id].hp).toBeLessThan(state.snapshots[foeA.id].maxHp);
    expect(state.combatants[foeB.id].hp).toBe(state.snapshots[foeB.id].maxHp);

    // Slot 1 with only 1 target misses completely.
    const soloState = makeSimpleState([hero], [foeA]);
    soloState.rng = {
      next: () => 0.9,
      rollDie: () => 10,
      getState: () => 0,
    };
    resolveAttack(hero.id, [foeA.id], strike, soloState, 'Team A');
    expect(soloState.combatants[foeA.id].hp).toBe(soloState.snapshots[foeA.id].maxHp);
    expect(soloState.teamStats['Team A'].attacks).toBe(1);
    expect(soloState.combatants[hero.id].lastTurnAttacked).toBe(true);
  });
});
