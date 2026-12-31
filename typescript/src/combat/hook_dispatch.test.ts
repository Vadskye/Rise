import { executeTeamTurn, handleEndOfTurn, resolveAttack } from '@src/combat/combat_turn';
import type {
  AttackActionSpec,
  CombatHookEntry,
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
  TeamFightStats,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { applyEffect, tickEndOfTurnEffects } from '@src/combat/effects';
import { dispatchHooks } from '@src/combat/hook_dispatch';
import { DicePool } from '@src/core_mechanics/dice_pool';
import { describe, expect, it } from 'vitest';

function makeEmptyTeamStats(initialTotalHp: number): TeamFightStats {
  return {
    initialTotalHp,
    attacks: 0,
    hits: 0,
    targetAttempts: 0,
    actionHits: 0,
    dpr: {
      baseDamage: 0,
      power: 0,
      extraDice: 0,
      extraFlat: 0,
      damagePenalties: 0,
      critBonus: 0,
      explosionBonus: 0,
      featBonus: 0,
      archetypeBonus: 0,
      materialBonus: 0,
      augmentBonus: 0,
      buffDebuffDelta: 0,
      halfOnMiss: 0,
      dotDamage: 0,
      zoneDamage: 0,
      delayedDamage: 0,
      totalDamage: 0,
    },
    dprByCombatant: {},
    dprByAbility: {},
    vitalWoundsTaken: 0,
  };
}

function makeWeapon(overrides: Partial<WeaponSnapshot> = {}): WeaponSnapshot {
  return {
    name: 'longsword',
    accuracy: 2,
    damageDice: DicePool.xdy(1, 8),
    powerMultiplier: 1,
    rawTags: [],
    isHeavy: false,
    isLight: false,
    isImpact: false,
    isKeen: false,
    isRanged: false,
    isProjectile: false,
    isThrown: false,
    isNatural: false,
    sweepingCount: 0,
    enhancementBonus: 0,
    critAccuracyBonus: 0,
    ...overrides,
  };
}

function makeAttackAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Strike',
    usageTime: 'standard',
    cooldown: 0,
    staminaCost: 0,
    isMagical: false,
    tags: [],
    rank: 1,
    hooks: [],
    sourceKind: 'weapon',
    isBrawling: false,
    isStrike: true,
    isRanged: false,
    isProjectile: false,
    defenses: ['armor_defense'],
    areaRank: null,
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: 20, // High default accuracy so tests reliably hit unless overridden.
    critAccuracyBonus: 0,
    damageDice: DicePool.flat(5),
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
    ...overrides,
  };
}

function makeSnapshot(id: string, overrides: Partial<CombatantSnapshot> = {}): CombatantSnapshot {
  return {
    id,
    name: id,
    teamName: 'team1',
    isMonster: false,
    elite: false,
    level: 5,
    rank: 2,
    size: 'medium',
    dexterity: 2,
    hasShield: false,
    maxHp: 40,
    injuryPoint: 20,
    maxStamina: 8,
    maxAttunementPoints: 2,
    baseAccuracy: 6,
    brawlingAccuracy: 5,
    strikeAccuracyBonus: 0,
    mundanePower: 3,
    magicalPower: 0,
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
      immune: new Set<string>(),
      resistant: new Set<string>(),
      vulnerable: new Set<string>(),
    },
    weapons: [makeWeapon()],
    actions: [],
    hooks: [],
    targetPreference: 'Random',
    simHints: {},
    ...overrides,
  };
}

function makeRuntime(snapshot: CombatantSnapshot): CombatantRuntimeState {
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
    rangeBand: 'adjacent',
    engagedWithIds: [],
    turnActions: { standard: true, move: true, minor: true, elite: false },
    bonusAttacksRemaining: 0,
    speedDelta: 0,
    defeated: false,
  };
}

