export const PLURAL_WEAPONS: Readonly<Record<string, string>> = {
  claws: 'claw',
  smallswords: 'smallsword',
  talons: 'talon',
  darts: 'dart',
  fists: 'fist',
};

export function toSingularWeaponName(name: string): string {
  const lower = name.trim().toLowerCase();
  return PLURAL_WEAPONS[lower] ?? lower;
}

export function expandPluralWeapon(name: string): string[] {
  const lower = name.trim().toLowerCase();
  const singular = PLURAL_WEAPONS[lower];
  return singular ? [singular, singular] : [lower];
}
