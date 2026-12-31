import { describe, expect, it } from 'vitest';
import { tryEngageMeleeTarget } from '@src/combat/action_economy';
import {
  computeContextAccuracy,
  deriveAttackContext,
  resolveContextDefense,
} from '@src/combat/combat_context';
import { resolveModifiers } from '@src/combat/combat_math';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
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
    weaponAccuracy: 1,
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
    baseAccuracy: 5,
    brawlingAccuracy: 4,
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
    rng: createSeededRng(42),
  };
}

describe('deriveAttackContext', () => {
  it('composes attacker Vital Wound penalties and negative Stamina penalty into accuracyModifiers', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs', baseAccuracy: 6 });
    const target = makeSnapshot({ id: 't1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: attacker, t1: target },
      {
        a1: makeRuntime({
          vitalWounds: {
            wounds: ['accuracy_minus_1', 'accuracy_minus_1'],
            priorNegativeThresholdCount: 0,
            isDying: false,
            isDead: false,
          },
          stamina: { current: -3, effectiveMax: 10, penalty: -3 },
        }),
        t1: makeRuntime({
          vitalWounds: {
            wounds: ['all_defenses_minus_1', 'reflex_minus_2'],
            priorNegativeThresholdCount: 0,
            isDying: false,
            isDead: false,
          },
        }),
      },
    );

    const action = makeAction({ defenses: ['reflex'] });
    const ctx = deriveAttackContext(state, 'a1', 't1', action);

    expect(resolveModifiers(ctx.accuracyModifiers), '2x -1 VW + -3 stamina').toBe(-5);
    expect(computeContextAccuracy(attacker, action, ctx)).toBe(6 + 1 - 5);

    const defResult = resolveContextDefense(ctx, target, ['reflex']);
    expect(defResult.effectiveDefense, '14 base - 1 all_defenses - 2 reflex').toBe(11);
  });

  it('applies Projectile -4 penalty only against adjacent engaged targets (Equipment.tex L353)', () => {
    const archer = makeSnapshot({ id: 'a1', teamName: 'PCs' });
    const adjacent = makeSnapshot({ id: 't1', teamName: 'Monsters', isMonster: true });
    const distant = makeSnapshot({ id: 't2', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: archer, t1: adjacent, t2: distant },
      { a1: makeRuntime(), t1: makeRuntime(), t2: makeRuntime() },
    );

    tryEngageMeleeTarget(state, 't1', 'a1');
    const bowShot = makeAction({ isRanged: true, isProjectile: true, name: 'Longbow' });

    const ctxAdj = deriveAttackContext(state, 'a1', 't1', bowShot);
    const ctxFar = deriveAttackContext(state, 'a1', 't2', bowShot);

    expect(resolveModifiers(ctxAdj.accuracyModifiers), 'adjacent target incurs -4').toBe(-4);
    expect(resolveModifiers(ctxFar.accuracyModifiers), 'distant target incurs no penalty').toBe(0);
  });

  it('applies Prone +4 vs non-adjacent ranged attack exactly once (never double-counted)', () => {
    const archer = makeSnapshot({ id: 'a1', teamName: 'PCs' });
    const proneTarget = makeSnapshot({
      id: 't1',
      teamName: 'Monsters',
      isMonster: true,
      defenses: { armor_defense: 15, brawn: 14, fortitude: 14, reflex: 14, mental: 14 },
    });
    const state = makeFightState(
      { a1: archer, t1: proneTarget },
      { a1: makeRuntime(), t1: makeRuntime() },
    );

    applyEffect(state, 't1', {
      instanceId: 'prone-1',
      effectId: 'prone',
      sourceKey: 'prone:test',
      sourceId: 'a1',
      duration: 'condition',
    });

    const rangedAction = makeAction({ isRanged: true, defenses: ['armor_defense'] });
    const rangedCtx = deriveAttackContext(state, 'a1', 't1', rangedAction);
    const proneRangedEntries = rangedCtx.defenseModifiers.filter(
      (entry) => entry.sourceKey === 'condition:prone_ranged',
    );
    expect(proneRangedEntries).toHaveLength(1);
    expect(proneRangedEntries[0].value).toBe(4);
    // 15 armor_defense - 2 prone (armor/reflex) + 4 prone vs non-adjacent ranged = 17
    expect(resolveContextDefense(rangedCtx, proneTarget, ['armor_defense']).effectiveDefense).toBe(
      17,
    );

    // Once engaged in melee, prone ranged +4 vanishes while prone -2 remains.
    tryEngageMeleeTarget(state, 'a1', 't1');
    const engagedCtx = deriveAttackContext(state, 'a1', 't1', rangedAction);
    expect(
      engagedCtx.defenseModifiers.filter((entry) => entry.sourceKey === 'condition:prone_ranged'),
    ).toHaveLength(0);
    expect(resolveContextDefense(engagedCtx, proneTarget, ['armor_defense']).effectiveDefense).toBe(
      13,
    );
  });

  it('applies dazzled 0.2 miss chance only on targeted attacks and not area attacks', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs' });
    const target = makeSnapshot({ id: 't1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: attacker, t1: target },
      { a1: makeRuntime(), t1: makeRuntime() },
    );

    applyEffect(state, 'a1', {
      instanceId: 'dazzled-1',
      effectId: 'dazzled',
      sourceKey: 'dazzled:test',
      sourceId: 't1',
      duration: 'condition',
    });

    const singleCtx = deriveAttackContext(state, 'a1', 't1', makeAction({ areaRank: null }));
    const areaCtx = deriveAttackContext(state, 'a1', 't1', makeAction({ areaRank: 1 }));

    expect(singleCtx.dazzledMissChance).toBe(0.2);
    expect(areaCtx.dazzledMissChance).toBe(0);
  });

  it('sets cannotTarget when panicked against the fear source only', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs' });
    const fearSource = makeSnapshot({ id: 's1', teamName: 'Monsters', isMonster: true });
    const bystander = makeSnapshot({ id: 's2', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: attacker, s1: fearSource, s2: bystander },
      { a1: makeRuntime(), s1: makeRuntime(), s2: makeRuntime() },
    );

    applyEffect(state, 'a1', {
      instanceId: 'panicked-1',
      effectId: 'panicked',
      sourceKey: 'panicked:test',
      sourceId: 's1',
      duration: 'condition',
    });

    const action = makeAction();
    expect(deriveAttackContext(state, 'a1', 's1', action).cannotTarget).toBe(true);
    expect(deriveAttackContext(state, 'a1', 's2', action).cannotTarget).toBe(false);
  });

  it('sets primed firstDie predicate, sickened suppression/penalty, and suppresses buffs on reactive attacks', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs', rank: 3 });
    const target = makeSnapshot({ id: 't1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: attacker, t1: target },
      { a1: makeRuntime(), t1: makeRuntime() },
    );

    applyEffect(state, 'a1', {
      instanceId: 'emp-1',
      effectId: 'empowered',
      sourceKey: 'empowered:test',
      sourceId: 'a1',
      duration: 'condition',
    });
    applyEffect(state, 'a1', {
      instanceId: 'foc-1',
      effectId: 'focused',
      sourceKey: 'focused:test',
      sourceId: 'a1',
      duration: 'condition',
    });
    applyEffect(state, 'a1', {
      instanceId: 'max-1',
      effectId: 'maximized',
      sourceKey: 'maximized:test',
      sourceId: 'a1',
      duration: 'condition',
    });
    applyEffect(state, 'a1', {
      instanceId: 'pri-1',
      effectId: 'primed',
      sourceKey: 'primed:test',
      sourceId: 'a1',
      duration: 'condition',
    });
    applyEffect(state, 'a1', {
      instanceId: 'hon-1',
      effectId: 'honed',
      sourceKey: 'honed:test',
      sourceId: 'a1',
      duration: 'condition',
    });

    const action = makeAction();
    const normalCtx = deriveAttackContext(state, 'a1', 't1', action, false);
    expect(normalCtx.extraDamageFlat).toBe(3);
    expect(normalCtx.rollMode).toBe('focused');
    expect(normalCtx.isMaximized).toBe(true);
    expect(normalCtx.explosionPredicate.firstDie(1)).toBe(true);
    expect(normalCtx.explosionPredicate.bonusDie(1)).toBe(false);
    expect(normalCtx.explosionPredicate.bonusDie(10)).toBe(true);
    expect(normalCtx.critOnlyBonus).toBe(4);

    // Reactive attack suppresses empowered, focused, maximized, primed (Glossary.tex L599).
    const reactiveCtx = deriveAttackContext(state, 'a1', 't1', action, true);
    expect(reactiveCtx.extraDamageFlat).toBe(0);
    expect(reactiveCtx.rollMode).toBe('normal');
    expect(reactiveCtx.isMaximized).toBe(false);
    expect(reactiveCtx.explosionPredicate.firstDie(1)).toBe(false);
    expect(reactiveCtx.explosionPredicate.firstDie(10)).toBe(true);
    expect(reactiveCtx.critOnlyBonus).toBe(4);

    // Sickened suppresses explosions and applies -rank damage penalty.
    applyEffect(state, 'a1', {
      instanceId: 'sick-1',
      effectId: 'sickened',
      sourceKey: 'sickened:test',
      sourceId: 't1',
      duration: 'condition',
    });
    const sickCtx = deriveAttackContext(state, 'a1', 't1', action, false);
    expect(sickCtx.explosionPredicate.suppressed).toBe(true);
    expect(sickCtx.damagePenalties).toBe(-3);
  });

  it('lets Vulnerable override Resistant and Immune override both (Reference.tex)', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs' });
    const bothTarget = makeSnapshot({
      id: 't1',
      teamName: 'Monsters',
      isMonster: true,
      defenses: { armor_defense: 15, brawn: 14, fortitude: 14, reflex: 14, mental: 14 },
      tagDefenses: {
        immune: new Set<string>(),
        resistant: new Set(['fire']),
        vulnerable: new Set(['fire']),
      },
    });
    const immuneTarget = makeSnapshot({
      id: 't2',
      teamName: 'Monsters',
      isMonster: true,
      tagDefenses: {
        immune: new Set(['fire']),
        resistant: new Set(['fire']),
        vulnerable: new Set(['fire']),
      },
    });
    const state = makeFightState(
      { a1: attacker, t1: bothTarget, t2: immuneTarget },
      { a1: makeRuntime(), t1: makeRuntime(), t2: makeRuntime() },
    );

    const fireAction = makeAction({
      isMagical: true,
      isStrike: false,
      tags: ['Fire'] as AttackActionSpec['tags'],
      defenses: ['reflex'],
    });

    const vulnCtx = deriveAttackContext(state, 'a1', 't1', fireAction);
    expect(vulnCtx.isImmune).toBe(false);
    expect(vulnCtx.isResistant).toBe(false);
    expect(vulnCtx.isVulnerable).toBe(true);
    expect(resolveContextDefense(vulnCtx, bothTarget, ['reflex']).effectiveDefense).toBe(10);

    const immCtx = deriveAttackContext(state, 'a1', 't2', fireAction);
    expect(immCtx.isImmune).toBe(true);
    expect(immCtx.isResistant).toBe(false);
    expect(immCtx.isVulnerable).toBe(false);
  });

  it('adds mundaneNonProjectileAccuracy to mundane strikes and brawling attacks only', () => {
    const attacker = makeSnapshot({
      id: 'a1',
      teamName: 'PCs',
      baseAccuracy: 7,
      brawlingAccuracy: 8,
      strikeAccuracyBonus: 1,
      mundaneNonProjectileAccuracy: 2,
    });
    const target = makeSnapshot({ id: 't1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: attacker, t1: target },
      { a1: makeRuntime(), t1: makeRuntime() },
    );

    const meleeStrike = makeAction({ isMagical: false, isProjectile: false, isBrawling: false });
    const brawling = makeAction({ isMagical: false, isProjectile: false, isBrawling: true });
    const magical = makeAction({ isMagical: true, isProjectile: false, isBrawling: false });
    const projectile = makeAction({ isMagical: false, isProjectile: true, isBrawling: false });

    expect(
      computeContextAccuracy(
        attacker,
        meleeStrike,
        deriveAttackContext(state, 'a1', 't1', meleeStrike),
      ),
    ).toBe(7 + 2 + meleeStrike.weaponAccuracy + 1);
    expect(
      computeContextAccuracy(attacker, brawling, deriveAttackContext(state, 'a1', 't1', brawling)),
    ).toBe(8 + 2 + brawling.weaponAccuracy + 1);
    expect(
      computeContextAccuracy(attacker, magical, deriveAttackContext(state, 'a1', 't1', magical)),
    ).toBe(7 + magical.weaponAccuracy + 1);
    expect(
      computeContextAccuracy(
        attacker,
        projectile,
        deriveAttackContext(state, 'a1', 't1', projectile),
      ),
    ).toBe(7 + projectile.weaponAccuracy + 1);
  });

  it('suppresses explosions when action.cannotExplode is true', () => {
    const attacker = makeSnapshot({ id: 'a1', teamName: 'PCs' });
    const target = makeSnapshot({ id: 't1', teamName: 'Monsters', isMonster: true });
    const state = makeFightState(
      { a1: attacker, t1: target },
      { a1: makeRuntime(), t1: makeRuntime() },
    );

    const normalCtx = deriveAttackContext(state, 'a1', 't1', makeAction());
    expect(normalCtx.explosionPredicate.suppressed).toBe(false);

    const suppressedCtx = deriveAttackContext(
      state,
      'a1',
      't1',
      makeAction({ cannotExplode: true }),
    );
    expect(suppressedCtx.explosionPredicate.suppressed).toBe(true);
  });
});
