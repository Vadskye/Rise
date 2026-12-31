import { describe, expect, it } from 'vitest';
import { handleEndOfTurn } from '@src/combat/combat_turn';
import type {
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
  SeededRng,
} from '@src/combat/combat_types';
import {
  clearDelayedEffectsForTarget,
  queueDelayedDamage,
  tickDelayedEffects,
} from '@src/combat/delayed_effects';

function makeDummyRng(): SeededRng {
  return {
    next: () => 0,
    rollDie: () => 1,
    getState: () => 0,
  };
}

function makeSnapshot(overrides: Partial<CombatantSnapshot> = {}): CombatantSnapshot {
  return {
    id: 'pc_1',
    name: 'Test Hero',
    teamName: 'Heroes',
    isMonster: false,
    elite: false,
    level: 5,
    rank: 2,
    size: 'medium',
    dexterity: 2,
    hasShield: false,
    maxHp: 20,
    injuryPoint: 10,
    maxStamina: 6,
    maxAttunementPoints: 0,
    baseAccuracy: 4,
    brawlingAccuracy: 4,
    strikeAccuracyBonus: 0,
    mundanePower: 4,
    magicalPower: 2,
    defenses: {
      armor_defense: 12,
      brawn: 12,
      fortitude: 12,
      reflex: 12,
      mental: 12,
    },
    weaponDiceIncrement: 0,
    vitalRollsBonus: 0,
    speed: 30,
    tagDefenses: {
      immune: new Set(),
      resistant: new Set(),
      vulnerable: new Set(),
    },
    weapons: [],
    actions: [],
    hooks: [],
    targetPreference: 'Ordered',
    simHints: {},
    ...overrides,
  };
}

function makeRuntime(
  snapshot: CombatantSnapshot,
  overrides: Partial<CombatantRuntimeState> = {},
): CombatantRuntimeState {
  return {
    hp: snapshot.maxHp,
    vitalWounds: {
      wounds: [],
      priorNegativeThresholdCount: 0,
      isDying: false,
      isDead: false,
    },
    stamina: {
      current: snapshot.maxStamina,
      effectiveMax: snapshot.maxStamina,
      penalty: 0,
    },
    attunements: [],
    sustainedAbilityNames: [],
    cooldowns: {},
    effects: [],
    rangeBand: 'short',
    engagedWithIds: [],
    turnActions: { standard: true, move: true, minor: true, elite: snapshot.elite },
    bonusAttacksRemaining: 0,
    speedDelta: 0,
    defeated: false,
    ...overrides,
  };
}

function makeFightState(
  entries: Array<{
    snapshot: CombatantSnapshot;
    runtime?: Partial<CombatantRuntimeState>;
  }>,
): FightState {
  const snapshots: Record<string, CombatantSnapshot> = {};
  const combatants: Record<string, CombatantRuntimeState> = {};
  const aliveIdsByTeam: Record<string, string[]> = {};
  const teamOrder: string[] = [];

  for (const { snapshot, runtime } of entries) {
    snapshots[snapshot.id] = snapshot;
    const rt = makeRuntime(snapshot, runtime);
    combatants[snapshot.id] = rt;
    if (!teamOrder.includes(snapshot.teamName)) {
      teamOrder.push(snapshot.teamName);
      aliveIdsByTeam[snapshot.teamName] = [];
    }
    if (!rt.defeated) {
      aliveIdsByTeam[snapshot.teamName].push(snapshot.id);
    }
  }

  return {
    snapshots,
    combatants,
    teamOrder,
    aliveIdsByTeam,
    teamStats: {},
    zones: [],
    delayedEffects: [],
    nextZoneId: 1,
    nextEffectOrder: 1,
    round: 1,
    verbose: false,
    rng: makeDummyRng(),
  };
}

