import { describe, expect, it } from 'vitest';
import {
  applyNonCostStaminaLoss,
  attuneAbility,
  canPayStaminaCost,
  canUseDesperateExertion,
  clearEngagementOnDefeat,
  computeStaminaPenalty,
  consumeTurnAction,
  executeReactiveAttack,
  getUsedAttunementPoints,
  initializePositioning,
  isProjectilePenaltyActive,
  isProneRangedBonusActive,
  processSustainAtTurnStart,
  readyReaction,
  releaseAttunement,
  resetTurnActions,
  sanitizeReactiveAction,
  spendStaminaCost,
  tryEngageMeleeTarget,
  tryStandUpFromProne,
} from '@src/combat/action_economy';
import type {
  ActiveEffect,
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  D10RollResult,
  FightState,
  ReactiveAttackContext,
  StaminaState,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import { DicePool } from '@src/core_mechanics/dice_pool';

function makeSnapshot(overrides: Partial<CombatantSnapshot> = {}): CombatantSnapshot {
  return {
    id: 'pc1',
    name: 'Test Fighter',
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
    maxStamina: 6,
    maxAttunementPoints: 3,
    baseAccuracy: 5,
    brawlingAccuracy: 5,
    strikeAccuracyBonus: 0,
    mundanePower: 4,
    magicalPower: 2,
    defenses: {
      armor_defense: 15,
      brawn: 14,
      fortitude: 13,
      reflex: 14,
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
    weapons: [],
    actions: [],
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
    stamina: { current: 6, effectiveMax: 6, penalty: 0 },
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

function makeAttackAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Test Strike',
    usageTime: 'standard',
    isMagical: false,
    isBrawling: false,
    isStrike: true,
    isRanged: false,
    isProjectile: false,
    defenses: ['armor_defense'],
    areaRank: null,
    tags: [],
    rank: 2,
    weaponAccuracy: 0,
    scalingAccuracyBonus: 0,
    accuracyModifier: 0,
    critAccuracyBonus: 0,
    damageDice: new DicePool([{ size: 8 }], 0),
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

function makeEffect(
  effectId: ActiveEffect['effectId'],
  overrides: Partial<ActiveEffect> = {},
): ActiveEffect {
  return {
    instanceId: `${effectId}:1`,
    effectId,
    sourceKey: effectId,
    sourceId: 'src',
    order: 1,
    duration: 'condition',
    ...overrides,
  };
}

function makeFightState(
  entries: Array<{
    id: string;
    snapshot?: Partial<CombatantSnapshot>;
    runtime?: Partial<CombatantRuntimeState>;
  }>,
  seed: number = 42,
): FightState {
  const snapshots: Record<string, CombatantSnapshot> = {};
  const combatants: Record<string, CombatantRuntimeState> = {};
  const aliveIdsByTeam: Record<string, string[]> = {};
  const teamOrder: string[] = [];

  for (const entry of entries) {
    const snap = makeSnapshot({ id: entry.id, ...entry.snapshot });
    snapshots[entry.id] = snap;
    combatants[entry.id] = makeRuntime(entry.runtime);
    if (!aliveIdsByTeam[snap.teamName]) {
      aliveIdsByTeam[snap.teamName] = [];
      teamOrder.push(snap.teamName);
    }
    aliveIdsByTeam[snap.teamName].push(entry.id);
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
    rng: createSeededRng(seed),
  };
}

describe('action_economy — Stamina & StaminaPolicy', () => {
  it('computes stamina penalties accurately (-1..-4 and capped at -4 for <= -5)', () => {
    expect(computeStaminaPenalty(6)).toBe(0);
    expect(computeStaminaPenalty(0)).toBe(0);
    expect(computeStaminaPenalty(-1)).toBe(-1);
    expect(computeStaminaPenalty(-2)).toBe(-2);
    expect(computeStaminaPenalty(-3)).toBe(-3);
    expect(computeStaminaPenalty(-4)).toBe(-4);
    expect(computeStaminaPenalty(-5)).toBe(-4);
    expect(computeStaminaPenalty(-8)).toBe(-4);
  });

  it('never regenerates stamina when resetting turn actions', () => {
    const pc = makeRuntime({ stamina: { current: 2, effectiveMax: 6, penalty: 0 } });
    resetTurnActions(pc, false);
    expect(pc.stamina.current).toBe(2);
    expect(pc.stamina.effectiveMax).toBe(6);

    const depleted = makeRuntime({ stamina: { current: -2, effectiveMax: 6, penalty: -2 } });
    resetTurnActions(depleted, false);
    expect(depleted.stamina.current).toBe(-2);
    expect(depleted.stamina.penalty).toBe(-2);
  });

  it('enforces all 5 StaminaPolicy modes and rejects paying costs reaching -5', () => {
    const full: StaminaState = { current: 5, effectiveMax: 5, penalty: 0 };
    const monsterZero: StaminaState = { current: 0, effectiveMax: 0, penalty: 0 };

    // cost <= 0 always permitted even under spendNone / monsters
    expect(canPayStaminaCost(full, 0, 'spendNone')).toBe(true);
    expect(canPayStaminaCost(monsterZero, 0, 'spendToHalf')).toBe(true);
    expect(canPayStaminaCost(monsterZero, 1, 'spendToHalf')).toBe(false);

    // spendNone forbids all cost > 0
    expect(canPayStaminaCost(full, 1, 'spendNone')).toBe(false);

    // spendToHalf (default): ceil(5/2) = 3 floor
    expect(canPayStaminaCost(full, 2)).toBe(true);
    expect(canPayStaminaCost(full, 3)).toBe(false);

    // spendToZero: >= 0
    expect(canPayStaminaCost(full, 5, 'spendToZero')).toBe(true);
    expect(canPayStaminaCost(full, 6, 'spendToZero')).toBe(false);

    // reserve: >= reserve
    expect(canPayStaminaCost(full, 3, 'reserve', 2)).toBe(true);
    expect(canPayStaminaCost(full, 4, 'reserve', 2)).toBe(false);

    // burnNegative: down to -4 allowed, -5 always forbidden for costs
    expect(canPayStaminaCost(full, 9, 'burnNegative')).toBe(true);
    expect(canPayStaminaCost(full, 10, 'burnNegative')).toBe(false);
    expect(
      canPayStaminaCost({ current: -3, effectiveMax: 5, penalty: -3 }, 1, 'burnNegative'),
    ).toBe(true);
    expect(
      canPayStaminaCost({ current: -3, effectiveMax: 5, penalty: -3 }, 2, 'burnNegative'),
    ).toBe(false);
  });

  it('gates Desperate Exertion under all 5 policies including -5 drop on burnNegative', () => {
    const s5: StaminaState = { current: 5, effectiveMax: 5, penalty: 0 };
    const s2: StaminaState = { current: 2, effectiveMax: 5, penalty: 0 };
    const neg3: StaminaState = { current: -3, effectiveMax: 5, penalty: -3 };
    const neg4: StaminaState = { current: -4, effectiveMax: 5, penalty: -4 };

    expect(canUseDesperateExertion(s5, 'spendNone', true)).toBe(false);
    expect(canUseDesperateExertion(s5, 'spendToZero', false)).toBe(false);

    // spendToHalf: ceil(5/2) = 3 -> 5 - 2 = 3 ok; 4 - 2 = 2 no
    expect(canUseDesperateExertion(s5, 'spendToHalf', true)).toBe(true);
    expect(
      canUseDesperateExertion({ current: 4, effectiveMax: 5, penalty: 0 }, 'spendToHalf'),
    ).toBe(false);

    // spendToZero
    expect(canUseDesperateExertion(s2, 'spendToZero')).toBe(true);
    expect(
      canUseDesperateExertion({ current: 1, effectiveMax: 5, penalty: 0 }, 'spendToZero'),
    ).toBe(false);

    // reserve
    expect(canUseDesperateExertion(s5, 'reserve', true, 3)).toBe(true);
    expect(canUseDesperateExertion(s5, 'reserve', true, 4)).toBe(false);

    // burnNegative permits non-cost -2 dropping to -5
    expect(canUseDesperateExertion(neg3, 'burnNegative', true)).toBe(true);
    expect(canUseDesperateExertion(neg4, 'burnNegative', true)).toBe(false);
  });

  it('rejects spendStaminaCost reaching -5 and triggers unconscious+defeated on non-cost losses', () => {
    const pc = makeRuntime({ stamina: { current: -3, effectiveMax: 6, penalty: -3 } });

    expect(spendStaminaCost(pc, 2)).toBe(false);
    expect(pc.stamina.current).toBe(-3);
    expect(pc.defeated).toBe(false);

    expect(spendStaminaCost(pc, 1)).toBe(true);
    expect(pc.stamina.current).toBe(-4);
    expect(pc.stamina.penalty).toBe(-4);

    // Desperate Exertion non-cost -2 drops to -6 -> unconscious & defeated
    const deResult = applyNonCostStaminaLoss(pc, 2);
    expect(deResult.unconscious).toBe(true);
    expect(pc.stamina.current).toBe(-6);
    expect(pc.stamina.penalty).toBe(-4);
    expect(pc.defeated).toBe(true);
    expect(pc.effects.filter((e) => e.effectId === 'unconscious')).toHaveLength(1);

    // Subdual non-cost -3 drops -2 -> -5 -> unconscious & defeated without duplicate marker
    const pc2 = makeRuntime({ stamina: { current: -2, effectiveMax: 6, penalty: -2 } });
    const subdualResult = applyNonCostStaminaLoss(pc2, 3);
    expect(subdualResult.unconscious).toBe(true);
    expect(pc2.stamina.current).toBe(-5);
    expect(pc2.defeated).toBe(true);
    expect(pc2.effects.some((e) => e.effectId === 'unconscious')).toBe(true);
  });
});

describe('action_economy — Turn Actions & Engagement', () => {
  it('budgets standard, move, minor, unlimited free, and monster elite actions', () => {
    const pc = makeRuntime();
    resetTurnActions(pc, false);

    expect(consumeTurnAction(pc, 'standard')).toBe(true);
    expect(consumeTurnAction(pc, 'standard')).toBe(false);
    expect(consumeTurnAction(pc, 'move')).toBe(true);
    expect(consumeTurnAction(pc, 'move')).toBe(false);
    expect(consumeTurnAction(pc, 'minor')).toBe(true);
    expect(consumeTurnAction(pc, 'minor')).toBe(false);
    expect(consumeTurnAction(pc, 'free')).toBe(true);
    expect(consumeTurnAction(pc, 'free')).toBe(true);
    expect(consumeTurnAction(pc, 'elite')).toBe(false);

    resetTurnActions(pc, true);
    expect(consumeTurnAction(pc, 'elite')).toBe(true);
    expect(consumeTurnAction(pc, 'elite')).toBe(false);
  });

  it('consumes standard action for readyReaction and assigns monotonic readiedOrder', () => {
    const state = makeFightState([
      { id: 'pc1' },
      { id: 'm1', snapshot: { teamName: 'Monsters', isMonster: true } },
    ]);
    const action = makeAttackAction({ name: 'Readied Slash' });

    expect(
      readyReaction(state, 'pc1', {
        action,
        targetId: 'm1',
        trigger: 'enemy_enters_adjacent',
      }),
    ).toBe(true);
    expect(state.combatants.pc1.turnActions.standard).toBe(false);
    expect(state.combatants.pc1.readiedReaction).toEqual({
      action,
      targetId: 'm1',
      readiedOrder: 1,
      trigger: 'enemy_enters_adjacent',
    });

    expect(
      readyReaction(state, 'pc1', {
        action,
        targetId: 'm1',
        trigger: 'enemy_attacks_self',
      }),
    ).toBe(false);
  });

  it('handles melee move-to-engage, defeat cleanup, and re-engagement', () => {
    const state = makeFightState([
      { id: 'pc1' },
      { id: 'm1', snapshot: { teamName: 'Monsters', isMonster: true } },
      { id: 'm2', snapshot: { teamName: 'Monsters', isMonster: true } },
    ]);
    initializePositioning(state);

    expect(state.combatants.pc1.rangeBand).toBe('short');
    expect(state.combatants.pc1.engagedWithIds).toEqual([]);

    // Turn 1: move to engage m1
    expect(tryEngageMeleeTarget(state, 'pc1', 'm1')).toBe(true);
    expect(state.combatants.pc1.turnActions.move).toBe(false);
    expect(state.combatants.pc1.rangeBand).toBe('adjacent');
    expect(state.combatants.m1.rangeBand).toBe('adjacent');
    expect(state.combatants.pc1.engagedWithIds).toEqual(['m1']);
    expect(state.combatants.m1.engagedWithIds).toEqual(['pc1']);

    // Already engaged with m1: does not consume move
    expect(tryEngageMeleeTarget(state, 'pc1', 'm1')).toBe(true);
    // Cannot engage m2 on same turn without another move
    expect(tryEngageMeleeTarget(state, 'pc1', 'm2')).toBe(false);

    // Defeat m1 -> pc1 returns to 'short' unengaged
    state.combatants.m1.defeated = true;
    clearEngagementOnDefeat(state, 'm1');
    expect(state.combatants.pc1.engagedWithIds).toEqual([]);
    expect(state.combatants.pc1.rangeBand).toBe('short');
    expect(state.combatants.m1.engagedWithIds).toEqual([]);

    // Next turn: re-engage m2 consumes move action
    resetTurnActions(state.combatants.pc1, false);
    expect(tryEngageMeleeTarget(state, 'pc1', 'm2')).toBe(true);
    expect(state.combatants.pc1.turnActions.move).toBe(false);
    expect(state.combatants.pc1.engagedWithIds).toEqual(['m2']);
    expect(state.combatants.m2.engagedWithIds).toEqual(['pc1']);
  });

  it('blocks tryStandUpFromProne while grappled and consumes move otherwise', () => {
    const state = makeFightState([{ id: 'pc1' }]);
    state.combatants.pc1.effects.push(makeEffect('prone'), makeEffect('grappled'));

    expect(tryStandUpFromProne(state, 'pc1')).toBe(false);
    expect(state.combatants.pc1.turnActions.move).toBe(true);
    expect(state.combatants.pc1.effects.some((e) => e.effectId === 'prone')).toBe(true);

    // Remove grappled -> standing up succeeds and consumes move
    state.combatants.pc1.effects = state.combatants.pc1.effects.filter(
      (e) => e.effectId !== 'grappled',
    );
    expect(tryStandUpFromProne(state, 'pc1')).toBe(true);
    expect(state.combatants.pc1.turnActions.move).toBe(false);
    expect(state.combatants.pc1.effects.some((e) => e.effectId === 'prone')).toBe(false);
  });

  it('applies Projectile -4 only against adjacent target and Prone +4 only vs non-adjacent ranged', () => {
    const state = makeFightState([
      { id: 'archer' },
      { id: 'm1', snapshot: { teamName: 'Monsters', isMonster: true } },
      { id: 'm2', snapshot: { teamName: 'Monsters', isMonster: true } },
    ]);
    initializePositioning(state);
    tryEngageMeleeTarget(state, 'm1', 'archer');

    // Archer is adjacent to m1, not adjacent to m2
    expect(isProjectilePenaltyActive(state.combatants.archer, 'm1')).toBe(true);
    expect(isProjectilePenaltyActive(state.combatants.archer, 'm2')).toBe(false);

    // Both monsters are prone
    state.combatants.m1.effects.push(makeEffect('prone'));
    state.combatants.m2.effects.push(makeEffect('prone'));

    const rangedAction = { isRanged: true };
    const meleeAction = { isRanged: false };

    expect(
      isProneRangedBonusActive(state.combatants.archer, state.combatants.m1, 'm1', rangedAction),
    ).toBe(false);
    expect(
      isProneRangedBonusActive(state.combatants.archer, state.combatants.m2, 'm2', rangedAction),
    ).toBe(true);
    expect(
      isProneRangedBonusActive(state.combatants.archer, state.combatants.m2, 'm2', meleeAction),
    ).toBe(false);
  });
});

describe('action_economy — Attune & Sustain', () => {
  it('enforces single instance, point budget, and locks Attune (deep) until short rest', () => {
    const snapshot = makeSnapshot({ maxAttunementPoints: 3 });
    const pc = makeRuntime();

    expect(
      attuneAbility(pc, snapshot, {
        abilityName: 'Deep Ward',
        points: 2,
        deep: true,
        lockedUntilShortRest: false,
      }),
    ).toBe(true);
    expect(getUsedAttunementPoints(pc)).toBe(2);

    // Duplicate ability name rejected
    expect(
      attuneAbility(pc, snapshot, {
        abilityName: 'Deep Ward',
        points: 1,
        deep: false,
        lockedUntilShortRest: false,
      }),
    ).toBe(false);

    // Over budget rejected (2 + 2 > 3)
    expect(
      attuneAbility(pc, snapshot, {
        abilityName: 'Other Deep',
        points: 2,
        deep: true,
        lockedUntilShortRest: true,
      }),
    ).toBe(false);

    // Normal 1-point attunement fits and can be released
    expect(
      attuneAbility(pc, snapshot, {
        abilityName: 'Light Charm',
        points: 1,
        deep: false,
        lockedUntilShortRest: false,
      }),
    ).toBe(true);
    expect(getUsedAttunementPoints(pc)).toBe(3);

    // Deep attunement cannot be released mid-fight to refund its 2 points
    expect(releaseAttunement(pc, 'Deep Ward')).toBe(false);
    expect(getUsedAttunementPoints(pc)).toBe(3);

    // Normal attunement releases cleanly
    expect(releaseAttunement(pc, 'Light Charm')).toBe(true);
    expect(getUsedAttunementPoints(pc)).toBe(2);
  });

  it('auto-dismisses Sustain (minor) at turn start when action cannot or will not be paid', () => {
    const pc = makeRuntime({
      sustainedAbilityNames: ['Aura A', 'Aura B'],
      effects: [
        makeEffect('shielded', { sourceKey: 'Aura A', duration: 'sustained' }),
        makeEffect('braced', { sourceKey: 'Aura B', duration: 'sustained' }),
      ],
    });
    resetTurnActions(pc, false);

    // Only one minor action available -> Aura A kept, Aura B dismissed
    const dismissed = processSustainAtTurnStart(pc, { 'Aura A': 'minor', 'Aura B': 'minor' });
    expect(dismissed).toEqual(['Aura B']);
    expect(pc.sustainedAbilityNames).toEqual(['Aura A']);
    expect(pc.turnActions.minor).toBe(false);
    expect(pc.effects.some((e) => e.sourceKey === 'Aura B')).toBe(false);

    // Declining to sustain dismisses remaining ability without consuming a new minor action
    resetTurnActions(pc, false);
    const dismissed2 = processSustainAtTurnStart(pc, { 'Aura A': 'minor' }, () => false);
    expect(dismissed2).toEqual(['Aura A']);
    expect(pc.sustainedAbilityNames).toEqual([]);
    expect(pc.turnActions.minor).toBe(true);
  });
});

describe('action_economy — Reactive Attacks', () => {
  it('sanitizes Sweeping and restricts non-area sweeping attacks to the primary target', () => {
    const state = makeFightState([
      { id: 'pc1', snapshot: { baseAccuracy: 10, mundanePower: 4 } },
      {
        id: 'm1',
        snapshot: {
          teamName: 'Monsters',
          isMonster: true,
          defenses: { armor_defense: 12, brawn: 12, fortitude: 12, reflex: 12, mental: 12 },
        },
        runtime: { hp: 30 },
      },
      {
        id: 'm2',
        snapshot: {
          teamName: 'Monsters',
          isMonster: true,
          defenses: { armor_defense: 12, brawn: 12, fortitude: 12, reflex: 12, mental: 12 },
        },
        runtime: { hp: 30 },
      },
    ]);

    const sweeping = makeAttackAction({ sweepingCount: 2, areaRank: null });
    expect(sanitizeReactiveAction(sweeping).sweepingCount).toBe(0);

    const sharedRoll: D10RollResult = { rolls: [5], total: 5, explosions: 0, explosionBonus: 0 };
    const ctx: ReactiveAttackContext = { isReactive: true, depth: 1, sharedRoll };

    const result = executeReactiveAttack(state, 'pc1', ['m1', 'm2'], sweeping, ctx);
    expect(result.blockedByChaining).toBe(false);
    expect(Object.keys(result.resolutions)).toEqual(['m1']);
    expect(result.resolutions.m1.isReactive).toBe(true);
    expect(state.combatants.m1.hp).toBeLessThan(30);
    expect(state.combatants.m2.hp).toBe(30);
  });

  it('suppresses empowered/focused/maximized/primed and shares one roll across multi-target area reactions', () => {
    const state = makeFightState(
      [
        {
          id: 'pc1',
          snapshot: {
            baseAccuracy: 12,
            mundanePower: 0,
            rank: 4,
          },
          runtime: {
            effects: [
              makeEffect('empowered', { magnitude: 4 }),
              makeEffect('focused'),
              makeEffect('maximized'),
              makeEffect('primed'),
            ],
            stamina: { current: 5, effectiveMax: 5, penalty: 0 },
          },
        },
        {
          id: 'm1',
          snapshot: {
            teamName: 'Monsters',
            isMonster: true,
            defenses: {
              armor_defense: 12,
              brawn: 12,
              fortitude: 12,
              reflex: 12,
              mental: 12,
            },
          },
          runtime: { hp: 50 },
        },
        {
          id: 'm2',
          snapshot: {
            teamName: 'Monsters',
            isMonster: true,
            defenses: {
              armor_defense: 12,
              brawn: 12,
              fortitude: 12,
              reflex: 12,
              mental: 12,
            },
          },
          runtime: { hp: 50 },
        },
      ],
      7,
    );

    const areaAction = makeAttackAction({
      name: 'Reactive Burst',
      areaRank: 1,
      sweepingCount: 0,
      damageDice: new DicePool([{ size: 10 }], 0),
    });

    const result = executeReactiveAttack(state, 'pc1', ['m1', 'm2'], areaAction, {
      isReactive: true,
      depth: 1,
    });

    expect(result.blockedByChaining).toBe(false);
    expect(result.sharedRoll).toBeDefined();
    // Both targets received the exact same D10RollResult and no empowered/extraFlat damage
    expect(result.resolutions.m1.roll).toEqual(result.resolutions.m2.roll);
    expect(result.resolutions.m1.breakdown.extraFlat).toBe(0);
    expect(result.resolutions.m2.breakdown.extraFlat).toBe(0);
    // Exact seed 7 verification: primed does NOT explode non-10 first die, focused does NOT reroll
    const probeRng = createSeededRng(7);
    const expectedFirstDie = probeRng.rollDie(10);
    const expectedBaseDie = probeRng.rollDie(10);
    expect(expectedFirstDie).toBeLessThan(10);
    expect(result.sharedRoll?.rolls).toEqual([expectedFirstDie]);
    expect(result.sharedRoll?.explosions).toBe(0);
    // Maximized must NOT force 10 on the d10 damage die
    expect(expectedBaseDie).toBeLessThan(10);
    expect(result.resolutions.m1.breakdown.baseDamage).toBe(expectedBaseDie);
    expect(result.resolutions.m2.breakdown.baseDamage).toBe(expectedBaseDie);
    // No Desperate Exertion stamina loss occurred
    expect(state.combatants.pc1.stamina.current).toBe(5);
  });

  it('applies negative stamina penalty (-1..-4) to reactive attack accuracy', () => {
    const state = makeFightState([
      {
        id: 'pc1',
        snapshot: { baseAccuracy: 8 },
        runtime: { stamina: { current: -3, effectiveMax: 6, penalty: -3 } },
      },
      {
        id: 'm1',
        snapshot: { teamName: 'Monsters', isMonster: true },
        runtime: { hp: 30 },
      },
    ]);
    const sharedRoll: D10RollResult = { rolls: [5], total: 5, explosions: 0, explosionBonus: 0 };

    const result = executeReactiveAttack(state, 'pc1', ['m1'], makeAttackAction(), {
      isReactive: true,
      depth: 1,
      sharedRoll,
    });

    // 8 base + (-3 stamina penalty) + 5 roll = 10
    expect(result.resolutions.m1.totalAccuracy).toBe(10);
  });

  it('applies Projectile -4 against adjacent targets and Prone +4 vs non-adjacent ranged during reactive attacks', () => {
    const state = makeFightState([
      { id: 'archer', snapshot: { baseAccuracy: 10, mundanePower: 2 } },
      {
        id: 'm1',
        snapshot: { teamName: 'Monsters', isMonster: true },
        runtime: { hp: 30, effects: [makeEffect('prone')] },
      },
      {
        id: 'm2',
        snapshot: { teamName: 'Monsters', isMonster: true },
        runtime: { hp: 30, effects: [makeEffect('prone')] },
      },
    ]);
    initializePositioning(state);
    tryEngageMeleeTarget(state, 'm1', 'archer');

    const projArea = makeAttackAction({
      isRanged: true,
      isProjectile: true,
      areaRank: 1,
    });
    const sharedRoll: D10RollResult = { rolls: [5], total: 5, explosions: 0, explosionBonus: 0 };
    const result = executeReactiveAttack(state, 'archer', ['m1', 'm2'], projArea, {
      isReactive: true,
      depth: 1,
      sharedRoll,
    });

    // Adjacent m1: Projectile -4 accuracy (10 - 4 + 5 = 11); prone gives -2 Armor (15 - 2 = 13), no +4 cover
    expect(result.resolutions.m1.totalAccuracy).toBe(11);
    expect(result.resolutions.m1.effectiveDefense).toBe(13);

    // Distant m2: no Projectile -4 (10 + 5 = 15); prone gives -2 Armor + 4 ranged cover = 17
    expect(result.resolutions.m2.totalAccuracy).toBe(15);
    expect(result.resolutions.m2.effectiveDefense).toBe(17);
  });

  it('blocks reactive-on-reactive chaining when depth !== 1', () => {
    const state = makeFightState([
      { id: 'pc1' },
      { id: 'm1', snapshot: { teamName: 'Monsters', isMonster: true }, runtime: { hp: 30 } },
    ]);

    const result = executeReactiveAttack(state, 'pc1', ['m1'], makeAttackAction(), {
      isReactive: true,
      depth: 2 as 1,
    });

    expect(result.blockedByChaining).toBe(true);
    expect(result.resolutions).toEqual({});
    expect(state.combatants.m1.hp).toBe(30);
  });

  it('adds mundaneNonProjectileAccuracy to reactive mundane attacks only (not magical or projectile)', () => {
    const state = makeFightState([
      {
        id: 'pc1',
        snapshot: {
          baseAccuracy: 7,
          brawlingAccuracy: 8,
          strikeAccuracyBonus: 0,
          mundaneNonProjectileAccuracy: 2,
        },
      },
      { id: 'm1', snapshot: { teamName: 'Monsters', isMonster: true } },
    ]);
    const sharedRoll: D10RollResult = { rolls: [5], total: 5, explosions: 0, explosionBonus: 0 };

    const mundane = executeReactiveAttack(
      state,
      'pc1',
      ['m1'],
      makeAttackAction({
        isMagical: false,
        isProjectile: false,
        isBrawling: false,
        weaponAccuracy: 0,
      }),
      { isReactive: true, depth: 1, sharedRoll },
    );
    const brawling = executeReactiveAttack(
      state,
      'pc1',
      ['m1'],
      makeAttackAction({
        isMagical: false,
        isProjectile: false,
        isBrawling: true,
        weaponAccuracy: 0,
      }),
      { isReactive: true, depth: 1, sharedRoll },
    );
    const magical = executeReactiveAttack(
      state,
      'pc1',
      ['m1'],
      makeAttackAction({
        isMagical: true,
        isProjectile: false,
        isBrawling: false,
        weaponAccuracy: 0,
      }),
      { isReactive: true, depth: 1, sharedRoll },
    );
    const projectile = executeReactiveAttack(
      state,
      'pc1',
      ['m1'],
      makeAttackAction({
        isMagical: false,
        isProjectile: true,
        isBrawling: false,
        weaponAccuracy: 0,
      }),
      { isReactive: true, depth: 1, sharedRoll },
    );

    expect(mundane.resolutions.m1.totalAccuracy).toBe(7 + 2 + 5);
    expect(brawling.resolutions.m1.totalAccuracy).toBe(8 + 2 + 5);
    expect(magical.resolutions.m1.totalAccuracy).toBe(7 + 5);
    expect(projectile.resolutions.m1.totalAccuracy).toBe(7 + 5);
  });
});
