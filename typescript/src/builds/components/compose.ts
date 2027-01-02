import { allCombatStyles } from '@src/abilities/combat_styles';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';
import type { ManeuverDefinition, SpellDefinition } from '@src/abilities/active_abilities';
import type {
  BuildArchetypeChoice,
  BuildAttributes,
  BuildAugmentEntry,
  BuildDiagnostic,
  NormalizedBuildDraft,
} from '@src/builds/build_spec_types';
import type { RiseAttribute } from '@src/character_sheet/rise_data';
import { getArchetypeRanks } from '@src/classes/archetypes/apply_archetypes';
import type { ClassArchetype } from '@src/classes/types';
import { ESCAPE_HATCH_REGISTRY } from '@src/compiler/escape_hatches';
import { extractAbilityUnit } from '@src/compiler/frontends';
import { compileActiveAbilityResult } from '@src/compiler/lower/action_lower';
import type { CompiledActionIR } from '@src/compiler/lower/ir';
import type { BodyArmor, Shield } from '@src/equipment/armor';
import { ARMOR_DATA } from '@src/generated/armor.generated';
import { FEATS_DATA } from '@src/generated/feats.generated';
import { isWeapon, MONSTER_WEAPONS } from '@src/monsters/weapons';
import { STANDARD_ARCHETYPE_AUGMENTS, STOCK_CLASS_NAMES, STOCK_CLASS_PRESETS } from './registry';
import type { ArmorTier, BuildComponentSelection, StockClass } from './types';

const ALL_ATTRIBUTES: readonly RiseAttribute[] = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
];

const ARMOR_TIERS: readonly ArmorTier[] = ['none', 'light', 'medium', 'heavy'];

export interface SelectedAbilitiesResult {
  readonly maneuvers: readonly string[];
  readonly spells: readonly string[];
  readonly kind: 'none' | 'generic_spells' | 'style' | 'sphere';
}

interface CompiledAbilityRecord {
  readonly name: string;
  readonly rank: number;
  readonly action: CompiledActionIR;
}

const abilitySelectionCache = new Map<string, SelectedAbilitiesResult>();
const compiledAbilityRecordCache = new Map<string, CompiledAbilityRecord>();

function formatClassLabel(baseClass: StockClass): string {
  return baseClass.charAt(0).toUpperCase() + baseClass.slice(1);
}

/**
 * Resolves the 3 ordered archetype slots for a class, preserving caller overrides
 * and padding unused slots from `preset.standardArchetypes` (or `'Blank'` when
 * `isolate` is `true`).
 */
export function resolveArchetypeTuple(
  baseClass: StockClass,
  overrides?: readonly ClassArchetype[],
  isolate?: boolean,
): [ClassArchetype, ClassArchetype, ClassArchetype] {
  const preset = STOCK_CLASS_PRESETS[baseClass];
  if (!preset) {
    throw new Error(`Unknown stock class '${String(baseClass)}'.`);
  }

  const chosen = overrides ?? [];
  if (chosen.length > 3) {
    throw new Error(
      `archetypes override for '${baseClass}' accepts at most 3 entries, received ${chosen.length}.`,
    );
  }

  const result: ClassArchetype[] = [];
  const seen = new Set<ClassArchetype>();

  for (const arch of chosen) {
    if (arch !== 'Blank' && seen.has(arch)) {
      throw new Error(`Duplicate archetype '${arch}' in archetypes override for '${baseClass}'.`);
    }
    seen.add(arch);
    result.push(arch);
  }

  if (isolate === true) {
    while (result.length < 3) {
      result.push('Blank');
    }
    return result as [ClassArchetype, ClassArchetype, ClassArchetype];
  }

  for (const fallback of preset.standardArchetypes) {
    if (result.length >= 3) {
      break;
    }
    if (!seen.has(fallback)) {
      seen.add(fallback);
      result.push(fallback);
    }
  }

  if (result.length !== 3) {
    throw new Error(`Unable to resolve 3 archetypes for stock class '${baseClass}'.`);
  }

  return result as [ClassArchetype, ClassArchetype, ClassArchetype];
}

