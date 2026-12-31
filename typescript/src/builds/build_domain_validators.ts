import type { RiseAttribute, RiseBaseClass } from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import { COMPILED_FEATS } from '@src/compiler/lower/feat_passive_lower';
import { FEATS_DATA, type FeatRecord } from '@src/generated/feats.generated';
import { BODY_ARMORS, SHIELDS, type BodyArmor, type Shield } from '@src/equipment/armor';
import { MONSTER_WEAPONS } from '@src/monsters/weapons';
import { lookupManeuverCanonicalName, lookupSpellCanonicalName } from './ability_index';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type { BuildDiagnostic } from './build_spec_types';
import { addBuildError, addBuildWarning, isPlainObject } from './build_validation_utils';
import { validateAugments, validateSpecialMaterials } from './material_augment_validator';
import { getSpeciesDefinition } from './species_registry';

const VALID_RISE_ATTRIBUTES = new Set<string>([
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
]);

export const KNOWN_BASE_CLASS_MAP: Record<RiseBaseClass, true> = {
  // Character classes
  barbarian: true,
  cleric: true,
  druid: true,
  fighter: true,
  monk: true,
  paladin: true,
  ranger: true,
  rogue: true,
  sorcerer: true,
  votive: true,
  wizard: true,
  hybrid: true,
  automaton: true,
  awakened: true,
  changeling: true,
  dragon: true,
  drow: true,
  dryad: true,
  eladrin: true,
  harpy: true,
  incarnation: true,
  kit: true,
  naiad: true,
  oozeborn: true,
  orc: true,
  tiefling: true,
  treant: true,
  troll: true,
  vampire: true,
  // Monster roles
  brute: true,
  leader: true,
  skirmisher: true,
  sniper: true,
  warrior: true,
};

let featByExactName: Map<string, FeatRecord> | null = null;
let featByLowerName: Map<string, FeatRecord> | null = null;

export function ensureFeatMaps(): {
  exact: Map<string, FeatRecord>;
  lower: Map<string, FeatRecord>;
} {
  if (!featByExactName || !featByLowerName) {
    featByExactName = new Map();
    featByLowerName = new Map();
    for (const feat of FEATS_DATA) {
      featByExactName.set(feat.name, feat);
      const lower = feat.name.toLowerCase();
      if (!featByLowerName.has(lower)) {
        featByLowerName.set(lower, feat);
      }
    }
  }
  return { exact: featByExactName, lower: featByLowerName };
}

