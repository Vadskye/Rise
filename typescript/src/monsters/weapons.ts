import {
  StandardWeapon,
  STANDARD_WEAPONS,
  SimpleDicePool,
  addDiceIncrement,
} from '@src/equipment/weapons';
import { WeaponTag } from '@src/equipment/types';
import { RiseWeaponTag } from '@src/character_sheet/rise_data';

export type MonsterWeapon = string;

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

export const MONSTER_WEAPONS = new Set<string>([
  ...Object.keys(LOWERCASE_STANDARD_WEAPONS),
  'claws',
  'smallswords',
  'talons',
  'darts',
  'fists',
]);

function resolveBaseWeapon(weaponName: MonsterWeapon) {
  const normalized = weaponName.toLowerCase();
  const isPlural =
    normalized.endsWith('s') &&
    ['claws', 'smallswords', 'talons', 'darts', 'fists'].includes(normalized);
  const singularName = isPlural ? normalized.slice(0, -1) : normalized;

  const stdEnum = LOWERCASE_STANDARD_WEAPONS[singularName];
  if (stdEnum) {
    const stdWeapon = STANDARD_WEAPONS[stdEnum];
    const count = stdWeapon.damage_dice.dice.length;
    const size = count > 0 ? stdWeapon.damage_dice.dice[0].size : 0;
    const isNatural = Boolean(stdWeapon.isNatural);
    return {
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
  if (base.isPlural) {
    return base.accuracy * 2;
  }
  return base.accuracy;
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

  if (weaponName === 'giant boulder') {
    return ['Thrown (90/180)'];
  }
  if (weaponName === 'spear') {
    return ['Thrown (30/60)'];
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
