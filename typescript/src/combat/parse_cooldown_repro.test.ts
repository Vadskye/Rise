import { expect, it } from 'vitest';
import { parseAttackEffect } from '@src/combat/parse_attack_effect';
import { ActiveAbility } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';

it('parseCooldown - Cooldown in Cost', () => {
  const creature = Creature.fromName('Test Creature');

  const ability: ActiveAbility = {
    name: 'Cooldown in Cost',
    rank: 1,
    isMagical: false,
    kind: 'maneuver',
    roles: ['burst'],
    cost: 'Briefly cannot use again',
    effect: 'Hit some things',
    attack: {
      hit: '10 damage',
      targeting: 'Attack vs. Armor',
    },
  };

  const parsed = parseAttackEffect(ability, creature);
  expect(parsed, 'Ability should be parsed').toBeTruthy();
  expect(parsed?.cooldown, 'Cooldown should be 2 for "Briefly"').toBe(2);

  const ability2: ActiveAbility = {
    name: 'Numeric Cooldown in Cost',
    rank: 1,
    isMagical: false,
    kind: 'maneuver',
    roles: ['burst'],
    cost: '3-round cooldown',
    effect: 'Hit some things',
    attack: {
      hit: '10 damage',
      targeting: 'Attack vs. Armor',
    },
  };

  const parsed2 = parseAttackEffect(ability2, creature);
  expect(parsed2, 'Ability 2 should be parsed').toBeTruthy();
  expect(parsed2?.cooldown, 'Cooldown should be 3').toBe(3);
});
