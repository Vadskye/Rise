import { describe, expect, it } from 'vitest';
import type {
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
  RangeBand,
  SeededRng,
} from '@src/combat/combat_types';
import {
  absorbDamageWithBarriers,
  buildZoneDetonationAttack,
  clearSourceZones,
  damageFireVulnerableZones,
  resolveZoneTargets,
  spawnZone,
  tickZones,
} from '@src/combat/zones';
import { DicePool } from '@src/core_mechanics/dice_pool';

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

describe('zones', () => {
  it('spawnZone assigns unique zoneId from nextZoneId++ and stores in state.zones', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const state = makeFightState([{ snapshot: hero }]);

    const z1 = spawnZone(state, hero, {
      name: 'Flame Wall',
      kind: 'hazard',
      targetScope: 'all_enemies',
      durationRemaining: 2,
      sustainedOrAttuned: false,
      hooks: [],
    });
    const z2 = spawnZone(state, hero, {
      name: 'Ward',
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hp: 10,
      maxHp: 10,
      hooks: [],
    });

    expect(z1.zoneId).toBe('zone_1');
    expect(z2.zoneId).toBe('zone_2');
    expect(z1.sourceId).toBe('h1');
    expect(z1.teamName).toBe('Heroes');
    expect(state.nextZoneId).toBe(3);
    expect(state.zones).toHaveLength(2);
  });

  it('resolveZoneTargets supports all scopes and skips defeated combatants', () => {
    const h1 = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const h2 = makeSnapshot({ id: 'h2', teamName: 'Heroes' });
    const hDead = makeSnapshot({ id: 'h_dead', teamName: 'Heroes' });
    const eEngaged = makeSnapshot({ id: 'e1', teamName: 'Monsters', isMonster: true });
    const eFar = makeSnapshot({ id: 'e2', teamName: 'Monsters', isMonster: true });
    const eDead = makeSnapshot({ id: 'e_dead', teamName: 'Monsters', isMonster: true });

    const state = makeFightState([
      { snapshot: h1, runtime: { rangeBand: 'adjacent', engagedWithIds: ['e1', 'e_dead'] } },
      { snapshot: h2, runtime: { rangeBand: 'medium' } },
      { snapshot: hDead, runtime: { rangeBand: 'medium', defeated: true } },
      { snapshot: eEngaged, runtime: { rangeBand: 'adjacent', engagedWithIds: ['h1'] } },
      { snapshot: eFar, runtime: { rangeBand: 'medium' as RangeBand } },
      { snapshot: eDead, runtime: { rangeBand: 'medium', defeated: true, engagedWithIds: ['h1'] } },
    ]);

    const engagedZone = spawnZone(state, h1, {
      name: 'Aura of Heat',
      kind: 'hazard',
      targetScope: 'engaged_enemies',
      sustainedOrAttuned: false,
      hooks: [],
    });
    expect(resolveZoneTargets(state, engagedZone)).toEqual(['e1']);

    const allEnemiesZone = spawnZone(state, h1, {
      name: 'Storm',
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: false,
      hooks: [],
    });
    expect(resolveZoneTargets(state, allEnemiesZone)).toEqual(['e1', 'e2']);

    const allAlliesZone = spawnZone(state, h1, {
      name: 'Blessing',
      kind: 'aura',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hooks: [],
    });
    expect(resolveZoneTargets(state, allAlliesZone)).toEqual(['h1', 'h2']);

    const rangeHazard = spawnZone(state, h1, {
      name: 'Cloud',
      kind: 'hazard',
      targetScope: 'range_band',
      rangeBand: 'medium',
      sustainedOrAttuned: false,
      hooks: [],
    });
    expect(resolveZoneTargets(state, rangeHazard)).toEqual(['e2']);

    const rangeAura = spawnZone(state, h1, {
      name: 'Sanctuary',
      kind: 'aura',
      targetScope: 'range_band',
      rangeBand: 'medium',
      sustainedOrAttuned: true,
      hooks: [],
    });
    expect(resolveZoneTargets(state, rangeAura)).toEqual(['h2']);
  });

  it('absorbDamageWithBarriers overflows across multiple barriers and destroys depleted ones', () => {
    const hero = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const monster = makeSnapshot({ id: 'm1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState([{ snapshot: hero }, { snapshot: monster }]);

    const b1 = spawnZone(state, hero, {
      name: 'Outer Shield',
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      hp: 6,
      maxHp: 6,
      hooks: [],
    });
    const b2 = spawnZone(state, hero, {
      name: 'Inner Shield',
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      hp: 10,
      maxHp: 10,
      hooks: [],
    });
    // Enemy barrier must not absorb damage aimed at Heroes.
    spawnZone(state, monster, {
      name: 'Enemy Wall',
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      hp: 20,
      maxHp: 20,
      hooks: [],
    });

    const firstHit = absorbDamageWithBarriers(state, 'Heroes', 9);
    expect(firstHit).toEqual({
      remainingDamage: 0,
      absorbedTotal: 9,
      destroyedZoneIds: [b1.zoneId],
    });
    expect(b2.hp).toBe(7);
    expect(state.zones.map((z) => z.zoneId)).toEqual([b2.zoneId, 'zone_3']);

    const secondHit = absorbDamageWithBarriers(state, 'Heroes', 12);
    expect(secondHit).toEqual({
      remainingDamage: 5,
      absorbedTotal: 7,
      destroyedZoneIds: [b2.zoneId],
    });
    expect(state.zones.map((z) => z.zoneId)).toEqual(['zone_3']);
  });

  it('tickZones decrements duration only for activeCombatantId and removes expired zones', () => {
    const h1 = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const h2 = makeSnapshot({ id: 'h2', teamName: 'Heroes' });
    const state = makeFightState([{ snapshot: h1 }, { snapshot: h2 }]);

    const z1 = spawnZone(state, h1, {
      name: 'Short Hazard',
      kind: 'hazard',
      targetScope: 'all_enemies',
      durationRemaining: 1,
      sustainedOrAttuned: false,
      hooks: [],
    });
    const z2 = spawnZone(state, h1, {
      name: 'Long Hazard',
      kind: 'hazard',
      targetScope: 'all_enemies',
      durationRemaining: 3,
      sustainedOrAttuned: false,
      hooks: [],
    });
    const zOther = spawnZone(state, h2, {
      name: 'Other Zone',
      kind: 'aura',
      targetScope: 'all_allies',
      durationRemaining: 1,
      sustainedOrAttuned: false,
      hooks: [],
    });

    const tick = tickZones(state, 'h1');
    expect(tick.expiredZones.map((z) => z.zoneId)).toEqual([z1.zoneId]);
    expect(tick.activeZones.map((z) => z.zoneId)).toEqual([z2.zoneId]);
    expect(z2.durationRemaining).toBe(2);
    expect(zOther.durationRemaining).toBe(1);
    expect(state.zones.map((z) => z.zoneId)).toEqual([z2.zoneId, zOther.zoneId]);
  });

  it('clearSourceZones removes only sustainedOrAttuned zones owned by sourceId', () => {
    const h1 = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const h2 = makeSnapshot({ id: 'h2', teamName: 'Heroes' });
    const state = makeFightState([{ snapshot: h1 }, { snapshot: h2 }]);

    const sustained = spawnZone(state, h1, {
      name: 'Sustained Aura',
      kind: 'aura',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hooks: [],
    });
    const fixedDuration = spawnZone(state, h1, {
      name: 'Fixed Fire',
      kind: 'hazard',
      targetScope: 'all_enemies',
      durationRemaining: 3,
      sustainedOrAttuned: false,
      hooks: [],
    });
    const otherSustained = spawnZone(state, h2, {
      name: 'Ally Aura',
      kind: 'aura',
      targetScope: 'all_allies',
      sustainedOrAttuned: true,
      hooks: [],
    });

    const removed = clearSourceZones(state, 'h1');
    expect(removed.map((z) => z.zoneId)).toEqual([sustained.zoneId]);
    expect(state.zones.map((z) => z.zoneId)).toEqual([fixedDuration.zoneId, otherSustained.zoneId]);
  });

  it('damageFireVulnerableZones removes fireDestroys zones and returns only those with detonationAttack', () => {
    const h1 = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const state = makeFightState([{ snapshot: h1 }]);

    spawnZone(state, h1, {
      name: 'Plain Web',
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      fireDestroys: true,
      hooks: [],
    });
    const detonating = spawnZone(state, h1, {
      name: 'Gas Cloud',
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: false,
      fireDestroys: true,
      detonationAttack: {
        defenses: ['reflex'],
        isArea: true,
        isMagical: true,
        halfOnMiss: true,
      },
      hooks: [],
    });
    const sturdy = spawnZone(state, h1, {
      name: 'Stone Wall',
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      hp: 20,
      maxHp: 20,
      hooks: [],
    });

    const detonated = damageFireVulnerableZones(state);
    expect(detonated.map((z) => z.zoneId)).toEqual([detonating.zoneId]);
    expect(state.zones.map((z) => z.zoneId)).toEqual([sturdy.zoneId]);
  });

  it('tickZones subtracts selfDamagePerTurn and returns depleted detonation zones', () => {
    const h1 = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const state = makeFightState([{ snapshot: h1 }]);

    const burning = spawnZone(state, h1, {
      name: 'Volatile Wall',
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      hp: 5,
      maxHp: 10,
      selfDamagePerTurn: 5,
      detonationAttack: {
        defenses: ['armor_defense'],
        isArea: true,
        isMagical: true,
      },
      hooks: [],
    });
    const surviving = spawnZone(state, h1, {
      name: 'Slow Decay',
      kind: 'barrier',
      targetScope: 'all_allies',
      sustainedOrAttuned: false,
      hp: 10,
      maxHp: 10,
      selfDamagePerTurn: 4,
      hooks: [],
    });

    const tick = tickZones(state, 'h1');
    expect(tick.detonatedZones.map((z) => z.zoneId)).toEqual([burning.zoneId]);
    expect(tick.expiredZones.map((z) => z.zoneId)).toEqual([burning.zoneId]);
    expect(tick.activeZones.map((z) => z.zoneId)).toEqual([surviving.zoneId]);
    expect(surviving.hp).toBe(6);
    expect(state.zones.map((z) => z.zoneId)).toEqual([surviving.zoneId]);
  });

  it('resolveZoneTargets filters requiresShadowed and injuredOnly', () => {
    const h1 = makeSnapshot({ id: 'h1', teamName: 'Heroes' });
    const eLit = makeSnapshot({
      id: 'e_lit',
      teamName: 'Monsters',
      isMonster: true,
      maxHp: 20,
      injuryPoint: 10,
    });
    const eShadow = makeSnapshot({
      id: 'e_shadow',
      teamName: 'Monsters',
      isMonster: true,
      maxHp: 20,
      injuryPoint: 10,
    });
    const eInjured = makeSnapshot({
      id: 'e_injured',
      teamName: 'Monsters',
      isMonster: true,
      maxHp: 20,
      injuryPoint: 10,
    });
    const state = makeFightState([
      { snapshot: h1 },
      { snapshot: eLit, runtime: { shadowed: false, hp: 20 } },
      { snapshot: eShadow, runtime: { shadowed: true, hp: 15 } },
      { snapshot: eInjured, runtime: { shadowed: false, hp: 10 } },
    ]);

    const shadowZone = spawnZone(state, h1, {
      name: 'The Shadows Bite and Claw',
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      requiresShadowed: true,
      hooks: [],
    });
    expect(resolveZoneTargets(state, shadowZone)).toEqual(['e_shadow']);

    const injuredZone = spawnZone(state, h1, {
      name: 'Slowtime Field',
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      injuredOnly: true,
      hooks: [],
    });
    expect(resolveZoneTargets(state, injuredZone)).toEqual(['e_injured']);
  });

  it('buildZoneDetonationAttack builds reactive AoE for powderkeg detonation', () => {
    const h1 = makeSnapshot({ id: 'h1', teamName: 'Heroes', rank: 3 });
    const state = makeFightState([{ snapshot: h1 }]);
    const powderkeg = spawnZone(state, h1, {
      name: 'Powderkeg',
      kind: 'hazard',
      targetScope: 'all_enemies',
      sustainedOrAttuned: true,
      hp: 10,
      maxHp: 10,
      selfDamagePerTurn: 5,
      fireDestroys: true,
      dotDice: DicePool.xdy(3, 8),
      detonationAttack: {
        defenses: ['armor_defense', 'reflex'],
        isArea: true,
        isMagical: true,
        injuryEffectId: 'burn',
        halfOnMiss: true,
      },
      hooks: [],
    });

    const detonated = damageFireVulnerableZones(state);
    expect(detonated.map((z) => z.zoneId)).toEqual([powderkeg.zoneId]);

    const action = buildZoneDetonationAttack(detonated[0], h1.rank);
    expect(action.kind).toBe('attack');
    expect(action.name).toBe('Powderkeg (Detonation)');
    expect(action.defenses).toEqual(['armor_defense', 'reflex']);
    expect(action.areaRank).toBe(3);
    expect(action.halfOnMiss).toBe(true);
    expect(action.isReactive).toBe(true);
    expect(action.tags).toEqual(['Fire']);
    expect(action.damageDice.dice).toHaveLength(3);
  });
});
