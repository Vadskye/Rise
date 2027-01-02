import type {
  RiseAlignment,
  RiseAttribute,
  RiseCreatureOrigin,
  RiseCreatureType,
  RiseSize,
} from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import type { ArmorUsageClass } from '@src/equipment/armor';
import type { CanonicalWeaponName } from '@src/monsters/weapons';
import type { BuildFeatChoice } from '@src/builds/build_spec_types';

export type StockClass =
  | 'barbarian'
  | 'cleric'
  | 'druid'
  | 'fighter'
  | 'monk'
  | 'paladin'
  | 'ranger'
  | 'rogue'
  | 'sorcerer'
  | 'votive'
  | 'wizard';

export type ArmorTier = 'none' | ArmorUsageClass; // 'none' | 'light' | 'medium' | 'heavy'

export interface BuildComponentSelection {
  readonly baseClass: StockClass;
  readonly level: number; // Integer 1..21
  readonly focusAttributes?: readonly [RiseAttribute, RiseAttribute]; // Two distinct attributes; defaults to class stock pair
  readonly archetypes?: readonly ClassArchetype[]; // Length 0..3; padded from standardArchetypes (or 'Blank' when isolateArchetypes)
  readonly isolateArchetypes?: boolean; // When true, pad unused archetype slots with 'Blank' instead of standardArchetypes
  readonly bodyArmor?: ArmorTier; // Defaults to class stock tier
  readonly shield?: ArmorTier; // Defaults to class stock tier
  readonly weapons?: readonly CanonicalWeaponName[]; // Direct canonical weapon names (includes PLURAL_WEAPONS keys)
  readonly weaponGroup?: string; // Optional weapon group label (e.g. 'Axes') for display naming
  readonly abilities?: string; // Mystic sphere name, combat style name, 'generic_spells', or 'none'
  readonly feats?: readonly BuildFeatChoice[]; // Optional 6th slot; defaults to []
  readonly name?: string;
}

export interface StockClassPreset {
  readonly baseClass: StockClass;
  readonly alignment: RiseAlignment;
  readonly size: RiseSize;
  readonly origin: RiseCreatureOrigin;
  readonly creatureTypes: readonly RiseCreatureType[];
  readonly standardArchetypes: readonly [
    ClassArchetype,
    ClassArchetype,
    ClassArchetype,
    ClassArchetype,
    ClassArchetype,
  ];
  readonly defaultFocus: readonly [RiseAttribute, RiseAttribute];
  readonly defaultBodyArmor: ArmorTier;
  readonly defaultShield: ArmorTier;
  readonly defaultWeapons: readonly CanonicalWeaponName[];
  readonly defaultAbilities: string; // Sphere/style name or 'generic_spells'
}
