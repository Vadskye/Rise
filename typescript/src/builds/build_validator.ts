import type { RiseAttribute, RiseBaseClass } from '@src/character_sheet/rise_data';
import type { ClassArchetype } from '@src/classes/types';
import { FEATS_DATA, type FeatRecord } from '@src/generated/feats.generated';
import { BODY_ARMORS, SHIELDS, type BodyArmor, type Shield } from '@src/monsters/equipment';
import { MONSTER_WEAPONS } from '@src/monsters/weapons';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import {
  lookupManeuverCanonicalName,
  lookupSpellCanonicalName,
  normalizeBuildSpec,
} from './build_normalizer';
import type { BuildDiagnostic, CharacterBuildSpec } from './build_spec_types';
import { validateAugments, validateSpecialMaterials } from './material_augment_validator';

const KNOWN_BASE_CLASS_MAP: Record<RiseBaseClass, true> = {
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

const ATTRIBUTE_KEYS: readonly RiseAttribute[] = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
];

const ATTRIBUTE_KEY_SET = new Set<string>(ATTRIBUTE_KEYS);

/**
 * Feats lowered into mechanical modifiers by the Stage 5c + 5g-1 + 5g-2b compiler slices.
 * `UNCOMPILED_FEAT` warnings are suppressed only for names in this set.
 */
export const COMPILED_FEATS: ReadonlySet<string> = new Set([
  'Arbalist',
  'Ascetic',
  'Athletics Specialization',
  'Barbaric Ancestry',
  'Battle Armory',
  'Beef',
  'Blindfighter',
  'Blood Magic',
  'Boongiver',
  'Brawler',
  'Celestial Ancestry',
  'Chameleon',
  'Draconic Ancestry',
  'Duelist',
  'Endurance Specialization',
  'Entropist',
  'Executioner',
  'Fateweaver',
  'Flexibility Specialization',
  "Fortune's Friend",
  'Gestalt',
  'Ghostblade',
  'Greatweapon Warrior',
  'Heavenly Warrior',
  'Intimidate Specialization',
  'Iron Will',
  'Juggernaut',
  'Knowledge Specialization',
  'Leadership',
  'Living Weapon',
  'Martial Training',
  'Medicine Specialization',
  'Mental Magic',
  'Mystic Archer',
  'Mystic Synthesist',
  'Null',
  'Poise Specialization',
  'Precognition',
  'Prepared Spellcasting',
  'Rapid Reaction',
  'Regenerator',
  'Shieldbearer',
  'Sniper',
  'Spellsword',
  'Spellwarped',
  'Sphere Focus: Aeromancy',
  'Sphere Focus: Aquamancy',
  'Sphere Focus: Astromancy',
  'Sphere Focus: Channel Divinity',
  'Sphere Focus: Chronomancy',
  'Sphere Focus: Cryomancy',
  'Sphere Focus: Electromancy',
  'Sphere Focus: Enchantment',
  'Sphere Focus: Fabrication',
  'Sphere Focus: Photomancy',
  'Sphere Focus: Polymorph',
  'Sphere Focus: Prayer',
  'Sphere Focus: Pyromancy',
  'Sphere Focus: Revelation',
  'Sphere Focus: Telekinesis',
  'Sphere Focus: Terramancy',
  'Sphere Focus: Thaumaturgy',
  'Sphere Focus: Toxicology',
  'Sphere Focus: Umbramancy',
  'Sphere Focus: Verdamancy',
  'Sphere Focus: Vivimancy',
  'Stealth Specialization',
  'Survival Specialization',
  'Swiftrunner',
  'Telepath',
  'Toughness',
  'Trickshot',
  'Twin-Weapon Fighting',
  'Twinhand Spellcaster',
  'Wardweaver',
  'Weapon Focus',
  'Whirlwind Warrior',
]);

let featByExactName: Map<string, FeatRecord> | null = null;
let featByLowerName: Map<string, FeatRecord> | null = null;