/**
 * Selects the strongest table armor or shield for a usage tier available at the
 * character's rank (`Math.ceil(level / 3)`).
 */
export function resolveArmorByTier(
  category: 'body_armor' | 'shield',
  tier: ArmorTier,
  level: number,
): BodyArmor | Shield | undefined {
  if (tier === 'none') {
    return undefined;
  }
  const characterRank = Math.ceil(level / 3);
  const candidates = ARMOR_DATA.filter(
    (entry) =>
      entry.category === category && entry.usageClass === tier && entry.itemRank <= characterRank,
  );
  if (candidates.length === 0) {
    return undefined;
  }
  candidates.sort((a, b) => {
    if (b.itemRank !== a.itemRank) {
      return b.itemRank - a.itemRank;
    }
    if (b.defense !== a.defense) {
      return b.defense - a.defense;
    }
    if (b.durability !== a.durability) {
      return b.durability - a.durability;
    }
    return b.vitalRolls - a.vitalRolls;
  });
  return candidates[0].id as BodyArmor | Shield;
}

function compileAndCacheAbility(
  kind: 'maneuver' | 'spell',
  ability: ManeuverDefinition | SpellDefinition,
): CompiledAbilityRecord | null {
  const cacheKey = `${kind}:${ability.name.trim().toLowerCase()}`;
  const cached = compiledAbilityRecordCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  const extracted = extractAbilityUnit(kind, ability);
  if (!extracted.unit) {
    return null;
  }
  const compiled = compileActiveAbilityResult(extracted.unit, {
    escapeHatches: ESCAPE_HATCH_REGISTRY,
    rank: ability.rank,
  });
  if (!compiled.ok) {
    return null;
  }
  const record: CompiledAbilityRecord = {
    name: ability.name,
    rank: ability.rank,
    action: compiled.action,
  };
  compiledAbilityRecordCache.set(cacheKey, record);
  return record;
}

/**
 * Selects up to 3 fully compiled abilities per rank `1..maxRank` from a named
 * combat style, mystic sphere, `'generic_spells'`, or `'none'`.
 * Cached per `(abilitySource, maxRank)`.
 */
export function selectCompiledAbilities(
  abilitySource: string,
  maxRank: number,
): SelectedAbilitiesResult {
  const trimmed = abilitySource.trim();
  const normalized = trimmed.toLowerCase();
  const clampedMaxRank = Math.max(0, Math.min(Math.floor(maxRank), 7));
  const cacheKey = `${normalized}::${clampedMaxRank}`;
  const cached = abilitySelectionCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  let result: SelectedAbilitiesResult;

  if (normalized === 'none' || trimmed.length === 0) {
    result = { maneuvers: [], spells: [], kind: 'none' };
  } else if (normalized === 'generic_spells') {
    if (clampedMaxRank < 1) {
      result = { maneuvers: [], spells: [], kind: 'generic_spells' };
    } else {
      result = {
        maneuvers: [],
        spells: [
          `Armor Bolt Rank ${clampedMaxRank}`,
          `Fortitude Bolt Rank ${clampedMaxRank}`,
          `Reflex Cone Rank ${clampedMaxRank}`,
        ],
        kind: 'generic_spells',
      };
    }
  } else {
    const matchedStyle = allCombatStyles.find(
      (s) => s.name !== 'Non-Style Maneuvers' && s.name.trim().toLowerCase() === normalized,
    );
    if (matchedStyle) {
      const maneuvers: string[] = [];
      for (let rank = 1; rank <= clampedMaxRank; rank++) {
        let pickedForRank = 0;
        for (const maneuver of matchedStyle.maneuvers) {
          if (maneuver.rank !== rank) {
            continue;
          }
          const compiled = compileAndCacheAbility('maneuver', maneuver);
          if (!compiled) {
            continue;
          }
          maneuvers.push(compiled.name);
          pickedForRank++;
          if (pickedForRank >= 3) {
            break;
          }
        }
      }
      result = { maneuvers, spells: [], kind: 'style' };
    } else {
      const matchedSphere = allMysticSpheres.find(
        (s) => s.name !== 'Non-Sphere Spells' && s.name.trim().toLowerCase() === normalized,
      );
      if (!matchedSphere) {
        throw new Error(
          `Unknown ability source '${abilitySource}'. Expected 'none', 'generic_spells', a combat style name, or a mystic sphere name.`,
        );
      }
      const spells: string[] = [];
      for (let rank = 1; rank <= clampedMaxRank; rank++) {
        let pickedForRank = 0;
        for (const spell of matchedSphere.spells) {
          if (spell.rank !== rank) {
            continue;
          }
          const compiled = compileAndCacheAbility('spell', spell);
          if (!compiled) {
            continue;
          }
          spells.push(compiled.name);
          pickedForRank++;
          if (pickedForRank >= 3) {
            break;
          }
        }
      }
      result = { maneuvers: [], spells, kind: 'sphere' };
    }
  }

  abilitySelectionCache.set(cacheKey, result);
  return result;
}

