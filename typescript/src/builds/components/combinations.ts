import type {
  BuildDiagnostic,
  BuildFeatChoice,
  NormalizedBuildDraft,
} from '@src/builds/build_spec_types';
import type { RiseAttribute } from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { WEAPONS_DATA } from '@src/generated/weapons.generated';
import { isWeapon, type CanonicalWeaponName } from '@src/monsters/weapons';
import { checkBuildComponentCompatibility } from './compatibility';
import { composeBuildSpec, listComponentOptions } from './compose';
import { STOCK_CLASS_NAMES, STOCK_CLASS_PRESETS } from './registry';
import type { ArmorTier, BuildComponentSelection, StockClass } from './types';

export const DEFAULT_MAX_COMBINATIONS = 250;

/**
 * Weapon loadout paired with an optional explicit group label (e.g. `'Axes'`).
 * Storing `group` on the selection itself avoids fragile WeakMap identity tracking
 * when weapon arrays are cloned or serialized.
 */
export interface WeaponLoadout {
  readonly weapons: readonly CanonicalWeaponName[];
  readonly group?: string;
}

export interface ComponentCombinationOptions {
  readonly classes?: readonly StockClass[];
  readonly levels: readonly number[];
  readonly focusAttributes?: readonly (readonly [RiseAttribute, RiseAttribute])[];
  readonly archetypes?: readonly (readonly ClassArchetype[])[] | 'all';
  readonly isolateArchetypes?: boolean;
  readonly bodyArmor?: readonly ArmorTier[];
  readonly shield?: readonly ArmorTier[];
  readonly weapons?: readonly WeaponLoadout[];
  readonly abilities?: readonly string[];
  readonly feats?: readonly (readonly BuildFeatChoice[])[];
  readonly maxCombinations?: number;
}

export interface ComponentCombinationEntry {
  readonly selection: BuildComponentSelection;
  readonly draft: NormalizedBuildDraft;
  readonly warnings: readonly BuildDiagnostic[];
  readonly warningCount: number;
}

export function getAllAttributePairs(): Array<[RiseAttribute, RiseAttribute]> {
  const attrs = listComponentOptions().focusAttributes;
  const pairs: Array<[RiseAttribute, RiseAttribute]> = [];
  for (let i = 0; i < attrs.length; i++) {
    for (let j = i + 1; j < attrs.length; j++) {
      pairs.push([attrs[i], attrs[j]]);
    }
  }
  return pairs;
}

export function getAllArchetypeCombinations(baseClass: StockClass): ClassArchetype[][] {
  const archs = STOCK_CLASS_PRESETS[baseClass].standardArchetypes;
  const combos: ClassArchetype[][] = [];
  for (let i = 0; i < archs.length; i++) {
    for (let j = i + 1; j < archs.length; j++) {
      for (let k = j + 1; k < archs.length; k++) {
        combos.push([archs[i], archs[j], archs[k]]);
      }
    }
  }
  return combos;
}

export function getAllWeaponGroupLoadouts(): Array<Required<WeaponLoadout>> {
  const byGroup = new Map<string, CanonicalWeaponName[]>();
  for (const weapon of WEAPONS_DATA) {
    if (weapon.damageDice === null || !isWeapon(weapon.id) || weapon.isExotic) {
      continue;
    }
    const isLight = weapon.tags.includes('Light');
    const id = weapon.id as CanonicalWeaponName;
    for (const group of weapon.groups) {
      let list = byGroup.get(group);
      if (!list) {
        list = [];
        byGroup.set(group, list);
      }
      list.push(id);
      if (isLight) {
        list.push(id);
      }
    }
  }
  return [...byGroup.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([group, weapons]) => ({ group, weapons }));
}

function normalizeWeaponGroupKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Resolves a single weapon group name (case- and punctuation-insensitive, also
 * accepting shorthand without a trailing `"weapons"` suffix such as `"clublike"`
 * for `"Club-like weapons"`). Exact normalized matches take precedence over
 * suffix-stripped matches so `"armor"` resolves to `"Armor"` rather than
 * `"Armor weapons"`.
 */
export function resolveWeaponGroupLoadout(name: string): Required<WeaponLoadout> | undefined {
  const key = normalizeWeaponGroupKey(name);
  if (!key) {
    return undefined;
  }
  const loadouts = getAllWeaponGroupLoadouts();
  const exact = loadouts.find((loadout) => normalizeWeaponGroupKey(loadout.group) === key);
  if (exact) {
    return exact;
  }
  return loadouts.find((loadout) => {
    const groupKey = normalizeWeaponGroupKey(loadout.group);
    return groupKey.endsWith('weapons') && groupKey.slice(0, -'weapons'.length) === key;
  });
}

