import { describe, expect, it } from 'vitest';
import { DicePool } from '@src/core_mechanics/dice_pool';
import {
  ABILITY_BEHAVIOR_REGISTRY,
  BEHAVIOR_CAP_ADJUST,
  BEHAVIOR_CAP_DEFENSE_ELIGIBILITY,
  BEHAVIOR_CAP_LEGALITY,
  BEHAVIOR_CAP_TARGET,
  PREDICATE_BEHAVIORS,
  computeCapabilityMask,
  evaluateActionLegality,
  evaluateAttackAdjustments,
  evaluateConditionalMultiplierPredicate,
  evaluateDefenseEligibility,
  evaluateTargetLegality,
  getAbilityBehavior,
  getBehaviorCapabilities,
  type AbilityBehavior,
} from './ability_behaviors';
import {
  lockInvestedStamina,
  spendFrenzyPointsForBonusStrike,
  unlockInvestedStaminaOnDefeat,
  updateFrenzyPointsAtTurnEnd,
} from './combat_turn';
import type {
  AttackActionSpec,
  CombatantRuntimeState,
  CombatantSnapshot,
  FightState,
} from './combat_types';

function makeAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Test Action',
    usageTime: 'standard',
    cooldown: 0,
    staminaCost: 0,
    isMagical: false,
    tags: [],
    rank: 1,
    hooks: [],
    sourceKind: 'maneuver',
    isBrawling: false,
    isStrike: true,
    isRanged: false,
    isProjectile: false,
    defenses: ['armor_defense'],
    areaRank: null,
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
    debuffsToApply: [],
    ...overrides,
  };
}

const DUMMY_STATE = {} as FightState;

