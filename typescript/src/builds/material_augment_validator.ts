import { splitParheadSections } from '@src/compiler/frontends';
import { MANEUVER_AUGMENT_TITLES, SPELL_AUGMENT_TITLES } from '@src/compiler/parser/augment_parser';
import {
  DRAGON_TYPES_DATA,
  MATERIALS_DATA,
  type DragonTypeRecord,
  type MaterialRecord,
} from '@src/generated/materials.generated';
import { isHeavyWeapon } from '@src/monsters/weapons';
import { lookupManeuver, lookupSpell } from './ability_index';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type { BuildDiagnostic } from './build_spec_types';
import {
  addBuildError,
  addBuildWarning,
  isFiniteNumber,
  isPlainObject,
} from './build_validation_utils';

let materialByLower: Map<string, MaterialRecord> | null = null;
let dragonTypeByLower: Map<string, DragonTypeRecord> | null = null;
let maneuverAugmentByLower: Map<string, string> | null = null;
let spellAugmentByLower: Map<string, string> | null = null;
let archetypeAugmentNamesByKey: Map<string, Set<string>> | null = null;

function ensureMaterialMap(): Map<string, MaterialRecord> {
  if (!materialByLower) {
    materialByLower = new Map();
    for (const record of MATERIALS_DATA) {
      materialByLower.set(record.id.toLowerCase(), record);
      materialByLower.set(record.name.toLowerCase(), record);
      materialByLower.set(record.rawTitle.toLowerCase(), record);
    }
  }
  return materialByLower;
}

function ensureDragonTypeMap(): Map<string, DragonTypeRecord> {
  if (!dragonTypeByLower) {
    dragonTypeByLower = new Map();
    for (const record of DRAGON_TYPES_DATA) {
      dragonTypeByLower.set(record.dragon.toLowerCase(), record);
    }
  }
  return dragonTypeByLower;
}

function ensureAugmentMaps(): {
  maneuvers: Map<string, string>;
  spells: Map<string, string>;
} {
  if (!maneuverAugmentByLower || !spellAugmentByLower) {
    maneuverAugmentByLower = new Map();
    for (const title of MANEUVER_AUGMENT_TITLES) {
      maneuverAugmentByLower.set(title.toLowerCase(), title);
    }
    spellAugmentByLower = new Map();
    for (const title of SPELL_AUGMENT_TITLES) {
      spellAugmentByLower.set(title.toLowerCase(), title);
    }
  }
  return { maneuvers: maneuverAugmentByLower, spells: spellAugmentByLower };
}

function ensureArchetypeAugmentNames(): Map<string, Set<string>> {
  if (!archetypeAugmentNamesByKey) {
    archetypeAugmentNamesByKey = new Map();
    for (const [key, entry] of Object.entries(ARCHETYPE_REGISTRY)) {
      const names = new Set<string>();
      for (const ability of entry.getRankAbilities()) {
        names.add(ability.name.toLowerCase());
        for (const section of splitParheadSections(ability.description)) {
          names.add(section.title.toLowerCase());
        }
      }
      archetypeAugmentNamesByKey.set(key, names);
    }
  }
  return archetypeAugmentNamesByKey;
}

export function lookupMaterial(raw: string): MaterialRecord | null {
  return ensureMaterialMap().get(raw.trim().toLowerCase()) ?? null;
}

export function lookupDragonType(raw: string): DragonTypeRecord | null {
  return ensureDragonTypeMap().get(raw.trim().toLowerCase()) ?? null;
}

function getCharacterStrength(normalized: Record<string, unknown>): number | null {
  if (!isPlainObject(normalized.baseAttributes)) {
    return null;
  }
  const baseStr = normalized.baseAttributes.strength;
  if (!isFiniteNumber(baseStr)) {
    return null;
  }
  let scalingStr = 0;
  if (isPlainObject(normalized.attributeScaling)) {
    const rawScaling = normalized.attributeScaling.strength;
    if (isFiniteNumber(rawScaling)) {
      scalingStr = rawScaling;
    }
  }
  return baseStr + scalingStr;
}

