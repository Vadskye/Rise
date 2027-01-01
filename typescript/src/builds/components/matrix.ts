import type {
  BuildDiagnostic,
  BuildFeatChoice,
  NormalizedBuildDraft,
} from '@src/builds/build_spec_types';
import type { RiseAttribute } from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import type { CanonicalWeaponName } from '@src/monsters/weapons';
import { checkBuildComponentCompatibility } from './compatibility';
import { composeBuildSpec, listComponentOptions } from './compose';
import { STOCK_CLASS_NAMES } from './registry';
import type { ArmorTier, BuildComponentSelection, StockClass } from './types';

export const DEFAULT_MAX_MATRIX_CELLS = 250;

export interface ComponentMatrixOptions {
  readonly classes?: readonly StockClass[];
  readonly levels: readonly number[];
  readonly focus?: readonly (readonly [RiseAttribute, RiseAttribute])[];
  readonly archetypes?: readonly (readonly ClassArchetype[])[];
  readonly bodyArmor?: readonly ArmorTier[];
  readonly shield?: readonly ArmorTier[];
  readonly weapons?: readonly (readonly CanonicalWeaponName[])[];
  readonly abilities?: readonly string[];
  readonly feats?: readonly (readonly BuildFeatChoice[])[];
  readonly maxCells?: number;
}

