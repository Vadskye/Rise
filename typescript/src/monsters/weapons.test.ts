import { describe, expect, it } from 'vitest';
import {
  getRawWeaponTags,
  getWeaponAccuracy,
  getWeaponDamageDice,
  getWeaponPowerMultiplier,
  getWeaponTags,
  isHeavyWeapon,
  isWeapon,
  MONSTER_WEAPONS,
} from './weapons';
import { STANDARD_WEAPONS } from '@src/equipment/weapons';
import { WEAPONS_DATA } from '@src/generated/weapons.generated';

describe('getWeaponDamageDice', () => {
  it('returns base damage dice without increments', () => {
    expect(getWeaponDamageDice('claw')).toEqual({ count: 1, size: 4 });
    expect(getWeaponDamageDice('bite')).toEqual({ count: 1, size: 8 });
    expect(getWeaponDamageDice('greatclub')).toEqual({ count: 1, size: 10 });
  });

  it('doubles count for plural weapons without increments', () => {
    expect(getWeaponDamageDice('claws')).toEqual({ count: 2, size: 4 });
    expect(getWeaponDamageDice('fists')).toEqual({ count: 2, size: 6 });
    expect(getWeaponDamageDice('smallswords')).toEqual({ count: 2, size: 4 });
  });

  it('increments singular weapon damage dice along ladder', () => {
    // 1d4 -> 1d6 (+1) -> 1d8 (+2) -> 1d10 (+3)
    expect(getWeaponDamageDice('claw', 1)).toEqual({ count: 1, size: 6 });
    expect(getWeaponDamageDice('claw', 2)).toEqual({ count: 1, size: 8 });
    expect(getWeaponDamageDice('claw', 3)).toEqual({ count: 1, size: 10 });

    // 1d8 -> 1d10 (+1) -> 2d6 (+2) -> 2d8 (+3)
    expect(getWeaponDamageDice('bite', 1)).toEqual({ count: 1, size: 10 });
    expect(getWeaponDamageDice('bite', 2)).toEqual({ count: 2, size: 6 });
    expect(getWeaponDamageDice('bite', 3)).toEqual({ count: 2, size: 8 });
  });

  it('increments plural weapon damage dice correctly', () => {
    // Claws: base 1d4. +1 -> 1d6, plural -> 2d6
    expect(getWeaponDamageDice('claws', 1)).toEqual({ count: 2, size: 6 });
    // +2 -> 1d8, plural -> 2d8
    expect(getWeaponDamageDice('claws', 2)).toEqual({ count: 2, size: 8 });
    // +3 -> 1d10, plural -> 2d10
    expect(getWeaponDamageDice('claws', 3)).toEqual({ count: 2, size: 10 });
  });

  it('isHeavyWeapon correctly identifies heavy and non-heavy weapons', () => {
    expect(isHeavyWeapon('greatsword'), 'greatsword is heavy').toBeTruthy();
    expect(isHeavyWeapon('greataxe'), 'greataxe is heavy').toBeTruthy();
    expect(isHeavyWeapon('greatclub'), 'greatclub is heavy').toBeTruthy();
    expect(isHeavyWeapon('greatmace'), 'greatmace is heavy').toBeTruthy();
    expect(isHeavyWeapon('heavy crossbow'), 'heavy crossbow is heavy').toBeTruthy();
    expect(isHeavyWeapon('heavy flail'), 'heavy flail is heavy').toBeTruthy();
    expect(isHeavyWeapon('giant boulder'), 'giant boulder is heavy').toBeTruthy();

    expect(isHeavyWeapon('broadsword'), 'broadsword is not heavy').toBeFalsy();
    expect(isHeavyWeapon('spear'), 'spear is not heavy').toBeFalsy();
    expect(isHeavyWeapon('dagger'), 'dagger is not heavy').toBeFalsy();
    expect(isHeavyWeapon('claw'), 'claw is not heavy').toBeFalsy();
    expect(isHeavyWeapon('unknown_weapon_xyz'), 'unknown weapon is not heavy').toBeFalsy();
  });
});

describe('getWeaponPowerMultiplier', () => {
  it('returns 1.0 for Heavy weapons', () => {
    expect(getWeaponPowerMultiplier('greatsword')).toBe(1.0);
    expect(getWeaponPowerMultiplier('greataxe')).toBe(1.0);
    expect(getWeaponPowerMultiplier('greatclub')).toBe(1.0);
    expect(getWeaponPowerMultiplier('greatmace')).toBe(1.0);
    expect(getWeaponPowerMultiplier('heavy flail')).toBe(1.0);
    expect(getWeaponPowerMultiplier('heavy crossbow')).toBe(1.0);
    expect(getWeaponPowerMultiplier('giant boulder')).toBe(1.0);
  });

  it('returns 1.0 for natural weapons with Versatile Stance', () => {
    expect(getWeaponPowerMultiplier('bite')).toBe(1.0);
    expect(getWeaponPowerMultiplier('horn')).toBe(1.0);
    expect(getWeaponPowerMultiplier('horns')).toBe(1.0);
    expect(getWeaponPowerMultiplier('ram')).toBe(1.0);
    expect(getWeaponPowerMultiplier('stinger')).toBe(1.0);
    expect(getWeaponPowerMultiplier('beak')).toBe(1.0);
  });

  it('returns 0.5 for natural weapons without Versatile Stance', () => {
    expect(getWeaponPowerMultiplier('claw')).toBe(0.5);
    expect(getWeaponPowerMultiplier('claws')).toBe(0.5);
    expect(getWeaponPowerMultiplier('slam')).toBe(0.5);
    expect(getWeaponPowerMultiplier('tentacle')).toBe(0.5);
    expect(getWeaponPowerMultiplier('fist')).toBe(0.5);
    expect(getWeaponPowerMultiplier('fists')).toBe(0.5);
    expect(getWeaponPowerMultiplier('punch/kick')).toBe(0.5);
    expect(getWeaponPowerMultiplier('talon')).toBe(0.5);
    expect(getWeaponPowerMultiplier('talons')).toBe(0.5);
  });

  it('returns 0.5 for Versatile Grip weapons (assumed 1-handed)', () => {
    expect(getWeaponPowerMultiplier('broadsword')).toBe(0.5);
    expect(getWeaponPowerMultiplier('battleaxe')).toBe(0.5);
    expect(getWeaponPowerMultiplier('pick')).toBe(0.5);
    expect(getWeaponPowerMultiplier('warhammer')).toBe(0.5);
    expect(getWeaponPowerMultiplier('spear')).toBe(0.5);
    expect(getWeaponPowerMultiplier('club')).toBe(0.5);
    expect(getWeaponPowerMultiplier('morning star')).toBe(0.5);
  });

  it('returns 0.5 for standard light/other weapons', () => {
    expect(getWeaponPowerMultiplier('dart')).toBe(0.5);
    expect(getWeaponPowerMultiplier('javelin')).toBe(0.5);
    expect(getWeaponPowerMultiplier('smallsword')).toBe(0.5);
  });
});