export function validateSpecialMaterials(
  normalized: Record<string, unknown>,
  diagnostics: BuildDiagnostic[],
): void {
  if (!isPlainObject(normalized.equipment)) {
    return;
  }
  const { specialMaterials, weapons } = normalized.equipment;
  if (!Array.isArray(specialMaterials)) {
    return;
  }

  const weaponList = Array.isArray(weapons) ? weapons : [];
  const characterStrength = getCharacterStrength(normalized);

  for (let i = 0; i < specialMaterials.length; i++) {
    const entry = specialMaterials[i];
    const entryPath = `equipment.specialMaterials[${i}]`;
    if (!isPlainObject(entry)) {
      continue;
    }

    const { weaponIndex, material, dragonType } = entry;
    if (typeof material !== 'string' || material.trim().length === 0) {
      continue;
    }

    const record = lookupMaterial(material);
    if (!record) {
      addBuildError(
        diagnostics,
        'UNKNOWN_MATERIAL',
        `${entryPath}.material`,
        `Unknown special material '${material}'.`,
      );
      continue;
    }

    const hasDragonType = typeof dragonType === 'string' && dragonType.trim().length > 0;
    if (record.requiresDragonType) {
      if (dragonType === undefined) {
        addBuildError(
          diagnostics,
          'INVALID_DRAGON_TYPE',
          `${entryPath}.dragonType`,
          `Material '${record.name}' requires a dragonType.`,
        );
      } else if (hasDragonType && !lookupDragonType(dragonType)) {
        addBuildError(
          diagnostics,
          'INVALID_DRAGON_TYPE',
          `${entryPath}.dragonType`,
          `Unknown dragonType '${dragonType}' for material '${record.name}'.`,
        );
      }
    } else if (hasDragonType) {
      addBuildWarning(
        diagnostics,
        'INVALID_DRAGON_TYPE',
        `${entryPath}.dragonType`,
        `dragonType '${dragonType}' is only valid for Dragonfang materials (ignored for '${record.name}').`,
      );
    }

    if (
      characterStrength !== null &&
      typeof weaponIndex === 'number' &&
      Number.isInteger(weaponIndex) &&
      weaponIndex >= 0 &&
      weaponIndex < weaponList.length
    ) {
      const weaponName = weaponList[weaponIndex];
      if (typeof weaponName === 'string') {
        const heavy = isHeavyWeapon(weaponName);
        const minStr = heavy ? record.minStrHeavy : record.minStrNormal;
        if (minStr !== undefined && characterStrength < minStr) {
          addBuildWarning(
            diagnostics,
            'MATERIAL_STRENGTH_WARNING',
            `${entryPath}.material`,
            `Character Strength (${characterStrength}) is below minimum Strength (${minStr}) for ${heavy ? 'Heavy ' : ''}${record.name} '${weaponName}'.`,
          );
        }
      }
    }
  }
}