describe('ability_behaviors', () => {
  it('exposes frozen PREDICATE_BEHAVIORS and registers the 6 non-grid maneuvers + 6 archetype behaviors', () => {
    expect(Object.isFrozen(PREDICATE_BEHAVIORS)).toBe(true);
    expect(ABILITY_BEHAVIOR_REGISTRY.size).toBe(17);
    expect(getAbilityBehavior('maneuver:body bludgeon')).toBeDefined();
    expect(getAbilityBehavior('spell:magnetic blade')).toBeDefined();
    expect(getAbilityBehavior('spell:empowered magnetic blade')).toBeDefined();
    expect(getAbilityBehavior('maneuver:body bludgeon+')).toBeDefined();
    expect(getAbilityBehavior('maneuver:rain of arrows')).toBeDefined();
    expect(getAbilityBehavior('maneuver:rain of arrows+')).toBeDefined();
    expect(getAbilityBehavior('maneuver:ricochet')).toBeDefined();
    expect(getAbilityBehavior('maneuver:ricochet+')).toBeDefined();
    expect(getAbilityBehavior('archetype:banestrike')).toBeDefined();
    expect(getAbilityBehavior('archetype:perfect_blow')).toBeDefined();
    expect(getAbilityBehavior('archetype:invested_blow')).toBeDefined();
    expect(getAbilityBehavior('archetype:feral_frenzy')).toBeDefined();
    expect(getAbilityBehavior('archetype:sneak_attack')).toBeDefined();
    expect(getAbilityBehavior('archetype:assassination')).toBeDefined();
  });

  it('computes capability bitmasks strictly from defined behavior methods', () => {
    const none: AbilityBehavior = { unitKey: 'test:none' };
    expect(computeCapabilityMask(none)).toBe(0);

    const legalityAndAdjust: AbilityBehavior = {
      unitKey: 'test:partial',
      canUseAction: () => ({ allowed: true }),
      getAttackAdjustments: () => ({ accuracyBonus: 2 }),
    };
    expect(computeCapabilityMask(legalityAndAdjust)).toBe(
      BEHAVIOR_CAP_LEGALITY | BEHAVIOR_CAP_ADJUST,
    );

    const all: AbilityBehavior = {
      unitKey: 'test:all',
      canUseAction: () => ({ allowed: true }),
      canTargetDefender: () => ({ allowed: true }),
      getAttackAdjustments: () => ({}),
      canTriggerDefense: () => ({ canTrigger: true }),
    };
    expect(computeCapabilityMask(all)).toBe(
      BEHAVIOR_CAP_LEGALITY |
        BEHAVIOR_CAP_TARGET |
        BEHAVIOR_CAP_ADJUST |
        BEHAVIOR_CAP_DEFENSE_ELIGIBILITY,
    );
  });

  it('returns undefined/0 and fast-paths allow for missing or unknown unitKey', () => {
    expect(getAbilityBehavior(undefined)).toBeUndefined();
    expect(getAbilityBehavior('')).toBeUndefined();
    expect(getAbilityBehavior('maneuver:unknown')).toBeUndefined();

    expect(getBehaviorCapabilities(undefined)).toBe(0);
    expect(getBehaviorCapabilities('')).toBe(0);
    expect(getBehaviorCapabilities('maneuver:unknown')).toBe(0);

    const actionNoKey = makeAction();
    expect(evaluateActionLegality(DUMMY_STATE, 'a', actionNoKey)).toEqual({ allowed: true });
    expect(evaluateTargetLegality(DUMMY_STATE, 'a', 'b', actionNoKey)).toEqual({ allowed: true });
    expect(evaluateDefenseEligibility(DUMMY_STATE, 'b', undefined, 'onTurnEnd')).toEqual({
      canTrigger: true,
    });
    expect(
      evaluateDefenseEligibility(DUMMY_STATE, 'b', 'feat:unknown', 'onIncomingAction'),
    ).toEqual({ canTrigger: true });
  });

  it('returns deterministic default AttackAdjustmentResult when absent or unmodified', () => {
    const baseDice = DicePool.xdy(2, 6);
    const resultNoKey = evaluateAttackAdjustments(
      DUMMY_STATE,
      'a',
      'b',
      makeAction(),
      baseDice,
      3,
      false,
    );
    expect(resultNoKey).toEqual({
      accuracyBonus: 0,
      extraDamageDice: baseDice,
      extraDamageFlat: 3,
    });

    const resultUnknownKey = evaluateAttackAdjustments(
      DUMMY_STATE,
      'a',
      'b',
      makeAction({ unitKey: 'maneuver:unregistered' }),
      baseDice,
      5,
      true,
    );
    expect(resultUnknownKey).toEqual({
      accuracyBonus: 0,
      extraDamageDice: baseDice,
      extraDamageFlat: 5,
    });
  });

  it('evaluates all 7 conditionalMultiplier predicates accurately', () => {
    const attackerSnap = { id: 'a', teamName: 'A', injuryPoint: 10 } as CombatantSnapshot;
    const targetSnap = { id: 'b', teamName: 'B', injuryPoint: 10 } as CombatantSnapshot;
    const baseState = {
      hp: 20,
      effects: [],
      lastTurnAttacked: false,
      lastTurnHealed: false,
    } as unknown as CombatantRuntimeState;
    const injuredState = { ...baseState, hp: 10 };
    const proneState = {
      ...baseState,
      effects: [
        {
          instanceId: 'p1',
          effectId: 'prone',
          sourceKey: 'prone',
          sourceId: 'a',
          order: 1,
          duration: 'condition',
        },
      ],
    } as CombatantRuntimeState;
    const vulnerableState = {
      ...baseState,
      effects: [
        {
          instanceId: 'v1',
          effectId: 'vulnerable',
          sourceKey: 'vulnerable',
          sourceId: 'a',
          order: 1,
          duration: 'condition',
        },
      ],
    } as CombatantRuntimeState;

    expect(
      evaluateConditionalMultiplierPredicate(
        'injured',
        attackerSnap,
        baseState,
        targetSnap,
        injuredState,
      ),
    ).toBe(true);
    expect(
      evaluateConditionalMultiplierPredicate(
        'injured',
        attackerSnap,
        baseState,
        targetSnap,
        baseState,
      ),
    ).toBe(false);
    expect(
      evaluateConditionalMultiplierPredicate(
        'prone',
        attackerSnap,
        baseState,
        targetSnap,
        proneState,
      ),
    ).toBe(true);
    expect(
      evaluateConditionalMultiplierPredicate(
        'damaged_you_since_last_turn',
        attackerSnap,
        { ...baseState, lastDamagedByIds: ['b'] },
        targetSnap,
        baseState,
      ),
    ).toBe(true);
    expect(
      evaluateConditionalMultiplierPredicate(
        'hit_last_turn',
        attackerSnap,
        { ...baseState, lastTurnHitTargetIds: ['b'] },
        targetSnap,
        baseState,
      ),
    ).toBe(true);
    expect(
      evaluateConditionalMultiplierPredicate(
        'moved_straight_20ft',
        attackerSnap,
        baseState,
        targetSnap,
        baseState,
      ),
    ).toBe(false);
    expect(
      evaluateConditionalMultiplierPredicate(
        'no_attack_and_healed_last_turn',
        attackerSnap,
        { ...baseState, lastTurnAttacked: false, lastTurnHealed: true },
        targetSnap,
        baseState,
      ),
    ).toBe(true);
    expect(
      evaluateConditionalMultiplierPredicate(
        'no_attack_and_healed_last_turn',
        attackerSnap,
        { ...baseState, lastTurnAttacked: true, lastTurnHealed: true },
        targetSnap,
        baseState,
      ),
    ).toBe(false);
    expect(
      evaluateConditionalMultiplierPredicate(
        'vulnerable_or_injured',
        attackerSnap,
        baseState,
        targetSnap,
        vulnerableState,
      ),
    ).toBe(true);
    expect(
      evaluateConditionalMultiplierPredicate(
        'vulnerable_or_injured',
        attackerSnap,
        baseState,
        targetSnap,
        injuredState,
      ),
    ).toBe(true);
    expect(
      evaluateConditionalMultiplierPredicate(
        'vulnerable_or_injured',
        attackerSnap,
        baseState,
        targetSnap,
        baseState,
      ),
    ).toBe(false);
  });

  it('evaluates all 4 extraDamage predicates, noExtraIfCritImmune, and doubleExtraIfFullyUnaware', () => {
    const baseDice = DicePool.xdy(1, 6);
    const makeTestState = (overrides: {
      targetEffects?: CombatantRuntimeState['effects'];
      lastTurnHitTargetIds?: string[];
      aliveTeamA?: string[];
    }): FightState =>
      ({
        snapshots: {
          a: { id: 'a', teamName: 'A' },
          ally: { id: 'ally', teamName: 'A' },
          b: { id: 'b', teamName: 'B' },
        },
        combatants: {
          a: { defeated: false, lastTurnHitTargetIds: overrides.lastTurnHitTargetIds },
          ally: { defeated: false },
          b: { defeated: false, effects: overrides.targetEffects ?? [] },
        },
        aliveIdsByTeam: {
          A: overrides.aliveTeamA ?? ['a'],
          B: ['b'],
        },
      }) as unknown as FightState;

    const proneEffect = [
      {
        instanceId: 'p1',
        effectId: 'prone' as const,
        sourceKey: 'prone',
        sourceId: 'a',
        order: 1,
        duration: 'condition' as const,
      },
    ];
    const unawareEffect = [
      {
        instanceId: 'u1',
        effectId: 'unaware' as const,
        sourceKey: 'unaware',
        sourceId: 'a',
        order: 1,
        duration: 'condition' as const,
      },
    ];

    expect(PREDICATE_BEHAVIORS.extraDamage.prone(makeTestState({}), 'a', 'b')).toBe(false);
    expect(
      PREDICATE_BEHAVIORS.extraDamage.prone(
        makeTestState({ targetEffects: proneEffect }),
        'a',
        'b',
      ),
    ).toBe(true);
    expect(PREDICATE_BEHAVIORS.extraDamage.hit_last_turn(makeTestState({}), 'a', 'b')).toBe(false);
    expect(
      PREDICATE_BEHAVIORS.extraDamage.hit_last_turn(
        makeTestState({ lastTurnHitTargetIds: ['b'] }),
        'a',
        'b',
      ),
    ).toBe(true);
    expect(PREDICATE_BEHAVIORS.extraDamage.moved_straight_20ft(makeTestState({}), 'a', 'b')).toBe(
      false,
    );
    expect(PREDICATE_BEHAVIORS.extraDamage.unaware_or_ally(makeTestState({}), 'a', 'b')).toBe(
      false,
    );
    expect(
      PREDICATE_BEHAVIORS.extraDamage.unaware_or_ally(
        makeTestState({ aliveTeamA: ['a', 'ally'] }),
        'a',
        'b',
      ),
    ).toBe(true);
    expect(
      PREDICATE_BEHAVIORS.extraDamage.unaware_or_ally(
        makeTestState({ targetEffects: unawareEffect }),
        'a',
        'b',
      ),
    ).toBe(true);

    // noExtraIfCritImmune suppresses extra damage.
    const suppressed = evaluateAttackAdjustments(
      makeTestState({ targetEffects: unawareEffect }),
      'a',
      'b',
      makeAction({ noExtraIfCritImmune: true, doubleExtraIfFullyUnaware: true }),
      baseDice,
      4,
      true,
    );
    expect(suppressed.suppressExtraDamage).toBe(true);
    expect(suppressed.extraDamageFlat).toBe(0);
    expect(suppressed.extraDamageDice?.dice).toEqual([]);

    // doubleExtraIfFullyUnaware doubles dice and flat when unaware.
    const doubled = evaluateAttackAdjustments(
      makeTestState({ targetEffects: unawareEffect }),
      'a',
      'b',
      makeAction({ doubleExtraIfFullyUnaware: true }),
      baseDice,
      4,
      false,
    );
    expect(doubled.doubleExtraDamage).toBe(true);
    expect(doubled.extraDamageFlat).toBe(8);
    expect(doubled.extraDamageDice?.dice).toHaveLength(2);
  });

  describe('non-grid maneuver behaviors', () => {
    function makeManeuverState(opts: {
      targetSize?: CombatantSnapshot['size'];
      targetEffects?: CombatantRuntimeState['effects'];
      weapons?: CombatantSnapshot['weapons'];
    }): FightState {
      return {
        snapshots: {
          a: {
            id: 'a',
            teamName: 'A',
            weapons: opts.weapons ?? [],
          } as unknown as CombatantSnapshot,
          b: {
            id: 'b',
            teamName: 'B',
            size: opts.targetSize ?? 'medium',
          } as unknown as CombatantSnapshot,
        },
        combatants: {
          a: { effects: [], defeated: false } as unknown as CombatantRuntimeState,
          b: {
            effects: opts.targetEffects ?? [],
            defeated: false,
          } as unknown as CombatantRuntimeState,
        },
        aliveIdsByTeam: { A: ['a'], B: ['b'] },
      } as unknown as FightState;
    }

    const grappledByA: CombatantRuntimeState['effects'] = [
      {
        instanceId: 'g1',
        effectId: 'grappled',
        sourceKey: 'grapple',
        sourceId: 'a',
        order: 1,
        duration: 'condition',
      },
    ];
    const grappledByOther: CombatantRuntimeState['effects'] = [
      {
        instanceId: 'g2',
        effectId: 'grappled',
        sourceKey: 'grapple',
        sourceId: 'c',
        order: 1,
        duration: 'condition',
      },
    ];
    const grappledNoSource: CombatantRuntimeState['effects'] = [
      {
        instanceId: 'g3',
        effectId: 'grappled',
        sourceKey: 'grapple',
        sourceId: '',
        order: 1,
        duration: 'condition',
      },
    ];

    it('gates Body Bludgeon / + on target size >= medium and grappled by attacker', () => {
      const action = makeAction({ unitKey: 'maneuver:body bludgeon' });
      const actionPlus = makeAction({ unitKey: 'maneuver:body bludgeon+' });

      expect(
        evaluateTargetLegality(
          makeManeuverState({ targetSize: 'small', targetEffects: grappledByA }),
          'a',
          'b',
          action,
        ).allowed,
      ).toBe(false);
      expect(
        evaluateTargetLegality(
          makeManeuverState({ targetSize: 'medium', targetEffects: [] }),
          'a',
          'b',
          action,
        ).allowed,
      ).toBe(false);
      expect(
        evaluateTargetLegality(
          makeManeuverState({ targetSize: 'medium', targetEffects: grappledByOther }),
          'a',
          'b',
          action,
        ).allowed,
      ).toBe(false);
      expect(
        evaluateTargetLegality(
          makeManeuverState({ targetSize: 'medium', targetEffects: grappledNoSource }),
          'a',
          'b',
          action,
        ).allowed,
      ).toBe(true);
      expect(
        evaluateTargetLegality(
          makeManeuverState({ targetSize: 'large', targetEffects: grappledByA }),
          'a',
          'b',
          actionPlus,
        ).allowed,
      ).toBe(true);
    });

    it('adds 2d6 per size step above small and 3x weapon multiplier on Body Bludgeon+', () => {
      const baseDice = DicePool.empty();
      const med = evaluateAttackAdjustments(
        makeManeuverState({ targetSize: 'medium', targetEffects: grappledByA }),
        'a',
        'b',
        makeAction({ unitKey: 'maneuver:body bludgeon' }),
        baseDice,
        0,
        false,
      );
      expect(med.extraDamageDice?.dice).toEqual([{ size: 6 }, { size: 6 }]);
      expect(med.weaponMultiplierOverride).toBeUndefined();

      const hugePlus = evaluateAttackAdjustments(
        makeManeuverState({ targetSize: 'huge', targetEffects: grappledByA }),
        'a',
        'b',
        makeAction({ unitKey: 'maneuver:body bludgeon+' }),
        baseDice,
        0,
        false,
      );
      expect(hugePlus.extraDamageDice?.dice).toHaveLength(6);
      expect(hugePlus.weaponMultiplierOverride).toBe(3);
    });

    it('gates Rain of Arrows / + on projectile weapons and sets 3x multiplier on +', () => {
      const state = makeManeuverState({});
      const nonProj = makeAction({ unitKey: 'maneuver:rain of arrows', isProjectile: false });
      const proj = makeAction({ unitKey: 'maneuver:rain of arrows', isProjectile: true });
      const projPlus = makeAction({ unitKey: 'maneuver:rain of arrows+', isProjectile: true });

      expect(evaluateActionLegality(state, 'a', nonProj).allowed).toBe(false);
      expect(evaluateActionLegality(state, 'a', proj).allowed).toBe(true);

      const adj = evaluateAttackAdjustments(state, 'a', 'b', projPlus, DicePool.empty(), 0, false);
      expect(adj.weaponMultiplierOverride).toBe(3);
    });

    it('gates Ricochet / + on thrown weapon snapshot', () => {
      const thrownWeapon = { name: 'Dagger', isThrown: true } as CombatantSnapshot['weapons'][0];
      const meleeWeapon = { name: 'Sword', isThrown: false } as CombatantSnapshot['weapons'][0];

      const action = makeAction({ unitKey: 'maneuver:ricochet' });
      const actionPlusIdx0 = makeAction({ unitKey: 'maneuver:ricochet+', weaponIndex: 0 });
      const actionPlusIdx1 = makeAction({ unitKey: 'maneuver:ricochet+', weaponIndex: 1 });

      expect(evaluateActionLegality(makeManeuverState({ weapons: [] }), 'a', action).allowed).toBe(
        false,
      );
      expect(
        evaluateActionLegality(makeManeuverState({ weapons: [meleeWeapon] }), 'a', action).allowed,
      ).toBe(false);
      expect(
        evaluateActionLegality(makeManeuverState({ weapons: [thrownWeapon] }), 'a', action).allowed,
      ).toBe(true);
      expect(
        evaluateActionLegality(
          makeManeuverState({ weapons: [meleeWeapon, thrownWeapon] }),
          'a',
          actionPlusIdx0,
        ).allowed,
      ).toBe(false);
      expect(
        evaluateActionLegality(
          makeManeuverState({ weapons: [meleeWeapon, thrownWeapon] }),
          'a',
          actionPlusIdx1,
        ).allowed,
      ).toBe(true);
    });
  });

  describe('archetype standard-action behaviors', () => {
    function makeArchetypeState(opts: {
      weapons?: CombatantSnapshot['weapons'];
      attackerEffects?: CombatantRuntimeState['effects'];
      targetEffects?: CombatantRuntimeState['effects'];
      targetHp?: number;
      targetInjuryPoint?: number;
      ambushStartUnawareIds?: string[];
    }): FightState {
      return {
        snapshots: {
          a: { id: 'a', teamName: 'A', injuryPoint: 10, weapons: opts.weapons ?? [] },
          b: { id: 'b', teamName: 'B', injuryPoint: opts.targetInjuryPoint ?? 10, weapons: [] },
        },
        combatants: {
          a: {
            hp: 20,
            effects: opts.attackerEffects ?? [],
            ambushStartUnawareIds: opts.ambushStartUnawareIds ?? [],
            investedStaminaLock: 0,
            investedTargetIds: [],
            frenzyPoints: 0,
            bonusAttacksRemaining: 0,
          },
          b: { hp: opts.targetHp ?? 20, effects: opts.targetEffects ?? [] },
        },
      } as unknown as FightState;
    }

    it('Perfect Blow enforces melee strike and minimumDieRoll: 5 with rank scaling', () => {
      const state = makeArchetypeState({});
      const meleeR3 = makeAction({ unitKey: 'archetype:perfect_blow', rank: 3, isRanged: false });
      const meleeR7 = makeAction({ unitKey: 'archetype:perfect_blow', rank: 7, isRanged: false });
      const ranged = makeAction({ unitKey: 'archetype:perfect_blow', rank: 3, isRanged: true });

      expect(evaluateActionLegality(state, 'a', meleeR3).allowed).toBe(true);
      expect(evaluateActionLegality(state, 'a', ranged).allowed).toBe(false);

      const adjR3 = evaluateAttackAdjustments(state, 'a', 'b', meleeR3, DicePool.empty(), 0, false);
      expect(adjR3.minimumDieRoll).toBe(5);
      expect(adjR3.weaponMultiplierOverride).toBe(2);

      const adjR7 = evaluateAttackAdjustments(state, 'a', 'b', meleeR7, DicePool.empty(), 0, false);
      expect(adjR7.minimumDieRoll).toBe(5);
      expect(adjR7.weaponMultiplierOverride).toBe(8);
    });

    it('Sneak Attack gates on Light/Compact weapons and doubles vs unaware targets', () => {
      const lightWeapon = {
        name: 'Dagger',
        isLight: true,
        rawTags: ['Light'],
      } as unknown as CombatantSnapshot['weapons'][0];
      const compactWeapon = {
        name: 'Shortsword',
        isLight: false,
        rawTags: ['Compact'],
      } as unknown as CombatantSnapshot['weapons'][0];
      const heavyWeapon = {
        name: 'Greatsword',
        isLight: false,
        rawTags: ['Heavy'],
      } as unknown as CombatantSnapshot['weapons'][0];

      const action = makeAction({ unitKey: 'archetype:sneak_attack', rank: 5 });

      expect(
        evaluateActionLegality(makeArchetypeState({ weapons: [heavyWeapon] }), 'a', action).allowed,
      ).toBe(false);
      expect(
        evaluateActionLegality(makeArchetypeState({ weapons: [lightWeapon] }), 'a', action).allowed,
      ).toBe(true);
      expect(
        evaluateActionLegality(makeArchetypeState({ weapons: [compactWeapon] }), 'a', action)
          .allowed,
      ).toBe(true);

      const unawareState = makeArchetypeState({
        weapons: [lightWeapon],
        targetEffects: [
          {
            instanceId: 'u1',
            effectId: 'unaware',
            sourceKey: 'unaware',
            sourceId: 'a',
            order: 1,
            duration: 'condition',
          },
        ],
      });
      const adj = evaluateAttackAdjustments(
        unawareState,
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(adj.globalMultiplierOverride).toBe(2);
    });

    it('Assassination + Sneak Attack stack multiplicatively to 4x vs unaware targets', () => {
      const lightWeapon = {
        name: 'Dagger',
        isLight: true,
        rawTags: ['Light'],
      } as unknown as CombatantSnapshot['weapons'][0];
      const state = makeArchetypeState({
        weapons: [lightWeapon],
        attackerEffects: [
          {
            instanceId: 'ass1',
            effectId: 'primed',
            sourceKey: 'assassination',
            sourceId: 'a',
            order: 1,
            duration: 'fixed',
            durationRemaining: 1,
            magnitude: 2,
          },
        ],
        targetEffects: [
          {
            instanceId: 'u1',
            effectId: 'unaware',
            sourceKey: 'unaware',
            sourceId: 'a',
            order: 2,
            duration: 'condition',
          },
        ],
      });
      const sneak = makeAction({ unitKey: 'archetype:sneak_attack', rank: 5 });
      const adj = evaluateAttackAdjustments(state, 'a', 'b', sneak, DicePool.empty(), 0, false);
      expect(adj.globalMultiplierOverride).toBe(4);
    });

    it('Invested Blow blocks Heavy weapons, locks 2 stamina, and unlocks on target defeat', () => {
      const heavyWeapon = {
        name: 'Greatsword',
        isHeavy: true,
        rawTags: ['Heavy'],
      } as unknown as CombatantSnapshot['weapons'][0];
      const staffWeapon = {
        name: 'Quarterstaff',
        isHeavy: false,
        rawTags: [],
      } as unknown as CombatantSnapshot['weapons'][0];
      const action = makeAction({ unitKey: 'archetype:invested_blow', rank: 3 });

      expect(
        evaluateActionLegality(makeArchetypeState({ weapons: [heavyWeapon] }), 'a', action).allowed,
      ).toBe(false);
      const state = makeArchetypeState({ weapons: [staffWeapon] });
      expect(evaluateActionLegality(state, 'a', action).allowed).toBe(true);

      lockInvestedStamina(state.combatants.a, 'b', 2);
      expect(state.combatants.a.investedStaminaLock).toBe(2);
      expect(state.combatants.a.investedTargetIds).toEqual(['b']);

      unlockInvestedStaminaOnDefeat(state, 'b', 2);
      expect(state.combatants.a.investedStaminaLock).toBe(0);
      expect(state.combatants.a.investedTargetIds).toEqual([]);
    });

    it('Feral Frenzy keeps frenzyPoints bounded 0..4 and spends 3 for a bonus strike', () => {
      const state = makeArchetypeState({});
      const c = state.combatants.a;

      expect(updateFrenzyPointsAtTurnEnd(c, false)).toBe(0);
      expect(updateFrenzyPointsAtTurnEnd(c, true)).toBe(1);
      expect(updateFrenzyPointsAtTurnEnd(c, true)).toBe(2);
      expect(updateFrenzyPointsAtTurnEnd(c, true)).toBe(3);
      expect(updateFrenzyPointsAtTurnEnd(c, true)).toBe(4);
      expect(updateFrenzyPointsAtTurnEnd(c, true)).toBe(4);

      expect(spendFrenzyPointsForBonusStrike(c)).toBe(true);
      expect(c.frenzyPoints).toBe(1);
      expect(c.bonusAttacksRemaining).toBe(1);
      expect(spendFrenzyPointsForBonusStrike(c)).toBe(false);
    });
  });

  describe('feat standard-action behaviors', () => {
    function makeFeatState(opts: {
      hasShield?: boolean;
      actorArmor?: number;
      actorLevel?: number;
      targetArmor?: number;
      hasMagicalAbilities?: boolean;
      attunedMagical?: boolean;
      sustainedMagical?: string[];
      usedMagicalLastTurn?: boolean;
      sustainedAbilityNames?: string[];
      actorEffects?: CombatantRuntimeState['effects'];
    }): FightState {
      return {
        snapshots: {
          a: {
            id: 'a',
            teamName: 'A',
            level: opts.actorLevel ?? 6,
            hasShield: opts.hasShield ?? false,
            defenses: {
              armor_defense: opts.actorArmor ?? 10,
              brawn_defense: 10,
              fortitude_defense: 10,
              reflex_defense: 10,
              mental_defense: 10,
            },
          } as unknown as CombatantSnapshot,
          b: {
            id: 'b',
            teamName: 'B',
            hasMagicalAbilities: opts.hasMagicalAbilities ?? false,
            defenses: {
              armor_defense: opts.targetArmor ?? 10,
              brawn_defense: 10,
              fortitude_defense: 10,
              reflex_defense: 10,
              mental_defense: 10,
            },
          } as unknown as CombatantSnapshot,
        },
        combatants: {
          a: {
            effects: opts.actorEffects ?? [],
            sustainedAbilityNames: opts.sustainedAbilityNames ?? [],
            attunements: [],
            defeated: false,
          } as unknown as CombatantRuntimeState,
          b: {
            effects: [],
            sustainedAbilityNames: [],
            attunements: opts.attunedMagical
              ? [
                  {
                    abilityName: 'Magic Ring',
                    points: 1,
                    deep: false,
                    lockedUntilShortRest: false,
                    isMagical: true,
                  },
                ]
              : [],
            sustainedMagicalAbilityNames: opts.sustainedMagical ?? [],
            usedMagicalActionLastTurn: opts.usedMagicalLastTurn ?? false,
            defeated: false,
          } as unknown as CombatantRuntimeState,
        },
        aliveIdsByTeam: { A: ['a'], B: ['b'] },
      } as unknown as FightState;
    }

    it('Shred Magic grants +2 accuracy per true defender magic flag (max +8)', () => {
      const action = makeAction({ unitKey: 'feat:shred_magic', isStrike: true });
      const none = evaluateAttackAdjustments(
        makeFeatState({}),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(none.accuracyBonus).toBe(0);

      const two = evaluateAttackAdjustments(
        makeFeatState({ hasMagicalAbilities: true, usedMagicalLastTurn: true }),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(two.accuracyBonus).toBe(4);

      const allFour = evaluateAttackAdjustments(
        makeFeatState({
          hasMagicalAbilities: true,
          attunedMagical: true,
          sustainedMagical: ['Shield'],
          usedMagicalLastTurn: true,
        }),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(allFour.accuracyBonus).toBe(8);
    });

    it('Shield Slam requires shield and multiplies damage when attacker armor > target armor', () => {
      const action = makeAction({ unitKey: 'feat:shield_slam', isStrike: true, rank: 3 });
      expect(evaluateActionLegality(makeFeatState({ hasShield: false }), 'a', action).allowed).toBe(
        false,
      );
      expect(evaluateActionLegality(makeFeatState({ hasShield: true }), 'a', action).allowed).toBe(
        true,
      );

      const lower = evaluateAttackAdjustments(
        makeFeatState({ hasShield: true, actorArmor: 10, targetArmor: 12 }),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(lower.globalMultiplierOverride).toBeUndefined();

      const higherL6 = evaluateAttackAdjustments(
        makeFeatState({ hasShield: true, actorArmor: 15, targetArmor: 12, actorLevel: 6 }),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(higherL6.globalMultiplierOverride).toBe(2);

      const higherL18 = evaluateAttackAdjustments(
        makeFeatState({ hasShield: true, actorArmor: 15, targetArmor: 12, actorLevel: 18 }),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(higherL18.globalMultiplierOverride).toBe(3);
    });

    it('Aim grants +1 accuracy when sustaining Aim or focused', () => {
      const action = makeAction({ unitKey: 'feat:aim' });
      const inactive = evaluateAttackAdjustments(
        makeFeatState({}),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(inactive.accuracyBonus).toBe(0);

      const active = evaluateAttackAdjustments(
        makeFeatState({ sustainedAbilityNames: ['Aim'] }),
        'a',
        'b',
        action,
        DicePool.empty(),
        0,
        false,
      );
      expect(active.accuracyBonus).toBe(1);
    });

    it('magnetic blade grants +0 vs non-metallic target and +1 vs metallic target with metallic weapon', () => {
      const makeMagState = (targetTags: string[]): FightState =>
        ({
          combatants: {
            a: { effects: [] },
            b: { effects: [] },
          },
          snapshots: {
            a: { id: 'a', teamName: 'A', tags: [] },
            b: { id: 'b', teamName: 'B', tags: targetTags },
          },
        }) as unknown as FightState;

      const metalAction = makeAction({
        unitKey: 'spell:magnetic blade',
        tags: ['Metal' as never],
      });
      const nonMetalTarget = evaluateAttackAdjustments(
        makeMagState([]),
        'a',
        'b',
        metalAction,
        DicePool.empty(),
        0,
        false,
      );
      expect(nonMetalTarget.accuracyBonus).toBe(0);

      const metalTarget = evaluateAttackAdjustments(
        makeMagState(['Metal']),
        'a',
        'b',
        metalAction,
        DicePool.empty(),
        0,
        false,
      );
      expect(metalTarget.accuracyBonus).toBe(1);
    });
  });
});
