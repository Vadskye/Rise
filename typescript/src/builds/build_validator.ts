import type { RiseAttribute } from '@src/character_sheet/rise_data';
import {
  getBonusArchetypeRanksFromFeats,
  validateAbilitiesCore,
  validateArchetypes,
  validateBaseClass,
  validateEquipmentCore,
  validateFeats,
} from './build_domain_validators';
import { normalizeBuildSpec } from './build_normalizer';
import type { BuildDiagnostic, CharacterBuildSpec, ParseBuildResult } from './build_spec_types';
import {
  addBuildError,
  addBuildWarning,
  isFiniteNumber,
  isPlainObject,
} from './build_validation_utils';

const ATTRIBUTE_KEYS: readonly RiseAttribute[] = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'perception',
  'willpower',
];

const ATTRIBUTE_KEY_SET = new Set<string>(ATTRIBUTE_KEYS);

export function validateNormalizedBuildSpec(normalized: unknown): ParseBuildResult {
  const diagnostics: BuildDiagnostic[] = [];

  if (!isPlainObject(normalized)) {
    addBuildError(diagnostics, 'SCHEMA_ERROR', '', 'Build spec must be a plain object.');
    return { spec: null, diagnostics };
  }

  // Root required fields
  if (normalized.schemaVersion !== 1) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'schemaVersion',
      `Expected schemaVersion 1, received ${String(normalized.schemaVersion)}.`,
    );
  }

  if (typeof normalized.name !== 'string' || normalized.name.trim().length === 0) {
    addBuildError(diagnostics, 'SCHEMA_ERROR', 'name', 'Build name must be a non-empty string.');
  }

  // Identity
  let validLevel: number | null = null;
  if (!isPlainObject(normalized.identity)) {
    addBuildError(diagnostics, 'SCHEMA_ERROR', 'identity', 'identity must be an object.');
  } else {
    validLevel = validateBaseClass(normalized.identity, diagnostics);
  }

  // Base attributes
  if (!isPlainObject(normalized.baseAttributes)) {
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'baseAttributes',
      'baseAttributes must be an object.',
    );
  } else {
    for (const key of ATTRIBUTE_KEYS) {
      const val = normalized.baseAttributes[key];
      if (!isFiniteNumber(val)) {
        addBuildError(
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
    addBuildError(
      diagnostics,
      'SCHEMA_ERROR',
      'attributeScaling',
      'attributeScaling must be an object.',
    );
  } else {
    for (const [key, val] of Object.entries(normalized.attributeScaling)) {
      if (!ATTRIBUTE_KEY_SET.has(key)) {
        addBuildError(
          diagnostics,
          'SCHEMA_ERROR',
          `attributeScaling.${key}`,
          `Unknown attribute key '${key}' in attributeScaling.`,
        );
      } else if (val !== undefined && !isFiniteNumber(val)) {
        addBuildError(
          diagnostics,
          'SCHEMA_ERROR',
          `attributeScaling.${key}`,
          `attributeScaling.${key} must be a finite number.`,
        );
      }
    }
  }

  const bonusArchetypeRanks = getBonusArchetypeRanksFromFeats(normalized.feats, validLevel);
  validateArchetypes(normalized.archetypes, validLevel, diagnostics, bonusArchetypeRanks);
  validateFeats(normalized.feats, diagnostics);
  validateEquipmentCore(normalized, diagnostics);
  validateAbilitiesCore(normalized, diagnostics);

  // Surviving unmapped Roll20 ability entries
  if (isPlainObject(normalized.abilities) && normalized.abilities.unmappedRaw !== undefined) {
    const { unmappedRaw } = normalized.abilities;
    if (!Array.isArray(unmappedRaw)) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        'abilities.unmappedRaw',
        'abilities.unmappedRaw must be an array.',
      );
    } else {
      for (let i = 0; i < unmappedRaw.length; i++) {
        addBuildWarning(
          diagnostics,
          'UNMAPPED_ROLL20_ENTRY',
          `abilities.unmappedRaw[${i}]`,
          `Unmapped Roll20 ability entry: '${String(unmappedRaw[i])}'.`,
        );
      }
    }
  }

  // Unmapped archetype/other Roll20 entries
  if (normalized.unmappedEntries !== undefined) {
    if (!Array.isArray(normalized.unmappedEntries)) {
      addBuildError(
        diagnostics,
        'SCHEMA_ERROR',
        'unmappedEntries',
        'unmappedEntries must be an array.',
      );
    } else {
      for (let i = 0; i < normalized.unmappedEntries.length; i++) {
        const entry = normalized.unmappedEntries[i];
        const field = isPlainObject(entry) && typeof entry.field === 'string' ? entry.field : '';
        const rawValue =
          isPlainObject(entry) && typeof entry.rawValue === 'string'
            ? entry.rawValue
            : String(entry);
        addBuildWarning(
          diagnostics,
          'UNMAPPED_ROLL20_ENTRY',
          `unmappedEntries[${i}]`,
          `Unmapped Roll20 entry${field ? ` (${field})` : ''}: '${rawValue}'.`,
        );
      }
    }
  }

  const hasErrors = diagnostics.some((d) => d.severity === 'error');
  if (hasErrors) {
    return { spec: null, diagnostics };
  }

  // Strip draft-only keys before returning a canonical CharacterBuildSpec.
  const cleanSpec: Record<string, unknown> = { ...normalized };
  delete cleanSpec.rawArchetypes;
  delete cleanSpec.unmappedEntries;
  delete cleanSpec.components;
  if (isPlainObject(cleanSpec.abilities) && 'unmappedRaw' in cleanSpec.abilities) {
    const cleanAbilities: Record<string, unknown> = { ...cleanSpec.abilities };
    delete cleanAbilities.unmappedRaw;
    cleanSpec.abilities = cleanAbilities;
  }

  return {
    spec: cleanSpec as unknown as CharacterBuildSpec,
    diagnostics,
  };
}

export function parseBuildSpec(raw: unknown): ParseBuildResult {
  const normDiagnostics: BuildDiagnostic[] = [];
  const normalized = normalizeBuildSpec(raw, normDiagnostics);
  const result = validateNormalizedBuildSpec(normalized);
  if (normDiagnostics.length === 0) {
    return result;
  }
  return {
    spec: result.spec,
    diagnostics: [...normDiagnostics, ...result.diagnostics],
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
