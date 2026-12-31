import { resetTurnActions } from '@src/combat/action_economy';
import { deriveAttackContext, resolveContextDefense } from '@src/combat/combat_context';
import { computeDamageBreakdown, resolveDefense, resolveModifiers } from '@src/combat/combat_math';
import type {
  ActiveEffect,
  AttackActionSpec,
  CombatHookEffect,
  CombatHookKind,
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
  TeamFightStats,
  WeaponSnapshot,
} from '@src/combat/combat_types';
import { createSeededRng } from '@src/combat/dice';
import {
  applyEffect,
  applyStackingMentalPenalty,
  clearExposedOnAttack,
  clearSourceBoundEffects,
  deriveEffectModifiers,
  dispelActiveMagicEffect,
  removeConditions,
  tickEndOfTurnEffects,
  tickStartOfTurnEffects,
} from '@src/combat/effects';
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
      armor_defense: 14,
      brawn: 13,
      fortitude: 12,
      reflex: 13,
      mental: 11,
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
    rangeBand: 'short',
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

describe('effects', () => {
  it('suppresses empowered, focused, maximized, and primed on reactive attacks (Reference.tex L208, L227, L279, L294)', () => {
    const heroSnap = makeSnapshot('hero', { rank: 3 });
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'e1',
      effectId: 'empowered',
      sourceKey: 'buff:empowered',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });
    applyEffect(state, 'hero', {
      instanceId: 'e2',
      effectId: 'focused',
      sourceKey: 'buff:focused',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });
    applyEffect(state, 'hero', {
      instanceId: 'e3',
      effectId: 'maximized',
      sourceKey: 'buff:maximized',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });
    applyEffect(state, 'hero', {
      instanceId: 'e4',
      effectId: 'primed',
      sourceKey: 'buff:primed',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });
    applyEffect(state, 'hero', {
      instanceId: 'e5',
      effectId: 'honed',
      sourceKey: 'buff:honed',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });

    const normal = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe', false, false);
    expect(normal.extraDamageFlat).toBe(3);
    expect(normal.rollMode).toBe('focused');
    expect(normal.isMaximized).toBe(true);
    expect(normal.primed).toBe(true);
    expect(normal.critOnlyBonus).toBe(4);

    const reactive = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe', true, false);
    expect(reactive.extraDamageFlat).toBe(0);
    expect(reactive.rollMode).toBe('normal');
    expect(reactive.isMaximized).toBe(false);
    expect(reactive.primed).toBe(false);
    expect(reactive.critOnlyBonus).toBe(4);
  });

  it('applies braced, shielded, fortified, steeled, and unaware/unsteady non-stacking rules', () => {
    const heroSnap = makeSnapshot('hero');
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'b1',
      effectId: 'braced',
      sourceKey: 'buff:braced',
      sourceId: 'hero',
      duration: 'circumstance',
    });
    applyEffect(state, 'hero', {
      instanceId: 'b2',
      effectId: 'shielded',
      sourceKey: 'buff:shielded',
      sourceId: 'hero',
      duration: 'circumstance',
    });
    applyEffect(state, 'hero', {
      instanceId: 'b3',
      effectId: 'fortified',
      sourceKey: 'buff:fortified',
      sourceId: 'hero',
      duration: 'circumstance',
    });
    applyEffect(state, 'hero', {
      instanceId: 'b4',
      effectId: 'steeled',
      sourceKey: 'buff:steeled',
      sourceId: 'hero',
      duration: 'circumstance',
    });

    const buffMods = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe', false, false);
    expect(buffMods.isSteeled).toBe(true);
    expect(
      resolveDefense({
        defenses: ['armor_defense'],
        targetDefenses: heroSnap.defenses,
        defenseModifiers: buffMods.defenseModifiers,
        perDefenseModifiers: buffMods.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(14 + 2 + 2);
    expect(
      resolveDefense({
        defenses: ['brawn'],
        targetDefenses: heroSnap.defenses,
        defenseModifiers: buffMods.defenseModifiers,
        perDefenseModifiers: buffMods.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(13 + 2 + 2);
    expect(
      resolveDefense({
        defenses: ['reflex'],
        targetDefenses: heroSnap.defenses,
        defenseModifiers: buffMods.defenseModifiers,
        perDefenseModifiers: buffMods.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(13 + 2);

    applyEffect(state, 'foe', {
      instanceId: 'u1',
      effectId: 'unaware',
      sourceKey: 'cond:unaware',
      sourceId: 'hero',
      duration: 'circumstance',
    });
    applyEffect(state, 'foe', {
      instanceId: 'u2',
      effectId: 'unsteady',
      sourceKey: 'cond:unsteady',
      sourceId: 'hero',
      duration: 'circumstance',
    });
    const unawareMods = deriveEffectModifiers(state.combatants.foe, foeSnap, 'hero', false, false);
    expect(resolveModifiers(unawareMods.accuracyModifiers)).toBe(-2);
    expect(
      resolveDefense({
        defenses: ['armor_defense'],
        targetDefenses: foeSnap.defenses,
        defenseModifiers: unawareMods.defenseModifiers,
        perDefenseModifiers: unawareMods.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(14 - 4);
  });

  it('auto-clears exposed after 1 attack AND at start of afflicted turn (Reference.tex L221-222)', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'exp1',
      effectId: 'exposed',
      sourceKey: 'debuff:exposed',
      sourceId: 'foe',
      duration: 'condition',
    });
    expect(state.combatants.hero.effects[0].clearsOnNextAttack).toBe(true);

    const modsBefore = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe', false, false);
    expect(resolveModifiers(modsBefore.defenseModifiers)).toBe(-4);

    expect(clearExposedOnAttack(state.combatants.hero)).toBe(1);
    expect(state.combatants.hero.effects).toHaveLength(0);

    applyEffect(state, 'hero', {
      instanceId: 'exp2',
      effectId: 'exposed',
      sourceKey: 'debuff:exposed',
      sourceId: 'foe',
      duration: 'condition',
    });
    tickStartOfTurnEffects(state, 'hero');
    expect(state.combatants.hero.effects).toHaveLength(0);
  });

  it('does not stack dazed and confused (Reference.tex L175, L188)', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'd1',
      effectId: 'dazed',
      sourceKey: 'ability:stun',
      sourceId: 'foe1',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'c1',
      effectId: 'confused',
      sourceKey: 'ability:confuse',
      sourceId: 'foe2',
      duration: 'condition',
    });

    const mods = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe1', false, false);
    expect(resolveModifiers(mods.defenseModifiers)).toBe(-2);
  });

  it('tracks duplicate conditions separately so 2 removals are required (calculation_guidelines.tex L12-13)', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'd1',
      effectId: 'dazed',
      sourceKey: 'ability:daze',
      sourceId: 'foe1',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'd2',
      effectId: 'dazed',
      sourceKey: 'ability:daze',
      sourceId: 'foe2',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'b1',
      effectId: 'braced',
      sourceKey: 'buff:braced',
      sourceId: 'hero',
      duration: 'circumstance',
    });

    expect(state.combatants.hero.effects).toHaveLength(3);

    const firstRemoval = removeConditions(state.combatants.hero, 1);
    expect(firstRemoval).toHaveLength(1);
    expect(firstRemoval[0].effectId).toBe('dazed');

    // One dazed remains, still -2 defense (plus +2 braced = 0).
    const modsAfterOne = deriveEffectModifiers(
      state.combatants.hero,
      heroSnap,
      'foe1',
      false,
      false,
    );
    expect(resolveModifiers(modsAfterOne.defenseModifiers)).toBe(0);

    const secondRemoval = removeConditions(state.combatants.hero, 1);
    expect(secondRemoval).toHaveLength(1);
    expect(state.combatants.hero.effects).toHaveLength(1);
    expect(state.combatants.hero.effects[0].effectId).toBe('braced');
  });

  it('enforces frightened (-2 Mental, -2 acc vs source only), panicked (-4 Mental, cannot target source), and goaded (-2 acc vs non-source only)', () => {
    const heroSnap = makeSnapshot('hero');
    const foeASnap = makeSnapshot('foeA', { teamName: 'team2', isMonster: true });
    const foeBSnap = makeSnapshot('foeB', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeASnap, foeBSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'fr1',
      effectId: 'frightened',
      sourceKey: 'fear:A',
      sourceId: 'foeA',
      duration: 'condition',
    });
    const frVsA = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foeA', false, false);
    const frVsB = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foeB', false, false);
    expect(resolveModifiers(frVsA.accuracyModifiers)).toBe(-2);
    expect(resolveModifiers(frVsB.accuracyModifiers)).toBe(0);
    expect(
      resolveDefense({
        defenses: ['mental'],
        targetDefenses: heroSnap.defenses,
        defenseModifiers: frVsA.defenseModifiers,
        perDefenseModifiers: frVsA.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(11 - 2);

    // Panicked from foeB does not stack with frightened Mental penalty (-4 wins) and blocks targeting foeB.
    applyEffect(state, 'hero', {
      instanceId: 'pa1',
      effectId: 'panicked',
      sourceKey: 'fear:B',
      sourceId: 'foeB',
      duration: 'condition',
    });
    const panMods = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foeA', false, false);
    expect(panMods.cannotTargetIds.has('foeB')).toBe(true);
    expect(panMods.cannotTargetIds.has('foeA')).toBe(false);
    expect(
      resolveDefense({
        defenses: ['mental'],
        targetDefenses: heroSnap.defenses,
        defenseModifiers: panMods.defenseModifiers,
        perDefenseModifiers: panMods.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(11 - 4);

    // Goaded by foeA then foeB: most recent (foeB) takes precedence.
    applyEffect(state, 'hero', {
      instanceId: 'go1',
      effectId: 'goaded',
      sourceKey: 'goad:A',
      sourceId: 'foeA',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'go2',
      effectId: 'goaded',
      sourceKey: 'goad:B',
      sourceId: 'foeB',
      duration: 'condition',
    });

    const goadVsA = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foeA', false, false);
    const goadVsB = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foeB', false, false);
    // vs A: -2 (frightened by A) + -2 (goaded by B) = -4
    expect(resolveModifiers(goadVsA.accuracyModifiers)).toBe(-4);
    // vs B: 0 (goaded by B does not penalize attacks against B)
    expect(resolveModifiers(goadVsB.accuracyModifiers)).toBe(0);
  });

  it('clears frightened, panicked, and goaded when their source is defeated (Reference.tex L232, L238, L287)', () => {
    const heroSnap = makeSnapshot('hero');
    const foeASnap = makeSnapshot('foeA', { teamName: 'team2', isMonster: true });
    const foeBSnap = makeSnapshot('foeB', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeASnap, foeBSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'f1',
      effectId: 'frightened',
      sourceKey: 'fear:A',
      sourceId: 'foeA',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'p1',
      effectId: 'panicked',
      sourceKey: 'panic:A',
      sourceId: 'casterX',
      anchoredToId: 'foeA',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'g1',
      effectId: 'goaded',
      sourceKey: 'goad:A',
      sourceId: 'foeA',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'f2',
      effectId: 'frightened',
      sourceKey: 'fear:B',
      sourceId: 'foeB',
      duration: 'condition',
    });

    const cleared = clearSourceBoundEffects(state, 'foeA');
    expect(cleared).toBe(3);
    expect(state.combatants.hero.effects).toHaveLength(1);
    expect(state.combatants.hero.effects[0].sourceId).toBe('foeB');
  });

  it('applies grappled (-2 Armor/Reflex and blocks Heavy/Dual Strikes for humanoids), prone (+4 vs non-adjacent ranged), slowed, and dazzled', () => {
    const heroSnap = makeSnapshot('hero', { isMonster: false });
    const beastSnap = makeSnapshot('beast', {
      teamName: 'team2',
      isMonster: true,
      weapons: [makeWeapon({ name: 'bite', isNatural: true })],
    });
    const state = makeState([heroSnap, beastSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'gr1',
      effectId: 'grappled',
      sourceKey: 'cond:grappled',
      sourceId: 'beast',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'pr1',
      effectId: 'prone',
      sourceKey: 'cond:prone',
      sourceId: 'beast',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'sl1',
      effectId: 'slowed',
      sourceKey: 'cond:slowed',
      sourceId: 'beast',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'dz1',
      effectId: 'dazzled',
      sourceKey: 'cond:dazzled',
      sourceId: 'beast',
      duration: 'condition',
    });

    const heroRangedMods = deriveEffectModifiers(
      state.combatants.hero,
      heroSnap,
      'beast',
      false,
      true,
    );
    expect(heroRangedMods.handsOccupied).toBe(true);
    expect(heroRangedMods.blocksHeavyAndDualStrikes).toBe(true);
    expect(heroRangedMods.dazzled).toBe(true);
    // Armor: 14 - 2 (grappled) - 2 (prone) - 2 (slowed) + 4 (prone vs non-adjacent ranged) = 12
    expect(
      resolveDefense({
        defenses: ['armor_defense'],
        targetDefenses: heroSnap.defenses,
        defenseModifiers: heroRangedMods.defenseModifiers,
        perDefenseModifiers: heroRangedMods.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(12);
    // Reflex without ranged non-adjacent bonus: 13 - 6 = 7
    const heroMeleeMods = deriveEffectModifiers(
      state.combatants.hero,
      heroSnap,
      'beast',
      false,
      false,
    );
    expect(
      resolveDefense({
        defenses: ['reflex'],
        targetDefenses: heroSnap.defenses,
        defenseModifiers: heroMeleeMods.defenseModifiers,
        perDefenseModifiers: heroMeleeMods.perDefenseModifiers,
      }).effectiveDefense,
    ).toBe(7);

    applyEffect(state, 'beast', {
      instanceId: 'gr2',
      effectId: 'grappled',
      sourceKey: 'cond:grappled',
      sourceId: 'hero',
      duration: 'condition',
    });
    const beastMods = deriveEffectModifiers(
      state.combatants.beast,
      beastSnap,
      'hero',
      false,
      false,
    );
    expect(beastMods.blocksHeavyAndDualStrikes).toBe(false);
    expect(beastMods.handsOccupied).toBe(false);
  });

  it('sickened suppresses explosions and subtracts rank before crit doubling (Reference.tex L321)', () => {
    const heroSnap = makeSnapshot('hero', { rank: 3 });
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'sk1',
      effectId: 'sickened',
      sourceKey: 'cond:sickened',
      sourceId: 'foe',
      duration: 'condition',
    });

    const mods = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe', false, false);
    expect(mods.suppressExplosions).toBe(true);
    expect(mods.damagePenalties).toBe(-3);

    const critResult = computeDamageBreakdown({
      degree: 'Crit',
      critCount: 1,
      baseDice: DicePool.flat(10),
      damagePenalties: mods.damagePenalties,
      rng: createSeededRng(1),
    });
    // (10 - 3) * 2 = 14 (penalty applied before crit doubling)
    expect(critResult.breakdown.finalDamage).toBe(14);
    expect(critResult.breakdown.damagePenalties).toBe(-3);
  });

  it('ticks DoTs at end of afflicted turn without extra damage and expires fixed durations (Reference.tex L156, L163, L182)', () => {
    const heroSnap = makeSnapshot('hero', { maxHp: 30, injuryPoint: 15, rank: 4 });
    const state = makeState([heroSnap], 7);

    // Empowered must NOT increase DoT damage.
    applyEffect(state, 'hero', {
      instanceId: 'emp',
      effectId: 'empowered',
      sourceKey: 'buff:empowered',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 1,
    });
    applyEffect(state, 'hero', {
      instanceId: 'bl1',
      effectId: 'bleed',
      sourceKey: 'dot:bleed',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 1,
      dotDice: DicePool.flat(5),
    });
    applyEffect(state, 'hero', {
      instanceId: 'bu1',
      effectId: 'burn',
      sourceKey: 'dot:burn',
      sourceId: 'foe',
      duration: 'condition',
      dotDice: DicePool.flat(3),
    });
    applyEffect(state, 'hero', {
      instanceId: 'co1',
      effectId: 'corrode',
      sourceKey: 'dot:corrode',
      sourceId: 'foe',
      duration: 'condition',
      dotDice: DicePool.flat(2),
    });

    const result = tickEndOfTurnEffects(state, 'hero');
    expect(result.dotDamage).toBe(10);
    expect(result.dotEvents).toEqual([
      { effectId: 'bleed', damage: 5, sourceId: 'foe' },
      { effectId: 'burn', damage: 3, sourceId: 'foe' },
      { effectId: 'corrode', damage: 2, sourceId: 'foe' },
    ]);
    expect(state.combatants.hero.hp).toBe(20);

    // Fixed-duration empowered & bleed expired AFTER bleed dealt damage.
    const remainingIds = state.combatants.hero.effects.map((e) => e.effectId);
    expect(remainingIds).toEqual(['burn', 'corrode']);
  });

  it('enforces most recent takes precedence for conflicting sourceKey and immune checks', () => {
    const heroSnap = makeSnapshot('hero', {
      tagDefenses: {
        immune: new Set(['dazed', 'emotion']),
        resistant: new Set(),
        vulnerable: new Set(),
      },
    });
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap]);

    expect(
      applyEffect(state, 'hero', {
        instanceId: 'i1',
        effectId: 'dazed',
        sourceKey: 'src:1',
        sourceId: 'foe',
        duration: 'condition',
      }),
    ).toBe(false);
    // frightened is always Emotion (Reference.tex L234).
    expect(
      applyEffect(state, 'hero', {
        instanceId: 'i2',
        effectId: 'frightened',
        sourceKey: 'src:2',
        sourceId: 'foe',
        duration: 'condition',
      }),
    ).toBe(false);
    expect(state.combatants.hero.effects).toHaveLength(0);

    // Non-condition conflicting sourceKey replaces the older entry.
    applyEffect(state, 'foe', {
      instanceId: 'm1',
      effectId: 'empowered',
      sourceKey: 'ability:battle_cry',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 2,
      magnitude: 2,
    });
    applyEffect(state, 'foe', {
      instanceId: 'm2',
      effectId: 'empowered',
      sourceKey: 'ability:battle_cry',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 3,
      magnitude: 5,
    });
    expect(state.combatants.foe.effects).toHaveLength(1);
    expect(state.combatants.foe.effects[0].magnitude).toBe(5);
    expect(state.combatants.foe.effects[0].durationRemaining).toBe(3);

    // Most recent focused vs distracted takes precedence.
    applyEffect(state, 'foe', {
      instanceId: 'fd1',
      effectId: 'focused',
      sourceKey: 'buff:focused',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 2,
    });
    applyEffect(state, 'foe', {
      instanceId: 'fd2',
      effectId: 'distracted',
      sourceKey: 'cond:distracted',
      sourceId: 'hero',
      duration: 'condition',
    });
    const mods = deriveEffectModifiers(state.combatants.foe, foeSnap, 'hero', false, false);
    expect(mods.rollMode).toBe('distracted');
  });

  it('dispatchHooks executes every CombatHookEffect variant cleanly', () => {
    const heroSnap = makeSnapshot('hero', { maxStamina: 6 });
    const foeSnap = makeSnapshot('foe', {
      teamName: 'team2',
      isMonster: true,
      maxHp: 20,
      injuryPoint: 10,
    });
    const state = makeState([heroSnap, foeSnap]);
    state.combatants.foe.hp = 15; // Not injured yet.

    const hooks: { trigger: CombatHookKind; effect: CombatHookEffect }[] = [
      {
        trigger: 'onHit',
        effect: {
          kind: 'apply_effect',
          effectId: 'exposed',
          duration: 'condition',
          injuredOnly: true,
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'apply_effect',
          effectId: 'braced',
          duration: 'fixed',
          self: true,
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'extra_damage',
          dice: DicePool.xdy(1, 6),
          flat: 2,
          source: 'feat',
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'expand_explosion',
          minDie: 8,
          scope: 'first',
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'crit_accuracy',
          bonus: 4,
          sourceKey: 'feat:keen_eye',
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'dot',
          effectId: 'bleed',
          dice: DicePool.xdy(1, 4),
          doubleOnCrit: true,
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'modify_stamina',
          delta: -2,
          isCost: true,
        },
      },
      {
        trigger: 'onHit',
        effect: {
          kind: 'repeat_attack',
          accuracyPenalty: -2,
        },
      },
      {
        trigger: 'onMiss',
        effect: {
          kind: 'apply_effect',
          effectId: 'dazed',
          duration: 'condition',
        },
      },
    ];

    const result = dispatchHooks(state, 'hero', 'foe', 'onHit', hooks, { isCrit: true });
    // injuredOnly skipped exposed; braced applied to hero; bleed applied to foe with doubled dice.
    expect(result.appliedEffects).toEqual([
      { targetId: 'hero', effectId: 'braced' },
      { targetId: 'foe', effectId: 'bleed' },
    ]);
    expect(result.extraDamageDice.dice).toEqual([{ size: 6 }]);
    expect(result.extraDamageFlat).toBe(2);
    expect(result.extraDamageBySource.feat).toBe(2);
    expect(result.explosionExpansions).toEqual([{ minDie: 8, scope: 'first' }]);
    expect(result.critAccuracyModifiers).toEqual([
      { sourceKey: 'feat:keen_eye', sourceKind: 'ability', value: 4 },
    ]);
    expect(result.repeatAttacks).toEqual([{ accuracyPenalty: -2 }]);
    expect(result.staminaChanges).toEqual([{ combatantId: 'hero', delta: -2, isCost: true }]);
    expect(state.combatants.hero.stamina.current).toBe(4);

    const bleedEffect = state.combatants.foe.effects.find(
      (effect: ActiveEffect) => effect.effectId === 'bleed',
    );
    expect(bleedEffect?.dotDice?.multiplier).toBe(2);

    // Injured-gated hook fires once foe drops to <= injuryPoint.
    state.combatants.foe.hp = 10;
    const injuredResult = dispatchHooks(state, 'hero', 'foe', 'onHit', [hooks[0]]);
    expect(injuredResult.appliedEffects).toEqual([{ targetId: 'foe', effectId: 'exposed' }]);
  });

  it('computes blinded, invisible, deafened (incl. Auditory immunity & non-verbal), and failure chance max-wins', () => {
    const heroSnap = makeSnapshot('hero');
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap]);

    const baseSpell: AttackActionSpec = {
      kind: 'attack',
      name: 'Sonic Bolt',
      usageTime: 'standard',
      isMagical: true,
      isBrawling: false,
      isStrike: false,
      isRanged: true,
      isProjectile: false,
      defenses: ['reflex'],
      areaRank: null,
      tags: ['Auditory' as AttackActionSpec['tags'][number]],
      rank: 1,
      weaponAccuracy: 0,
      scalingAccuracyBonus: 0,
      accuracyModifier: 0,
      critAccuracyBonus: 0,
      damageDice: DicePool.xdy(1, 6),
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
      sourceKind: 'spell',
    };

    applyEffect(state, 'hero', {
      instanceId: 'bl1',
      effectId: 'blinded',
      sourceKey: 'cond:blinded',
      sourceId: 'foe',
      duration: 'condition',
    });
    applyEffect(state, 'hero', {
      instanceId: 'dz1',
      effectId: 'dazzled',
      sourceKey: 'cond:dazzled',
      sourceId: 'foe',
      duration: 'condition',
    });
    applyEffect(state, 'foe', {
      instanceId: 'inv1',
      effectId: 'invisible',
      sourceKey: 'buff:invisible',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 2,
    });
    applyEffect(state, 'hero', {
      instanceId: 'df1',
      effectId: 'deafened',
      sourceKey: 'cond:deafened',
      sourceId: 'foe',
      duration: 'condition',
    });
    applyEffect(state, 'foe', {
      instanceId: 'df2',
      effectId: 'deafened',
      sourceKey: 'cond:deafened',
      sourceId: 'hero',
      duration: 'condition',
    });

    const targetedCtx = deriveAttackContext(state, 'hero', 'foe', baseSpell);
    expect(targetedCtx.dazzledMissChance).toBe(0.2);
    expect(targetedCtx.missChance).toBe(0.5);
    expect(targetedCtx.failureChance).toBe(0.2);
    expect(targetedCtx.isImmune).toBe(true); // deafened target is immune to Auditory

    // Area attacks bypass blinded/invisible/dazzled miss chance.
    const areaCtx = deriveAttackContext(state, 'hero', 'foe', { ...baseSpell, areaRank: 1 });
    expect(areaCtx.missChance).toBe(0);
    expect(areaCtx.dazzledMissChance).toBe(0);

    // Non-verbal spell avoids deafened failure chance.
    const nonVerbalCtx = deriveAttackContext(state, 'hero', 'foe', {
      ...baseSpell,
      hasVerbalComponent: false,
    });
    expect(nonVerbalCtx.failureChance).toBe(0);

    // Higher explicit failure chance wins (max-wins).
    applyEffect(state, 'hero', {
      instanceId: 'fc1',
      effectId: 'failure chance',
      sourceKey: 'cond:fc',
      sourceId: 'foe',
      duration: 'condition',
      magnitude: 0.4,
    });
    const maxFailCtx = deriveAttackContext(state, 'hero', 'foe', baseSpell);
    expect(maxFailCtx.failureChance).toBe(0.4);
  });

  it('enforces vulnerable > resistant and immune > both for tag-scoped and global effects', () => {
    const heroSnap = makeSnapshot('hero');
    const foeSnap = makeSnapshot('foe', { teamName: 'team2', isMonster: true });
    const state = makeState([heroSnap, foeSnap]);

    const fireSpell: AttackActionSpec = {
      kind: 'attack',
      name: 'Fire Bolt',
      usageTime: 'standard',
      isMagical: true,
      isBrawling: false,
      isStrike: false,
      isRanged: true,
      isProjectile: false,
      defenses: ['reflex'],
      areaRank: null,
      tags: ['Fire' as AttackActionSpec['tags'][number]],
      rank: 1,
      weaponAccuracy: 0,
      scalingAccuracyBonus: 0,
      accuracyModifier: 0,
      critAccuracyBonus: 0,
      damageDice: DicePool.xdy(1, 6),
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
      sourceKind: 'spell',
    };

    applyEffect(state, 'foe', {
      instanceId: 'r1',
      effectId: 'resistant',
      sourceKey: 'buff:res_fire',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 2,
      targetTag: 'Fire',
    });
    const resCtx = deriveAttackContext(state, 'hero', 'foe', fireSpell);
    const resDef = resolveContextDefense(resCtx, foeSnap, ['reflex']);
    expect(resDef.effectiveResistant).toBe(true);
    expect(resDef.effectiveVulnerable).toBe(false);
    expect(resDef.effectiveDefense).toBe(13 + 4);

    // Vulnerable overrides resistant.
    applyEffect(state, 'foe', {
      instanceId: 'v1',
      effectId: 'vulnerable',
      sourceKey: 'debuff:vuln_fire',
      sourceId: 'hero',
      duration: 'condition',
      targetTag: 'fire',
    });
    const vulnCtx = deriveAttackContext(state, 'hero', 'foe', fireSpell);
    const vulnDef = resolveContextDefense(vulnCtx, foeSnap, ['reflex']);
    expect(vulnDef.effectiveResistant).toBe(false);
    expect(vulnDef.effectiveVulnerable).toBe(true);
    expect(vulnDef.effectiveDefense).toBe(13 - 4);

    // Stasis immunity overrides both vulnerable and resistant.
    applyEffect(state, 'foe', {
      instanceId: 'st1',
      effectId: 'stasis',
      sourceKey: 'cond:stasis',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });
    const immCtx = deriveAttackContext(state, 'hero', 'foe', fireSpell);
    const immDef = resolveContextDefense(immCtx, foeSnap, ['reflex']);
    expect(immCtx.isTargetImmuneByEffect).toBe(true);
    expect(immDef.isImmune).toBe(true);
    expect(immDef.effectiveResistant).toBe(false);
    expect(immDef.effectiveVulnerable).toBe(false);
  });

  it('stasis/frozen pause other effects, block incoming effects, and still decrement themselves', () => {
    const heroSnap = makeSnapshot('hero', { maxHp: 30, injuryPoint: 15 });
    const state = makeState([heroSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'b1',
      effectId: 'braced',
      sourceKey: 'buff:braced',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });
    applyEffect(state, 'hero', {
      instanceId: 'bl1',
      effectId: 'bleed',
      sourceKey: 'dot:bleed',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 2,
      dotDice: DicePool.flat(5),
    });
    applyEffect(state, 'hero', {
      instanceId: 'fr1',
      effectId: 'frozen',
      sourceKey: 'cond:frozen',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 1,
    });

    const mods = deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe', false, false);
    expect(mods.blocksActions).toBe(true);
    expect(mods.isImmuneByEffect).toBe(true);

    // Incoming effect is blocked while frozen.
    expect(
      applyEffect(state, 'hero', {
        instanceId: 'd1',
        effectId: 'dazed',
        sourceKey: 'cond:dazed',
        sourceId: 'foe',
        duration: 'condition',
      }),
    ).toBe(false);

    // End of turn expires frozen (1 -> 0), pauses braced & bleed (stay at 2), and skips DoT damage.
    const dotResult = tickEndOfTurnEffects(state, 'hero');
    expect(dotResult.dotDamage).toBe(0);
    expect(state.combatants.hero.hp).toBe(30);
    expect(state.combatants.hero.effects.map((e) => [e.effectId, e.durationRemaining])).toEqual([
      ['braced', 2],
      ['bleed', 2],
    ]);
  });

  it('clears effects with clearsOnNextAttack on tickStartOfTurnEffects', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap]);

    applyEffect(state, 'hero', {
      instanceId: 'tmp1',
      effectId: 'dazed',
      sourceKey: 'cond:tmp',
      sourceId: 'foe',
      duration: 'fixed',
      durationRemaining: 2,
      clearsOnNextAttack: true,
    });
    applyEffect(state, 'hero', {
      instanceId: 'keep1',
      effectId: 'braced',
      sourceKey: 'buff:braced',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 2,
    });

    tickStartOfTurnEffects(state, 'hero');
    expect(state.combatants.hero.effects.map((e) => e.effectId)).toEqual(['braced']);
  });

  it('ticks poisoned flat and dice DoTs with sourceId and expires poison duration', () => {
    const heroSnap = makeSnapshot('hero', { maxHp: 40, injuryPoint: 20 });
    const state = makeState([heroSnap], 11);

    applyEffect(state, 'hero', {
      instanceId: 'p1',
      effectId: 'poisoned',
      sourceKey: 'dot:poison_flat',
      sourceId: 'viperA',
      duration: 'poison',
      durationRemaining: 1,
      magnitude: 4,
    });
    applyEffect(state, 'hero', {
      instanceId: 'p2',
      effectId: 'poisoned',
      sourceKey: 'dot:poison_dice',
      sourceId: 'viperB',
      duration: 'poison',
      durationRemaining: 2,
      dotDice: DicePool.flat(6),
    });

    const result = tickEndOfTurnEffects(state, 'hero');
    expect(result.dotDamage).toBe(10);
    expect(result.dotEvents).toEqual([
      { effectId: 'poisoned', damage: 4, sourceId: 'viperA' },
      { effectId: 'poisoned', damage: 6, sourceId: 'viperB' },
    ]);
    expect(state.combatants.hero.hp).toBe(30);
    expect(state.combatants.hero.effects.map((e) => [e.sourceId, e.durationRemaining])).toEqual([
      ['viperB', 1],
    ]);
  });

  it('dispelActiveMagicEffect is a clean no-op when target has 0 eligible active magical effects', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap], 3);
    applyEffect(state, 'hero', {
      instanceId: 'att1',
      effectId: 'braced',
      sourceKey: 'Stone Skin:braced',
      sourceId: 'hero',
      duration: 'attuned',
      isMagical: true,
    });
    const result = dispelActiveMagicEffect(state, 'hero', {
      dispelMode: 'end',
      affectsTargetScope: 'random_active_magic',
    });
    expect(result.dispelled).toEqual([]);
    expect(result.suppressed).toEqual([]);
    expect(state.combatants.hero.effects).toHaveLength(1);
  });

  it('dispelActiveMagicEffect ends/suppresses active effects and clears sustainedAbilityNames', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap], 5);
    state.combatants.hero.sustainedAbilityNames = ['Arcane Shield', 'Other Spell'];
    state.combatants.hero.sustainedMagicalAbilityNames = ['Arcane Shield'];
    applyEffect(state, 'hero', {
      instanceId: 'sus1',
      effectId: 'shielded',
      sourceKey: 'Arcane Shield:shielded',
      sourceId: 'hero',
      duration: 'sustained',
      isMagical: true,
    });

    const suppressed = dispelActiveMagicEffect(state, 'hero', {
      dispelMode: 'suppress',
      affectsTargetScope: 'random_active_magic',
    });
    expect(suppressed.suppressed).toHaveLength(1);
    expect(state.combatants.hero.effects[0].suppressed).toBe(true);
    expect(state.combatants.hero.sustainedAbilityNames).toEqual(['Other Spell']);
    expect(state.combatants.hero.sustainedMagicalAbilityNames).toEqual([]);
    // Suppressed effect contributes zero defense modifier.
    expect(
      deriveEffectModifiers(state.combatants.hero, heroSnap, 'foe', false, false).defenseModifiers,
    ).toEqual([]);

    // Now test ending mode on a fresh sustained effect.
    const state2 = makeState([heroSnap], 7);
    state2.combatants.hero.sustainedAbilityNames = ['Arcane Shield'];
    applyEffect(state2, 'hero', {
      instanceId: 'sus2',
      effectId: 'braced',
      sourceKey: 'Arcane Shield:braced',
      sourceId: 'hero',
      duration: 'sustained',
      isMagical: true,
    });
    const ended = dispelActiveMagicEffect(state2, 'hero', {
      dispelMode: 'end',
      affectsTargetScope: 'random_active_magic',
    });
    expect(ended.dispelled).toHaveLength(1);
    expect(state2.combatants.hero.effects).toEqual([]);
    expect(state2.combatants.hero.sustainedAbilityNames).toEqual([]);
  });

  it('greater suppress magic affects Curse effects while suppress magic does not', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap], 9);
    applyEffect(state, 'hero', {
      instanceId: 'curse1',
      effectId: 'exposed',
      sourceKey: 'Blight Curse:exposed',
      sourceId: 'foe',
      duration: 'condition',
      isMagical: true,
      isCurse: true,
    });

    const baseSuppress = dispelActiveMagicEffect(state, 'hero', {
      dispelMode: 'suppress',
      affectsTargetScope: 'random_active_magic',
    });
    expect(baseSuppress.suppressed).toEqual([]);
    expect(state.combatants.hero.effects[0].suppressed).toBeUndefined();

    const greaterSuppress = dispelActiveMagicEffect(state, 'hero', {
      dispelMode: 'suppress',
      affectsCurses: true,
      affectsTargetScope: 'random_active_magic',
    });
    expect(greaterSuppress.suppressed).toHaveLength(1);
    expect(state.combatants.hero.effects[0].suppressed).toBe(true);
  });

  it('blessing of freedom blocks slowed while still allowing non-slowed conditions', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap], 11);
    applyEffect(state, 'hero', {
      instanceId: 'bof1',
      effectId: 'shielded',
      sourceKey: 'spell:blessing of freedom',
      sourceId: 'hero',
      duration: 'attuned',
      conditionImmunity: ['slowed'],
    });

    const slowedApplied = applyEffect(state, 'hero', {
      instanceId: 's1',
      effectId: 'slowed',
      sourceKey: 'enemy:slow',
      sourceId: 'foe',
      duration: 'condition',
    });
    expect(slowedApplied).toBe(false);

    const dazedApplied = applyEffect(state, 'hero', {
      instanceId: 'd1',
      effectId: 'dazed',
      sourceKey: 'enemy:daze',
      sourceId: 'foe',
      duration: 'condition',
    });
    expect(dazedApplied).toBe(true);
    expect(state.combatants.hero.effects.some((e) => e.effectId === 'dazed')).toBe(true);
  });

  it('clamps stackingMentalPenalty at -10 (Demotivate: -2 hit / -4 crit)', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap]);
    const hero = state.combatants.hero;

    expect(applyStackingMentalPenalty(hero, -2)).toBe(-2);
    expect(applyStackingMentalPenalty(hero, -4)).toBe(-6);
    expect(applyStackingMentalPenalty(hero, -4)).toBe(-10);
    expect(applyStackingMentalPenalty(hero, -2)).toBe(-10);
    expect(hero.stackingMentalPenalty).toBe(-10);
  });

  it('grants short-rest stasis immunity after stasis expires (Temporal Stasis)', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap]);

    expect(
      applyEffect(state, 'hero', {
        instanceId: 'st1',
        effectId: 'stasis',
        sourceKey: 'spell:temporal stasis',
        sourceId: 'hero',
        duration: 'fixed',
        durationRemaining: 1,
      }),
    ).toBe(true);

    tickEndOfTurnEffects(state, 'hero');
    expect(state.combatants.hero.stasisImmuneUntilShortRest).toBe(true);
    expect(
      applyEffect(state, 'hero', {
        instanceId: 'st2',
        effectId: 'stasis',
        sourceKey: 'spell:temporal stasis',
        sourceId: 'hero',
        duration: 'fixed',
        durationRemaining: 2,
      }),
    ).toBe(false);

    // Clearing the short-rest flag allows re-application.
    state.combatants.hero.stasisImmuneUntilShortRest = false;
    expect(
      applyEffect(state, 'hero', {
        instanceId: 'st3',
        effectId: 'stasis',
        sourceKey: 'spell:temporal stasis',
        sourceId: 'hero',
        duration: 'fixed',
        durationRemaining: 1,
      }),
    ).toBe(true);
  });

  it('fires after_stasis delayed_action_buff only after stasis ends (Pour Time Sideways)', () => {
    const heroSnap = makeSnapshot('hero');
    const state = makeState([heroSnap]);
    const hero = state.combatants.hero;

    hero.pendingTurnBuffs = [
      {
        triggerOn: 'after_stasis',
        extraStandard: 1,
        disableMoveActions: true,
        zeroMovement: true,
      },
    ];
    applyEffect(state, 'hero', {
      instanceId: 'st1',
      effectId: 'stasis',
      sourceKey: 'spell:greater pour time sideways',
      sourceId: 'hero',
      duration: 'fixed',
      durationRemaining: 1,
    });

    // While in stasis, buff remains queued and turnActions are untouched.
    resetTurnActions(hero, false);
    expect(hero.pendingTurnBuffs?.length).toBe(1);
    expect(hero.turnActions.move).toBe(true);
    expect(hero.bonusAttacksRemaining).toBe(0);

    // Once stasis ends, buff fires and clears the queue.
    tickEndOfTurnEffects(state, 'hero');
    resetTurnActions(hero, false);
    expect(hero.pendingTurnBuffs).toBeUndefined();
    expect(hero.turnActions.move).toBe(false);
    expect(hero.turnActions.standard).toBe(true);
    expect(hero.bonusAttacksRemaining).toBe(1);
  });
});