describe('delayed_effects', () => {
  it('queueDelayedDamage assigns unique entryIds and appends to state.delayedEffects', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const monster = makeSnapshot({ id: 'm1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState([{ snapshot: hero }, { snapshot: monster }]);

    const e1 = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'target_turn_end',
      flat: 5,
      sourceBucket: 'buff',
    });
    const e2 = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 2,
      tickOn: 'source_turn_end',
      flat: 8,
      sourceBucket: 'buff',
    });

    expect(e1.entryId).not.toBe(e2.entryId);
    expect(state.delayedEffects).toHaveLength(2);
  });

  it('ticks on source_turn_end and target_turn_end independently', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const monster = makeSnapshot({ id: 'm1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState([{ snapshot: hero }, { snapshot: monster }]);

    const onSource = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 2,
      tickOn: 'source_turn_end',
      flat: 6,
      sourceBucket: 'buff',
    });
    const onTarget = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'target_turn_end',
      flat: 4,
      sourceBucket: 'buff',
    });

    expect(tickDelayedEffects(state, 'h1')).toEqual([]);
    expect(onSource.turnsRemaining).toBe(1);
    expect(onTarget.turnsRemaining).toBe(1);

    const targetTriggered = tickDelayedEffects(state, 'm1');
    expect(targetTriggered.map((e) => e.entryId)).toEqual([onTarget.entryId]);
    expect(state.delayedEffects.map((e) => e.entryId)).toEqual([onSource.entryId]);

    const sourceTriggered = tickDelayedEffects(state, 'h1');
    expect(sourceTriggered.map((e) => e.entryId)).toEqual([onSource.entryId]);
    expect(state.delayedEffects).toHaveLength(0);
  });

  it('drops expired delayed damage when the target is defeated', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const monster = makeSnapshot({ id: 'm1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState([
      { snapshot: hero },
      { snapshot: monster, runtime: { defeated: true } },
    ]);

    queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'source_turn_end',
      flat: 10,
      sourceBucket: 'buff',
    });

    const triggered = tickDelayedEffects(state, 'h1');
    expect(triggered).toEqual([]);
    expect(state.delayedEffects).toHaveLength(0);
  });

  it('clearDelayedEffectsForTarget removes only entries targeting targetId', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const m1 = makeSnapshot({ id: 'm1', teamName: 'Monsters', isMonster: true });
    const m2 = makeSnapshot({ id: 'm2', teamName: 'Monsters', isMonster: true });
    const state = makeFightState([{ snapshot: hero }, { snapshot: m1 }, { snapshot: m2 }]);

    const e1 = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'target_turn_end',
      flat: 5,
      sourceBucket: 'buff',
    });
    const e2 = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm2',
      turnsRemaining: 1,
      tickOn: 'target_turn_end',
      flat: 5,
      sourceBucket: 'buff',
    });

    const removed = clearDelayedEffectsForTarget(state, 'm1');
    expect(removed.map((e) => e.entryId)).toEqual([e1.entryId]);
    expect(state.delayedEffects.map((e) => e.entryId)).toEqual([e2.entryId]);
  });

  it('ticks source_turn_start only in start phase and keeps source_turn_end for end phase', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const monster = makeSnapshot({ id: 'm1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState([{ snapshot: hero }, { snapshot: monster }]);

    const onStart = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'source_turn_start',
      flat: 5,
      sourceBucket: 'misc',
      reactiveAttack: {
        defenses: ['fortitude'],
        isArea: true,
        enemiesOnly: true,
      },
    });
    const onEnd = queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'source_turn_end',
      flat: 5,
      sourceBucket: 'misc',
    });

    // End phase must NOT tick source_turn_start
    const endTriggered = tickDelayedEffects(state, 'h1', undefined, 'end');
    expect(endTriggered.map((e) => e.entryId)).toEqual([onEnd.entryId]);
    expect(state.delayedEffects.map((e) => e.entryId)).toEqual([onStart.entryId]);

    // Start phase ticks source_turn_start
    const startTriggered = tickDelayedEffects(state, 'h1', undefined, 'start');
    expect(startTriggered.map((e) => e.entryId)).toEqual([onStart.entryId]);
    expect(state.delayedEffects).toHaveLength(0);
  });

  it('drops expired reactiveAttack entry when source is defeated', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const monster = makeSnapshot({ id: 'm1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState([
      { snapshot: hero, runtime: { defeated: true } },
      { snapshot: monster },
    ]);

    queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'source_turn_start',
      flat: 10,
      sourceBucket: 'misc',
      reactiveAttack: {
        defenses: ['armor_defense'],
        isArea: true,
      },
    });

    expect(tickDelayedEffects(state, 'h1', undefined, 'start')).toEqual([]);
    expect(state.delayedEffects).toHaveLength(0);
  });

  it('executes reactiveAttack with fullHpAccuracyBonus, enemiesOnly, doubleExtraDamage, and injuryEffectId', () => {
    const hero = makeSnapshot({
      id: 'h1',
      teamName: 'Heroes',
      baseAccuracy: 10,
      maxHp: 20,
    });
    const ally = makeSnapshot({
      id: 'a1',
      teamName: 'Heroes',
      maxHp: 20,
      defenses: { armor_defense: 10, brawn: 10, fortitude: 10, reflex: 10, mental: 10 },
    });
    const enemy = makeSnapshot({
      id: 'm1',
      teamName: 'Monsters',
      isMonster: true,
      maxHp: 20,
      injuryPoint: 10,
      defenses: { armor_defense: 10, brawn: 10, fortitude: 10, reflex: 10, mental: 10 },
    });
    const state = makeFightState([
      { snapshot: hero, runtime: { hp: 20 } },
      { snapshot: ally, runtime: { hp: 20 } },
      { snapshot: enemy, runtime: { hp: 20 } },
    ]);
    state.rng = {
      next: () => 0.5,
      rollDie: () => 5,
      getState: () => 1,
    };
    state.teamStats = {};

    // Hit with baseAccuracy 10 + roll 5 + fullHpAccuracyBonus 4 = 19 vs fort 10 (Crit).
    // flat 6 doubled by doubleExtraDamage => 12 damage, triggering injury (20 -> <=8 <= 10)
    // and applying 'dazzled' only to enemy (not ally).
    queueDelayedDamage(state, {
      sourceId: 'h1',
      sourceTeamName: 'Heroes',
      targetId: 'm1',
      turnsRemaining: 1,
      tickOn: 'source_turn_end',
      flat: 6,
      sourceBucket: 'misc',
      reactiveAttack: {
        defenses: ['fortitude'],
        isArea: true,
        enemiesOnly: true,
        fullHpAccuracyBonus: 4,
        doubleExtraDamage: true,
        injuryEffectId: 'dazzled',
      },
    });

    handleEndOfTurn('h1', state);

    expect(state.combatants.a1.hp).toBe(20);
    expect(state.combatants.m1.hp).toBeLessThanOrEqual(8);
    expect(state.combatants.m1.effects.some((e) => e.effectId === 'dazzled')).toBe(true);
    expect(state.combatants.a1.effects).toHaveLength(0);
  });
});