function isManeuverEligibleForStandardAugment(
  augmentName: string,
  record: CompiledAbilityRecord | undefined,
): boolean {
  if (!record || record.action.kind !== 'attack') {
    return false;
  }
  if (augmentName === 'Flurry Maneuver') {
    return Boolean(record.action.options.isStrike);
  }
  return true;
}

function buildStandardAugments(
  archetypes: readonly BuildArchetypeChoice[],
  maneuvers: readonly string[],
  diagnostics?: BuildDiagnostic[],
): BuildAugmentEntry[] {
  const augments: BuildAugmentEntry[] = [];
  for (const choice of archetypes) {
    if (choice.archetype === 'Blank' || choice.rank < 2) {
      continue;
    }
    const augmentName = STANDARD_ARCHETYPE_AUGMENTS[choice.archetype];
    if (!augmentName) {
      continue;
    }
    for (const maneuverName of maneuvers) {
      const record = compiledAbilityRecordCache.get(
        `maneuver:${maneuverName.trim().toLowerCase()}`,
      );
      const rank = record?.rank;
      if (rank === undefined) {
        continue;
      }
      const unlocked =
        (choice.rank >= 2 && rank === 1) ||
        (choice.rank >= 4 && rank === 3) ||
        (choice.rank >= 6 && rank === 5);
      if (!unlocked) {
        continue;
      }
      if (!isManeuverEligibleForStandardAugment(augmentName, record)) {
        diagnostics?.push({
          severity: 'warning',
          code: 'COMPONENT_COMPATIBILITY_WARNING',
          path: 'abilities.augments',
          message: `Skipped standard augment '${augmentName}' (${choice.archetype}) for ineligible maneuver '${maneuverName}'.`,
        });
        continue;
      }
      augments.push({
        augment: augmentName,
        targetAbility: maneuverName,
        archetype: choice.archetype,
      });
    }
  }
  return augments;
}

function buildAttributes(
  focusAttributes: readonly [RiseAttribute, RiseAttribute],
  level: number,
): {
  baseAttributes: BuildAttributes;
  attributeScaling: Partial<Record<RiseAttribute, number>>;
} {
  if (focusAttributes[0] === focusAttributes[1]) {
    throw new Error(
      `focus attributes must be distinct, received ['${focusAttributes[0]}', '${focusAttributes[1]}'].`,
    );
  }
  if (
    !ALL_ATTRIBUTES.includes(focusAttributes[0]) ||
    !ALL_ATTRIBUTES.includes(focusAttributes[1])
  ) {
    throw new Error(
      `Invalid focus attributes: ['${String(focusAttributes[0])}', '${String(focusAttributes[1])}'].`,
    );
  }
  const baseAttributes: BuildAttributes = {
    strength: 1,
    dexterity: 1,
    constitution: 1,
    intelligence: 1,
    perception: 1,
    willpower: 1,
  };
  baseAttributes[focusAttributes[0]] = 3;
  baseAttributes[focusAttributes[1]] = 3;

  const scalingAmount = Math.floor((level + 3) / 6);
  const attributeScaling: Partial<Record<RiseAttribute, number>> = {};
  if (scalingAmount > 0) {
    attributeScaling[focusAttributes[0]] = scalingAmount;
    attributeScaling[focusAttributes[1]] = scalingAmount;
  }

  return { baseAttributes, attributeScaling };
}