export interface MatrixSpecEntry {
  readonly selection: BuildComponentSelection;
  readonly draft: NormalizedBuildDraft;
  readonly warnings: readonly BuildDiagnostic[];
  readonly warningCount: number;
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

function parseFocusList(raw: string): Array<[RiseAttribute, RiseAttribute]> {
  const pairs = raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  if (pairs.length === 0) {
    throw new Error(`Invalid --focus value "${raw}". Expected e.g. "strength,constitution".`);
  }
  return pairs.map((pair) => {
    const attrs = pair
      .split(',')
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);
    if (attrs.length !== 2) {
      throw new Error(
        `Invalid focus pair "${pair}". Expected exactly two comma-separated attributes (e.g. "strength,constitution").`,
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

function parseWeaponGroups(raw: string): CanonicalWeaponName[][] {
  return raw
    .split(';')
    .map((group) => group.trim())
    .filter(Boolean)
    .map((group) =>
      group.toLowerCase() === 'none' ? [] : (parseCsvList(group) as CanonicalWeaponName[]),
    );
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

export function hasComponentMatrixFlag(flags: {
  classes?: unknown;
  focus?: unknown;
  archetypes?: unknown;
  bodyArmor?: unknown;
  shield?: unknown;
  weapons?: unknown;
  abilities?: unknown;
  feats?: unknown;
}): boolean {
  return Boolean(
    flags.classes !== undefined ||
    flags.focus !== undefined ||
    flags.archetypes !== undefined ||
    flags.bodyArmor !== undefined ||
    flags.shield !== undefined ||
    flags.weapons !== undefined ||
    flags.abilities !== undefined ||
    flags.feats !== undefined,
  );
}

export function parseComponentMatrixFlags(
  flags: {
    classes?: string;
    focus?: string;
    archetypes?: string;
    bodyArmor?: string;
    shield?: string;
    weapons?: string;
    abilities?: string;
    feats?: string;
    maxCells?: number;
  },
  levels: readonly number[],
): ComponentMatrixOptions {
  const classes = flags.classes
    ? (parseCsvList(flags.classes).map((c) => c.toLowerCase()) as StockClass[])
    : undefined;
  if (classes) {
    for (const cls of classes) {
      if (!STOCK_CLASS_NAMES.includes(cls)) {
        throw new Error(
          `Unknown class "${cls}" in --classes. Expected one of: ${STOCK_CLASS_NAMES.join(', ')}.`,
        );
      }
    }
  }

  return {
    classes,
    levels,
    focus: flags.focus ? parseFocusList(flags.focus) : undefined,
    archetypes: flags.archetypes
      ? parseCsvList(flags.archetypes).map(parseArchetypeTuple)
      : undefined,
    bodyArmor: flags.bodyArmor ? (parseCsvList(flags.bodyArmor) as ArmorTier[]) : undefined,
    shield: flags.shield ? (parseCsvList(flags.shield) as ArmorTier[]) : undefined,
    weapons: flags.weapons ? parseWeaponGroups(flags.weapons) : undefined,
    abilities: flags.abilities ? parseCsvList(flags.abilities) : undefined,
    feats: flags.feats ? parseFeatGroups(flags.feats) : undefined,
    maxCells: flags.maxCells,
  };
}

function buildMatrixDisplayName(selection: BuildComponentSelection): string {
  const parts = [
    selection.baseClass.charAt(0).toUpperCase() + selection.baseClass.slice(1),
    selection.focus ? `${selection.focus[0]}/${selection.focus[1]}` : '',
    selection.archetypes && selection.archetypes.length > 0 ? selection.archetypes.join('+') : '',
    selection.bodyArmor ? `armor:${selection.bodyArmor}` : '',
    selection.shield ? `shield:${selection.shield}` : '',
    selection.weapons ? `wpn:${selection.weapons.join('+') || 'none'}` : '',
    selection.abilities ? `ab:${selection.abilities}` : '',
  ].filter(Boolean);
  return parts.join(' | ');
}

/**
 * Expands the Cartesian product of requested component axes into composed build drafts,
 * enforcing `maxCells` (default `250`).
 */
export function expandComponentMatrix(options: ComponentMatrixOptions): MatrixSpecEntry[] {
  const maxCells = options.maxCells ?? DEFAULT_MAX_MATRIX_CELLS;
  if (!Number.isInteger(maxCells) || maxCells <= 0) {
    throw new Error(`maxCells must be a positive integer, received ${String(maxCells)}.`);
  }

  const classes = options.classes ?? STOCK_CLASS_NAMES;
  const levels = options.levels;
  const focusAxes: Array<readonly [RiseAttribute, RiseAttribute] | undefined> = options.focus
    ? [...options.focus]
    : [undefined];
  const archetypeAxes: Array<readonly ClassArchetype[] | undefined> = options.archetypes
    ? [...options.archetypes]
    : [undefined];
  const bodyArmorAxes: Array<ArmorTier | undefined> = options.bodyArmor
    ? [...options.bodyArmor]
    : [undefined];
  const shieldAxes: Array<ArmorTier | undefined> = options.shield
    ? [...options.shield]
    : [undefined];
  const weaponAxes: Array<readonly CanonicalWeaponName[] | undefined> = options.weapons
    ? [...options.weapons]
    : [undefined];
  const abilityAxes: Array<string | undefined> = options.abilities
    ? [...options.abilities]
    : [undefined];
  const featAxes: Array<readonly BuildFeatChoice[] | undefined> = options.feats
    ? [...options.feats]
    : [undefined];

  const totalCells =
    classes.length *
    levels.length *
    focusAxes.length *
    archetypeAxes.length *
    bodyArmorAxes.length *
    shieldAxes.length *
    weaponAxes.length *
    abilityAxes.length *
    featAxes.length;

  if (totalCells > maxCells) {
    throw new Error(
      `Component matrix expands to ${totalCells} cells, exceeding --max-cells (${maxCells}). Narrow an axis or raise --max-cells.`,
    );
  }

  const entries: MatrixSpecEntry[] = [];
  for (const baseClass of classes) {
    for (const level of levels) {
      for (const focus of focusAxes) {
        for (const archetypes of archetypeAxes) {
          for (const bodyArmor of bodyArmorAxes) {
            for (const shield of shieldAxes) {
              for (const weapons of weaponAxes) {
                for (const abilities of abilityAxes) {
                  for (const feats of featAxes) {
                    const baseSelection: BuildComponentSelection = {
                      baseClass,
                      level,
                      ...(focus ? { focus } : {}),
                      ...(archetypes ? { archetypes } : {}),
                      ...(bodyArmor ? { bodyArmor } : {}),
                      ...(shield ? { shield } : {}),
                      ...(weapons ? { weapons } : {}),
                      ...(abilities ? { abilities } : {}),
                      ...(feats ? { feats } : {}),
                    };
                    const selection: BuildComponentSelection = {
                      ...baseSelection,
                      name: buildMatrixDisplayName(baseSelection),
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