export function validateBaseClass(
  identity: Record<string, unknown>,
  diagnostics: BuildDiagnostic[],
): number | null {
  const { baseClass, level, size } = identity;
  let validLevel: number | null = null;

  if (typeof baseClass !== 'string' || baseClass.trim().length === 0) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'identity.baseClass',
      'identity.baseClass must be a non-empty string.',
    );
  } else if (!(baseClass in KNOWN_BASE_CLASS_MAP)) {
    addBuildError(
      diagnostics,
      'UNKNOWN_CLASS',
      'identity.baseClass',
      `Unknown baseClass '${baseClass}'.`,
    );
  }

  if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 21) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'identity.level',
      `identity.level must be an integer between 1 and 21, received ${String(level)}.`,
    );
  } else {
    validLevel = level;
  }

  if (typeof size !== 'string' || size.trim().length === 0) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'identity.size',
      'identity.size must be a non-empty string.',
    );
  }

  const { species, speciesAttributeChoices } = identity;
  let speciesDef = undefined;
  if (typeof species === 'string' && species.trim().length > 0) {
    speciesDef = getSpeciesDefinition(species);
    if (!speciesDef) {
      addBuildWarning(
        diagnostics,
        'UNKNOWN_SPECIES',
        'identity.species',
        `Unknown species '${species}'.`,
      );
    }
  }

  if (speciesAttributeChoices !== undefined) {
    if (!isPlainObject(speciesAttributeChoices)) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        'identity.speciesAttributeChoices',
        'identity.speciesAttributeChoices must be an object.',
      );
    } else {
      const choices: Array<{ attr: RiseAttribute; delta: 1 | -1 }> = [];
      let validShape = true;
      for (const [key, val] of Object.entries(speciesAttributeChoices)) {
        if (val === undefined) {
          continue;
        }
        if (!VALID_RISE_ATTRIBUTES.has(key)) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            `identity.speciesAttributeChoices.${key}`,
            `Unknown attribute '${key}' in speciesAttributeChoices.`,
          );
          validShape = false;
          continue;
        }
        if (val !== 1 && val !== -1) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            `identity.speciesAttributeChoices.${key}`,
            `speciesAttributeChoices.${key} must be 1 or -1, received ${String(val)}.`,
          );
          validShape = false;
          continue;
        }
        choices.push({ attr: key as RiseAttribute, delta: val });
      }

      if (validShape && speciesDef && choices.length > 0) {
        const rules = speciesDef.attributeChoices;
        if (!rules || rules.length === 0) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            'identity.speciesAttributeChoices',
            `Species '${speciesDef.id}' does not accept attribute choices.`,
          );
        } else {
          for (const delta of [1, -1] as const) {
            const matchingRules = rules.filter((r) => r.delta === delta);
            const expectedCount = matchingRules.reduce((sum, r) => sum + r.count, 0);
            const picked = choices.filter((c) => c.delta === delta);
            if (picked.length > 0 && expectedCount === 0) {
              addBuildError(
                diagnostics,
                'SCHEMA_ERROR',
                'identity.speciesAttributeChoices',
                `Species '${speciesDef.id}' does not accept ${delta > 0 ? '+1' : '-1'} attribute choices.`,
              );
              continue;
            }
            if (picked.length !== expectedCount) {
              addBuildError(
                diagnostics,
                'SCHEMA_ERROR',
                'identity.speciesAttributeChoices',
                `Species '${speciesDef.id}' expects ${expectedCount} attribute choice(s) with delta ${delta > 0 ? '+1' : '-1'}, received ${picked.length}.`,
              );
              continue;
            }
            for (const choice of picked) {
              const allowedByAnyRule = matchingRules.some(
                (r) => r.options === 'any' || r.options.includes(choice.attr),
              );
              if (!allowedByAnyRule) {
                addBuildError(
                  diagnostics,
                  'SCHEMA_ERROR',
                  `identity.speciesAttributeChoices.${choice.attr}`,
                  `Attribute '${choice.attr}' is not a valid ${delta > 0 ? '+1' : '-1'} choice for species '${speciesDef.id}'.`,
                );
              }
            }
          }
        }
      }
    }
  }

  return validLevel;
}

/**
 * Bonus archetype ranks granted by feats (currently `Ascetic Archetype`:
 * rank 1 at level 1, increasing by +1 at level 6 and every 3 levels thereafter).
 */
export function getBonusArchetypeRanksFromFeats(feats: unknown, level: number | null): number {
  if (!Array.isArray(feats) || level === null) {
    return 0;
  }
  const hasAscetic = feats.some(
    (entry) =>
      isPlainObject(entry) &&
      typeof entry.name === 'string' &&
      entry.name.trim().toLowerCase() === 'ascetic',
  );
  if (!hasAscetic) {
    return 0;
  }
  return level >= 6 ? 1 + Math.floor((level - 3) / 3) : 1;
}

export function validateArchetypes(
  archetypes: unknown,
  validLevel: number | null,
  diagnostics: BuildDiagnostic[],
  bonusArchetypeRanks = 0,
): void {
  if (!Array.isArray(archetypes)) {
    addBuildError(diagnostics, 'SCHEMA_ERROR', 'archetypes', 'archetypes must be an array.');
    return;
  }

  const seen = new Set<string>();
  let totalRank = 0;
  const maxRankForLevel = validLevel !== null ? Math.ceil(validLevel / 3) : null;

  for (let i = 0; i < archetypes.length; i++) {
    const entry = archetypes[i];
    const entryPath = `archetypes[${i}]`;
    if (!isPlainObject(entry)) {
      addBuildError(diagnostics, 'SCHEMA_ERROR', entryPath, 'Archetype entry must be an object.');
      continue;
    }

    const { archetype, rank } = entry;
    if (typeof archetype !== 'string' || archetype.trim().length === 0) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        `${entryPath}.archetype`,
        'archetype must be a non-empty string.',
      );
      continue;
    }

    if (archetype === 'Blank') {
      continue;
    }

    if (!(archetype in ARCHETYPE_REGISTRY)) {
      addBuildError(
        diagnostics,
        'UNKNOWN_ARCHETYPE',
        `${entryPath}.archetype`,
        `Unknown archetype '${archetype}'.`,
      );
      continue;
    }

    if (seen.has(archetype)) {
      addBuildError(
        diagnostics,
        'ILLEGAL_ARCHETYPE_RANK',
        `${entryPath}.archetype`,
        `Duplicate non-Blank archetype '${archetype}'.`,
      );
    } else {
      seen.add(archetype as Exclude<ClassArchetype, 'Blank'>);
    }

    if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 0 || rank > 7) {
      addBuildError(
        diagnostics,
        'ILLEGAL_ARCHETYPE_RANK',
        `${entryPath}.rank`,
        `Archetype '${archetype}' rank must be an integer between 0 and 7, received ${String(rank)}.`,
      );
    } else {
      if (maxRankForLevel !== null && rank > maxRankForLevel) {
        addBuildError(
          diagnostics,
          'ILLEGAL_ARCHETYPE_RANK',
          `${entryPath}.rank`,
          `Archetype '${archetype}' rank ${rank} exceeds max ${maxRankForLevel} for level ${validLevel}.`,
        );
      }
      totalRank += rank;
    }
  }

  const maxTotalRank = validLevel !== null ? validLevel + bonusArchetypeRanks : null;
  if (validLevel !== null && maxTotalRank !== null && totalRank > maxTotalRank) {
    addBuildError(
      diagnostics,
      'ILLEGAL_ARCHETYPE_RANK',
      'archetypes',
      bonusArchetypeRanks > 0
        ? `Total archetype ranks (${totalRank}) exceed character level (${validLevel}) + bonus feat ranks (${bonusArchetypeRanks}) = ${maxTotalRank}.`
        : `Total archetype ranks (${totalRank}) exceed character level (${validLevel}).`,
    );
  }
}

