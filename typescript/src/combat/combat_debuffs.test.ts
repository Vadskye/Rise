import { beforeEach, expect, it } from 'vitest';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { createCreature, createScenario, createTeam } from '@src/combat/combat_scenario';
import { applyDamageAndEffects } from '@src/combat/combat_turn';
import type { AttackActionSpec } from '@src/combat/combat_types';
import { DicePool } from '@src/core_mechanics/dice_pool';

beforeEach(() => {
  clearAllCharacterSheets();
});

function makeAction(overrides: Partial<AttackActionSpec> = {}): AttackActionSpec {
  return {
    kind: 'attack',
    name: 'Test Attack',
    usageTime: 'standard',
    isMagical: false,
    isBrawling: false,
    isStrike: false,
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
    damageDice: DicePool.flat(0),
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
    cooldown: 0,
    staminaCost: 0,
    debuffsToApply: [],
    hooks: [],
    sourceKind: 'default',
    ...overrides,
  };
}

it('applyDamageAndEffects applies conditional debuffs only when injured', () => {
  const target = createCreature('Target', (c) => {
    c.setProperties({ hit_points: 100, injury_point: 50 });
  });
  const attacker = createCreature('Attacker');

  const state = createScenario([
    createTeam('Team A', [target]),
    createTeam('Team B', [attacker]),
  ]).initializeFightState(false, 42);

  const action = makeAction({
    debuffsToApply: [{ type: 'dazed', duration: 'condition', requirement: 'injured' }],
  });

  // Case 1: Target is NOT injured (HP > injury point)
  applyDamageAndEffects(target.id, 0, 'Hit', action, state, attacker.id);
  expect(
    state.combatants[target.id].effects.length,
    'Should NOT apply debuff when target is not injured',
  ).toBe(0);

  // Case 2: Target IS injured (HP <= injury point)
  state.combatants[target.id].hp = 50;
  applyDamageAndEffects(target.id, 0, 'Hit', action, state, attacker.id);
  expect(
    state.combatants[target.id].effects.length,
    'Should apply debuff when target is injured',
  ).toBe(1);
  expect(state.combatants[target.id].effects[0].effectId, 'Debuff should be dazed').toBe('dazed');
});