export function getAllAbilitySources(): string[] {
  const opts = listComponentOptions();
  return [...opts.combatStyles, ...opts.mysticSpheres, 'generic_spells'];
}

export function getAllFeatChoices(): BuildFeatChoice[][] {
  return FEATS_DATA.map((f) => [{ name: f.name }]).sort((a, b) =>
    a[0].name.localeCompare(b[0].name),
  );
}

/**
 * Expands the Cartesian product of requested component axes into composed build drafts,
 * enforcing `maxCombinations` (default `DEFAULT_MAX_COMBINATIONS`).
 */
export function expandComponentCombinations(
  options: ComponentCombinationOptions,
): ComponentCombinationEntry[] {
  const maxCombinations = options.maxCombinations ?? DEFAULT_MAX_COMBINATIONS;
  if (!Number.isInteger(maxCombinations) || maxCombinations <= 0) {
    throw new Error(
      `maxCombinations must be a positive integer, received ${String(maxCombinations)}.`,
    );
  }

  const classes = options.classes ?? STOCK_CLASS_NAMES;
  const levels = options.levels;
  const focusAxes: Array<readonly [RiseAttribute, RiseAttribute] | undefined> =
    options.focusAttributes ? [...options.focusAttributes] : [undefined];
  const archetypesPerClass = new Map<StockClass, Array<readonly ClassArchetype[] | undefined>>();
  let archetypeTotalCount = 0;
  for (const baseClass of classes) {
    const classArchAxes: Array<readonly ClassArchetype[] | undefined> =
      options.archetypes === 'all'
        ? getAllArchetypeCombinations(baseClass)
        : options.archetypes
          ? [...options.archetypes]
          : [undefined];
    archetypesPerClass.set(baseClass, classArchAxes);
    archetypeTotalCount += classArchAxes.length;
  }
  const bodyArmorAxes: Array<ArmorTier | undefined> = options.bodyArmor
    ? [...options.bodyArmor]
    : [undefined];
  const shieldAxes: Array<ArmorTier | undefined> = options.shield
    ? [...options.shield]
    : [undefined];
  const weaponAxes: Array<WeaponLoadout | undefined> = options.weapons
    ? [...options.weapons]
    : [undefined];
  const abilityAxes: Array<string | undefined> = options.abilities
    ? [...options.abilities]
    : [undefined];
  const featAxes: Array<readonly BuildFeatChoice[] | undefined> = options.feats
    ? [...options.feats]
    : [undefined];

  const totalCombinations =
    archetypeTotalCount *
    levels.length *
    focusAxes.length *
    bodyArmorAxes.length *
    shieldAxes.length *
    weaponAxes.length *
    abilityAxes.length *
    featAxes.length;

  if (totalCombinations > maxCombinations) {
    throw new Error(
      `Component combination expands to ${totalCombinations} combinations, exceeding --max-combinations (${maxCombinations}). Narrow an axis or raise --max-combinations.`,
    );
  }

  const entries: ComponentCombinationEntry[] = [];
  for (const baseClass of classes) {
    const archetypeAxes = archetypesPerClass.get(baseClass) ?? [undefined];
    for (const level of levels) {
      for (const focusAttributes of focusAxes) {
        for (const archetypes of archetypeAxes) {
          for (const bodyArmor of bodyArmorAxes) {
            for (const shield of shieldAxes) {
              for (const loadout of weaponAxes) {
                for (const abilities of abilityAxes) {
                  for (const feats of featAxes) {
                    const selection: BuildComponentSelection = {
                      baseClass,
                      level,
                      ...(focusAttributes ? { focusAttributes } : {}),
                      ...(archetypes ? { archetypes } : {}),
                      ...(options.isolateArchetypes === true ? { isolateArchetypes: true } : {}),
                      ...(bodyArmor ? { bodyArmor } : {}),
                      ...(shield ? { shield } : {}),
                      ...(loadout ? { weapons: loadout.weapons } : {}),
                      ...(loadout && loadout.group !== undefined
                        ? { weaponGroup: loadout.group }
                        : {}),
                      ...(abilities ? { abilities } : {}),
                      ...(feats ? { feats } : {}),
                    };
                    const warnings: BuildDiagnostic[] = [];
                    const draft = composeBuildSpec(selection, warnings);
                    warnings.push(...checkBuildComponentCompatibility(draft, selection));
                    entries.push({
                      selection,
                      draft,
                      warnings,
                      warningCount: warnings.length,
                    });
                  }
                }
              }
            }
          }
        }
      }
    }
  }
  return entries;
}
