export const PLURAL_WEAPONS = {
  claws: 'claw',
  smallswords: 'smallsword',
  talons: 'talon',
  darts: 'dart',
  fists: 'fist',
} as const satisfies Readonly<Record<string, string>>;

const PLURAL_WEAPONS_LOOKUP: Readonly<Record<string, string>> = PLURAL_WEAPONS;

export function toSingularWeaponName(name: string): string {
  const lower = name.trim().toLowerCase();
  return PLURAL_WEAPONS_LOOKUP[lower] ?? lower;
}

export function expandPluralWeapon(name: string): string[] {
  const lower = name.trim().toLowerCase();
  const singular = PLURAL_WEAPONS_LOOKUP[lower];
  return singular ? [singular, singular] : [lower];
}