export function validateAugments(
  normalized: Record<string, unknown>,
  diagnostics: BuildDiagnostic[],
): void {
  if (!isPlainObject(normalized.abilities)) {
    return;
  }
  const { augments, maneuvers, spells } = normalized.abilities;
  if (augments === undefined) {
    return;
  }
  if (!Array.isArray(augments)) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'abilities.augments',
      'abilities.augments must be an array.',
    );
    return;
  }

  const augmentMaps = ensureAugmentMaps();
  const archetypeAugments = ensureArchetypeAugmentNames();

  const maneuverTargetsLower = new Set<string>();
  if (Array.isArray(maneuvers)) {
    for (const name of maneuvers) {
      if (typeof name === 'string') {
        maneuverTargetsLower.add(name.toLowerCase());
      }
    }
  }

  const spellTargetsLower = new Set<string>();
  if (Array.isArray(spells)) {
    for (const name of spells) {
      if (typeof name === 'string') {
        spellTargetsLower.add(name.toLowerCase());
      }
    }
  }

  const archetypeRankByKey = new Map<string, number>();
  if (Array.isArray(normalized.archetypes)) {
    for (const entry of normalized.archetypes) {
      if (
        isPlainObject(entry) &&
        typeof entry.archetype === 'string' &&
        entry.archetype in ARCHETYPE_REGISTRY &&
        typeof entry.rank === 'number' &&
        Number.isInteger(entry.rank) &&
        entry.rank >= 0 &&
        entry.rank <= 7
      ) {
        archetypeRankByKey.set(entry.archetype, entry.rank);
      }
    }
  }

  const seenTargets = new Set<string>();

  for (let i = 0; i < augments.length; i++) {
    const entry = augments[i];
    const entryPath = `abilities.augments[${i}]`;
    if (!isPlainObject(entry)) {
      addBuildError(diagnostics, 'SCHEMA_ERROR', entryPath, 'Augment entry must be an object.');
      continue;
    }

    const { augment, targetAbility, archetype, excessRank } = entry;
    let validShape = true;
    if (typeof augment !== 'string' || augment.trim().length === 0) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        `${entryPath}.augment`,
        'augment must be a non-empty string.',
      );
      validShape = false;
    }
    if (typeof targetAbility !== 'string' || targetAbility.trim().length === 0) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        `${entryPath}.targetAbility`,
        'targetAbility must be a non-empty string.',
      );
      validShape = false;
    }
    if (!validShape) {
      continue;
    }

    const augmentLower = (augment as string).trim().toLowerCase();
    const targetLower = (targetAbility as string).trim().toLowerCase();

    const maneuverCanonical = augmentMaps.maneuvers.get(augmentLower);
    const spellCanonical = augmentMaps.spells.get(augmentLower);
    const augmentKind: 'maneuver' | 'spell' | null = maneuverCanonical
      ? 'maneuver'
      : spellCanonical
        ? 'spell'
        : null;
    const canonicalAugment = maneuverCanonical ?? spellCanonical ?? (augment as string).trim();

    if (!augmentKind) {
      addBuildError(
        diagnostics,
        'UNKNOWN_AUGMENT',
        `${entryPath}.augment`,
        `Unknown augment '${augment as string}'.`,
      );
    }

    if (archetype !== undefined) {
      if (typeof archetype !== 'string' || !(archetype in ARCHETYPE_REGISTRY)) {
        addBuildError(
          diagnostics,
          'UNKNOWN_ARCHETYPE',
          `${entryPath}.archetype`,
          `Unknown archetype '${String(archetype)}' on augment '${canonicalAugment}'.`,
        );
      }
    }

    const inManeuvers = maneuverTargetsLower.has(targetLower);
    const inSpells = spellTargetsLower.has(targetLower);
    if (!inManeuvers && !inSpells) {
      addBuildError(
        diagnostics,
        'UNKNOWN_ABILITY',
        `${entryPath}.targetAbility`,
        `Augment '${canonicalAugment}' targets '${targetAbility as string}', which is not listed in abilities.maneuvers or abilities.spells.`,
      );
    } else if (augmentKind === 'maneuver' && !inManeuvers && inSpells) {
      addBuildError(
        diagnostics,
        'UNKNOWN_AUGMENT',
        `${entryPath}.targetAbility`,
        `Maneuver augment '${canonicalAugment}' cannot target spell '${targetAbility as string}'.`,
      );
    } else if (augmentKind === 'spell' && !inSpells && inManeuvers) {
      addBuildError(
        diagnostics,
        'UNKNOWN_AUGMENT',
        `${entryPath}.targetAbility`,
        `Spell augment '${canonicalAugment}' cannot target maneuver '${targetAbility as string}'.`,
      );
    }

    const dupKey = `${canonicalAugment.toLowerCase()}::${targetLower}`;
    if (seenTargets.has(dupKey)) {
      addBuildError(
        diagnostics,
        'UNKNOWN_AUGMENT',
        entryPath,
        `Duplicate augment '${canonicalAugment}' on target ability '${targetAbility as string}'.`,
      );
    } else {
      seenTargets.add(dupKey);
    }

    if (excessRank !== undefined) {
      if (typeof excessRank !== 'number' || !Number.isInteger(excessRank) || excessRank < 0) {
        addBuildError(
          diagnostics,
          'SCHEMA_ERROR',
          `${entryPath}.excessRank`,
          `excessRank for augment '${canonicalAugment}' must be a non-negative integer, received ${String(excessRank)}.`,
        );
      }
    } else if (augmentKind && (inManeuvers || inSpells)) {
      const abilityRank =
        augmentKind === 'maneuver'
          ? lookupManeuver(targetLower)?.rank
          : lookupSpell(targetLower)?.rank;

      let archetypeRank: number | undefined;
      if (typeof archetype === 'string' && archetype in ARCHETYPE_REGISTRY) {
        archetypeRank = archetypeRankByKey.get(archetype);
      } else {
        for (const [archKey, archRank] of archetypeRankByKey.entries()) {
          if (archetypeAugments.get(archKey)?.has(augmentLower)) {
            if (archetypeRank === undefined || archRank > archetypeRank) {
              archetypeRank = archRank;
            }
          }
        }
      }

      if (archetypeRank !== undefined && abilityRank !== undefined) {
        const derivedExcess = archetypeRank - abilityRank;
        if (derivedExcess < 0) {
          addBuildError(
            diagnostics,
            'UNKNOWN_AUGMENT',
            `${entryPath}.excessRank`,
            `Derived excessRank (${derivedExcess}) for augment '${canonicalAugment}' on '${targetAbility as string}' is negative (archetype rank ${archetypeRank} < ability rank ${abilityRank}).`,
          );
        }
      }
    }
  }
}