export function validateFeats(feats: unknown, diagnostics: BuildDiagnostic[]): void {
  if (!Array.isArray(feats)) {
    addBuildError(diagnostics, 'SCHEMA_ERROR', 'feats', 'feats must be an array.');
    return;
  }

  const featMaps = ensureFeatMaps();
  for (let i = 0; i < feats.length; i++) {
    const entry = feats[i];
    const entryPath = `feats[${i}]`;
    if (!isPlainObject(entry) || typeof entry.name !== 'string') {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        entryPath,
        'Feat entry must be an object with a string name.',
      );
      continue;
    }

    const featRecord =
      featMaps.exact.get(entry.name) ?? featMaps.lower.get(entry.name.toLowerCase());
    if (!featRecord) {
      addBuildError(
        diagnostics,
        'UNKNOWN_FEAT',
        `${entryPath}.name`,
        `Unknown feat '${entry.name}'.`,
      );
      continue;
    }

    if (!COMPILED_FEATS.has(featRecord.name)) {
      addBuildWarning(
        diagnostics,
        'UNCOMPILED_FEAT',
        `${entryPath}.name`,
        `Feat '${featRecord.name}' is not compiled into mechanical modifiers.`,
      );
    }

    if (featRecord.prerequisitesRaw && featRecord.prerequisitesRaw.trim().length > 0) {
      addBuildWarning(
        diagnostics,
        'FEAT_PREREQUISITE_UNPARSED',
        `${entryPath}.name`,
        `Feat '${featRecord.name}' has unparsed prerequisites: ${featRecord.prerequisitesRaw}`,
      );
    }
  }
}

