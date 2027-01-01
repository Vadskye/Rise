import { beforeEach, describe, expect, it } from 'vitest';
import { standardizeManeuver } from '@src/abilities/active_abilities';
import { Creature } from '@src/character_sheet/creature';
import {
  clearAllCharacterSheets,
  createCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import { calculateDamage } from '@src/core_mechanics/damage_calculation';

let nextSheetId = 0;

function makeBarbarian(level: number): Creature {
  const sheet = createCharacterSheet(`barbarian_${level}_${nextSheetId++}`);
  const creature = new Creature(sheet);
  creature.setProperties({
    name: 'Test Barbarian',
    alignment: 'chaotic neutral',
    base_class: 'barbarian',
    creature_origin: 'natural',
    creature_types: ['humanoid'],
    elite: false,
    level,
    size: 'medium',
  });
  creature.setBaseAttributes([5, 1, 2, 1, 5, 1]);
  sheet.triggerRecalculation();
  return creature;
}

describe('calculateDamage', () => {
  beforeEach(() => {
    clearAllCharacterSheets();
  });

  it('applies damage_minus_one excess rank scaling on top of base damage rank', () => {
    // Level 11 barbarian has rank 4 and mundane power 10.
    const barbarian = makeBarbarian(11);
    const groundStomp = standardizeManeuver({
      name: 'Ground Stomp',
      attack: {
        hit: '\\damageranktwo.',
        halfOnMiss: true,
        targeting: 'Make an attack vs. Reflex.',
      },
      rank: 1,
      roles: ['clear'],
      scaling: 'damage_minus_one',
    });

    // Base dr(2) = 1d10 + 5 (power 10 / 2); excess rank (4 - 1 = 3) uses dr(1) (+2/rank = +6).
    const pool = calculateDamage(barbarian, groundStomp, 2, false);
    expect(pool.toString()).toBe('1d10+11');
  });

  it('applies damage_minus_one excess rank scaling for dice-based scaling ranks', () => {
    const barbarian = makeBarbarian(11);
    const mightyStomp = standardizeManeuver({
      name: 'Mighty Stomp',
      attack: {
        hit: '\\damagerankthree.',
        halfOnMiss: true,
        targeting: 'Make an attack vs. Reflex.',
      },
      rank: 3,
      roles: ['clear'],
      scaling: 'damage_minus_one',
    });

    // Base dr(3) = 1d8 + 10 (power 10 / 1); excess rank (4 - 3 = 1) uses dr(2) (+1d6/rank).
    const pool = calculateDamage(barbarian, mightyStomp, 3, false);
    expect(pool.toString()).toBe('1d6+1d8+10');
  });

  it('applies damage_minus_one excess rank scaling for low-power scaling (drl)', () => {
    const barbarian = makeBarbarian(11);
    const lowPowerAbility = standardizeManeuver({
      name: 'Low Power Stomp',
      attack: {
        hit: '\\damageranktwolow.',
        halfOnMiss: true,
        targeting: 'Make an attack vs. Reflex.',
      },
      rank: 1,
      roles: ['clear'],
      scaling: 'damage_minus_one',
    });

    // Base drl(2) = 1d6+1d8; excess rank (4 - 1 = 3) uses drl(1) (+3/rank = +9).
    const pool = calculateDamage(barbarian, lowPowerAbility, 2, true);
    expect(pool.toString()).toBe('1d6+1d8+9');
  });

  it('uses base damage rank scaling for normal damage scaling', () => {
    const barbarian = makeBarbarian(11);
    const normalScaled = standardizeManeuver({
      name: 'Normal Scaled',
      attack: {
        hit: '\\damageranktwo.',
        halfOnMiss: true,
        targeting: 'Make an attack vs. Reflex.',
      },
      rank: 1,
      roles: ['clear'],
      scaling: 'damage',
    });

    // Base dr(2) = 1d10 + 5; excess rank (4 - 1 = 3) uses dr(2) (+1d6/rank = +3d6).
    const pool = calculateDamage(barbarian, normalScaled, 2, false);
    expect(pool.toString()).toBe('3d6+1d10+5');
  });
});
