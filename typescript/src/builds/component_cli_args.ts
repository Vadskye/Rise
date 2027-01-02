import type { BuildCombatState, BuildFeatChoice } from '@src/builds/build_spec_types';
import {
  DEFAULT_MAX_COMBINATIONS,
  expandComponentCombinations,
  getAllAbilitySources,
  getAllAttributePairs,
  getAllFeatChoices,
  getAllWeaponGroupLoadouts,
  resolveWeaponGroupLoadout,
  type ComponentCombinationEntry,
  type ComponentCombinationOptions,
  type WeaponLoadout,
} from '@src/builds/components/combinations';
import { listComponentOptions } from '@src/builds/components/compose';
import { STOCK_CLASS_NAMES } from '@src/builds/components/registry';
import type { ArmorTier, StockClass } from '@src/builds/components/types';
import type { RiseAttribute } from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import type { Command } from 'commander';
import type { CanonicalWeaponName } from '@src/monsters/weapons';

export interface ComponentCliFlagValues {
  classes?: string;
  attributes?: string;
  archetypes?: string;
  isolateArchetypes?: boolean;
  bodyArmor?: string;
  shield?: string;
  weapons?: string;
  abilities?: string;
  feats?: string;
  maxCombinations?: number;
}

export function registerComponentCliOptions(program: Command): Command {
  return program
    .option(
      '-l, --level <csv>',
      'Level (or comma-separated levels) for component builds or benchmarks',
    )
    .option('--levels <csv>', 'Alias for --level: comma-separated levels')
    .option(
      '--class <csv>',
      'Stock class (or comma-separated classes) for component combinations, or "all"',
    )
    .option('--classes <csv>', 'Alias for --class: comma-separated stock classes, or "all"')
    .option(
      '--attribute <pairs>',
      'Attribute focus pair(s) e.g. "strength,constitution;dexterity,willpower", or "all"',
    )
    .option('--attributes <pairs>', 'Alias for --attribute: attribute focus pairs, or "all"')
    .option('--archetype <csv>', 'Archetype tuple(s) (default, A, A+B, A+B+C), or "all"')
    .option('--archetypes <csv>', 'Alias for --archetype: archetype tuples, or "all"')
    .option(
      '--isolate-archetypes',
      'Pad unused archetype slots with Blank instead of class defaults',
      false,
    )
    .option('--body-armor <csv>', 'Body armor tiers (none,light,medium,heavy), or "all"')
    .option('--shield <csv>', 'Shield tiers (none,light,medium,heavy), or "all"')
    .option(
      '--weapon <groups>',
      'Weapon loadout(s) or group name(s) separated by ";" (e.g. "clublike", "axes;none", "greataxe;handaxe,dagger"), or "all"',
    )
    .option(
      '--weapons <groups>',
      'Alias for --weapon: weapon loadouts or group names separated by ";", or "all"',
    )
    .option(
      '--ability <csv>',
      'Combat style, mystic sphere, generic_spells, none (comma-separated), or "all"',
    )
    .option('--abilities <csv>', 'Alias for --ability: comma-separated ability sources, or "all"')
    .option('--feat <groups>', 'Feat group(s) separated by ";"')
    .option('--feats <groups>', 'Alias for --feat: feat groups separated by ";"')
    .option('--list-components', 'Print available composable build components and exit', false)
    .option(
      '--max-combinations <n>',
      'Maximum allowed component combination expansions',
      String(DEFAULT_MAX_COMBINATIONS),
    );
}

function resolveAliasFlag(
  program: Record<string, unknown>,
  singularKey: string,
  pluralKey: string,
  singularFlag: string,
  pluralFlag: string,
): string | undefined {
  const singularVal = program[singularKey];
  const pluralVal = program[pluralKey];
  if (singularVal !== undefined && pluralVal !== undefined) {
    throw new Error(`Cannot specify both ${singularFlag} and ${pluralFlag}.`);
  }
  const value = pluralVal !== undefined ? pluralVal : singularVal;
  return value !== undefined ? String(value) : undefined;
}

export function resolveLevelsFromCli(program: Record<string, unknown>): number[] | undefined {
  const raw = resolveAliasFlag(program, 'level', 'levels', '--level', '--levels');
  return raw !== undefined ? parseLevelsCsv(raw) : undefined;
}

