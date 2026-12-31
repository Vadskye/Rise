import type { RiseBaseClass } from '@src/character_sheet/rise_data';
import { BODY_ARMORS, SHIELDS } from '@src/equipment/armor';
import { MONSTER_WEAPONS } from '@src/monsters/weapons';
import { lookupManeuverCanonicalName, lookupSpellCanonicalName } from './ability_index';
import { resolveArchetypeKey } from './archetype_registry';
import { ensureFeatMaps } from './build_domain_validators';
import type { BuildDiagnostic } from './build_spec_types';
import { isPlainObject, pushUniqueString } from './build_validation_utils';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSortedCandidates(names: Iterable<string>): Array<{ name: string; pattern: RegExp }> {
  return [...new Set([...names].map((n) => n.trim().toLowerCase()).filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((name) => ({
      name,
      pattern: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(name)}(?:$|[^a-z0-9])`, 'i'),
    }));
}

const BODY_ARMOR_CANDIDATES = buildSortedCandidates(BODY_ARMORS);
const SHIELD_CANDIDATES = buildSortedCandidates(SHIELDS);
const WEAPON_CANDIDATES = buildSortedCandidates(MONSTER_WEAPONS);

const WEAPON_CANONICAL_ALIASES: Record<string, string> = {
  'broad sword': 'broadsword',
};

const SHIELD_EXACT_ALIASES: Record<string, string> = {
  shield: 'standard shield',
};

export function sanitizeRawName(raw: string): string {
  return raw
    .replace(
      // eslint-disable-next-line no-misleading-character-class
      /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0E\uFE0F]/gu,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitFeatSubChoice(rawName: string): { name: string; subChoice?: string } {
  const sanitized = sanitizeRawName(rawName);
  const match = sanitized.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (!match) {
    return { name: sanitized };
  }
  const name = match[1].trim();
  const subChoice = match[2].trim();
  if (!name || !subChoice) {
    return { name: sanitized };
  }
  return { name, subChoice };
}

interface EquipmentMatchResult {
  readonly canonical: string;
  readonly stripped: boolean;
}

function matchEquipmentCanonicalName(
  raw: string,
  candidates: ReadonlySet<string>,
  compiled: ReadonlyArray<{ name: string; pattern: RegExp }>,
): EquipmentMatchResult {
  const sanitized = sanitizeRawName(raw);
  const lower = sanitized.toLowerCase();
  if (candidates.has(lower)) {
    return { canonical: lower, stripped: false };
  }
  for (const entry of compiled) {
    if (entry.pattern.test(sanitized)) {
      return { canonical: entry.name, stripped: lower !== entry.name };
    }
  }
  return { canonical: raw, stripped: false };
}

/**
 * Resolves a raw equipment string against a canonical candidate list:
 * 1. Sanitize emoji/nonstandard characters, collapse whitespace, and trim.
 * 2. Exact case-insensitive match on sanitized input.
 * 3. Longest canonical candidate appearing on non-alphanumeric token boundaries.
 * Returns the original raw string if no candidate matches (so validation reports UNKNOWN_*).
 */
export function resolveEquipmentCanonicalName(
  raw: string,
  candidates: ReadonlySet<string>,
  compiled: ReadonlyArray<{ name: string; pattern: RegExp }>,
): string {
  return matchEquipmentCanonicalName(raw, candidates, compiled).canonical;
}

function resolveShieldCanonicalMatch(raw: string): EquipmentMatchResult {
  const lower = sanitizeRawName(raw).toLowerCase();
  if (lower in SHIELD_EXACT_ALIASES) {
    return { canonical: SHIELD_EXACT_ALIASES[lower], stripped: false };
  }
  return matchEquipmentCanonicalName(raw, SHIELDS, SHIELD_CANDIDATES);
}

function resolveWeaponCanonicalMatch(raw: string): EquipmentMatchResult {
  const match = matchEquipmentCanonicalName(raw, MONSTER_WEAPONS, WEAPON_CANDIDATES);
  return {
    canonical: WEAPON_CANONICAL_ALIASES[match.canonical] ?? match.canonical,
    stripped: match.stripped,
  };
}

export function normalizeBuildSpec(raw: unknown, diagnostics?: BuildDiagnostic[]): unknown {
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

  // Silently canonicalize feat names (case-insensitive + sanitized) and split trailing sub-choice
  if (Array.isArray(raw.feats)) {
    const featMaps = ensureFeatMaps();
    clone.feats = raw.feats.map((entry) => {
      if (!isPlainObject(entry) || typeof entry.name !== 'string') {
        return entry;
      }
      const hasSubChoice = typeof entry.subChoice === 'string' && entry.subChoice.trim().length > 0;
      const split = hasSubChoice
        ? { name: sanitizeRawName(entry.name) }
        : splitFeatSubChoice(entry.name);
      const canonical = featMaps.lower.get(split.name.toLowerCase())?.name ?? split.name;
      const next: Record<string, unknown> = { ...entry, name: canonical };
      if (!hasSubChoice && split.subChoice) {
        next.subChoice = split.subChoice;
      }
      return next;
    });
  }

  // Silently canonicalize equipment names (exact lowercase then longest token-boundary match)
  if (isPlainObject(raw.equipment)) {
    const nextEquipment: Record<string, unknown> = { ...raw.equipment };
    if (typeof raw.equipment.bodyArmor === 'string') {
      const match = matchEquipmentCanonicalName(
        raw.equipment.bodyArmor,
        BODY_ARMORS,
        BODY_ARMOR_CANDIDATES,
      );
      nextEquipment.bodyArmor = match.canonical;
      if (match.stripped && diagnostics) {
        diagnostics.push({
          severity: 'warning',
          code: 'EQUIPMENT_MODIFIER_STRIPPED',
          path: 'equipment.bodyArmor',
          message: `Equipment modifier text stripped from "${raw.equipment.bodyArmor}" -> "${match.canonical}".`,
        });
      }
    }
    if (typeof raw.equipment.shield === 'string') {
      const match = resolveShieldCanonicalMatch(raw.equipment.shield);
      nextEquipment.shield = match.canonical;
      if (match.stripped && diagnostics) {
        diagnostics.push({
          severity: 'warning',
          code: 'EQUIPMENT_MODIFIER_STRIPPED',
          path: 'equipment.shield',
          message: `Equipment modifier text stripped from "${raw.equipment.shield}" -> "${match.canonical}".`,
        });
      }
    }
    if (Array.isArray(raw.equipment.weapons)) {
      nextEquipment.weapons = raw.equipment.weapons.map((w, idx) => {
        if (typeof w !== 'string') {
          return w;
        }
        const match = resolveWeaponCanonicalMatch(w);
        if (match.stripped && diagnostics) {
          diagnostics.push({
            severity: 'warning',
            code: 'EQUIPMENT_MODIFIER_STRIPPED',
            path: `equipment.weapons[${idx}]`,
            message: `Equipment modifier text stripped from "${w}" -> "${match.canonical}".`,
          });
        }
        return match.canonical;
      });
    }
    if (Array.isArray(raw.equipment.weaponMults)) {
      nextEquipment.weaponMults = raw.equipment.weaponMults.map((w) =>
        typeof w === 'string' ? resolveWeaponCanonicalMatch(w).canonical : w,
      );
    }
    clone.equipment = nextEquipment;
  }

  // Resolve known Roll20 abilities.unmappedRaw entries & canonicalize maneuvers / spells
  if (isPlainObject(raw.abilities)) {
    const nextAbilities: Record<string, unknown> = { ...raw.abilities };
    const maneuvers = Array.isArray(raw.abilities.maneuvers)
      ? raw.abilities.maneuvers.map((m) =>
          typeof m === 'string' ? (lookupManeuverCanonicalName(sanitizeRawName(m)) ?? m) : m,
        )
      : raw.abilities.maneuvers;
    const spells = Array.isArray(raw.abilities.spells)
      ? raw.abilities.spells.map((s) =>
          typeof s === 'string' ? (lookupSpellCanonicalName(sanitizeRawName(s)) ?? s) : s,
        )
      : raw.abilities.spells;

    if (Array.isArray(raw.abilities.unmappedRaw)) {
      const resolvedManeuvers = Array.isArray(maneuvers) ? [...(maneuvers as string[])] : [];
      const resolvedSpells = Array.isArray(spells) ? [...(spells as string[])] : [];
      const remainingUnmapped: string[] = [];

      for (const entry of raw.abilities.unmappedRaw) {
        if (typeof entry !== 'string') {
          remainingUnmapped.push(String(entry));
          continue;
        }
        const sanitized = sanitizeRawName(entry);
        const canonicalManeuver = lookupManeuverCanonicalName(sanitized);
        if (canonicalManeuver) {
          pushUniqueString(resolvedManeuvers, canonicalManeuver);
          continue;
        }
        const canonicalSpell = lookupSpellCanonicalName(sanitized);
        if (canonicalSpell) {
          pushUniqueString(resolvedSpells, canonicalSpell);
          continue;
        }
        remainingUnmapped.push(entry);
      }

      nextAbilities.maneuvers = resolvedManeuvers;
      nextAbilities.spells = resolvedSpells;
      if (remainingUnmapped.length > 0) {
        nextAbilities.unmappedRaw = remainingUnmapped;
      } else {
        delete nextAbilities.unmappedRaw;
      }
    } else {
      if (maneuvers !== undefined) {
        nextAbilities.maneuvers = maneuvers;
      }
      if (spells !== undefined) {
        nextAbilities.spells = spells;
      }
    }

    clone.abilities = nextAbilities;
  }

  return clone;
}
