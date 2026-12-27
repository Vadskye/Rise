/**
 * Pure extraction helpers for embedded LaTeX ability blocks and passive prose
 * segmentation (Layer 3). Shared by `passive_parser.ts` and `passive_classifiers.ts`.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { PassiveModPayload } from '@src/compiler/ast';

/** Embedded LaTeX ability block sliced from a passive feature description. */
export interface EmbeddedAbilityBlock {
  readonly macro: string;
  readonly name: string;
  readonly rawBody: string;
}

const EMBEDDED_BLOCK_RE =
  /\\begin((?:magical)?(?:(?:active|attune|triggered|elite)ability|sustainability))([\s\S]*?)\\end\1/gi;

const EMBEDDED_ACTION_WORDS =
  /\s*(?:Standard action|Minor action|Move action|Triggered(?: action)?|Free action|One minute|Full-round action|Immediate action|\d+\s+hours?)/i;

const KNOWN_EMBEDDED_SLUGS: Readonly<Record<string, string>> = {
  'mage armor': 'mage_armor',
  'second wind': 'second_wind',
  'resilient blow': 'resilient_blow',
  'disciplined blow': 'disciplined_blow',
  'adaptive blow': 'adaptive_blow',
  'savage rush': 'savage_rush',
  darkstalker: 'darkstalker',
  contingency: 'contingency',
  'sneak attack': 'sneak_attack',
};

/** Converts a display name into a deterministic snake_case slug. */
export function toPassiveSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\+/g, '_plus')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Splits normalized rules text into sentences while keeping decimal/abbreviated periods intact.
 */
export function splitPassiveSentences(text: string): readonly string[] {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '.') {
      continue;
    }
    const prev = text.slice(Math.max(0, i - 2), i).toLowerCase();
    if (prev === 'vs' || prev === 'ft') {
      continue;
    }
    const isBoundary = i + 1 === text.length || /\s/.test(text[i + 1]);
    if (!isBoundary) {
      continue;
    }
    const slice = text.slice(start, i + 1).trim();
    if (slice.length > 0) {
      sentences.push(slice);
    }
    start = i + 1;
  }
  const tail = text.slice(start).trim();
  if (tail.length > 0) {
    sentences.push(tail);
  }
  return sentences;
}

function inferEmbeddedName(body: string, fallbackName: string): string {
  const trimmed = body.trim();
  const actionMatch = EMBEDDED_ACTION_WORDS.exec(trimmed);
  if (actionMatch && actionMatch.index > 0) {
    const candidate = trimmed.slice(0, actionMatch.index).trim();
    if (candidate.length > 0 && candidate.length <= 48) {
      return candidate;
    }
  }
  return fallbackName;
}

/**
 * Extracts and strips embedded LaTeX ability blocks from normalized text.
 * Matches all ability environments defined in `normalize.ts` (`KNOWN_ABILITY_ENVIRONMENTS`).
 */
export function extractEmbeddedAbilities(
  normalizedText: string,
  fallbackName = 'Unnamed Ability',
): {
  readonly embeddedAbilities: readonly EmbeddedAbilityBlock[];
  readonly remainingText: string;
} {
  const embeddedAbilities: EmbeddedAbilityBlock[] = [];
  const remainingText = normalizedText
    .replace(EMBEDDED_BLOCK_RE, (_full, envName: string, body: string) => {
      const macro = envName.toLowerCase();
      const cleanedBody = body.trim();
      const name = inferEmbeddedName(cleanedBody, fallbackName);
      embeddedAbilities.push({ macro, name, rawBody: cleanedBody });
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  return { embeddedAbilities, remainingText };
}

/** Maps an embedded ability block name to its canonical choice/routing slug. */
export function resolveEmbeddedAbilitySlug(name: string): string {
  const key = name.trim().toLowerCase();
  return KNOWN_EMBEDDED_SLUGS[key] ?? toPassiveSlug(name);
}

/**
 * Parses `Mage Armor` body armor + optional free-hand buckler shield bonuses.
 * Why: per the rule text, the optional buckler grants `+1` Armor and `0` durability
 * (`+2` Armor / `+1` durability total), fixing legacy `wizard.ts:612-621`'s `+2` durability bug.
 */
export function parseMageArmorBlock(body: string): PassiveModPayload | undefined {
  const bodyArmorMatch =
    /body armor that provides a \+(\d+) bonus to your Armor defense and a \+(\d+) bonus to your durability/i.exec(
      body,
    );
  const shieldMatch =
    /functions like a buckler,\s*granting you a \+(\d+) bonus to your Armor defense/i.exec(body);
  if (!bodyArmorMatch || !shieldMatch) {
    return undefined;
  }
  return {
    kind: 'optional_shield_armor',
    armorBonus: Number.parseInt(bodyArmorMatch[1], 10),
    durabilityBonus: Number.parseInt(bodyArmorMatch[2], 10),
    optionalShieldBonus: Number.parseInt(shieldMatch[1], 10),
  };
}