export function extractComponentCliFlags(program: Record<string, unknown>): ComponentCliFlagValues {
  const maxCombinations =
    program.maxCombinations !== undefined
      ? parsePositiveInt(String(program.maxCombinations), '--max-combinations')
      : undefined;
  return {
    classes: resolveAliasFlag(program, 'class', 'classes', '--class', '--classes'),
    attributes: resolveAliasFlag(program, 'attribute', 'attributes', '--attribute', '--attributes'),
    archetypes: resolveAliasFlag(program, 'archetype', 'archetypes', '--archetype', '--archetypes'),
    isolateArchetypes: program.isolateArchetypes === true ? true : undefined,
    bodyArmor: program.bodyArmor !== undefined ? String(program.bodyArmor) : undefined,
    shield: program.shield !== undefined ? String(program.shield) : undefined,
    weapons: resolveAliasFlag(program, 'weapon', 'weapons', '--weapon', '--weapons'),
    abilities: resolveAliasFlag(program, 'ability', 'abilities', '--ability', '--abilities'),
    feats: resolveAliasFlag(program, 'feat', 'feats', '--feat', '--feats'),
    maxCombinations,
  };
}

export function resolveComponentSelectionsFromCli(
  program: Record<string, unknown>,
  levels: readonly number[],
): ComponentCombinationEntry[] | undefined {
  const flags = extractComponentCliFlags(program);
  if (!hasComponentCombinationFlag(flags)) {
    return undefined;
  }
  return expandComponentCombinations(parseComponentCombinationFlags(flags, levels));
}

/**
 * Parses a single archetype tuple token:
 * - `'default'` or `''` -> `[]`
 * - `'A'` -> `['A']`
 * - `'A+B'` -> `['A', 'B']`
 * - `'A+B+C'` -> `['A', 'B', 'C']`
 */
export function parseArchetypeTuple(raw: string): ClassArchetype[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'default') {
    return [];
  }
  const parts = trimmed
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 3) {
    throw new Error(
      `Invalid archetype tuple "${raw}": expected at most 3 archetypes separated by '+'.`,
    );
  }
  return parts as ClassArchetype[];
}

function parseAttributesList(raw: string): Array<[RiseAttribute, RiseAttribute]> {
  const pairs = raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  if (pairs.length === 0) {
    throw new Error(`Invalid --attributes value "${raw}". Expected e.g. "strength,constitution".`);
  }
  return pairs.map((pair) => {
    const attrs = pair
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);
    if (attrs.length !== 2) {
      throw new Error(
        `Invalid attribute pair "${pair}". Expected exactly two comma-separated attributes (e.g. "strength,constitution").`,
      );
    }
    return [attrs[0] as RiseAttribute, attrs[1] as RiseAttribute];
  });
}

