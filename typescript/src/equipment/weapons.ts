import { DicePool } from '../core_mechanics/dice_pool';
import { Weapon, WeaponTag } from './types';
import {
  PowerScaling,
  standardWeaponScaling,
  heavyWeaponScalings,
} from '../core_mechanics/power_scaling';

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
  BladedWhip = 'Bladed whip',
  BootDagger = 'Boot dagger',
  Broadsword = 'Broadsword',
  CavalryLance = 'Cavalry lance',
  CavalryMace = 'Cavalry mace',
  ChainWhip = 'Chain whip',
  Claw = 'Claw',
  Club = 'Club',
  Culacula = 'Culacula',
  Dagger = 'Dagger',
  Dart = 'Dart',
  DwarvenShorthammer = 'Dwarven shorthammer',
  DwarvenThrowingAxe = 'Dwarven throwing axe',
  DwarvenWaraxe = 'Dwarven waraxe',
  Epee = 'Epee',
  Falchion = 'Falchion',
  Fauchard = 'Fauchard',
  Fist = 'Fist',
  Flatbow = 'Flatbow',
  GiantBoulder = 'Giant Boulder',
  Glaive = 'Glaive',
  Greataxe = 'Greataxe',
  Greatclub = 'Greatclub',
  Greatmace = 'Greatmace',
  Greatsword = 'Greatsword',
  Flail = 'Flail',
  Halberd = 'Halberd',
  Handaxe = 'Handaxe',
  HeadAxe = 'Head axe',
  HeavyCrossbow = 'Heavy Crossbow',
  HeavyFlail = 'Heavy Flail',
  HeavyPick = 'Heavy pick',
  HookSword = 'Hook sword',
  Horn = 'Horn',
  Horns = 'Horns',
  Javelin = 'Javelin',
  Jitte = 'Jitte',
  Kama = 'Kama',
  Katana = 'Katana',
  Knobkerrie = 'Knobkerrie',
  Kukri = 'Kukri',
  Kunai = 'Kunai',
  Lance = 'Lance',
  LightCrossbow = 'Light crossbow',
  LightHammer = 'Light hammer',
  Longbow = 'Longbow',
  Longhammer = 'Longhammer',
  MeteorHammer = 'Meteor hammer',
  Morningstar = 'Morningstar',
  Nunchaku = 'Nunchaku',
  Obuch = 'Obuch',
  OrcishGreataxe = 'Orcish greataxe',
  PelletCrossbow = 'Pellet crossbow',
  Pick = 'Pick',
  Pike = 'Pike',
  PistolCrossbow = 'Pistol crossbow',
  Poleaxe = 'Poleaxe',
  PunchKick = 'Punch/kick',
  Quarterstaff = 'Quarterstaff',
  Ram = 'Ram',
  Rapier = 'Rapier',
  RecurveBow = 'Recurve bow',
  RepeatingCrossbow = 'Repeating crossbow',
  Sai = 'Sai',
  Sap = 'Sap',
  Scimitar = 'Scimitar',
  Scythe = 'Scythe',
  ShepherdsAxe = "Shepherd's axe",
  Shortbow = 'Shortbow',
  Shuriken = 'Shuriken',
  Sickle = 'Sickle',
  Slam = 'Slam',
  Sledgehammer = 'Sledgehammer',
  Sling = 'Sling',
  Smallsword = 'Smallsword',
  Spear = 'Spear',
  SpikedKnee = 'Spiked knee',
  SpikedStandardShield = 'Spiked standard shield',
  SpikedTowerShield = 'Spiked tower shield',
  StandardShield = 'Standard shield',
  Stinger = 'Stinger',
  TakedownBow = 'Takedown bow',
  Talon = 'Talon',
  Tentacle = 'Tentacle',
  ThreeSectionStaff = 'Three-section staff',
  ThrowingAxe = 'Throwing axe',
  Titanbow = 'Titanbow',
  Torch = 'Torch',
  Totokia = 'Totokia',
  TowerShield = 'Tower shield',
  TrickMace = 'Trick mace',
  Twinspear = 'Twinspear',
  TwoSectionStaff = 'Two-section staff',
  WarFan = 'War fan',
  Warhammer = 'Warhammer',
  WarScythe = 'War scythe',
  Whip = 'Whip',
}