export function validateEquipmentCore(
  normalized: Record<string, unknown>,
  diagnostics: BuildDiagnostic[],
): void {
  if (!isPlainObject(normalized.equipment)) {
    addBuildError(diagnostics, 'SCHEMA_ERROR', 'equipment', 'equipment must be an object.');
    return;
  }

  const { bodyArmor, shield, weapons, weaponMults, specialMaterials } = normalized.equipment;

  if (bodyArmor !== undefined) {
    if (typeof bodyArmor !== 'string' || !BODY_ARMORS.has(bodyArmor.toLowerCase() as BodyArmor)) {
      addBuildError(
        diagnostics,
        'UNKNOWN_ARMOR',
        'equipment.bodyArmor',
        `Unknown body armor '${String(bodyArmor)}'.`,
      );
    }
  }

  if (shield !== undefined) {
    if (typeof shield !== 'string' || !SHIELDS.has(shield.toLowerCase() as Shield)) {
      addBuildError(
        diagnostics,
        'UNKNOWN_SHIELD',
        'equipment.shield',
        `Unknown shield '${String(shield)}'.`,
      );
    }
  }

  if (!Array.isArray(weapons)) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'equipment.weapons',
      'equipment.weapons must be an array.',
    );
  } else {
    for (let i = 0; i < weapons.length; i++) {
      const weapon = weapons[i];
      if (typeof weapon !== 'string' || !MONSTER_WEAPONS.has(weapon.toLowerCase())) {
        addBuildError(
          diagnostics,
          'UNKNOWN_WEAPON',
          `equipment.weapons[${i}]`,
          `Unknown weapon '${String(weapon)}'.`,
        );
      }
    }
  }

  if (weaponMults !== undefined) {
    if (!Array.isArray(weaponMults)) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        'equipment.weaponMults',
        'equipment.weaponMults must be an array.',
      );
    } else {
      for (let i = 0; i < weaponMults.length; i++) {
        const weapon = weaponMults[i];
        if (typeof weapon !== 'string' || !MONSTER_WEAPONS.has(weapon.toLowerCase())) {
          addBuildError(
            diagnostics,
            'UNKNOWN_WEAPON',
            `equipment.weaponMults[${i}]`,
            `Unknown weapon '${String(weapon)}' in weaponMults.`,
          );
        }
      }
    }
  }

  if (specialMaterials !== undefined) {
    if (!Array.isArray(specialMaterials)) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        'equipment.specialMaterials',
        'equipment.specialMaterials must be an array.',
      );
    } else {
      const weaponCount = Array.isArray(weapons) ? weapons.length : 0;
      const seenWeaponIndices = new Set<number>();
      for (let i = 0; i < specialMaterials.length; i++) {
        const entry = specialMaterials[i];
        const entryPath = `equipment.specialMaterials[${i}]`;
        if (!isPlainObject(entry)) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            entryPath,
            'specialMaterials entry must be an object.',
          );
          continue;
        }

        const { weaponIndex, material, dragonType } = entry;
        if (
          typeof weaponIndex !== 'number' ||
          !Number.isInteger(weaponIndex) ||
          weaponIndex < 0 ||
          weaponIndex >= weaponCount
        ) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            `${entryPath}.weaponIndex`,
            `weaponIndex must be an integer between 0 and ${Math.max(0, weaponCount - 1)}, received ${String(weaponIndex)}.`,
          );
        } else if (seenWeaponIndices.has(weaponIndex)) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            `${entryPath}.weaponIndex`,
            `Duplicate weaponIndex ${weaponIndex} in specialMaterials.`,
          );
        } else {
          seenWeaponIndices.add(weaponIndex);
        }

        if (typeof material !== 'string' || material.trim().length === 0) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            `${entryPath}.material`,
            'material must be a non-empty string.',
          );
        }

        if (
          dragonType !== undefined &&
          (typeof dragonType !== 'string' || dragonType.trim().length === 0)
        ) {
          addBuildError(
            diagnostics,
            'SCHEMA_ERROR',
            `${entryPath}.dragonType`,
            'dragonType must be a non-empty string when provided.',
          );
        }
      }
      validateSpecialMaterials(normalized, diagnostics);
    }
  }
}

export function validateAbilitiesCore(
  normalized: Record<string, unknown>,
  diagnostics: BuildDiagnostic[],
): void {
  if (!isPlainObject(normalized.abilities)) {
    addBuildError(diagnostics, 'SCHEMA_ERROR', 'abilities', 'abilities must be an object.');
    return;
  }

  const { maneuvers, spells } = normalized.abilities;

  if (!Array.isArray(maneuvers)) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'abilities.maneuvers',
      'abilities.maneuvers must be an array.',
    );
  } else {
    for (let i = 0; i < maneuvers.length; i++) {
      const name = maneuvers[i];
      if (typeof name !== 'string') {
        addBuildError(
          diagnostics,
          'SCHEMA_ERROR',
          `abilities.maneuvers[${i}]`,
          'Maneuver name must be a string.',
        );
        continue;
      }
      const canonical = lookupManeuverCanonicalName(name);
      if (!canonical) {
        addBuildError(
          diagnostics,
          'UNKNOWN_ABILITY',
          `abilities.maneuvers[${i}]`,
          `Unknown maneuver '${name}'.`,
        );
      }
    }
  }

  if (!Array.isArray(spells)) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'abilities.spells',
      'abilities.spells must be an array.',
    );
  } else {
    for (let i = 0; i < spells.length; i++) {
      const name = spells[i];
      if (typeof name !== 'string') {
        addBuildError(
          diagnostics,
          'SCHEMA_ERROR',
          `abilities.spells[${i}]`,
          'Spell name must be a string.',
        );
        continue;
      }
      const canonical = lookupSpellCanonicalName(name);
      if (!canonical) {
        addBuildError(
          diagnostics,
          'UNKNOWN_ABILITY',
          `abilities.spells[${i}]`,
          `Unknown spell '${name}'.`,
        );
      }
    }
  }

  validateAugments(normalized, diagnostics);
}