function parseCsvList(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseWeaponGroups(raw: string): WeaponLoadout[] {
  return raw
    .split(';')
    .map((group) => group.trim())
    .filter(Boolean)
    .map((group) => {
      if (group.toLowerCase() === 'none') {
        return { weapons: [] };
      }
      const matchedGroup = resolveWeaponGroupLoadout(group);
      if (matchedGroup) {
        return matchedGroup;
      }
      return {
        weapons: parseCsvList(group) as CanonicalWeaponName[],
      };
    });
}

function parseFeatGroups(raw: string): BuildFeatChoice[][] {
  return raw
    .split(';')
    .map((group) => group.trim())
    .filter(Boolean)
    .map((group) =>
      group.toLowerCase() === 'none' ? [] : parseCsvList(group).map((name) => ({ name })),
    );
}

function isAllToken(raw: string): boolean {
  return raw.trim().toLowerCase() === 'all';
}

export function hasComponentCombinationFlag(flags: {
  classes?: unknown;
  attributes?: unknown;
  archetypes?: unknown;
  bodyArmor?: unknown;
  shield?: unknown;
  weapons?: unknown;
  abilities?: unknown;
  feats?: unknown;
}): boolean {
  return Boolean(
    flags.classes !== undefined ||
    flags.attributes !== undefined ||
    flags.archetypes !== undefined ||
    flags.bodyArmor !== undefined ||
    flags.shield !== undefined ||
    flags.weapons !== undefined ||
    flags.abilities !== undefined ||
    flags.feats !== undefined,
  );
}

export function parseComponentCombinationFlags(
  flags: ComponentCliFlagValues,
  levels: readonly number[],
): ComponentCombinationOptions {
  const classes =
    flags.classes !== undefined
      ? isAllToken(flags.classes)
        ? [...STOCK_CLASS_NAMES]
        : (parseCsvList(flags.classes).map((c) => c.toLowerCase()) as StockClass[])
      : undefined;
  if (classes) {
    for (const cls of classes) {
      if (!STOCK_CLASS_NAMES.includes(cls)) {
        throw new Error(
          `Unknown class "${cls}" in --classes. Expected one of: ${STOCK_CLASS_NAMES.join(', ')}, or "all".`,
        );
      }
    }
  }

  const allArmorTiers = listComponentOptions().armorTiers;

  return {
    classes,
    levels,
    focusAttributes:
      flags.attributes !== undefined
        ? isAllToken(flags.attributes)
          ? getAllAttributePairs()
          : parseAttributesList(flags.attributes)
        : undefined,
    archetypes:
      flags.archetypes !== undefined
        ? isAllToken(flags.archetypes)
          ? 'all'
          : parseCsvList(flags.archetypes).map(parseArchetypeTuple)
        : undefined,
    isolateArchetypes: flags.isolateArchetypes === true ? true : undefined,
    bodyArmor:
      flags.bodyArmor !== undefined
        ? isAllToken(flags.bodyArmor)
          ? [...allArmorTiers]
          : (parseCsvList(flags.bodyArmor) as ArmorTier[])
        : undefined,
    shield:
      flags.shield !== undefined
        ? isAllToken(flags.shield)
          ? [...allArmorTiers]
          : (parseCsvList(flags.shield) as ArmorTier[])
        : undefined,
    weapons:
      flags.weapons !== undefined
        ? isAllToken(flags.weapons)
          ? getAllWeaponGroupLoadouts()
          : parseWeaponGroups(flags.weapons)
        : undefined,
    abilities:
      flags.abilities !== undefined
        ? isAllToken(flags.abilities)
          ? getAllAbilitySources()
          : parseCsvList(flags.abilities)
        : undefined,
    feats:
      flags.feats !== undefined
        ? isAllToken(flags.feats)
          ? getAllFeatChoices()
          : parseFeatGroups(flags.feats)
        : undefined,
    maxCombinations: flags.maxCombinations,
  };
}

export function formatComponentList(): string {
  const opts = listComponentOptions();
  const weaponGroups = getAllWeaponGroupLoadouts().map((entry) => entry.group);
  return [
    '# Available Composable Build Components',
    '',
    `- Classes (${opts.classes.length}): ${opts.classes.join(', ')}`,
    `- Focus attributes: ${opts.focusAttributes.join(', ')} (pair as attr1,attr2; separate multiple pairs with ';')`,
    `- Armor / shield tiers: ${opts.armorTiers.join(', ')}`,
    `- Combat styles (${opts.combatStyles.length}): ${opts.combatStyles.join(', ')}`,
    `- Mystic spheres (${opts.mysticSpheres.length}): ${opts.mysticSpheres.join(', ')}`,
    `- Special ability modes: generic_spells, none`,
    `- Standard archetype augments: ${Object.entries(opts.standardArchetypeAugments)
      .map(([arch, aug]) => `${arch}=${aug}`)
      .join(', ')}`,
    `- Weapon groups (${weaponGroups.length}): ${weaponGroups.join(', ')}`,
    `- Weapons (${opts.weapons.length}): ${opts.weapons.join(', ')}`,
    `- Feats (${opts.feats.length}): ${opts.feats.join(', ')}`,
  ].join('\n');
}

export function parseLevelsCsv(value: string): number[] {
  const levels = value
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  if (levels.length === 0) {
    throw new Error(`Invalid --levels value: "${value}". Expected comma-separated integers.`);
  }
  return levels;
}

export function parsePositiveInt(value: string, flagName: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${flagName} value: "${value}". Expected a positive integer.`);
  }
  return parsed;
}

export function parseCombatState(raw: string): BuildCombatState {
  const trimmed = raw.trim();
  if (trimmed !== 'baseline' && trimmed !== 'in_combat') {
    throw new Error(`Invalid --combat-state "${trimmed}". Expected "baseline" or "in_combat".`);
  }
  return trimmed;
}