function makeState(snapshotsList: CombatantSnapshot[], seed: number = 42): FightState {
  const snapshots: Record<string, CombatantSnapshot> = {};
  const combatants: Record<string, CombatantRuntimeState> = {};
  const aliveIdsByTeam: Record<string, string[]> = {};
  const teamStats: Record<string, TeamFightStats> = {};

  for (const snap of snapshotsList) {
    snapshots[snap.id] = snap;
    combatants[snap.id] = makeRuntime(snap);
    aliveIdsByTeam[snap.teamName] ??= [];
    aliveIdsByTeam[snap.teamName].push(snap.id);
    if (!teamStats[snap.teamName]) {
      teamStats[snap.teamName] = makeEmptyTeamStats(0);
    }
    teamStats[snap.teamName].initialTotalHp += snap.maxHp;
  }

  return {
    snapshots,
    combatants,
    teamOrder: Object.keys(aliveIdsByTeam),
    aliveIdsByTeam,
    teamStats,
    zones: [],
    delayedEffects: [],
    nextZoneId: 1,
    nextEffectOrder: 1,
    round: 1,
    verbose: false,
    rng: createSeededRng(seed),
  };
}

describe('hook_dispatch', () => {
  it('supports material/augment damage buckets, flat poisoned dot, and all typed payload arrays', () => {
    const heroSnap = makeSnapshot('hero');
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap], 7);

    const hooks: CombatHookEntry[] = [
      {
        trigger: 'onHit',
        effect: { kind: 'extra_damage', flat: 3, source: 'material' },
      },
      {
        trigger: 'onHit',
        effect: { kind: 'extra_damage', flat: 2, source: 'augment' },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'dot',
          effectId: 'poisoned',
          dice: DicePool.empty(),
          flat: 4,
          duration: 'poison',
          doubleOnCrit: false,
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'delayed_damage',
          turns: 2,
          tickOn: 'target_turn_end',
          flat: 6,
          sourceBucket: 'misc',
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'spawn_zone',
          zone: {
            name: 'Fire Patch',
            kind: 'hazard',
            targetScope: 'all_enemies',
            sustainedOrAttuned: false,
            hooks: [],
          },
        },
      },
      {
        trigger: 'onHit',
        effect: { kind: 'heal', flat: 5, self: true },
      },
      {
        trigger: 'onHit',
        effect: { kind: 'remove_vital_wound', count: 1, self: true },
      },
      {
        trigger: 'onHit',
        effect: { kind: 'grant_action', slot: 'minor', count: 1 },
      },
      {
        trigger: 'onHit',
        effect: { kind: 'modify_speed', delta: 10, duration: 'fixed', turns: 2 },
      },
      {
        trigger: 'onHit',
        effect: { kind: 'retaliate', damageFlat: 7 },
      },
    ];

    const result = dispatchHooks(state, 'hero', 'foe', 'onHit', hooks);
    expect(result.extraDamageFlat).toBe(5);
    expect(result.extraDamageBySource.material).toBe(3);
    expect(result.extraDamageBySource.augment).toBe(2);
    expect(result.delayedDamages).toHaveLength(1);
    expect(result.delayedDamages[0]).toMatchObject({
      sourceId: 'hero',
      targetId: 'foe',
      turns: 2,
      flat: 6,
    });
    expect(result.spawnZones).toHaveLength(1);
    expect(result.spawnZones[0]).toMatchObject({
      sourceId: 'hero',
      teamName: 'team1',
    });
    expect(result.heals).toEqual([{ targetId: 'hero', dice: undefined, flat: 5, self: true }]);
    expect(result.vitalWoundRemovals).toEqual([{ targetId: 'hero', count: 1, self: true }]);
    expect(result.grantedActions).toEqual([{ combatantId: 'hero', slot: 'minor', count: 1 }]);
    expect(result.speedChanges).toEqual([
      { combatantId: 'hero', delta: 10, duration: 'fixed', turns: 2 },
    ]);
    expect(result.retaliations).toEqual([
      {
        actorId: 'hero',
        targetId: 'foe',
        damageDice: undefined,
        damageFlat: 7,
        isMagical: undefined,
        defenses: undefined,
      },
    ]);

    // Flat poisoned DoT leaves dotDice undefined so tickEndOfTurnEffects applies magnitude (4).
    const poison = state.combatants.foe.effects.find((e) => e.effectId === 'poisoned');
    expect(poison?.duration).toBe('poison');
    expect(poison?.dotDice).toBeUndefined();
    expect(poison?.magnitude).toBe(4);
    const dotResult = tickEndOfTurnEffects(state, 'foe');
    expect(dotResult.dotDamage).toBe(4);
    expect(state.combatants.foe.hp).toBe(36);
  });

  it('dispatches onTurnStart and onTurnEnd from combatant snapshot.hooks', () => {
    const heroSnap = makeSnapshot('hero', {
      hooks: [
        {
          trigger: 'onTurnStart',
          effect: { kind: 'apply_effect', effectId: 'braced', duration: 'fixed', self: true },
        },
        {
          trigger: 'onTurnEnd',
          effect: { kind: 'apply_effect', effectId: 'shielded', duration: 'fixed', self: true },
        },
      ],
    });
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap], 1);

    executeTeamTurn('team1', state);
    expect(state.combatants.hero.effects.map((e) => e.effectId)).toContain('braced');
    expect(state.combatants.hero.effects.map((e) => e.effectId)).toContain('shielded');

    // Also verify handleEndOfTurn directly dispatches onTurnEnd before DoT tick expiry.
    state.combatants.hero.effects = [];
    handleEndOfTurn('hero', state);
    expect(state.combatants.hero.effects.map((e) => e.effectId)).toEqual(['shielded']);
  });

  it('dispatches conditional_cleanse (roll_d10 and auto_by_tag), bleed_equal_to_damage, and prevent_next_condition', () => {
    const heroSnap = makeSnapshot('hero', {
      hooks: [
        {
          trigger: 'onTurnEnd',
          effect: {
            kind: 'conditional_cleanse',
            mode: 'auto_by_tag',
            removeCount: 1,
            tags: ['compulsion', 'emotion'],
          },
        },
      ],
    });
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap], 1);

    // Non-matching condition stays; frightened (emotion) is removed.
    applyEffect(state, 'hero', {
      instanceId: 'e1',
      effectId: 'slowed',
      sourceKey: 's1',
      sourceId: 'foe',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'e2',
      effectId: 'frightened',
      sourceKey: 's2',
      sourceId: 'foe',
      duration: 'condition',
    });
    handleEndOfTurn('hero', state);
    expect(state.combatants.hero.effects.map((e) => e.effectId)).toEqual(['slowed']);

    // bleed_equal_to_damage applies bleed equal to damageDealt
    const bleedResult = dispatchHooks(
      state,
      'hero',
      'foe',
      'onHit',
      [{ trigger: 'onHit', effect: { kind: 'bleed_equal_to_damage', duration: 'fixed' } }],
      { damageDealt: 13 },
    );
    expect(bleedResult.appliedEffects).toEqual([{ targetId: 'foe', effectId: 'bleed' }]);
    expect(state.combatants.foe.effects[0]?.magnitude).toBe(13);
    expect(state.combatants.foe.effects[0]?.duration).toBe('fixed');

    // prevent_next_condition discards incoming condition and dismisses its source effect
    applyEffect(state, 'hero', {
      instanceId: 'bp',
      effectId: 'shielded',
      sourceKey: 'spell:blessing of perseverance',
      sourceId: 'hero',
      duration: 'attuned',
      hooks: [
        {
          trigger: 'onTurnEnd',
          effect: {
            kind: 'prevent_next_condition',
            dismissSourceKey: 'spell:blessing of perseverance',
          },
        },
      ],
    });
    const blocked = applyEffect(state, 'hero', {
      instanceId: 'c1',
      effectId: 'dazed',
      sourceKey: 'foe:daze',
      sourceId: 'foe',
      duration: 'condition',
    });
    expect(blocked).toBe(false);
    expect(
      state.combatants.hero.effects.some((e) => e.sourceKey === 'spell:blessing of perseverance'),
    ).toBe(false);
    expect(state.combatants.hero.effects.some((e) => e.effectId === 'dazed')).toBe(false);
  });

  it('widens hasHooks to include attacker snapshot.hooks during resolveAttack', () => {
    const heroSnap = makeSnapshot('hero', {
      hooks: [
        {
          trigger: 'onAttackRoll',
          effect: { kind: 'extra_damage', flat: 4, source: 'buff' },
        },
        {
          trigger: 'onHit',
          effect: { kind: 'apply_effect', effectId: 'exposed', duration: 'condition' },
        },
      ],
    });
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true, maxHp: 40 });
    const state = makeState([heroSnap, foeSnap], 5);

    resolveAttack(
      'hero',
      ['foe'],
      makeAttackAction({ hooks: [], accuracyModifier: 2 }),
      state,
      'team1',
    );
    expect(state.teamStats.team1.dpr.buffDebuffDelta).toBeGreaterThanOrEqual(4);
    expect(state.combatants.foe.hp).toBe(40 - state.teamStats.team1.dpr.totalDamage);
    expect(state.combatants.foe.effects.some((e) => e.effectId === 'exposed')).toBe(true);
  });

  it('dispatches defender onAttacked, onBeingHit, and onMissAgainstSelf hooks', () => {
    const heroSnap = makeSnapshot('hero');
    const foeSnap = makeSnapshot('foe', {
      teamName: 'team2',
      isMonster: true,
      hooks: [
        {
          trigger: 'onAttacked',
          effect: { kind: 'apply_effect', effectId: 'braced', duration: 'fixed', self: true },
        },
        {
          trigger: 'onBeingHit',
          effect: { kind: 'apply_effect', effectId: 'dazed', duration: 'condition' },
        },
        {
          trigger: 'onMissAgainstSelf',
          effect: { kind: 'apply_effect', effectId: 'exposed', duration: 'condition' },
        },
      ],
    });

    // Hit case: onAttacked + onBeingHit fire; onMissAgainstSelf does not.
    const hitState = makeState([heroSnap, foeSnap], 3);
    resolveAttack('hero', ['foe'], makeAttackAction({ accuracyModifier: 30 }), hitState, 'team1');
    expect(hitState.combatants.foe.effects.map((e) => e.effectId)).toEqual(['braced']);
    expect(hitState.combatants.hero.effects.map((e) => e.effectId)).toEqual(['dazed']);

    // Miss case: onAttacked + onMissAgainstSelf fire; onBeingHit does not.
    const missState = makeState([heroSnap, foeSnap], 3);
    resolveAttack('hero', ['foe'], makeAttackAction({ accuracyModifier: -30 }), missState, 'team1');
    expect(missState.combatants.foe.effects.map((e) => e.effectId)).toEqual(['braced']);
    expect(missState.combatants.hero.effects.map((e) => e.effectId)).toEqual(['exposed']);
  });

  it('prevents chaining on mutual retaliate (A hits B -> B retaliates -> A does not retaliate back)', () => {
    const heroSnap = makeSnapshot('hero', {
      baseAccuracy: 20,
      maxHp: 50,
      hooks: [
        {
          trigger: 'onBeingHit',
          effect: { kind: 'retaliate', damageDice: DicePool.flat(10) },
        },
      ],
    });
    const foeSnap = makeSnapshot('foe', {
      teamName: 'team2',
      isMonster: true,
      baseAccuracy: 20,
      maxHp: 50,
      hooks: [
        {
          trigger: 'onBeingHit',
          effect: { kind: 'retaliate', damageDice: DicePool.flat(8) },
        },
      ],
    });
    const state = makeState([heroSnap, foeSnap], 9);

    resolveAttack(
      'hero',
      ['foe'],
      makeAttackAction({ accuracyModifier: 4, damageDice: DicePool.flat(5) }),
      state,
      'team1',
    );
    // Hero hit foe once (no secondary retaliation hit back onto foe); foe retaliated against hero once.
    const heroDealt = state.teamStats.team1.dpr.totalDamage;
    expect(heroDealt).toBeGreaterThan(0);
    expect(state.combatants.foe.hp).toBe(50 - heroDealt);
    expect(state.combatants.hero.hp).toBeLessThan(50);
    expect(50 - state.combatants.hero.hp).toBeGreaterThanOrEqual(8);
  });

  it('triggers handleCreatureDeath when retaliation is lethal', () => {
    const heroSnap = makeSnapshot('hero', {
      maxHp: 10,
      injuryPoint: 5,
    });
    const foeSnap = makeSnapshot('foe', {
      teamName: 'team2',
      isMonster: true,
      baseAccuracy: 25,
      maxHp: 50,
      hooks: [
        {
          trigger: 'onBeingHit',
          effect: { kind: 'retaliate', damageDice: DicePool.flat(30) },
        },
      ],
    });
    const state = makeState([heroSnap, foeSnap], 11);

    // Apply a source-bound effect from hero onto foe so handleCreatureDeath proves it cleared it.
    applyEffect(state, 'foe', {
      instanceId: 'fr:hero',
      effectId: 'frightened',
      sourceKey: 'fear:hero',
      sourceId: 'hero',
      duration: 'condition',
    });

    resolveAttack(
      'hero',
      ['foe'],
      makeAttackAction({ accuracyModifier: 30, damageDice: DicePool.flat(4) }),
      state,
      'team1',
    );

    expect(state.combatants.hero.defeated).toBe(true);
    expect(state.aliveIdsByTeam.team1).toEqual([]);
    expect(state.combatants.foe.effects).toHaveLength(0);
  });

  it('acidic blood onDamageTaken fires at most once per turn on defender HP loss (not attacker hit)', () => {
    const heroSnap = makeSnapshot('hero', {
      maxHp: 200,
      injuryPoint: 100,
      hooks: [
        {
          trigger: 'onDamageTaken',
          effect: {
            kind: 'retaliate',
            damageDice: DicePool.flat(6),
            isMagical: true,
            defenses: ['fortitude', 'reflex'],
            halfOnMiss: true,
            oncePerTurn: true,
            sourceKey: 'spell:acidic blood',
          },
        },
      ],
    });
    const foeSnap = makeSnapshot('foe', {
      teamName: 'team2',
      isMonster: true,
      baseAccuracy: 10,
      maxHp: 100,
      defenses: {
        armor_defense: 10,
        brawn: 10,
        fortitude: 10,
        reflex: 10,
        mental: 10,
      },
    });
    const state = makeState([heroSnap, foeSnap], 17);

    // 1. Hero attacks foe (attacker hit): acidic blood on hero must NOT trigger.
    resolveAttack(
      'hero',
      ['foe'],
      makeAttackAction({ accuracyModifier: 5, damageDice: DicePool.flat(4) }),
      state,
      'team1',
    );
    expect(state.combatants.hero.triggeredThisTurnSourceKeys ?? []).toHaveLength(0);

    // 2. Foe attacks hero twice for HP loss: acidic blood triggers ONCE on first hit, not second.
    resolveAttack(
      'foe',
      ['hero'],
      makeAttackAction({ accuracyModifier: 5, damageDice: DicePool.flat(5) }),
      state,
      'team2',
    );
    const foeHpAfterFirst = state.combatants.foe.hp;
    expect(foeHpAfterFirst).toBeLessThan(96);
    expect(state.combatants.hero.triggeredThisTurnSourceKeys).toEqual(['spell:acidic blood']);

    resolveAttack(
      'foe',
      ['hero'],
      makeAttackAction({ accuracyModifier: 5, damageDice: DicePool.flat(5) }),
      state,
      'team2',
    );
    expect(state.combatants.foe.hp).toBe(foeHpAfterFirst);

    // 3. Clearing triggeredThisTurnSourceKeys (start of next turn) lets it trigger again.
    state.combatants.hero.triggeredThisTurnSourceKeys = [];
    resolveAttack(
      'foe',
      ['hero'],
      makeAttackAction({ accuracyModifier: 5, damageDice: DicePool.flat(5) }),
      state,
      'team2',
    );
    expect(state.combatants.foe.hp).toBeLessThan(foeHpAfterFirst);
  });
});
