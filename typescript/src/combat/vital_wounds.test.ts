import { describe, expect, it } from 'vitest';
import type { CombatantRuntimeState, CombatantSnapshot, SeededRng } from '@src/combat/combat_types';
import {
  applyDamageToCombatant,
  applyPcDamageWithVitalWounds,
  getVitalWoundModifiers,
  resetNegativeHpAtTurnStart,
} from '@src/combat/vital_wounds';

function makeFixedRng(rolls: number[]): SeededRng {
  let index = 0;
  return {
    next: () => 0,
    rollDie: () => {
      if (index >= rolls.length) {
        throw new Error(`Ran out of fixed RNG rolls at index ${index}`);
      }
      return rolls[index++];
    },
    getState: () => index,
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
    turnActions: { standard: true, move: true, minor: true, elite: snapshot.elite },
    bonusAttacksRemaining: 0,
    speedDelta: 0,
    defeated: false,
  };
}

describe('vital_wounds', () => {
  it('monsters drop at HP <= 0 without gaining vital wounds', () => {
    const monsterSnap = makeSnapshot({
      id: 'm1',
      name: 'Goblin',
      isMonster: true,
      maxHp: 10,
      injuryPoint: 5,
    });
    const monster = makeRuntime(monsterSnap);

    const hit1 = applyDamageToCombatant(monster, monsterSnap, 6, false, makeFixedRng([]));
    expect(monster.hp).toBe(4);
    expect(hit1.woundsTaken).toBe(0);
    expect(hit1.triggeredInjury).toBe(true);
    expect(monster.defeated).toBe(false);

    const hit2 = applyDamageToCombatant(monster, monsterSnap, 4, false, makeFixedRng([]));
    expect(monster.hp).toBe(0);
    expect(hit2.woundsTaken).toBe(0);
    expect(monster.defeated).toBe(true);
    expect(monster.vitalWounds.wounds).toEqual([]);
  });

  it('PC survives HP = 0 and gains 1 vital wound at -1', () => {
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10 });
    const pc = makeRuntime(snap);

    const dropToZero = applyPcDamageWithVitalWounds(pc, snap, 20, false, makeFixedRng([]));
    expect(pc.hp).toBe(0);
    expect(dropToZero.woundsTaken).toBe(0);
    expect(dropToZero.triggeredInjury).toBe(true);
    expect(pc.defeated).toBe(false);

    // Dropping to -1 crosses the first negative HP threshold.
    const dropToNegOne = applyPcDamageWithVitalWounds(pc, snap, 1, false, makeFixedRng([2]));
    expect(pc.hp).toBe(-1);
    expect(dropToNegOne.woundsTaken).toBe(1);
    expect(pc.vitalWounds.wounds).toEqual(['accuracy_minus_1']);
    expect(pc.defeated).toBe(false);
  });

  it('inflicts 2nd vital wound crossing -floor(maxHp/2) with sequential -2*prior penalty', () => {
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10 }); // threshold step = 10
    const pc = makeRuntime(snap);

    // Single hit from 20 to -10 crosses 2 thresholds: -1 (1st) and -10 (2nd).
    // Roll 1: raw 10 -> 10 - 0 = 10 ('none', still increments prior count!)
    // Roll 2: raw 4 -> 4 - 2*1 = 2 ('accuracy_minus_1')
    const result = applyPcDamageWithVitalWounds(pc, snap, 30, false, makeFixedRng([10, 4]));
    expect(pc.hp).toBe(-10);
    expect(result.woundsTaken).toBe(2);
    expect(pc.vitalWounds.wounds).toEqual(['none', 'accuracy_minus_1']);
    expect(pc.vitalWounds.priorNegativeThresholdCount).toBe(2);
  });

  it('does not inflict duplicate vital wound inside the same negative HP bucket', () => {
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10 }); // threshold step = 10
    const pc = makeRuntime(snap);

    applyPcDamageWithVitalWounds(pc, snap, 21, false, makeFixedRng([5])); // HP = -1 -> bucket 1
    expect(pc.vitalWounds.wounds).toEqual(['all_defenses_minus_1']);

    // Further damage within [-1, -9] stays in bucket 1.
    const second = applyPcDamageWithVitalWounds(pc, snap, 8, false, makeFixedRng([])); // HP = -9
    expect(pc.hp).toBe(-9);
    expect(second.woundsTaken).toBe(0);
    expect(pc.vitalWounds.wounds).toEqual(['all_defenses_minus_1']);
  });

  it('resets negative HP and threshold count at turn start so dropping below 0 again inflicts a new VW', () => {
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10 });
    const pc = makeRuntime(snap);

    applyPcDamageWithVitalWounds(pc, snap, 22, false, makeFixedRng([10])); // HP = -2, 1 wound ('none')
    expect(pc.vitalWounds.wounds).toEqual(['none']);

    resetNegativeHpAtTurnStart(pc);
    expect(pc.hp).toBe(0);
    expect(pc.vitalWounds.priorNegativeThresholdCount).toBe(0);

    // Dropping below 0 again inflicts a 2nd wound with -2 penalty (raw 4 - 2 = 2 -> accuracy_minus_1).
    const next = applyPcDamageWithVitalWounds(pc, snap, 1, false, makeFixedRng([4]));
    expect(next.woundsTaken).toBe(1);
    expect(pc.vitalWounds.wounds).toEqual(['none', 'accuracy_minus_1']);
  });

  it('guards against divide-by-zero when maxHp = 1', () => {
    const snap = makeSnapshot({ maxHp: 1, injuryPoint: 0 });
    const pc = makeRuntime(snap);

    // thresholdStep = max(1, floor(1 / 2)) = 1; HP -2 -> 1 + floor(2 / 1) = 3 wounds.
    // Sequential -2*prior penalties: 10-0=10 ('none'), 10-2=8 ('reflex_minus_2'), 10-4=6 ('brawn_minus_2').
    const result = applyPcDamageWithVitalWounds(pc, snap, 3, false, makeFixedRng([10, 10, 10]));
    expect(pc.hp).toBe(-2);
    expect(result.woundsTaken).toBe(3);
    expect(pc.vitalWounds.wounds).toEqual(['none', 'reflex_minus_2', 'brawn_minus_2']);
  });

  it('handles lethal and unconscious Vital Wound Effects from Combat.tex table', () => {
    // <= -6 immediate death (requires prior wounds to push 1d10 to <= -6).
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10 });
    const dyingPc = makeRuntime(snap);
    dyingPc.vitalWounds.wounds = ['none', 'none', 'none', 'none']; // -8 penalty
    // Raw 2 - 8 = -6 -> immediate_death
    applyPcDamageWithVitalWounds(dyingPc, snap, 21, false, makeFixedRng([2]));
    expect(dyingPc.vitalWounds.wounds.at(-1)).toBe('immediate_death');
    expect(dyingPc.vitalWounds.isDead).toBe(true);
    expect(dyingPc.defeated).toBe(true);

    // 0..-5 dying (defeated)
    const pcDying = makeRuntime(snap);
    pcDying.vitalWounds.wounds = ['none']; // -2 penalty
    // Raw 2 - 2 = 0 -> dying
    applyPcDamageWithVitalWounds(pcDying, snap, 21, false, makeFixedRng([2]));
    expect(pcDying.vitalWounds.wounds.at(-1)).toBe('dying');
    expect(pcDying.vitalWounds.isDying).toBe(true);
    expect(pcDying.defeated).toBe(true);

    // 1 unconscious while injured (defeated since HP < 0 <= injuryPoint)
    const pcUnconscious = makeRuntime(snap);
    applyPcDamageWithVitalWounds(pcUnconscious, snap, 21, false, makeFixedRng([1]));
    expect(pcUnconscious.vitalWounds.wounds).toEqual(['unconscious_while_injured']);
    expect(pcUnconscious.defeated).toBe(true);
  });

  it('roll 4 reduces effectiveMax stamina by 2 and clamps current stamina', () => {
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10, maxStamina: 6 });
    const pc = makeRuntime(snap);
    pc.stamina.current = 6;

    applyPcDamageWithVitalWounds(pc, snap, 21, false, makeFixedRng([4]));
    expect(pc.vitalWounds.wounds).toEqual(['max_stamina_minus_2']);
    expect(pc.stamina.effectiveMax).toBe(4);
    expect(pc.stamina.current).toBe(4);
  });

  it('stacks duplicate vital wound penalties and individual defense penalties', () => {
    const mods = getVitalWoundModifiers([
      'accuracy_minus_1',
      'accuracy_minus_1',
      'speed_minus_5',
      'all_defenses_minus_1',
      'brawn_minus_2',
      'fortitude_minus_2',
      'reflex_minus_2',
      'mental_minus_2',
      'none',
    ]);

    expect(mods).toEqual({
      accuracy: -2,
      defenses: -1,
      speed: -5,
      brawn: -2,
      fortitude: -2,
      reflex: -2,
      mental: -2,
    });
  });

  it('subdual damage redirects vital wounds to non-cost -3 stamina and knocks unconscious at <= -5', () => {
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10, maxStamina: 1 });
    const pc = makeRuntime(snap);

    // Cross 1 threshold -> -3 stamina (1 -> -2), no vital wound rolled, not yet unconscious.
    const first = applyPcDamageWithVitalWounds(pc, snap, 21, true, makeFixedRng([]));
    expect(first.woundsTaken).toBe(0);
    expect(pc.vitalWounds.wounds).toEqual([]);
    expect(pc.stamina.current).toBe(-2);
    expect(pc.stamina.penalty).toBe(-2);
    expect(pc.defeated).toBe(false);

    // Cross 2nd threshold at HP -10 -> -3 stamina (-2 -> -5) -> unconscious/defeated!
    const second = applyPcDamageWithVitalWounds(pc, snap, 9, true, makeFixedRng([]));
    expect(second.woundsTaken).toBe(0);
    expect(pc.vitalWounds.wounds).toEqual([]);
    expect(pc.stamina.current).toBe(-5);
    expect(pc.stamina.penalty).toBe(-4);
    expect(pc.defeated).toBe(true);
  });

  it('applies vitalRollsBonus to vital rolls', () => {
    const snap = makeSnapshot({ maxHp: 20, injuryPoint: 10, vitalRollsBonus: 2 });
    const pc = makeRuntime(snap);
    // Raw 8 + 2 = 10 -> 'none'
    applyPcDamageWithVitalWounds(pc, snap, 21, false, makeFixedRng([8]));
    expect(pc.vitalWounds.wounds).toEqual(['none']);
  });
});
