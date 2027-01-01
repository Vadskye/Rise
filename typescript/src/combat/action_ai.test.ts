import { describe, expect, it } from 'vitest';
import { buildD10Pmf, scoreActionForTargets, selectBestAction } from '@src/combat/action_ai';
import {
  computeDamageBreakdown,
  evaluateConditionalMultiplier,
  evaluateSecondaryConditionalExtraDamage,
  evaluateUnconditionalExtraDamage,
} from '@src/combat/combat_math';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  ExplosionPredicate,
  FightState,
  SelfBuffActionSpec,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { applyEffect } from '@src/combat/effects';
import { DicePool } from '@src/core_mechanics/dice_pool';

function makeWeapon(overrides: Partial<WeaponSnapshot> = {}): WeaponSnapshot {
  return {
    name: 'longsword',
    accuracy: 1,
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

function makeAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Strike',
    usageTime: 'standard',
    isMagical: false,
    isBrawling: false,
    isStrike: true,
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
    damageDice: DicePool.xdy(1, 8),
    weaponMultiplier: 1,
    globalMultiplier: 1,
    powerMultiplier: 1,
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
    sourceKind: 'weapon',
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<CombatantSnapshot> = {}): CombatantSnapshot {
  return {
    id: 'pc1',
    name: 'Hero',
    teamName: 'PCs',
    isMonster: false,
    elite: false,
    level: 5,
    rank: 2,
    size: 'medium',
    dexterity: 2,
    hasShield: false,
    maxHp: 40,
    injuryPoint: 20,
    maxStamina: 10,
    maxAttunementPoints: 2,
    baseAccuracy: 6,
    brawlingAccuracy: 5,
    strikeAccuracyBonus: 0,
    mundanePower: 4,
    magicalPower: 2,
    defenses: {
      armor_defense: 15,
      brawn: 14,
      fortitude: 14,
      reflex: 14,
      mental: 14,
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
    actions: [makeAction()],
    hooks: [],
    targetPreference: 'Random',
    simHints: {},
    ...overrides,
  };
}

function makeRuntime(overrides: Partial<CombatantRuntimeState> = {}): CombatantRuntimeState {
  return {
    hp: 40,
    vitalWounds: {
      wounds: [],
      priorNegativeThresholdCount: 0,
      isDying: false,
      isDead: false,
    },
    stamina: { current: 10, effectiveMax: 10, penalty: 0 },
    attunements: [],
    sustainedAbilityNames: [],
    cooldowns: {},
    effects: [],
    rangeBand: 'short',
    engagedWithIds: [],
    turnActions: { standard: true, move: true, minor: true, elite: false },
    bonusAttacksRemaining: 0,
    speedDelta: 0,
    defeated: false,
    ...overrides,
  };
}

function makeFightState(
  snapshots: Record<string, CombatantSnapshot>,
  combatants: Record<string, CombatantRuntimeState>,
): FightState {
  const teamOrder: string[] = [];
  const aliveIdsByTeam: Record<string, string[]> = {};
  const teamStats: FightState['teamStats'] = {};

  for (const [id, snap] of Object.entries(snapshots)) {
    if (!aliveIdsByTeam[snap.teamName]) {
      teamOrder.push(snap.teamName);
      aliveIdsByTeam[snap.teamName] = [];
      teamStats[snap.teamName] = {
        initialTotalHp: 0,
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
    teamStats[snap.teamName].initialTotalHp += snap.maxHp;
    if (!combatants[id].defeated) {
      aliveIdsByTeam[snap.teamName].push(id);
    }
  }

  return {
    snapshots,
    combatants,
    teamOrder,
    aliveIdsByTeam,
    teamStats,
    zones: [],
    delayedEffects: [],
    nextZoneId: 1,
    nextEffectOrder: 1,
    round: 1,
    verbose: false,
    rng: createSeededRng(100),
  };
}

function sum(values: readonly number[]): number {
  let total = 0;
  for (const v of values) {
    total += v;
  }
  return total;
}

function mean(values: readonly number[]): number {
  let total = 0;
  for (let i = 1; i < values.length; i++) {
    total += i * values[i];
  }
  return total;
}

describe('buildD10Pmf', () => {
  const defaultPred: ExplosionPredicate = {
    firstDie: (r) => r === 10,
    bonusDie: (r) => r === 10,
    maxExplosions: 2,
  };
  const primedPred: ExplosionPredicate = {
    firstDie: () => true,
    bonusDie: (r) => r === 10,
    maxExplosions: 2,
  };
  const sickenedPred: ExplosionPredicate = {
    firstDie: (r) => r === 10,
    bonusDie: (r) => r === 10,
    maxExplosions: 2,
    suppressed: true,
  };

  it('sums to 1.0 across normal, primed, sickened, focused, and distracted modes', () => {
    const cases: [string, ExplosionPredicate, 'normal' | 'focused' | 'distracted'][] = [
      ['default/normal', defaultPred, 'normal'],
      ['primed/normal', primedPred, 'normal'],
      ['sickened/normal', sickenedPred, 'normal'],
      ['default/focused', defaultPred, 'focused'],
      ['default/distracted', defaultPred, 'distracted'],
      ['primed/focused', primedPred, 'focused'],
      ['sickened/distracted', sickenedPred, 'distracted'],
    ];

    for (const [label, pred, mode] of cases) {
      const pmf = buildD10Pmf(pred, mode);
      expect(pmf, `${label} length`).toHaveLength(31);
      expect(pmf[0], `${label} index 0`).toBe(0);
      expect(sum(pmf), `${label} sums to 1`).toBeCloseTo(1.0, 12);
    }

    // Sickened has zero probability above 10; normal exploding maxes at 30.
    const sickPmf = buildD10Pmf(sickenedPred, 'normal');
    expect(sickPmf[11]).toBe(0);
    expect(mean(sickPmf), 'sickened mean = 5.5').toBeCloseTo(5.5, 10);

    const normalPmf = buildD10Pmf(defaultPred, 'normal');
    expect(normalPmf[30]).toBeCloseTo(0.001, 12);
    expect(mean(buildD10Pmf(defaultPred, 'focused'))).toBeGreaterThan(mean(normalPmf));
    expect(mean(buildD10Pmf(defaultPred, 'distracted'))).toBeLessThan(mean(normalPmf));
  });

  it('memoizes by predicate signature and returns identical cached array references', () => {
    const predA: ExplosionPredicate = {
      firstDie: (r) => r === 10,
      bonusDie: (r) => r === 10,
      maxExplosions: 2,
    };
    const predB: ExplosionPredicate = {
      firstDie: (r) => r >= 10,
      bonusDie: (r) => r > 9,
      maxExplosions: 2,
    };

    const pmfA = buildD10Pmf(predA, 'normal');
    const pmfB = buildD10Pmf(predB, 'normal');
    expect(pmfA).toBe(pmfB);
  });
});

describe('scoreActionForTargets', () => {
  it('prefers Vulnerable target over higher-HP neutral target', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs', baseAccuracy: 6 });
    const neutral = makeSnapshot({
      id: 't_neutral',
      teamName: 'Monsters',
      isMonster: true,
      maxHp: 80,
      defenses: { armor_defense: 15, brawn: 15, fortitude: 15, reflex: 15, mental: 15 },
    });
    const vulnerable = makeSnapshot({
      id: 't_vuln',
      teamName: 'Monsters',
      isMonster: true,
      maxHp: 30,
      defenses: { armor_defense: 15, brawn: 15, fortitude: 15, reflex: 15, mental: 15 },
      tagDefenses: {
        immune: new Set<string>(),
        resistant: new Set<string>(),
        vulnerable: new Set(['fire']),
      },
    });
    const state = makeFightState(
      { a1: attacker, t_neutral: neutral, t_vuln: vulnerable },
      { a1: makeRuntime(), t_neutral: makeRuntime({ hp: 80 }), t_vuln: makeRuntime({ hp: 30 }) },
    );

    const fireBolt = makeAction({
      name: 'Fire Bolt',
      isMagical: true,
      isStrike: false,
      tags: ['Fire'] as AttackActionSpec['tags'],
      defenses: ['reflex'],
    });
    const scored = scoreActionForTargets(state, 'a1', fireBolt, ['t_neutral', 't_vuln']);
    expect(scored.targetIds).toEqual(['t_vuln']);
    expect(scored.expectedValue).toBeGreaterThan(0);
  });

  it('skips Immune and panicked-source targets', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs' });
    const immune = makeSnapshot({
      id: 't_imm',
      teamName: 'Monsters',
      isMonster: true,
      tagDefenses: {
        immune: new Set(['fire']),
        resistant: new Set<string>(),
        vulnerable: new Set<string>(),
      },
    });
    const panickedSource = makeSnapshot({ id: 't_fear', teamName: 'Monsters', isMonster: true });
    const valid = makeSnapshot({ id: 't_ok', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: attacker, t_imm: immune, t_fear: panickedSource, t_ok: valid },
      { a1: makeRuntime(), t_imm: makeRuntime(), t_fear: makeRuntime(), t_ok: makeRuntime() },
    );

    applyEffect(state, 'a1', {
      instanceId: 'pan-1',
      effectId: 'panicked',
      sourceKey: 'panicked:test',
      sourceId: 't_fear',
      duration: 'condition',
    });

    const fireSpell = makeAction({
      name: 'Fireball',
      isMagical: true,
      isStrike: false,
      areaRank: 2,
      tags: ['Fire'] as AttackActionSpec['tags'],
      defenses: ['reflex'],
    });
    const scored = scoreActionForTargets(state, 'a1', fireSpell, ['t_imm', 't_fear', 't_ok']);
    expect(scored.targetIds).toEqual(['t_ok']);
  });

  it('prioritizes injured-gated execute/debuff when target is injured', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs', baseAccuracy: 8 });
    const target = makeSnapshot({
      id: 't1',
      teamName: 'Monsters',
      isMonster: true,
      maxHp: 40,
      injuryPoint: 20,
    });
    const baseStrike = makeAction({ name: 'Basic Strike' });
    const executeStrike = makeAction({
      name: 'Execution',
      debuffsToApply: [{ type: 'unconscious', duration: 'condition', requirement: 'injured' }],
    });

    const healthyState = makeFightState(
      { a1: attacker, t1: target },
      { a1: makeRuntime(), t1: makeRuntime({ hp: 40 }) },
    );
    const injuredState = makeFightState(
      { a1: attacker, t1: target },
      { a1: makeRuntime(), t1: makeRuntime({ hp: 15 }) },
    );

    const healthyExecute = scoreActionForTargets(healthyState, 'a1', executeStrike, ['t1']);
    const healthyBasic = scoreActionForTargets(healthyState, 'a1', baseStrike, ['t1']);
    expect(healthyExecute.expectedValue).toBeCloseTo(healthyBasic.expectedValue, 5);

    const injuredBest = selectBestAction(injuredState, 'a1', [baseStrike, executeStrike], ['t1']);
    expect(injuredBest?.action.name).toBe('Execution');
  });

  it('respects all 5 StaminaPolicy modes', () => {
    const attacker = makeSnapshot({
      id: 'a1',
      teamName: 'PCs',
      maxStamina: 10,
      baseAccuracy: 8,
    });
    const target = makeSnapshot({ id: 't1', teamName: 'Monsters', isMonster: true });

    const heavyCost = makeAction({
      name: 'Cost 6',
      staminaCost: 6,
      damageDice: DicePool.xdy(3, 8),
    });
    const moderateCost = makeAction({
      name: 'Cost 4',
      staminaCost: 4,
      damageDice: DicePool.xdy(2, 8),
    });

    const state = makeFightState(
      { a1: attacker, t1: target },
      {
        a1: makeRuntime({ stamina: { current: 4, effectiveMax: 10, penalty: 0 } }),
        t1: makeRuntime(),
      },
    );

    // spendNone forbids any cost > 0 and Desperate Exertion.
    expect(
      scoreActionForTargets(state, 'a1', moderateCost, ['t1'], {
        staminaPolicy: 'spendNone',
        allowDesperateExertion: true,
      }).expectedValue,
    ).toBe(-Infinity);

    // spendToHalf requires current - cost >= ceil(10 / 2) = 5 (current is 4 -> blocked).
    expect(
      scoreActionForTargets(state, 'a1', moderateCost, ['t1'], {
        staminaPolicy: 'spendToHalf',
      }).expectedValue,
    ).toBe(-Infinity);

    // reserve = 2 allows current 4 - 2 = 2, blocks cost 4 (4 - 4 = 0 < 2).
    const cost2 = makeAction({ name: 'Cost 2', staminaCost: 2, damageDice: DicePool.xdy(2, 8) });
    expect(
      scoreActionForTargets(state, 'a1', cost2, ['t1'], {
        staminaPolicy: 'reserve',
        staminaReserve: 2,
      }).expectedValue,
    ).toBeGreaterThan(0);
    expect(
      scoreActionForTargets(state, 'a1', moderateCost, ['t1'], {
        staminaPolicy: 'reserve',
        staminaReserve: 2,
      }).expectedValue,
    ).toBe(-Infinity);

    // spendToZero allows cost 4 (4 - 4 = 0), blocks cost 6 (4 - 6 = -2).
    expect(
      scoreActionForTargets(state, 'a1', moderateCost, ['t1'], {
        staminaPolicy: 'spendToZero',
      }).expectedValue,
    ).toBeGreaterThan(0);
    expect(
      scoreActionForTargets(state, 'a1', heavyCost, ['t1'], {
        staminaPolicy: 'spendToZero',
      }).expectedValue,
    ).toBe(-Infinity);

    // burnNegative allows cost 6 (4 - 6 = -2 >= -4).
    expect(
      scoreActionForTargets(state, 'a1', heavyCost, ['t1'], {
        staminaPolicy: 'burnNegative',
      }).expectedValue,
    ).toBeGreaterThan(0);
  });

  it('picks halfOnMiss / Impact over zero-on-miss against ultra-high defense', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs', baseAccuracy: 2 });
    const tank = makeSnapshot({
      id: 't1',
      teamName: 'Monsters',
      isMonster: true,
      defenses: { armor_defense: 30, brawn: 30, fortitude: 30, reflex: 30, mental: 30 },
    });
    const state = makeFightState(
      { a1: attacker, t1: tank },
      { a1: makeRuntime(), t1: makeRuntime() },
    );

    const normal = makeAction({ name: 'Normal', damageDice: DicePool.xdy(2, 8) });
    const halfMiss = makeAction({
      name: 'Reliable',
      damageDice: DicePool.xdy(2, 8),
      halfOnMiss: true,
    });

    const best = selectBestAction(state, 'a1', [normal, halfMiss], ['t1']);
    expect(best?.action.name).toBe('Reliable');
    expect(best!.expectedValue).toBeGreaterThan(
      scoreActionForTargets(state, 'a1', normal, ['t1']).expectedValue,
    );

    // Impact triggers against a moderate miss margin (<= 5) even without halfOnMiss.
    const reachableTank = makeSnapshot({
      id: 't2',
      teamName: 'Monsters',
      isMonster: true,
      defenses: { armor_defense: 12, brawn: 12, fortitude: 12, reflex: 12, mental: 12 },
    });
    const state2 = makeFightState(
      { a1: attacker, t2: reachableTank },
      { a1: makeRuntime(), t2: makeRuntime() },
    );
    const impact = makeAction({
      name: 'Impact',
      damageDice: DicePool.xdy(2, 8),
      impactMissThreshold: 5,
    });
    expect(scoreActionForTargets(state2, 'a1', impact, ['t2']).expectedValue).toBeGreaterThan(
      scoreActionForTargets(state2, 'a1', normal, ['t2']).expectedValue,
    );
  });

  it('chooses Dual Strike vs single-weapon strike by EV (Monk fist x2 weighing -3 acc vs 2d6)', () => {
    const fist = makeWeapon({
      name: 'fist',
      accuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
      isLight: false,
      isHeavy: false,
      isNatural: true,
    });
    const monk = makeSnapshot({
      id: 'monk',
      teamName: 'PCs',
      dexterity: 3,
      hasShield: false,
      baseAccuracy: 6,
      mundanePower: 4,
      weapons: [fist, fist],
    });
    const lowDefTarget = makeSnapshot({
      id: 't_low',
      teamName: 'Monsters',
      isMonster: true,
      defenses: { armor_defense: 5, brawn: 5, fortitude: 5, reflex: 5, mental: 5 },
    });
    const highDefTarget = makeSnapshot({
      id: 't_high',
      teamName: 'Monsters',
      isMonster: true,
      defenses: { armor_defense: 15, brawn: 15, fortitude: 15, reflex: 15, mental: 15 },
    });

    const punch = makeAction({
      name: 'Unarmed Strike',
      isStrike: true,
      weaponAccuracy: 0,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
    });

    const lowState = makeFightState(
      { monk, t_low: lowDefTarget },
      { monk: makeRuntime(), t_low: makeRuntime() },
    );
    const lowScored = scoreActionForTargets(lowState, 'monk', punch, ['t_low']);
    expect(lowScored.useDualStrike, '2d6 beats -3 acc against low defense').toBe(true);

    const highState = makeFightState(
      { monk, t_high: highDefTarget },
      { monk: makeRuntime(), t_high: makeRuntime() },
    );
    const highScored = scoreActionForTargets(highState, 'monk', punch, ['t_high']);
    expect(highScored.useDualStrike, 'single 1d6 at +0 beats 2d6 at -3 against high defense').toBe(
      false,
    );

    // Grappling a humanoid blocks Dual Strike even against low defense.
    applyEffect(lowState, 'monk', {
      instanceId: 'grap-1',
      effectId: 'grappled',
      sourceKey: 'grappled:test',
      sourceId: 't_low',
      duration: 'condition',
    });
    const grappledScored = scoreActionForTargets(lowState, 'monk', punch, ['t_low']);
    expect(grappledScored.useDualStrike, 'grappled blocks dual strike').toBe(false);
  });

  it('cannotDualStrike prevents Dual Strike even when dual wielding against low defense', () => {
    const rogue = makeSnapshot({
      id: 'rogue',
      dexterity: 4,
      hasShield: false,
      baseAccuracy: 10,
      mundanePower: 2,
      weapons: [
        makeWeapon({ name: 'dagger', accuracy: 0, damageDice: DicePool.xdy(1, 6), isLight: true }),
        makeWeapon({ name: 'dagger', accuracy: 0, damageDice: DicePool.xdy(1, 6), isLight: true }),
      ],
    });
    const lowDefTarget = makeSnapshot({
      id: 't_low',
      teamName: 'Monsters',
      isMonster: true,
      defenses: { armor_defense: 5, brawn: 5, fortitude: 5, reflex: 5, mental: 5 },
    });
    const lockedStrike = makeAction({
      name: 'Locked Strike',
      isStrike: true,
      cannotDualStrike: true,
      damageDice: DicePool.xdy(1, 6),
      powerMultiplier: 1,
    });
    const state = makeFightState(
      { rogue, t_low: lowDefTarget },
      { rogue: makeRuntime(), t_low: makeRuntime() },
    );

    const scored = scoreActionForTargets(state, 'rogue', lockedStrike, ['t_low']);
    expect(scored.useDualStrike, 'cannotDualStrike must disable Dual Strike').toBe(false);
  });

  it('selects self_buff prebuff when inactive and skips it when all effects are already active', () => {
    const hero = makeSnapshot({
      id: 'hero',
      simHints: { prebuffAbilityNames: ['Inner Focus'] },
    });
    const target = makeSnapshot({
      id: 't1',
      teamName: 'Monsters',
      isMonster: true,
    });
    const prebuff: SelfBuffActionSpec = {
      kind: 'self_buff',
      name: 'Inner Focus',
      usageTime: 'standard',
      cooldown: 0,
      staminaCost: 0,
      isMagical: false,
      tags: [],
      rank: 1,
      hooks: [],
      sourceKind: 'maneuver',
      effectsToApply: [{ effectId: 'focused', duration: 'condition' }],
    };
    const strike = makeAction({ name: 'Strike', damageDice: DicePool.xdy(1, 6) });
    const state = makeFightState({ hero, t1: target }, { hero: makeRuntime(), t1: makeRuntime() });

    const firstChoice = selectBestAction(state, 'hero', [strike, prebuff], ['t1']);
    expect(firstChoice?.action.name, 'prebuff should be chosen when inactive').toBe('Inner Focus');

    applyEffect(state, 'hero', {
      instanceId: 'focused-1',
      effectId: 'focused',
      sourceKey: 'Inner Focus:focused',
      sourceId: 'hero',
      duration: 'condition',
    });

    const secondChoice = selectBestAction(state, 'hero', [strike, prebuff], ['t1']);
    expect(
      secondChoice?.action.name,
      'prebuff should be skipped once all its effects are active',
    ).toBe('Strike');
  });

  it('evaluates cannotExplode PMF suppression without tail above 10', () => {
    const pmf = buildD10Pmf(
      {
        firstDie: (roll) => roll >= 10,
        bonusDie: (roll) => roll >= 10,
        maxExplosions: 2,
        suppressed: true,
      },
      'normal',
    );
    for (let total = 11; total < pmf.length; total++) {
      expect(pmf[total]).toBe(0);
    }
    expect(pmf[10]).toBeCloseTo(0.1, 6);
  });

  it('evaluates unconditional extraDamagePowerFactor and extraDamagePowerPerDie', () => {
    const half = evaluateUnconditionalExtraDamage(7, { extraDamagePowerFactor: 0.5 });
    expect(half.flatBonus).toBe(3);
    expect(half.extraDice.dice).toHaveLength(0);

    const full = evaluateUnconditionalExtraDamage(7, { extraDamagePowerFactor: 1 });
    expect(full.flatBonus).toBe(7);

    const perDie = evaluateUnconditionalExtraDamage(7, {
      extraDamagePowerPerDie: { dieSize: 6, powerDivisor: 2 },
    });
    expect(perDie.flatBonus).toBe(0);
    expect(perDie.extraDice.toString()).toBe('3d6');
  });

  it('evaluates conditionalMultiplier across closed requirement union', () => {
    const attacker = makeSnapshot({ id: 'hero', teamName: 'Team A' });
    const target = makeSnapshot({
      id: 't1',
      teamName: 'Team B',
      isMonster: true,
      maxHp: 40,
      injuryPoint: 20,
    });
    const injuredState = makeRuntime({ hp: 20 });
    const healthyState = makeRuntime({ hp: 40 });
    const proneState = makeRuntime({
      effects: [
        {
          instanceId: 'p1',
          effectId: 'prone',
          sourceKey: 'prone',
          sourceId: 'hero',
          order: 1,
          duration: 'condition',
        },
      ],
    });
    const vulnerableState = makeRuntime({
      hp: 40,
      effects: [
        {
          instanceId: 'v1',
          effectId: 'vulnerable',
          sourceKey: 'vulnerable',
          sourceId: 'hero',
          order: 1,
          duration: 'condition',
        },
      ],
    });

    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'injured', multiplier: 2 } },
        attacker,
        makeRuntime(),
        target,
        injuredState,
      ),
    ).toBe(2);
    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'injured', multiplier: 2 } },
        attacker,
        makeRuntime(),
        target,
        healthyState,
      ),
    ).toBe(1);
    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'prone', multiplier: 3 } },
        attacker,
        makeRuntime(),
        target,
        proneState,
      ),
    ).toBe(3);
    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'vulnerable_or_injured', multiplier: 2 } },
        attacker,
        makeRuntime(),
        target,
        vulnerableState,
      ),
    ).toBe(2);
    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'damaged_you_since_last_turn', multiplier: 2 } },
        attacker,
        makeRuntime({ lastDamagedByIds: ['t1'] }),
        target,
        healthyState,
      ),
    ).toBe(2);
    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'hit_last_turn', multiplier: 2 } },
        attacker,
        makeRuntime({ lastTurnHitTargetIds: ['t1'] }),
        target,
        healthyState,
      ),
    ).toBe(2);
    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'no_attack_and_healed_last_turn', multiplier: 2 } },
        attacker,
        makeRuntime({ lastTurnAttacked: false, lastTurnHealed: true }),
        target,
        healthyState,
      ),
    ).toBe(2);
    expect(
      evaluateConditionalMultiplier(
        { conditionalMultiplier: { requires: 'moved_straight_20ft', multiplier: 2 } },
        attacker,
        makeRuntime(),
        target,
        healthyState,
      ),
    ).toBe(1);
  });

  it('excludes Fake Out+ secondary conditional extra damage from globalMultiplier scaling in both paths', () => {
    const hero = makeSnapshot({
      id: 'hero',
      teamName: 'Team A',
      mundanePower: 8,
      baseAccuracy: 20,
    });
    const target = makeSnapshot({
      id: 't1',
      teamName: 'Team B',
      isMonster: true,
      defenses: { armor_defense: 10, brawn: 10, fortitude: 10, reflex: 10, mental: 10 },
    });
    const state = makeFightState({ hero, t1: target }, { hero: makeRuntime(), t1: makeRuntime() });

    const secondary = evaluateSecondaryConditionalExtraDamage(
      8,
      { defense: 'reflex', extraDamagePowerFactor: 0.5 },
      true,
      true,
    );
    expect(secondary).toMatchObject({ flatBonus: 4, scaleWithGlobal: false });
    expect(secondary.extraDice.dice).toEqual([]);

    const bd = computeDamageBreakdown({
      degree: 'Hit',
      critCount: 0,
      baseDice: DicePool.flat(5),
      weaponMultiplier: 1,
      globalMultiplier: 2,
      powerBonus: 0,
      unscaledExtraFlat: secondary.flatBonus,
      rng: createSeededRng(1),
    });
    // Base 5 * 2 = 10, plus unscaled Fake Out+ 4 = 14 (NOT 18).
    expect(bd.breakdown.finalDamage).toBe(14);
    expect(bd.breakdown.extraFlat).toBe(4);

    const baseAction = makeAction({
      name: 'Base',
      damageDice: DicePool.flat(5),
      globalMultiplier: 2,
      powerMultiplier: 0,
      cannotCrit: true,
    });
    const fakeOutAction = makeAction({
      name: 'FakeOut',
      damageDice: DicePool.flat(5),
      globalMultiplier: 2,
      powerMultiplier: 0,
      cannotCrit: true,
      conditionalExtra: { defense: 'reflex', extraDamagePowerFactor: 0.5 },
    });
    const baseScore = selectBestAction(state, 'hero', [baseAction], ['t1']);
    const fakeOutScore = selectBestAction(state, 'hero', [fakeOutAction], ['t1']);
    expect(fakeOutScore!.expectedValue - baseScore!.expectedValue).toBeCloseTo(4, 6);
  });

  it('targets 1/2/4 enemies for areaRank 0/2/4 cones and allows dual strike on area strikes', () => {
    const lightWeapon = makeWeapon({
      name: 'talon',
      accuracy: 2,
      damageDice: DicePool.xdy(1, 8),
      powerMultiplier: 0.5,
      rawTags: ['Light'],
      isLight: true,
      isNatural: true,
    });
    const attacker = makeSnapshot({
      id: 'hero',
      teamName: 'PCs',
      dexterity: 2,
      baseAccuracy: 8,
      mundanePower: 10,
      weapons: [{ ...lightWeapon }, { ...lightWeapon }],
      hasShield: false,
    });
    const enemies = Array.from({ length: 7 }, (_, i) =>
      makeSnapshot({
        id: `t${i}`,
        teamName: 'Monsters',
        isMonster: true,
        defenses: { armor_defense: 9, brawn: 9, fortitude: 9, reflex: 9, mental: 9 },
      }),
    );
    const snapshots: Record<string, CombatantSnapshot> = { hero: attacker };
    const combatants: Record<string, CombatantRuntimeState> = { hero: makeRuntime() };
    const candidateIds: string[] = [];
    for (const enemy of enemies) {
      snapshots[enemy.id] = enemy;
      combatants[enemy.id] = makeRuntime();
      candidateIds.push(enemy.id);
    }
    const state = makeFightState(snapshots, combatants);

    const smallCone = makeAction({
      name: 'Small Cone Slam',
      isStrike: true,
      areaRank: 0,
      areaShape: 'cone',
      areaSize: 'small',
      damageDice: DicePool.xdy(1, 8),
      weaponAccuracy: 2,
      powerMultiplier: 0.5,
    });
    const smallScored = scoreActionForTargets(state, 'hero', smallCone, candidateIds);
    expect(smallScored.targetIds).toHaveLength(1);
    expect(smallScored.useDualStrike).toBe(true);

    const medScored = scoreActionForTargets(
      state,
      'hero',
      { ...smallCone, areaRank: 2, areaSize: 'med' },
      candidateIds,
    );
    expect(medScored.targetIds).toHaveLength(3);

    const largeScored = scoreActionForTargets(
      state,
      'hero',
      { ...smallCone, areaRank: 4, areaSize: 'large' },
      candidateIds,
    );
    expect(largeScored.targetIds).toHaveLength(5);
  });

  it('ignores sweepingCount when ignoreSweeping is set and averages EV across randomTargetCount', () => {
    const attacker = makeSnapshot({ id: 'hero', teamName: 'A', maxHp: 50 });
    const t1 = makeSnapshot({
      id: 't1',
      teamName: 'B',
      maxHp: 50,
      defenses: { armor_defense: 10, brawn: 10, fortitude: 10, reflex: 10, mental: 10 },
    });
    const t2 = makeSnapshot({
      id: 't2',
      teamName: 'B',
      maxHp: 50,
      defenses: { armor_defense: 10, brawn: 10, fortitude: 10, reflex: 10, mental: 10 },
    });
    const state = makeFightState(
      { hero: attacker, t1, t2 },
      { hero: makeRuntime(), t1: makeRuntime(), t2: makeRuntime() },
    );

    const baseAttack = makeAction({
      damageDice: DicePool.xdy(1, 8),
      weaponAccuracy: 2,
      powerMultiplier: 1,
    });
    const sweepingAttack: AttackActionSpec = { ...baseAttack, sweepingCount: 2 };
    const ignoredSweepAttack: AttackActionSpec = {
      ...sweepingAttack,
      ignoreSweeping: true,
    };
    const singleScored = scoreActionForTargets(state, 'hero', baseAttack, ['t1', 't2']);
    const ignoredScored = scoreActionForTargets(state, 'hero', ignoredSweepAttack, ['t1', 't2']);
    expect(ignoredScored.targetIds).toHaveLength(1);
    expect(ignoredScored.expectedValue).toBeCloseTo(singleScored.expectedValue, 10);

    const wildSwing: AttackActionSpec = {
      ...sweepingAttack,
      ignoreSweeping: true,
      randomTargetCount: 2,
    };
    const wildTwo = scoreActionForTargets(state, 'hero', wildSwing, ['t1', 't2']);
    const wildOne = scoreActionForTargets(state, 'hero', wildSwing, ['t1']);
    expect(wildTwo.targetIds).toHaveLength(2);
    expect(wildTwo.expectedValue).toBeCloseTo(singleScored.expectedValue, 10);
    expect(wildOne.targetIds).toHaveLength(1);
    expect(wildOne.expectedValue).toBeCloseTo(singleScored.expectedValue * 0.5, 10);
  });

  it('clamps probability mass below minimumDieRoll onto minimumDieRoll in buildD10Pmf', () => {
    const noExp = {
      firstDie: () => false,
      bonusDie: () => false,
      maxExplosions: 0,
      suppressed: true,
    };
    const pmf = buildD10Pmf(noExp, 'normal', 5);
    expect(pmf[1]).toBe(0);
    expect(pmf[2]).toBe(0);
    expect(pmf[3]).toBe(0);
    expect(pmf[4]).toBe(0);
    expect(pmf[5]).toBeCloseTo(0.5, 10);
    expect(pmf[6]).toBeCloseTo(0.1, 10);
    expect(pmf[10]).toBeCloseTo(0.1, 10);
    const total = pmf.reduce((sum, p) => sum + p, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it('wires evaluateAttackAdjustments for extraDamageRequires, noExtraIfCritImmune, and doubleExtraIfFullyUnaware in AI EV', () => {
    const hero = makeSnapshot({ id: 'hero', teamName: 'A', baseAccuracy: 10, mundanePower: 0 });
    const enemy = makeSnapshot({
      id: 'e1',
      teamName: 'B',
      defenses: { armor_defense: 10, brawn: 10, fortitude: 10, mental: 10, reflex: 10 },
    });
    const action = makeAction({
      damageDice: DicePool.flat(4),
      extraDamageDice: DicePool.empty(),
      extraDamageFlat: 6,
      extraDamageRequires: 'prone',
      doubleExtraIfFullyUnaware: true,
      noExtraIfCritImmune: true,
    });

    const standingState = makeFightState(
      { hero, e1: enemy },
      { hero: makeRuntime(), e1: makeRuntime() },
    );
    const proneState = makeFightState(
      { hero, e1: enemy },
      {
        hero: makeRuntime(),
        e1: makeRuntime({
          effects: [
            {
              instanceId: 'p1',
              effectId: 'prone',
              sourceKey: 'prone',
              sourceId: 'hero',
              order: 1,
              duration: 'condition',
            },
          ],
        }),
      },
    );
    const unawareState = makeFightState(
      { hero, e1: enemy },
      {
        hero: makeRuntime(),
        e1: makeRuntime({
          effects: [
            {
              instanceId: 'u1',
              effectId: 'unaware',
              sourceKey: 'unaware',
              sourceId: 'hero',
              order: 1,
              duration: 'condition',
            },
          ],
        }),
      },
    );
    const steeledUnawareState = makeFightState(
      { hero, e1: enemy },
      {
        hero: makeRuntime(),
        e1: makeRuntime({
          effects: [
            {
              instanceId: 'u1',
              effectId: 'unaware',
              sourceKey: 'unaware',
              sourceId: 'hero',
              order: 1,
              duration: 'condition',
            },
            {
              instanceId: 's1',
              effectId: 'steeled',
              sourceKey: 'steeled',
              sourceId: 'e1',
              order: 2,
              duration: 'fixed',
              durationRemaining: 2,
            },
          ],
        }),
      },
    );

    const standingEv = scoreActionForTargets(standingState, 'hero', action, ['e1']).expectedValue;
    const proneEv = scoreActionForTargets(proneState, 'hero', action, ['e1']).expectedValue;
    const unawareAction = { ...action, extraDamageRequires: undefined };
    const unawareEv = scoreActionForTargets(unawareState, 'hero', unawareAction, [
      'e1',
    ]).expectedValue;
    const steeledEv = scoreActionForTargets(steeledUnawareState, 'hero', unawareAction, [
      'e1',
    ]).expectedValue;

    expect(proneEv).toBeGreaterThan(standingEv);
    expect(unawareEv).toBeGreaterThan(steeledEv);
  });

  it('matches closure predicates when buildD10Pmf receives precomputed masks', () => {
    const closurePred: ExplosionPredicate = {
      firstDie: (r) => r >= 9,
      bonusDie: (r) => r >= 10,
      maxExplosions: 2,
    };
    const maskedPred: ExplosionPredicate = {
      ...closurePred,
      firstMask: (0x3ff << 8) & 0x3ff,
      bonusMask: 512,
    };
    expect(buildD10Pmf(maskedPred, 'normal')).toBe(buildD10Pmf(closurePred, 'normal'));
    expect(buildD10Pmf(maskedPred, 'focused')).toBe(buildD10Pmf(closurePred, 'focused'));
    expect(buildD10Pmf(maskedPred, 'distracted', 3)).toBe(
      buildD10Pmf(closurePred, 'distracted', 3),
    );
  });

  it('preserves evaluateTargetEv behavior for halfOnMiss, impactMissThreshold, damageMultiplierTaken, and cannotCrit', () => {
    const attacker = makeSnapshot({ id: 'hero', baseAccuracy: 6, mundanePower: 4 });
    const target = makeSnapshot({
      id: 'e1',
      defenses: {
        armor_defense: 15,
        brawn: 15,
        fortitude: 15,
        reflex: 15,
        mental: 15,
      },
    });
    const baseState = makeFightState(
      { hero: attacker, e1: target },
      { hero: makeRuntime(), e1: makeRuntime() },
    );
    const halfState = makeFightState(
      { hero: attacker, e1: target },
      {
        hero: makeRuntime(),
        e1: makeRuntime({
          effects: [
            {
              instanceId: 'dr1',
              effectId: 'braced',
              sourceKey: 'half_dmg',
              sourceId: 'e1',
              order: 1,
              duration: 'fixed',
              durationRemaining: 2,
              damageMultiplierTaken: 0.5,
            },
          ],
        }),
      },
    );

    const plain = makeAction({ damageDice: DicePool.xdy(2, 6), powerMultiplier: 1 });
    const halfOnMiss = makeAction({
      damageDice: DicePool.xdy(2, 6),
      powerMultiplier: 1,
      halfOnMiss: true,
    });
    const impact = makeAction({
      damageDice: DicePool.xdy(2, 6),
      powerMultiplier: 1,
      impactMissThreshold: 5,
    });
    const noCrit = makeAction({
      damageDice: DicePool.xdy(2, 6),
      powerMultiplier: 1,
      cannotCrit: true,
    });

    const plainEv = scoreActionForTargets(baseState, 'hero', plain, ['e1']).expectedValue;
    const halfEv = scoreActionForTargets(baseState, 'hero', halfOnMiss, ['e1']).expectedValue;
    const impactEv = scoreActionForTargets(baseState, 'hero', impact, ['e1']).expectedValue;
    const noCritEv = scoreActionForTargets(baseState, 'hero', noCrit, ['e1']).expectedValue;
    const drEv = scoreActionForTargets(halfState, 'hero', plain, ['e1']).expectedValue;

    expect(halfEv).toBeGreaterThan(impactEv);
    expect(impactEv).toBeGreaterThan(plainEv);
    expect(noCritEv).toBeLessThan(plainEv);
    expect(drEv).toBeLessThan(plainEv);
  });
});