/**
 * Deterministically composes a `NormalizedBuildDraft` from orthogonal build components.
 */
export function composeBuildSpec(
  selection: BuildComponentSelection,
  diagnostics?: BuildDiagnostic[],
): NormalizedBuildDraft {
  const preset = STOCK_CLASS_PRESETS[selection.baseClass];
  if (!preset) {
    throw new Error(`Unknown stock class '${String(selection.baseClass)}'.`);
  }
  if (!Number.isInteger(selection.level) || selection.level < 1 || selection.level > 21) {
    throw new Error(
      `level must be an integer between 1 and 21, received ${String(selection.level)}.`,
    );
  }

  const focusAttributes = selection.focusAttributes ?? preset.defaultFocus;
  const { baseAttributes, attributeScaling } = buildAttributes(focusAttributes, selection.level);

  const archetypeTuple = resolveArchetypeTuple(
    selection.baseClass,
    selection.archetypes,
    selection.isolateArchetypes,
  );
  const archetypeRanks = getArchetypeRanks(selection.level);
  const archetypes: BuildArchetypeChoice[] = archetypeTuple.map((archetype, idx) => ({
    archetype,
    rank: archetypeRanks[idx],
  }));

  const bodyArmorTier = selection.bodyArmor ?? preset.defaultBodyArmor;
  const shieldTier = selection.shield ?? preset.defaultShield;
  if (!ARMOR_TIERS.includes(bodyArmorTier)) {
    throw new Error(`Invalid bodyArmor tier '${String(bodyArmorTier)}'.`);
  }
  if (!ARMOR_TIERS.includes(shieldTier)) {
    throw new Error(`Invalid shield tier '${String(shieldTier)}'.`);
  }

  const bodyArmor = resolveArmorByTier('body_armor', bodyArmorTier, selection.level) as
    | BodyArmor
    | undefined;
  const shield = resolveArmorByTier('shield', shieldTier, selection.level) as Shield | undefined;

  const weapons = [...(selection.weapons ?? preset.defaultWeapons)];
  for (const weaponName of weapons) {
    if (!isWeapon(weaponName)) {
      throw new Error(`Unknown weapon '${weaponName}'.`);
    }
  }

  const abilitySource = selection.abilities ?? preset.defaultAbilities;
  const selectedAbilities = selectCompiledAbilities(abilitySource, archetypeRanks[0]);
  const maneuvers = [...selectedAbilities.maneuvers];
  const spells = [...selectedAbilities.spells];
  const augments = buildStandardAugments(archetypes, maneuvers, diagnostics);

  return {
    schemaVersion: 1,
    name: selection.name ?? `Level ${selection.level} ${formatClassLabel(selection.baseClass)}`,
    source: 'stock',
    identity: {
      baseClass: selection.baseClass,
      level: selection.level,
      size: preset.size,
      alignment: preset.alignment,
      origin: preset.origin,
      creatureTypes: [...preset.creatureTypes],
    },
    baseAttributes,
    attributeScaling,
    archetypes,
    feats: [...(selection.feats ?? [])],
    equipment: {
      ...(bodyArmor ? { bodyArmor } : {}),
      ...(shield ? { shield } : {}),
      weapons,
    },
    abilities: {
      maneuvers,
      spells,
      ...(augments.length > 0 ? { augments } : {}),
    },
  };
}

export function listComponentOptions() {
  return {
    classes: [...STOCK_CLASS_NAMES],
    focusAttributes: [...ALL_ATTRIBUTES],
    armorTiers: [...ARMOR_TIERS],
    combatStyles: allCombatStyles
      .filter((s) => s.name !== 'Non-Style Maneuvers')
      .map((s) => s.name),
    mysticSpheres: allMysticSpheres
      .filter((s) => s.name !== 'Non-Sphere Spells')
      .map((s) => s.name),
    standardArchetypeAugments: { ...STANDARD_ARCHETYPE_AUGMENTS },
    weapons: [...MONSTER_WEAPONS].sort(),
    feats: FEATS_DATA.map((f) => f.name).sort(),
  };
}
