import { describe, expect, it } from 'vitest';
import type { CombatantRuntimeState, CombatantSnapshot } from '@src/combat/combat_types';
import { applyHealing, removeVitalWounds } from '@src/combat/healing';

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

describe('healing', () => {
  it('applyHealing caps at maxHp and returns actual amount healed', () => {
    const snap = makeSnapshot({ maxHp: 20 });
    const pc = makeRuntime(snap);
    pc.hp = 14;

    expect(applyHealing(pc, snap, 10)).toBe(6);
    expect(pc.hp).toBe(20);
    expect(applyHealing(pc, snap, 5)).toBe(0);
    expect(applyHealing(pc, snap, 0)).toBe(0);
    expect(applyHealing(pc, snap, -3)).toBe(0);
  });

  it('applyHealing raises negative HP without clearing isDying, defeated, or isDead', () => {
    const snap = makeSnapshot({ maxHp: 20 });
    const pc = makeRuntime(snap);
    pc.hp = -6;
    pc.vitalWounds.isDying = true;
    pc.vitalWounds.isDead = true;
    pc.defeated = true;

    const healed = applyHealing(pc, snap, 12);
    expect(healed).toBe(12);
    expect(pc.hp).toBe(6);
    expect(pc.vitalWounds.isDying).toBe(true);
    expect(pc.vitalWounds.isDead).toBe(true);
    expect(pc.defeated).toBe(true);
  });

  it('removeVitalWounds is a safe no-op on empty wounds[] or count <= 0', () => {
    const snap = makeSnapshot();
    const pc = makeRuntime(snap);

    expect(removeVitalWounds(pc, snap, 2)).toEqual([]);
    pc.vitalWounds.wounds = ['accuracy_minus_1'];
    expect(removeVitalWounds(pc, snap, 0)).toEqual([]);
    expect(removeVitalWounds(pc, snap, -1)).toEqual([]);
    expect(pc.vitalWounds.wounds).toEqual(['accuracy_minus_1']);
  });

  it('removeVitalWounds removes LIFO by default and supports explicit indices', () => {
    const snap = makeSnapshot();
    const pc = makeRuntime(snap);
    pc.vitalWounds.wounds = ['accuracy_minus_1', 'speed_minus_5', 'all_defenses_minus_1'];

    const lifo = removeVitalWounds(pc, snap, 2);
    expect(lifo).toEqual(['all_defenses_minus_1', 'speed_minus_5']);
    expect(pc.vitalWounds.wounds).toEqual(['accuracy_minus_1']);

    pc.vitalWounds.wounds = ['accuracy_minus_1', 'speed_minus_5', 'brawn_minus_2'];
    const indexed = removeVitalWounds(pc, snap, 2, [0, 2]);
    expect(indexed).toEqual(['brawn_minus_2', 'accuracy_minus_1']);
    expect(pc.vitalWounds.wounds).toEqual(['speed_minus_5']);
  });

  it('removing max_stamina_minus_2 restores effectiveMax capped at maxStamina without changing current', () => {
    const snap = makeSnapshot({ maxStamina: 6 });
    const pc = makeRuntime(snap);
    pc.vitalWounds.wounds = ['max_stamina_minus_2', 'accuracy_minus_1'];
    pc.stamina.effectiveMax = 4;
    pc.stamina.current = 2;

    const removed = removeVitalWounds(pc, snap, 1, [0]);
    expect(removed).toEqual(['max_stamina_minus_2']);
    expect(pc.stamina.effectiveMax).toBe(6);
    expect(pc.stamina.current).toBe(2);
    expect(pc.stamina.penalty).toBe(0);

    // Cap at snapshot.maxStamina even if effectiveMax + 2 would exceed it.
    pc.vitalWounds.wounds = ['max_stamina_minus_2'];
    pc.stamina.effectiveMax = 5;
    removeVitalWounds(pc, snap, 1);
    expect(pc.stamina.effectiveMax).toBe(6);
    expect(pc.stamina.current).toBe(2);
  });
});
