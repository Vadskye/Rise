import type { RiseBaseClass } from '@src/character_sheet/rise_data';
import { lookupManeuverCanonicalName, lookupSpellCanonicalName } from './ability_index';
import { resolveArchetypeKey } from './archetype_registry';
import { isPlainObject, pushUniqueString } from './build_validation_utils';

export function normalizeBuildSpec(raw: unknown): unknown {
  if (!isPlainObject(raw)) {
    return raw;
  }

  const clone: Record<string, unknown> = { ...raw };
  const identity = isPlainObject(raw.identity) ? raw.identity : undefined;
  const baseClass =
    identity && typeof identity.baseClass === 'string'
      ? (identity.baseClass as RiseBaseClass)
      : undefined;

  // Resolve draft Roll20 rawArchetypes -> archetypes / unmappedEntries
  if (Array.isArray(raw.rawArchetypes)) {
    const archetypes = Array.isArray(raw.archetypes) ? [...raw.archetypes] : [];
    const existingKeys = new Set<string>();
    for (const entry of archetypes) {
      if (isPlainObject(entry) && typeof entry.archetype === 'string') {
        existingKeys.add(entry.archetype);
      }
    }

    const unmappedEntries = Array.isArray(raw.unmappedEntries) ? [...raw.unmappedEntries] : [];

    for (const rawEntry of raw.rawArchetypes) {
      if (!isPlainObject(rawEntry)) {
        continue;
      }
      const field = typeof rawEntry.field === 'string' ? rawEntry.field : 'rawArchetypes';
      const rawValue = typeof rawEntry.rawValue === 'string' ? rawEntry.rawValue : '';
      const rank = rawEntry.rank;
      const resolved = resolveArchetypeKey(rawValue, baseClass);
      if (resolved) {
        if (!existingKeys.has(resolved)) {
          archetypes.push({ archetype: resolved, rank });
          existingKeys.add(resolved);
        }
      } else {
        unmappedEntries.push({ field, rawValue });
      }
    }

    clone.archetypes = archetypes;
    if (unmappedEntries.length > 0) {
      clone.unmappedEntries = unmappedEntries;
    }
    delete clone.rawArchetypes;
  }

  // Resolve known Roll20 abilities.unmappedRaw entries -> maneuvers / spells
  if (isPlainObject(raw.abilities) && Array.isArray(raw.abilities.unmappedRaw)) {
    const maneuvers = Array.isArray(raw.abilities.maneuvers)
      ? [...(raw.abilities.maneuvers as string[])]
      : [];
    const spells = Array.isArray(raw.abilities.spells)
      ? [...(raw.abilities.spells as string[])]
      : [];
    const remainingUnmapped: string[] = [];

    for (const entry of raw.abilities.unmappedRaw) {
      if (typeof entry !== 'string') {
        remainingUnmapped.push(String(entry));
        continue;
      }
      const trimmed = entry.trim();
      const canonicalManeuver = lookupManeuverCanonicalName(trimmed);
      if (canonicalManeuver) {
        pushUniqueString(maneuvers, canonicalManeuver);
        continue;
      }
      const canonicalSpell = lookupSpellCanonicalName(trimmed);
      if (canonicalSpell) {
        pushUniqueString(spells, canonicalSpell);
        continue;
      }
      remainingUnmapped.push(entry);
    }

    const nextAbilities: Record<string, unknown> = {
      ...raw.abilities,
      maneuvers,
      spells,
    };
    if (remainingUnmapped.length > 0) {
      nextAbilities.unmappedRaw = remainingUnmapped;
    } else {
      delete nextAbilities.unmappedRaw;
    }
    clone.abilities = nextAbilities;
  }

  return clone;
}
