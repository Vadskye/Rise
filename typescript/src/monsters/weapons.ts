import {
  StandardWeapon,
  STANDARD_WEAPONS,
  SimpleDicePool,
  addDiceIncrement,
} from '@src/equipment/weapons';
import { WeaponTag } from '@src/equipment/types';
import { RiseWeaponTag } from '@src/character_sheet/rise_data';

export type MonsterWeapon = string;

interface MonsterOnlyWeaponDef {
  accuracy: number;
  damage_dice: SimpleDicePool;
  tags: readonly WeaponTag[];
  isNatural: boolean;
}

const MONSTER_ONLY_WEAPONS: Record<string, MonsterOnlyWeaponDef> = {
  fist: {
    accuracy: 0,
    damage_dice: { count: 1, size: 6 },
    tags: [],
    isNatural: true,
  },
  'giant boulder': {
    accuracy: 0,
    damage_dice: { count: 1, size: 8 },
    tags: ['Heavy', 'Impact', { kind: 'Thrown', close: 90, long: 180 }],
    isNatural: false,
  },
  horns: {
    accuracy: 0,
    damage_dice: { count: 1, size: 6 },
    tags: ['Keen', 'Versatile Stance'],
    isNatural: true,
  },
};

// Build case-insensitive standard weapons mapping
const LOWERCASE_STANDARD_WEAPONS: Record<string, StandardWeapon> = {};
for (const key of Object.keys(STANDARD_WEAPONS)) {
  const enumValue = key as StandardWeapon;
  const weaponData = STANDARD_WEAPONS[enumValue];
  LOWERCASE_STANDARD_WEAPONS[weaponData.name.toLowerCase()] = enumValue;
  LOWERCASE_STANDARD_WEAPONS[enumValue.toLowerCase()] = enumValue;
}

// Custom aliases/mappings for monster names
LOWERCASE_STANDARD_WEAPONS['spike'] = StandardWeapon.Stinger; // Same as stinger
LOWERCASE_STANDARD_WEAPONS['broad sword'] = StandardWeapon.Broadsword;

const PLURAL_WEAPONS = new Set(['claws', 'smallswords', 'talons', 'darts', 'fists']);

export const MONSTER_WEAPONS = new Set<string>([
  ...Object.keys(LOWERCASE_STANDARD_WEAPONS),
  ...Object.keys(MONSTER_ONLY_WEAPONS),
  ...PLURAL_WEAPONS,
]);

export function isWeapon(item: string): boolean {
  return MONSTER_WEAPONS.has(item.toLowerCase());
}

function resolveBaseWeapon(weaponName: MonsterWeapon) {
  const normalized = weaponName.toLowerCase();
  const isPlural = PLURAL_WEAPONS.has(normalized);
  const singularName = isPlural ? normalized.slice(0, -1) : normalized;

  const monsterOnly = MONSTER_ONLY_WEAPONS[normalized] ?? MONSTER_ONLY_WEAPONS[singularName];
  if (monsterOnly) {
    return {
      baseName: MONSTER_ONLY_WEAPONS[normalized] ? normalized : singularName,
      accuracy: monsterOnly.accuracy,
      damage_dice: monsterOnly.damage_dice,
      tags: monsterOnly.tags,
      isNatural: monsterOnly.isNatural,
      isPlural: normalized !== 'horns' && isPlural,
    };
  }

  const stdEnum = LOWERCASE_STANDARD_WEAPONS[singularName];
  if (stdEnum) {
    const stdWeapon = STANDARD_WEAPONS[stdEnum];
    const count = stdWeapon.damage_dice.dice.length;
    const size = count > 0 ? stdWeapon.damage_dice.dice[0].size : 0;
    const isNatural = Boolean(stdWeapon.isNatural);
    return {
      baseName: stdWeapon.name.toLowerCase(),
      accuracy: stdWeapon.accuracy,
      damage_dice: { count, size },
      tags: stdWeapon.tags,
      isNatural,
      isPlural,
    };
  }

  throw new Error(
    `MonsterWeapon '${weaponName}' could not be resolved to standard or natural weapon.`,
  );
}