describe('Equipment.tex weapons & case-insensitive resolution', () => {
  it('resolves Dagger with Simple weapons +1 accuracy, 1d3 damage, and tags', () => {
    expect(MONSTER_WEAPONS.has('dagger')).toBe(true);
    expect(getWeaponAccuracy('dagger')).toBe(1);
    expect(getWeaponDamageDice('dagger')).toEqual({ count: 1, size: 3 });
    expect(getRawWeaponTags('dagger')).toEqual([
      'Compact',
      'Light',
      { kind: 'Thrown', close: 30, long: 60 },
    ]);
  });

  it('resolves Titanbow with -2 accuracy, 2d6 damage, and Bow/Projectile tags', () => {
    expect(MONSTER_WEAPONS.has('titanbow')).toBe(true);
    expect(getWeaponAccuracy('titanbow')).toBe(-2);
    expect(getWeaponDamageDice('titanbow')).toEqual({ count: 2, size: 6 });
    expect(getRawWeaponTags('titanbow')).toEqual([
      'Bow',
      { kind: 'Projectile', close: 60, long: 180 },
    ]);
  });

  it('resolves apostrophe, hyphenated, and multi-word weapon names', () => {
    expect(MONSTER_WEAPONS.has("shepherd's axe")).toBe(true);
    expect(getWeaponAccuracy("shepherd's axe")).toBe(0);
    expect(getWeaponDamageDice("shepherd's axe")).toEqual({ count: 1, size: 6 });
    expect(getRawWeaponTags("shepherd's axe")).toEqual(['Long', 'Versatile Grip']);

    expect(MONSTER_WEAPONS.has('two-section staff')).toBe(true);
    expect(getWeaponAccuracy('two-section staff')).toBe(1);
    expect(getWeaponDamageDice('two-section staff')).toEqual({ count: 1, size: 6 });
    expect(getRawWeaponTags('two-section staff')).toEqual(['Heavy', 'Long']);

    expect(MONSTER_WEAPONS.has('spiked standard shield')).toBe(true);
    expect(getWeaponDamageDice('spiked standard shield')).toEqual({ count: 1, size: 6 });
    expect(getWeaponDamageDice('standard shield')).toEqual({ count: 1, size: 4 });
  });

  it('resolves mixed-case weapon names and the spaced broad sword alias', () => {
    expect(getWeaponDamageDice('Titanbow')).toEqual({ count: 2, size: 6 });
    expect(getWeaponAccuracy('Titanbow')).toBe(-2);
    expect(getWeaponDamageDice('Talons')).toEqual({ count: 2, size: 4 });
    expect(getWeaponAccuracy('Talons')).toBe(2);

    expect(MONSTER_WEAPONS.has('broad sword')).toBe(true);
    expect(getWeaponAccuracy('broad sword')).toBe(1);
    expect(getWeaponDamageDice('broad sword')).toEqual({ count: 1, size: 6 });
  });

  it('isWeapon identifies standard, monster-only, alias, and plural weapons', () => {
    expect(isWeapon('dagger')).toBe(true);
    expect(isWeapon('Dagger')).toBe(true);
    expect(isWeapon('fist')).toBe(true);
    expect(isWeapon('fists')).toBe(true);
    expect(isWeapon('giant boulder')).toBe(true);
    expect(isWeapon('horns')).toBe(true);
    expect(isWeapon('spike')).toBe(true);
    expect(isWeapon('broad sword')).toBe(true);
    expect(isWeapon('breastplate')).toBe(false);
    expect(isWeapon('not a weapon')).toBe(false);
  });

  it('applies +2 monster accuracy for lance while keeping STANDARD_WEAPONS base accuracy at 0', () => {
    expect(STANDARD_WEAPONS.Lance.accuracy).toBe(0);
    expect(getWeaponAccuracy('lance')).toBe(2);
    expect(getWeaponAccuracy('Lance')).toBe(2);
  });

  it('derives spear and giant boulder monster tags without hardcoded overrides', () => {
    expect(getWeaponTags('spear')).toEqual(['Thrown (30/60)']);
    expect(getWeaponTags('giant boulder')).toEqual(['Impact', 'Thrown (90/180)']);
  });

  it('preserves Torch elementTags in WEAPONS_DATA', () => {
    const torch = WEAPONS_DATA.find((w) => w.enumKey === 'Torch');
    expect(torch?.elementTags).toEqual(['Fire']);
  });
});
