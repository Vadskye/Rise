import { DicePool } from '../core_mechanics/dice_pool';
import { Weapon, WeaponTag } from './types';
import {
  PowerScaling,
  standardWeaponScaling,
  heavyWeaponScalings,
} from '../core_mechanics/power_scaling';
import { WEAPONS_DATA } from '@src/generated/weapons.generated';

export function formatWeaponTagLatex(tag: WeaponTag): string {
  if (typeof tag === 'string') {
    switch (tag) {
      case 'Ammunition':
        return '\\weapontag{Ammunition}';
      case 'Clinch':
        return '\\abilitytag{Clinch}';
      case 'Compact':
        return '\\weapontag{Compact}';
      case 'Heavy':
        return '\\weapontag{Heavy}';
      case 'Impact':
        return '\\abilitytag{Impact}';
      case 'Keen':
        return '\\abilitytag{Keen}';
      case 'Light':
        return '\\weapontag{Light}';
      case 'Long':
        return '\\weapontag{Long}';
      case 'Maneuverable':
        return '\\weapontag{Maneuverable}';
      case 'Mounted':
        return '\\weapontag{Mounted}';
      case 'Parrying':
        return '\\weapontag{Parrying}';
      case 'Resonating':
        return '\\weapontag{Resonating}';
      case 'Subdual':
        return '\\abilitytag{Subdual}';
      case 'Versatile Grip':
        return '\\weapontag{Versatile Grip}';
      default:
        return `\\weapontag{${tag}}`;
    }
  } else {
    switch (tag.kind) {
      case 'Projectile':
        return `\\weapontag{Projectile} (${tag.close}/${tag.long})`;
      case 'Sweeping':
        return `\\weapontag{Sweeping} (${tag.count})`;
      case 'Thrown':
        return `\\weapontag{Thrown} (${tag.close}/${tag.long})`;
    }
  }
}

export function isWeaponTagVisibleInMonster(tag: WeaponTag): boolean {
  if (typeof tag === 'string') {
    switch (tag) {
      case 'Ammunition':
        return false;
      case 'Clinch':
        return true;
      case 'Compact':
        return true;
      case 'Heavy':
        return false;
      case 'Impact':
        return true;
      case 'Keen':
        return true;
      case 'Light':
        return true;
      case 'Long':
        return true;
      case 'Maneuverable':
        return true;
      case 'Mounted':
        return false;
      case 'Parrying':
        return true;
      case 'Resonating':
        return true;
      case 'Subdual':
        return true;
      case 'Versatile Grip':
        return false;
      default:
        return true;
    }
  } else {
    return true; // Projectile, Sweeping, Thrown are all visible
  }
}

export enum StandardWeapon {
  Arbalest = 'Arbalest',
  Armblade = 'Armblade',
  Bardiche = 'Bardiche',
  Battleaxe = 'Battleaxe',
  Beak = 'Beak',
  Bite = 'Bite',
  BladedWhip = 'BladedWhip',
  BootDagger = 'BootDagger',
  Broadsword = 'Broadsword',
  CavalryLance = 'CavalryLance',
  CavalryMace = 'CavalryMace',
  ChainWhip = 'ChainWhip',
  Claw = 'Claw',
  Club = 'Club',
  Culacula = 'Culacula',
  Dagger = 'Dagger',
  Dart = 'Dart',
  DwarvenShorthammer = 'DwarvenShorthammer',
  DwarvenThrowingAxe = 'DwarvenThrowingAxe',
  DwarvenWaraxe = 'DwarvenWaraxe',
  Epee = 'Epee',
  Falchion = 'Falchion',
  Fauchard = 'Fauchard',
  Flail = 'Flail',
  Flatbow = 'Flatbow',
  Glaive = 'Glaive',
  Greataxe = 'Greataxe',
  Greatclub = 'Greatclub',
  Greatmace = 'Greatmace',
  Greatsword = 'Greatsword',
  Halberd = 'Halberd',
  Handaxe = 'Handaxe',
  HeadAxe = 'HeadAxe',
  HeavyCrossbow = 'HeavyCrossbow',
  HeavyFlail = 'HeavyFlail',
  HeavyPick = 'HeavyPick',
  HookSword = 'HookSword',
  Horn = 'Horn',
  Javelin = 'Javelin',
  Jitte = 'Jitte',
  Kama = 'Kama',
  Katana = 'Katana',
  Knobkerrie = 'Knobkerrie',
  Kukri = 'Kukri',
  Kunai = 'Kunai',
  Lance = 'Lance',
  LightCrossbow = 'LightCrossbow',
  LightHammer = 'LightHammer',
  Longbow = 'Longbow',
  Longhammer = 'Longhammer',
  MeteorHammer = 'MeteorHammer',
  MorningStar = 'MorningStar',
  Nunchaku = 'Nunchaku',
  Obuch = 'Obuch',
  OrcishGreataxe = 'OrcishGreataxe',
  PelletCrossbow = 'PelletCrossbow',
  Pick = 'Pick',
  Pike = 'Pike',
  PistolCrossbow = 'PistolCrossbow',
  Poleaxe = 'Poleaxe',
  PunchKick = 'PunchKick',
  Quarterstaff = 'Quarterstaff',
  Ram = 'Ram',
  Rapier = 'Rapier',
  RecurveBow = 'RecurveBow',
  RepeatingCrossbow = 'RepeatingCrossbow',
  Sai = 'Sai',
  Sap = 'Sap',
  Scimitar = 'Scimitar',
  Scythe = 'Scythe',
  ShepherdsAxe = 'ShepherdsAxe',
  Shortbow = 'Shortbow',
  Shuriken = 'Shuriken',
  Sickle = 'Sickle',
  Slam = 'Slam',
  Sledgehammer = 'Sledgehammer',
  Sling = 'Sling',
  Smallsword = 'Smallsword',
  Spear = 'Spear',
  SpikedKnee = 'SpikedKnee',
  SpikedStandardShield = 'SpikedStandardShield',
  SpikedTowerShield = 'SpikedTowerShield',
  StandardShield = 'StandardShield',
  Stinger = 'Stinger',
  TakedownBow = 'TakedownBow',
  Talon = 'Talon',
  Tentacle = 'Tentacle',
  ThreeSectionStaff = 'ThreeSectionStaff',
  ThrowingAxe = 'ThrowingAxe',
  Titanbow = 'Titanbow',
  Torch = 'Torch',
  Totokia = 'Totokia',
  TowerShield = 'TowerShield',
  TrickMace = 'TrickMace',
  Twinspear = 'Twinspear',
  TwoSectionStaff = 'TwoSectionStaff',
  WarFan = 'WarFan',
  WarScythe = 'WarScythe',
  Warhammer = 'Warhammer',
  Whip = 'Whip',
}

