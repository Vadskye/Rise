import type { BuildFeatChoice } from '@src/builds/build_spec_types';
import {
  DEFAULT_MAX_COMBINATIONS,
  expandComponentCombinations,
  getAllAbilitySources,
  getAllAttributePairs,
  getAllWeaponGroupLoadouts,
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
  bodyArmor?: string;
  shield?: string;
  weapons?: string;
  abilities?: string;
  feats?: string;
  maxCombinations?: number;
}

export function registerComponentCliOptions(program: Command): Command {
  return program
    .option('--levels <csv>', 'Comma-separated levels for component builds or benchmarks')
    .option('--classes <csv>', 'Comma-separated stock classes for component combinations, or "all"')
    .option(
      '--attributes <pairs>',
      'Attribute focus pairs e.g. "strength,constitution;dexterity,willpower", or "all"',
    )
    .option('--archetypes <csv>', 'Archetype tuples (default, A, A+B, A+B+C), or "all"')
    .option('--body-armor <csv>', 'Body armor tiers (none,light,medium,heavy), or "all"')
    .option('--shield <csv>', 'Shield tiers (none,light,medium,heavy), or "all"')
    .option('--weapons <groups>', 'Weapon groups separated by ";" (e.g. "greataxe;none"), or "all"')
    .option(
      '--abilities <csv>',
      'Comma-separated combat styles, mystic spheres, generic_spells, none, or "all"',
    )
    .option('--feats <groups>', 'Feat groups separated by ";"')
    .option('--list-components', 'Print available composable build components and exit', false)
    .option(
      '--max-combinations <n>',
      'Maximum allowed component combination expansions',
      String(DEFAULT_MAX_COMBINATIONS),
    );
}

export function extractComponentCliFlags(program: Record<string, unknown>): ComponentCliFlagValues {
  const maxCombinations =
    program.maxCombinations !== undefined
      ? parsePositiveInt(String(program.maxCombinations), '--max-combinations')
      : undefined;
  return {
    classes: program.classes !== undefined ? String(program.classes) : undefined,
    attributes: program.attributes !== undefined ? String(program.attributes) : undefined,
    archetypes: program.archetypes !== undefined ? String(program.archetypes) : undefined,
    bodyArmor: program.bodyArmor !== undefined ? String(program.bodyArmor) : undefined,
    shield: program.shield !== undefined ? String(program.shield) : undefined,
    weapons: program.weapons !== undefined ? String(program.weapons) : undefined,
    abilities: program.abilities !== undefined ? String(program.abilities) : undefined,
    feats: program.feats !== undefined ? String(program.feats) : undefined,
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
    .map((group) => ({
      weapons: group.toLowerCase() === 'none' ? [] : (parseCsvList(group) as CanonicalWeaponName[]),
    }));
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
  if (flags.feats !== undefined && isAllToken(flags.feats)) {
    throw new Error(
      '--feats "all" is not supported because feats do not yet have a registered component list.',
    );
  }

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
    feats: flags.feats ? parseFeatGroups(flags.feats) : undefined,
    maxCombinations: flags.maxCombinations,
  };
}

export function formatComponentList(): string {
  const opts = listComponentOptions();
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
    `- Weapons (${opts.weapons.length}): ${opts.weapons.join(', ')}`,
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