function formatMonsterTag(tag: WeaponTag): RiseWeaponTag | null {
  if (typeof tag === 'string') {
    if (
      tag === 'Versatile Grip' ||
      tag === 'Maneuverable' ||
      tag === 'Heavy' ||
      tag === 'Light' ||
      tag === 'Compact' ||
      tag === 'Ammunition' ||
      tag === 'Bow' ||
      tag === 'Long'
    ) {
      return null;
    }
    return tag;
  } else {
    switch (tag.kind) {
      case 'Projectile':
        return `Projectile (${tag.close}/${tag.long})` as RiseWeaponTag;
      case 'Sweeping':
        return `Sweeping (${tag.count})` as RiseWeaponTag;
      case 'Thrown':
        return `Thrown (${tag.close}/${tag.long})` as RiseWeaponTag;
    }
  }
}

export function isManufactured(weaponName: MonsterWeapon): boolean {
  const base = resolveBaseWeapon(weaponName);
  return !base.isNatural;
}

export function getWeaponDamageDice(
  weaponName: MonsterWeapon,
  increment: number = 0,
): SimpleDicePool {
  const base = resolveBaseWeapon(weaponName);
  const baseDice = addDiceIncrement(
    { count: base.damage_dice.count, size: base.damage_dice.size },
    increment,
  );
  if (base.isPlural) {
    return {
      count: baseDice.count * 2,
      size: baseDice.size,
    };
  }
  return baseDice;
}

export function getWeaponAccuracy(weaponName: MonsterWeapon): number {
  const base = resolveBaseWeapon(weaponName);
  // Monster-layer assumption: lance is always used mounted; .tex base accuracy stays 0.
  const accuracy = base.baseName === 'lance' ? base.accuracy + 2 : base.accuracy;
  if (base.isPlural) {
    return accuracy * 2;
  }
  return accuracy;
}

/**
 * Calculates the power multiplier (0.5 for half power, 1.0 for full power) for a weapon strike.
 *
 * Ground truth rules (comprehensive_codex/Combat.tex and Equipment.tex):
 * - Base strike damage adds half relevant power (multiplier 0.5).
 * - Heavy: adding full power (multiplier 1.0) requires holding in two hands.
 * - Versatile Grip: adding full power (multiplier 1.0) requires holding in two hands (otherwise half power).
 * - Versatile Stance: adding full power (multiplier 1.0) requires being quadrupedal, multipedal, or flying/gliding for Beak.
 *
 * Simplifying assumptions:
 * 1. Assume that all creatures are quadrupedal: weapons with the 'Versatile Stance' tag grant full power (1.0).
 * 2. Assume that all Heavy weapons are held in two hands: weapons with the 'Heavy' tag grant full power (1.0).
 * 3. Assume that all Versatile Grip weapons are held in one hand: weapons with 'Versatile Grip' do not grant full power (remain 0.5).
 */
export function getWeaponPowerMultiplier(weaponName: MonsterWeapon): 0.5 | 1 {
  const base = resolveBaseWeapon(weaponName);
  if (base.tags.includes('Heavy')) {
    return 1.0;
  }
  if (base.tags.includes('Versatile Stance')) {
    return 1.0;
  }
  return 0.5;
}

export function getRawWeaponTags(weaponName: MonsterWeapon): readonly WeaponTag[] {
  const base = resolveBaseWeapon(weaponName.toLowerCase());
  return [...base.tags];
}

export function getWeaponTags(weaponName: MonsterWeapon): readonly RiseWeaponTag[] {
  const base = resolveBaseWeapon(weaponName);

  const tags: RiseWeaponTag[] = [];
  for (const tag of base.tags) {
    const formatted = formatMonsterTag(tag);
    if (formatted !== null) {
      tags.push(formatted);
    }
  }

  return tags;
}

export function isHeavyWeapon(weaponName: MonsterWeapon): boolean {
  try {
    const base = resolveBaseWeapon(weaponName);
    return base.tags.includes('Heavy');
  } catch {
    return false;
  }
}