export const STANDARD_WEAPONS: Record<StandardWeapon, Weapon> = Object.fromEntries(
  WEAPONS_DATA.filter((rec) => rec.damageDice !== null).map((rec) => [
    rec.enumKey as StandardWeapon,
    {
      name: rec.name,
      accuracy: rec.accuracy,
      damage_dice: DicePool.xdy(rec.damageDice!.count, rec.damageDice!.size),
      tags: rec.tags.map((t): WeaponTag => (typeof t === 'string' ? t : { ...t })),
      ...(rec.isNatural ? { isNatural: true } : {}),
    },
  ]),
) as Record<StandardWeapon, Weapon>;

export function getStandardWeapon(kind: StandardWeapon): Weapon {
  return STANDARD_WEAPONS[kind];
}

export function getWeaponPowerScalings(weapon: Weapon): PowerScaling[] {
  if (weapon.tags.includes('Heavy') || weapon.tags.includes('Versatile Stance')) {
    return heavyWeaponScalings();
  } else {
    return [standardWeaponScaling()];
  }
}

export type WeaponMaterial =
  | 'Adamantine'
  | 'Pure Adamantine'
  | 'Cold Iron'
  | 'Normal'
  | 'Diamondsteel'
  | 'Pure Diamondsteel'
  | { kind: 'Dragonfang'; color: string }
  | { kind: 'Ancient Dragonfang'; color: string }
  | 'Mithral'
  | 'Pure Mithral'
  | 'Silver';

export function getWeaponMaterialName(material: WeaponMaterial): string {
  if (typeof material === 'string') {
    return material.toLowerCase();
  } else {
    switch (material.kind) {
      case 'Dragonfang':
        return `${material.color} dragonfang`;
      case 'Ancient Dragonfang':
        return `${material.color} ancient dragonfang`;
    }
  }
}

export interface SimpleDicePool {
  count: number;
  size: number;
}

export const DICE_INCREMENT_ORDER = [
  '1d2',
  '1d3',
  '1d4',
  '1d6',
  '1d8',
  '1d10',
  '2d6',
  '2d8',
  '2d10',
  '4d6',
  '4d8',
  '4d10',
] as const;

export function addDiceIncrement(dicePool: SimpleDicePool, increments: number): SimpleDicePool {
  if (increments === 0) {
    return { count: dicePool.count, size: dicePool.size };
  }
  const key = `${dicePool.count}d${dicePool.size}`;
  const currentIncrementIndex = (DICE_INCREMENT_ORDER as readonly string[]).indexOf(key);
  if (currentIncrementIndex === -1) {
    throw new Error(`Can't add increments to ${key}: Match not found in progression.`);
  }
  const targetIndex = currentIncrementIndex + increments;
  let revisedIndex = targetIndex;
  if (targetIndex < 0) {
    console.warn(
      `Dice increment for ${key} with ${increments} steps is below minimum (1d2). Clamping.`,
    );
    revisedIndex = 0;
  } else if (targetIndex >= DICE_INCREMENT_ORDER.length) {
    console.warn(
      `Dice increment for ${key} with ${increments} steps is above maximum (4d10). Clamping.`,
    );
    revisedIndex = DICE_INCREMENT_ORDER.length - 1;
  }
  const match = DICE_INCREMENT_ORDER[revisedIndex].match(/(\d+)d(\d+)/);
  if (!match) {
    throw new Error(`Invalid dice string in progression: ${DICE_INCREMENT_ORDER[revisedIndex]}`);
  }
  return {
    count: Number(match[1]),
    size: Number(match[2]),
  };
}

export function addDiceIncrementString(diceStr: string, increments: number): string {
  if (increments === 0 || !diceStr) {
    return diceStr;
  }
  const match = diceStr.trim().match(/^(\d+)d(\d+)(.*)$/);
  if (!match) {
    return diceStr;
  }
  const pool = addDiceIncrement({ count: Number(match[1]), size: Number(match[2]) }, increments);
  return `${pool.count}d${pool.size}${match[3]}`;
}

export function addDiceIncrementToPool(pool: DicePool, increments: number): DicePool {
  if (increments === 0 || pool.dice.length === 0) {
    return pool;
  }
  const firstSize = pool.dice[0].size;
  const allSame = pool.dice.every((d) => d.size === firstSize);
  if (!allSame) {
    throw new Error(`Can't add increments to mixed dice pool: ${pool.toString()}`);
  }
  const updated = addDiceIncrement({ count: pool.dice.length, size: firstSize }, increments);
  const newDice = [];
  for (let i = 0; i < updated.count; i++) {
    newDice.push({ size: updated.size });
  }
  return new DicePool(newDice, pool.flatModifier, pool.maximized, pool.multiplier, pool.weak);
}