export const STANDARD_WEAPONS: Record<StandardWeapon, Weapon> = {
  [StandardWeapon.Battleaxe]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Battleaxe',
    tags: ['Keen', 'Versatile Grip'],
  },
  [StandardWeapon.Beak]: {
    accuracy: 1,
    damage_dice: DicePool.d6(),
    name: 'Beak',
    tags: ['Versatile Stance'],
    isNatural: true,
  },
  [StandardWeapon.Bite]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Bite',
    tags: ['Versatile Stance'],
    isNatural: true,
  },
  [StandardWeapon.Broadsword]: {
    accuracy: 1,
    damage_dice: DicePool.d6(),
    name: 'Broadsword',
    tags: ['Versatile Grip'],
  },
  [StandardWeapon.Claw]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Claw',
    tags: ['Light'],
    isNatural: true,
  },
  [StandardWeapon.Club]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Club',
    tags: ['Versatile Grip'],
  },
  [StandardWeapon.Dart]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Dart',
    tags: ['Ammunition', 'Compact', 'Light', { kind: 'Thrown', close: 30, long: 60 }],
  },
  [StandardWeapon.Fist]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Fist',
    tags: [],
    isNatural: true,
  },
  [StandardWeapon.GiantBoulder]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Boulder',
    tags: ['Heavy', 'Impact', { kind: 'Thrown', close: 90, long: 180 }],
  },
  [StandardWeapon.Greataxe]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Greataxe',
    tags: ['Heavy', 'Keen'],
  },
  [StandardWeapon.Greatclub]: {
    accuracy: 0,
    damage_dice: DicePool.d10(),
    name: 'Greatclub',
    tags: ['Heavy'],
  },
  [StandardWeapon.Greatmace]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Greatmace',
    tags: ['Heavy', 'Impact'],
  },
  [StandardWeapon.Greatsword]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Greatsword',
    tags: ['Heavy', { kind: 'Sweeping', count: 1 }],
  },
  [StandardWeapon.Flail]: {
    accuracy: -1,
    damage_dice: DicePool.d8(),
    name: 'Flail',
    tags: ['Maneuverable', 'Versatile Grip'],
  },
  [StandardWeapon.HeavyCrossbow]: {
    accuracy: 0,
    damage_dice: DicePool.d10(),
    name: 'Heavy crossbow',
    tags: ['Heavy', { kind: 'Projectile', close: 90, long: 270 }],
  },
  [StandardWeapon.HeavyFlail]: {
    accuracy: -1,
    damage_dice: DicePool.d10(),
    name: 'Heavy flail',
    tags: ['Heavy', 'Maneuverable'],
  },
  [StandardWeapon.Javelin]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Javelin',
    tags: [{ kind: 'Thrown', close: 60, long: 120 }],
  },
  [StandardWeapon.Kama]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Kama',
    tags: ['Keen', 'Light'],
  },
  [StandardWeapon.Lance]: {
    // Assume always used while mounted
    accuracy: 2,
    damage_dice: DicePool.d6(),
    name: 'Lance',
    tags: ['Mounted'],
  },
  [StandardWeapon.Longbow]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Longbow',
    tags: ['Bow', { kind: 'Projectile', close: 90, long: 270 }],
  },
  [StandardWeapon.Morningstar]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Morning star',
    tags: ['Impact', 'Versatile Grip'],
  },
  [StandardWeapon.Horn]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Horn',
    tags: ['Keen', 'Versatile Stance'],
    isNatural: true,
  },
  [StandardWeapon.Horns]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Horns',
    tags: ['Keen', 'Versatile Stance'],
    isNatural: true,
  },
  [StandardWeapon.Ram]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Ram',
    tags: ['Impact', 'Versatile Stance'],
    isNatural: true,
  },
  [StandardWeapon.Stinger]: {
    accuracy: 1,
    damage_dice: DicePool.d6(),
    name: 'Stinger',
    tags: ['Versatile Stance'],
    isNatural: true,
  },
  [StandardWeapon.Tentacle]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Tentacle',
    tags: ['Maneuverable'],
    isNatural: true,
  },
  [StandardWeapon.Pick]: {
    accuracy: -1,
    damage_dice: DicePool.d8(),
    name: 'Pick',
    tags: ['Keen', 'Versatile Grip'],
  },
  [StandardWeapon.PunchKick]: {
    accuracy: 0,
    damage_dice: DicePool.xdy(1, 3),
    name: 'Punch/kick',
    tags: ['Subdual'],
    isNatural: true,
  },
  [StandardWeapon.Sap]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Sap',
    tags: ['Light', 'Subdual'],
  },
  [StandardWeapon.Scimitar]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Scimitar',
    tags: ['Mounted'],
  },
  [StandardWeapon.Scythe]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Scythe',
    tags: ['Heavy', { kind: 'Sweeping', count: 2 }],
  },
  [StandardWeapon.Sickle]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Sickle',
    tags: ['Light'],
  },
  [StandardWeapon.Slam]: {
    accuracy: -1,
    damage_dice: DicePool.d10(),
    name: 'Slam',
    tags: [],
    isNatural: true,
  },
  [StandardWeapon.Sledgehammer]: {
    accuracy: -1,
    damage_dice: DicePool.d10(),
    name: 'Sledgehammer',
    tags: ['Heavy', 'Impact'],
  },
  [StandardWeapon.Sling]: {
    accuracy: -1,
    damage_dice: DicePool.d6(),
    name: 'Sling',
    tags: [{ kind: 'Projectile', close: 90, long: 270 }],
  },
  [StandardWeapon.Smallsword]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Smallsword',
    tags: ['Light'],
  },
  [StandardWeapon.Spear]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Spear',
    tags: ['Long', { kind: 'Thrown', close: 30, long: 60 }, 'Versatile Grip'],
  },
  [StandardWeapon.Talon]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Talon',
    tags: ['Light'],
    isNatural: true,
  },
  [StandardWeapon.Totokia]: {
    accuracy: -1,
    damage_dice: DicePool.d10(),
    name: 'Totokia',
    tags: ['Impact', 'Versatile Grip'],
  },
  [StandardWeapon.Warhammer]: {
    accuracy: -1,
    damage_dice: DicePool.d8(),
    name: 'Warhammer',
    tags: ['Impact', 'Versatile Grip'],
  },
  // Armor weapons
  [StandardWeapon.StandardShield]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Standard shield',
    tags: [],
  },
  [StandardWeapon.SpikedStandardShield]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Spiked standard shield',
    tags: [],
  },
  [StandardWeapon.TowerShield]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Tower shield',
    tags: ['Heavy', 'Impact'],
  },
  [StandardWeapon.SpikedTowerShield]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Spiked tower shield',
    tags: ['Heavy', 'Impact'],
  },
  [StandardWeapon.Armblade]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Armblade',
    tags: ['Clinch', 'Keen', 'Light'],
  },
  [StandardWeapon.SpikedKnee]: {
    accuracy: -1,
    damage_dice: DicePool.d4(),
    name: 'Spiked knee',
    tags: ['Clinch', 'Impact', 'Light'],
  },
  // Axes
  [StandardWeapon.Handaxe]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Handaxe',
    tags: ['Light', { kind: 'Thrown', close: 30, long: 60 }],
  },
  [StandardWeapon.Poleaxe]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Poleaxe',
    tags: ['Heavy', 'Maneuverable'],
  },
  [StandardWeapon.ShepherdsAxe]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: "Shepherd's axe",
    tags: ['Long', 'Versatile Grip'],
  },
  [StandardWeapon.ThrowingAxe]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Throwing axe',
    tags: [{ kind: 'Thrown', close: 30, long: 60 }],
  },
  [StandardWeapon.DwarvenThrowingAxe]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Dwarven throwing axe',
    tags: [{ kind: 'Thrown', close: 60, long: 120 }],
  },
  [StandardWeapon.DwarvenWaraxe]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Dwarven waraxe',
    tags: [{ kind: 'Thrown', close: 30, long: 60 }, 'Versatile Grip'],
  },
  [StandardWeapon.HeadAxe]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Head axe',
    tags: ['Keen', 'Versatile Grip'],
  },
  [StandardWeapon.OrcishGreataxe]: {
    accuracy: -1,
    damage_dice: DicePool.d10(),
    name: 'Orcish greataxe',
    tags: ['Heavy', 'Keen', { kind: 'Sweeping', count: 1 }],
  },
  // Blades
  [StandardWeapon.Dagger]: {
    accuracy: 1,
    damage_dice: DicePool.xdy(1, 3),
    name: 'Dagger',
    tags: ['Compact', 'Light', { kind: 'Thrown', close: 30, long: 60 }],
  },
  [StandardWeapon.Rapier]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Rapier',
    tags: ['Keen'],
  },
  [StandardWeapon.BootDagger]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Boot dagger',
    tags: ['Compact', 'Light'],
  },
  [StandardWeapon.Epee]: {
    accuracy: 1,
    damage_dice: DicePool.d6(),
    name: 'Epee',
    tags: ['Parrying'],
  },
  [StandardWeapon.Falchion]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Falchion',
    tags: [{ kind: 'Sweeping', count: 2 }, 'Versatile Grip'],
  },
  [StandardWeapon.Katana]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Katana',
    tags: ['Heavy', 'Keen', { kind: 'Sweeping', count: 1 }],
  },
  [StandardWeapon.Kukri]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Kukri',
    tags: ['Light', { kind: 'Sweeping', count: 1 }],
  },
  // Bows
  [StandardWeapon.Shortbow]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Shortbow',
    tags: ['Bow', { kind: 'Projectile', close: 60, long: 180 }],
  },
  [StandardWeapon.Flatbow]: {
    accuracy: 1,
    damage_dice: DicePool.d6(),
    name: 'Flatbow',
    tags: ['Bow', { kind: 'Projectile', close: 90, long: 270 }],
  },
  [StandardWeapon.RecurveBow]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Recurve bow',
    tags: ['Bow', { kind: 'Projectile', close: 90, long: 270 }],
  },
  [StandardWeapon.TakedownBow]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Takedown bow',
    tags: ['Bow', { kind: 'Projectile', close: 90, long: 270 }],
  },
  [StandardWeapon.Titanbow]: {
    accuracy: -2,
    damage_dice: DicePool.xdy(2, 6),
    name: 'Titanbow',
    tags: ['Bow', { kind: 'Projectile', close: 60, long: 180 }],
  },
  // Club-like
  [StandardWeapon.CavalryMace]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Cavalry mace',
    tags: ['Mounted', 'Versatile Grip'],
  },
  [StandardWeapon.Torch]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Torch',
    tags: [],
  },
  [StandardWeapon.Culacula]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Culacula',
    tags: ['Heavy', 'Impact', 'Parrying'],
  },
  [StandardWeapon.Knobkerrie]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Knobkerrie',
    tags: ['Impact', { kind: 'Thrown', close: 30, long: 60 }],
  },
  [StandardWeapon.TrickMace]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Trick mace',
    tags: ['Light', 'Maneuverable'],
  },
  // Crossbows
  [StandardWeapon.LightCrossbow]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Light crossbow',
    tags: [{ kind: 'Projectile', close: 60, long: 180 }],
  },
  [StandardWeapon.PelletCrossbow]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Pellet crossbow',
    tags: [{ kind: 'Projectile', close: 60, long: 180 }, 'Subdual'],
  },
  [StandardWeapon.Arbalest]: {
    accuracy: 1,
    damage_dice: DicePool.d10(),
    name: 'Arbalest',
    tags: ['Heavy', 'Impact', { kind: 'Projectile', close: 90, long: 270 }],
  },
  [StandardWeapon.PistolCrossbow]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Pistol crossbow',
    tags: ['Light', { kind: 'Projectile', close: 30, long: 90 }],
  },
  [StandardWeapon.RepeatingCrossbow]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Repeating crossbow',
    tags: [{ kind: 'Projectile', close: 90, long: 270 }],
  },
  // Flexible
  [StandardWeapon.Nunchaku]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Nunchaku',
    tags: ['Light', 'Maneuverable'],
  },
  [StandardWeapon.TwoSectionStaff]: {
    accuracy: 1,
    damage_dice: DicePool.d6(),
    name: 'Two-section staff',
    tags: ['Heavy', 'Long'],
  },
  [StandardWeapon.Whip]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Whip',
    tags: ['Long'],
  },
  [StandardWeapon.BladedWhip]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Bladed whip',
    tags: ['Long', { kind: 'Sweeping', count: 1 }],
  },
  [StandardWeapon.ChainWhip]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Chain whip',
    tags: ['Long', 'Maneuverable'],
  },
  [StandardWeapon.MeteorHammer]: {
    accuracy: -1,
    damage_dice: DicePool.xdy(2, 6),
    name: 'Meteor hammer',
    tags: ['Heavy', 'Long'],
  },
  [StandardWeapon.ThreeSectionStaff]: {
    accuracy: 1,
    damage_dice: DicePool.d6(),
    name: 'Three-section staff',
    tags: ['Heavy', 'Long', 'Parrying'],
  },
  // Headed
  [StandardWeapon.LightHammer]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Light hammer',
    tags: ['Impact', 'Light'],
  },
  [StandardWeapon.DwarvenShorthammer]: {
    accuracy: 0,
    damage_dice: DicePool.d4(),
    name: 'Dwarven shorthammer',
    tags: ['Light', { kind: 'Thrown', close: 60, long: 120 }],
  },
  [StandardWeapon.HeavyPick]: {
    accuracy: -1,
    damage_dice: DicePool.xdy(2, 6),
    name: 'Heavy pick',
    tags: ['Heavy', 'Keen'],
  },
  [StandardWeapon.Longhammer]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Longhammer',
    tags: ['Heavy', 'Impact', 'Long'],
  },
  [StandardWeapon.Obuch]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Obuch',
    tags: ['Long', 'Mounted', 'Versatile Grip'],
  },
  // Monk
  [StandardWeapon.Jitte]: {
    accuracy: 1,
    damage_dice: DicePool.xdy(1, 3),
    name: 'Jitte',
    tags: ['Light', 'Subdual'],
  },
  [StandardWeapon.Kunai]: {
    accuracy: 0,
    damage_dice: DicePool.xdy(1, 3),
    name: 'Kunai',
    tags: ['Light', { kind: 'Thrown', close: 60, long: 120 }],
  },
  [StandardWeapon.Shuriken]: {
    accuracy: 1,
    damage_dice: DicePool.xdy(1, 3),
    name: 'Shuriken',
    tags: ['Ammunition', 'Compact', 'Light', { kind: 'Thrown', close: 30, long: 60 }],
  },
  [StandardWeapon.HookSword]: {
    accuracy: 0,
    damage_dice: DicePool.d6(),
    name: 'Hook sword',
    tags: ['Light', 'Maneuverable'],
  },
  [StandardWeapon.Sai]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Sai',
    tags: ['Light', 'Maneuverable'],
  },
  [StandardWeapon.WarFan]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'War fan',
    tags: ['Light', 'Parrying'],
  },
  // Polearms
  [StandardWeapon.Bardiche]: {
    accuracy: -1,
    damage_dice: DicePool.d10(),
    name: 'Bardiche',
    tags: ['Heavy', { kind: 'Sweeping', count: 1 }],
  },
  [StandardWeapon.Halberd]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Halberd',
    tags: ['Heavy', 'Long'],
  },
  [StandardWeapon.Quarterstaff]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Quarterstaff',
    tags: ['Heavy'],
  },
  [StandardWeapon.CavalryLance]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Cavalry lance',
    tags: ['Ammunition', 'Long', 'Mounted'],
  },
  [StandardWeapon.Fauchard]: {
    accuracy: -1,
    damage_dice: DicePool.d10(),
    name: 'Fauchard',
    tags: ['Heavy', 'Long', { kind: 'Sweeping', count: 1 }],
  },
  [StandardWeapon.Glaive]: {
    accuracy: 1,
    damage_dice: DicePool.d8(),
    name: 'Glaive',
    tags: ['Heavy', 'Long'],
  },
  [StandardWeapon.Pike]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'Pike',
    tags: ['Heavy', 'Long'],
  },
  [StandardWeapon.Twinspear]: {
    accuracy: 1,
    damage_dice: DicePool.d4(),
    name: 'Twinspear',
    tags: ['Light', 'Long'],
  },
  [StandardWeapon.WarScythe]: {
    accuracy: 0,
    damage_dice: DicePool.d8(),
    name: 'War scythe',
    tags: ['Heavy', { kind: 'Sweeping', count: 2 }],
  },
};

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