function ensureFeatMaps(): { exact: Map<string, FeatRecord>; lower: Map<string, FeatRecord> } {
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function addError(
  diagnostics: BuildDiagnostic[],
  code: BuildDiagnostic['code'],
  path: string,
  message: string,
): void {
  diagnostics.push({ severity: 'error', code, path, message });
}

function addWarning(
  diagnostics: BuildDiagnostic[],
  code: BuildDiagnostic['code'],
  path: string,
  message: string,
): void {
  diagnostics.push({ severity: 'warning', code, path, message });
}

export function validateBuildSpec(raw: unknown): {
  spec: CharacterBuildSpec | null;
  diagnostics: BuildDiagnostic[];
} {
  const diagnostics: BuildDiagnostic[] = [];
  const normalized = normalizeBuildSpec(raw);

  if (!isPlainObject(normalized)) {
    addError(diagnostics, 'SCHEMA_ERROR', '', 'Build spec must be a plain object.');
    return { spec: null, diagnostics };
  }

  // Root required fields
  if (normalized.schemaVersion !== 1) {
    addError(
      diagnostics,
      'SCHEMA_ERROR',
      'schemaVersion',
      `Expected schemaVersion 1, received ${String(normalized.schemaVersion)}.`,
    );
  }

  if (typeof normalized.name !== 'string' || normalized.name.trim().length === 0) {
    addError(diagnostics, 'SCHEMA_ERROR', 'name', 'Build name must be a non-empty string.');
  }

  // Identity
  let validLevel: number | null = null;
  if (!isPlainObject(normalized.identity)) {
    addError(diagnostics, 'SCHEMA_ERROR', 'identity', 'identity must be an object.');
  } else {
    const { baseClass, level, size } = normalized.identity;
    if (typeof baseClass !== 'string' || baseClass.trim().length === 0) {
      addError(
        diagnostics,
        'SCHEMA_ERROR',
        'identity.baseClass',
        'identity.baseClass must be a non-empty string.',
      );
    } else if (!(baseClass in KNOWN_BASE_CLASS_MAP)) {
      addError(
        diagnostics,
        'UNKNOWN_CLASS',
        'identity.baseClass',
        `Unknown baseClass '${baseClass}'.`,
      );
    }

    if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 21) {
      addError(
        diagnostics,
        'SCHEMA_ERROR',
        'identity.level',
        `identity.level must be an integer between 1 and 21, received ${String(level)}.`,
      );
    } else {
      validLevel = level;
    }

    if (typeof size !== 'string' || size.trim().length === 0) {
      addError(
        diagnostics,
        'SCHEMA_ERROR',
        'identity.size',
        'identity.size must be a non-empty string.',
      );
    }
  }

  // Base attributes
  if (!isPlainObject(normalized.baseAttributes)) {
    addError(diagnostics, 'SCHEMA_ERROR', 'baseAttributes', 'baseAttributes must be an object.');
  } else {
    for (const key of ATTRIBUTE_KEYS) {
      const val = normalized.baseAttributes[key];
      if (!isFiniteNumber(val)) {
        addError(
          diagnostics,
          'SCHEMA_ERROR',
          `baseAttributes.${key}`,
          `baseAttributes.${key} must be a finite number.`,
        );
      }
    }
  }

  // Attribute scaling
  if (!isPlainObject(normalized.attributeScaling)) {
    addError(
      diagnostics,
      'SCHEMA_ERROR',
      'attributeScaling',
      'attributeScaling must be an object.',
    );
  } else {
    for (const [key, val] of Object.entries(normalized.attributeScaling)) {
      if (!ATTRIBUTE_KEY_SET.has(key)) {
        addError(
          diagnostics,
          'SCHEMA_ERROR',
          `attributeScaling.${key}`,
          `Unknown attribute key '${key}' in attributeScaling.`,
        );
      } else if (val !== undefined && !isFiniteNumber(val)) {
        addError(
          diagnostics,
          'SCHEMA_ERROR',
          `attributeScaling.${key}`,
          `attributeScaling.${key} must be a finite number.`,
        );
      }
    }
  }

  // Archetypes
  if (!Array.isArray(normalized.archetypes)) {
    addError(diagnostics, 'SCHEMA_ERROR', 'archetypes', 'archetypes must be an array.');
  } else {
    const seen = new Set<string>();
    let totalRank = 0;
    const maxRankForLevel = validLevel !== null ? Math.ceil(validLevel / 3) : null;

    for (let i = 0; i < normalized.archetypes.length; i++) {
      const entry = normalized.archetypes[i];
      const entryPath = `archetypes[${i}]`;
      if (!isPlainObject(entry)) {
        addError(diagnostics, 'SCHEMA_ERROR', entryPath, 'Archetype entry must be an object.');
        continue;
      }

      const { archetype, rank } = entry;
      if (typeof archetype !== 'string' || archetype.trim().length === 0) {
        addError(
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
        addError(
          diagnostics,
          'UNKNOWN_ARCHETYPE',
          `${entryPath}.archetype`,
          `Unknown archetype '${archetype}'.`,
        );
        continue;
      }

      if (seen.has(archetype)) {
        addError(
          diagnostics,
          'ILLEGAL_ARCHETYPE_RANK',
          `${entryPath}.archetype`,
          `Duplicate non-Blank archetype '${archetype}'.`,
        );
      } else {
        seen.add(archetype as Exclude<ClassArchetype, 'Blank'>);
      }

      if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 0 || rank > 7) {
        addError(
          diagnostics,
          'ILLEGAL_ARCHETYPE_RANK',
          `${entryPath}.rank`,
          `Archetype '${archetype}' rank must be an integer between 0 and 7, received ${String(rank)}.`,
        );
      } else {
        if (maxRankForLevel !== null && rank > maxRankForLevel) {
          addError(
            diagnostics,
            'ILLEGAL_ARCHETYPE_RANK',
            `${entryPath}.rank`,
            `Archetype '${archetype}' rank ${rank} exceeds max ${maxRankForLevel} for level ${validLevel}.`,
          );
        }
        totalRank += rank;
      }
    }

    if (validLevel !== null && totalRank > validLevel) {
      addError(
        diagnostics,
        'ILLEGAL_ARCHETYPE_RANK',
        'archetypes',
        `Total archetype ranks (${totalRank}) exceed character level (${validLevel}).`,
      );
    }
  }

  // Feats
  if (!Array.isArray(normalized.feats)) {
    addError(diagnostics, 'SCHEMA_ERROR', 'feats', 'feats must be an array.');
  } else {
    const featMaps = ensureFeatMaps();
    for (let i = 0; i < normalized.feats.length; i++) {
      const entry = normalized.feats[i];
      const entryPath = `feats[${i}]`;
      if (!isPlainObject(entry) || typeof entry.name !== 'string') {
        addError(
          diagnostics,
          'SCHEMA_ERROR',
          entryPath,
          'Feat entry must be an object with a string name.',
        );
        continue;
      }

      const featRecord = featMaps.exact.get(entry.name);
      if (!featRecord) {
        const caseMatch = featMaps.lower.get(entry.name.toLowerCase());
        const suggestion = caseMatch ? ` Did you mean '${caseMatch.name}'?` : '';
        addError(
          diagnostics,
          'UNKNOWN_FEAT',
          `${entryPath}.name`,
          `Unknown feat '${entry.name}'.${suggestion}`,
        );
        continue;
      }

      if (!COMPILED_FEATS.has(featRecord.name)) {
        addWarning(
          diagnostics,
          'UNCOMPILED_FEAT',
          `${entryPath}.name`,
          `Feat '${featRecord.name}' is not compiled into mechanical modifiers.`,
        );
      }

      if (featRecord.prerequisitesRaw && featRecord.prerequisitesRaw.trim().length > 0) {
        addWarning(
          diagnostics,
          'FEAT_PREREQUISITE_UNPARSED',
          `${entryPath}.name`,
          `Feat '${featRecord.name}' has unparsed prerequisites: ${featRecord.prerequisitesRaw}`,
        );
      }
    }
  }

  // Equipment
  if (!isPlainObject(normalized.equipment)) {
    addError(diagnostics, 'SCHEMA_ERROR', 'equipment', 'equipment must be an object.');
  } else {
    const { bodyArmor, shield, weapons, weaponMults, specialMaterials } = normalized.equipment;

    if (bodyArmor !== undefined) {
      if (typeof bodyArmor !== 'string' || !BODY_ARMORS.has(bodyArmor as BodyArmor)) {
        addError(
          diagnostics,
          'UNKNOWN_ARMOR',
          'equipment.bodyArmor',
          `Unknown body armor '${String(bodyArmor)}'.`,
        );
      }
    }

    if (shield !== undefined) {
      if (typeof shield !== 'string' || !SHIELDS.has(shield as Shield)) {
        addError(
          diagnostics,
          'UNKNOWN_SHIELD',
          'equipment.shield',
          `Unknown shield '${String(shield)}'.`,
        );
      }
    }

    if (!Array.isArray(weapons)) {
      addError(
        diagnostics,
        'SCHEMA_ERROR',
        'equipment.weapons',
        'equipment.weapons must be an array.',
      );
    } else {
      for (let i = 0; i < weapons.length; i++) {
        const weapon = weapons[i];
        if (typeof weapon !== 'string' || !MONSTER_WEAPONS.has(weapon.toLowerCase())) {
          addError(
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
        addError(
          diagnostics,
          'SCHEMA_ERROR',
          'equipment.weaponMults',
          'equipment.weaponMults must be an array.',
        );
      } else {
        for (let i = 0; i < weaponMults.length; i++) {
          const weapon = weaponMults[i];
          if (typeof weapon !== 'string' || !MONSTER_WEAPONS.has(weapon.toLowerCase())) {
            addError(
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
        addError(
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
            addError(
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
            addError(
              diagnostics,
              'SCHEMA_ERROR',
              `${entryPath}.weaponIndex`,
              `weaponIndex must be an integer between 0 and ${Math.max(0, weaponCount - 1)}, received ${String(weaponIndex)}.`,
            );
          } else if (seenWeaponIndices.has(weaponIndex)) {
            addError(
              diagnostics,
              'SCHEMA_ERROR',
              `${entryPath}.weaponIndex`,
              `Duplicate weaponIndex ${weaponIndex} in specialMaterials.`,
            );
          } else {
            seenWeaponIndices.add(weaponIndex);
          }

          if (typeof material !== 'string' || material.trim().length === 0) {
            addError(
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
            addError(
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

  // Abilities
  if (!isPlainObject(normalized.abilities)) {
    addError(diagnostics, 'SCHEMA_ERROR', 'abilities', 'abilities must be an object.');
  } else {
    const { maneuvers, spells, unmappedRaw } = normalized.abilities;

    if (!Array.isArray(maneuvers)) {
      addError(
        diagnostics,
        'SCHEMA_ERROR',
        'abilities.maneuvers',
        'abilities.maneuvers must be an array.',
      );
    } else {
      for (let i = 0; i < maneuvers.length; i++) {
        const name = maneuvers[i];
        if (typeof name !== 'string') {
          addError(
            diagnostics,
            'SCHEMA_ERROR',
            `abilities.maneuvers[${i}]`,
            'Maneuver name must be a string.',
          );
          continue;
        }
        const canonical = lookupManeuverCanonicalName(name);
        if (!canonical) {
          addError(
            diagnostics,
            'UNKNOWN_ABILITY',
            `abilities.maneuvers[${i}]`,
            `Unknown maneuver '${name}'.`,
          );
        } else if (canonical !== name) {
          addWarning(
            diagnostics,
            'ABILITY_CASING_MISMATCH',
            `abilities.maneuvers[${i}]`,
            `Maneuver '${name}' does not match canonical casing '${canonical}'.`,
          );
        }
      }
    }

    if (!Array.isArray(spells)) {
      addError(
        diagnostics,
        'SCHEMA_ERROR',
        'abilities.spells',
        'abilities.spells must be an array.',
      );
    } else {
      for (let i = 0; i < spells.length; i++) {
        const name = spells[i];
        if (typeof name !== 'string') {
          addError(
            diagnostics,
            'SCHEMA_ERROR',
            `abilities.spells[${i}]`,
            'Spell name must be a string.',
          );
          continue;
        }
        const canonical = lookupSpellCanonicalName(name);
        if (!canonical) {
          addError(
            diagnostics,
            'UNKNOWN_ABILITY',
            `abilities.spells[${i}]`,
            `Unknown spell '${name}'.`,
          );
        } else if (canonical !== name) {
          addWarning(
            diagnostics,
            'ABILITY_CASING_MISMATCH',
            `abilities.spells[${i}]`,
            `Spell '${name}' does not match canonical casing '${canonical}'.`,
          );
        }
      }
    }

    if (unmappedRaw !== undefined) {
      if (!Array.isArray(unmappedRaw)) {
        addError(
          diagnostics,
          'SCHEMA_ERROR',
          'abilities.unmappedRaw',
          'abilities.unmappedRaw must be an array.',
        );
      } else {
        for (let i = 0; i < unmappedRaw.length; i++) {
          addWarning(
            diagnostics,
            'UNMAPPED_ROLL20_ENTRY',
            `abilities.unmappedRaw[${i}]`,
            `Unmapped Roll20 ability entry: '${String(unmappedRaw[i])}'.`,
          );
        }
      }
    }

    validateAugments(normalized, diagnostics);
  }

  // Unmapped archetype/other Roll20 entries
  if (normalized.unmappedEntries !== undefined) {
    if (!Array.isArray(normalized.unmappedEntries)) {
      addError(diagnostics, 'SCHEMA_ERROR', 'unmappedEntries', 'unmappedEntries must be an array.');
    } else {
      for (let i = 0; i < normalized.unmappedEntries.length; i++) {
        const entry = normalized.unmappedEntries[i];
        const field = isPlainObject(entry) && typeof entry.field === 'string' ? entry.field : '';
        const rawValue =
          isPlainObject(entry) && typeof entry.rawValue === 'string'
            ? entry.rawValue
            : String(entry);
        addWarning(
          diagnostics,
          'UNMAPPED_ROLL20_ENTRY',
          `unmappedEntries[${i}]`,
          `Unmapped Roll20 entry${field ? ` (${field})` : ''}: '${rawValue}'.`,
        );
      }
    }
  }

  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  return {
    spec: hasErrors ? null : (normalized as unknown as CharacterBuildSpec),
    diagnostics,
  };
}

export function assertValidBuildSpec(
  diagnostics: readonly BuildDiagnostic[],
  strict = false,
): void {
  const failures = diagnostics.filter(
    (d) => d.severity === 'error' || (strict && d.severity === 'warning'),
  );
  if (failures.length > 0) {
    const summary = failures
      .map((d) => `[${d.code}] ${d.path || '<root>'}: ${d.message}`)
      .join('\n');
    throw new Error(`Invalid build spec:\n${summary}`);
  }
}
