/**
 * Pure header-metadata stripping, abbreviation-aware sentence splitting, and
 * outcome-section segmentation for active Rise ability descriptions (Layer 3).
 */

/** Outcome section label attached to a sentence inside an active ability description. */
export type ClauseSection = 'body' | 'hit' | 'injury' | 'crit' | 'miss';

/** Closed cost specification parsed from leading `Cost:` text. */
export type AbilityCostSpec =
  | {
      readonly kind: 'stamina';
      readonly amount: number;
      readonly exertionCondition?: 'unless_vital_wound' | 'only_if_hits';
    }
  | { readonly kind: 'no_move_rest_of_turn' }
  | { readonly kind: 'see_text' };

/** Closed ability duration/type specification parsed from leading `Type:` text. */
export type AbilityTypeSpec =
  | { readonly kind: 'sustain'; readonly action: 'standard' | 'minor' | 'move' }
  | { readonly kind: 'attune' };

/** Sentence segment tagged with its active outcome section and optional feat rank level. */
export interface RawSegment {
  readonly section: ClauseSection;
  readonly text: string;
  readonly rankLevel?: number;
}

const ABBREVIATION_SUFFIXES: ReadonlySet<string> = new Set(['vs', 'ft', 'lb', 'lbs', 'e.g', 'i.e']);

const SECTION_PREFIX_RE = /^(hit|injury|critical hit|miss)\s*:\s*/i;
const COST_STAMINA_RE =
  /^cost\s*:\s*(\d+)\s+stamina(?:\s*,\s*(unless you have a vital wound|only if the strike hits))?\.?\s*/i;
const COST_NO_MOVE_RE = /^cost\s*:\s*you can't move for the rest of your turn\.?\s*/i;
const COST_SEE_TEXT_RE = /^cost\s*:\s*see text\.?\s*/i;
const TYPE_SUSTAIN_RE = /^type\s*:\s*sustain\s*\((standard|minor|move)\)\s*/i;
const TYPE_ATTUNE_RE = /^type\s*:\s*attune\s*/i;
const EMBEDDED_TITLE_RE = /^[A-Z][A-Za-z0-9\s'-]+:\s*(?=make\b)/i;
const PAREN_SEE_RE = /\s*\(see [^)]+\)/gi;

/**
 * Strips leading `Cost:`, `Type:`, embedded ability titles, and `(see ...)` parentheticals.
 * Parenthetical `(see ...)` notes are stripped before cost matching so forms such as
 * `Cost: 1 stamina (see text).` leave no stray period behind.
 */
export function stripHeaderMetadata(input: string): {
  readonly text: string;
  readonly cost?: AbilityCostSpec;
  readonly abilityType?: AbilityTypeSpec;
} {
  let rest = input
    .replace(/\u2019/g, "'")
    .replace(PAREN_SEE_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  let cost: AbilityCostSpec | undefined;
  let abilityType: AbilityTypeSpec | undefined;

  const staminaMatch = COST_STAMINA_RE.exec(rest);
  if (staminaMatch) {
    const condRaw = staminaMatch[2]?.toLowerCase();
    const exertionCondition =
      condRaw === 'unless you have a vital wound'
        ? 'unless_vital_wound'
        : condRaw === 'only if the strike hits'
          ? 'only_if_hits'
          : undefined;
    cost = {
      kind: 'stamina',
      amount: Number.parseInt(staminaMatch[1], 10),
      ...(exertionCondition ? { exertionCondition } : {}),
    };
    rest = rest.slice(staminaMatch[0].length);
  } else {
    const noMoveMatch = COST_NO_MOVE_RE.exec(rest);
    if (noMoveMatch) {
      cost = { kind: 'no_move_rest_of_turn' };
      rest = rest.slice(noMoveMatch[0].length);
    } else {
      const seeMatch = COST_SEE_TEXT_RE.exec(rest);
      if (seeMatch) {
        cost = { kind: 'see_text' };
        rest = rest.slice(seeMatch[0].length);
      }
    }
  }

  const sustainMatch = TYPE_SUSTAIN_RE.exec(rest);
  if (sustainMatch) {
    abilityType = {
      kind: 'sustain',
      action: sustainMatch[1].toLowerCase() as 'standard' | 'minor' | 'move',
    };
    rest = rest.slice(sustainMatch[0].length);
  } else {
    const attuneMatch = TYPE_ATTUNE_RE.exec(rest);
    if (attuneMatch) {
      abilityType = { kind: 'attune' };
      rest = rest.slice(attuneMatch[0].length);
    }
  }

  const titleMatch = EMBEDDED_TITLE_RE.exec(rest);
  if (titleMatch) {
    rest = rest.slice(titleMatch[0].length);
  }

  return {
    text: rest.trim(),
    ...(cost ? { cost } : {}),
    ...(abilityType ? { abilityType } : {}),
  };
}

function endsWithAbbreviation(text: string, dotIndex: number): boolean {
  let start = dotIndex;
  while (start > 0 && /[A-Za-z.]/.test(text[start - 1])) {
    start--;
  }
  const token = text.slice(start, dotIndex).toLowerCase();
  return ABBREVIATION_SUFFIXES.has(token);
}

/** Splits normalized ability prose into sentences without breaking common abbreviations. */
export function splitIntoSentences(text: string): readonly string[] {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '.') {
      continue;
    }
    if (endsWithAbbreviation(text, i)) {
      continue;
    }
    const isBoundary = i + 1 === text.length || text[i + 1] === ' ';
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

/** Maps a section header label (`Hit`, `Injury`, `Critical hit`, `Miss`) to a `ClauseSection`. */
export function sectionFromLabel(label: string): ClauseSection {
  const lower = label.toLowerCase();
  if (lower === 'hit') {
    return 'hit';
  }
  if (lower === 'injury') {
    return 'injury';
  }
  if (lower === 'critical hit') {
    return 'crit';
  }
  return 'miss';
}

/** Segments ability prose into sentences tagged with outcome sections and optional rank prefixes. */
export function segmentSentences(text: string): readonly RawSegment[] {
  const segments: RawSegment[] = [];
  let currentSection: ClauseSection = 'body';

  for (const raw of splitIntoSentences(text)) {
    let body = raw;
    const prefix = SECTION_PREFIX_RE.exec(body);
    if (prefix) {
      currentSection = sectionFromLabel(prefix[1]);
      body = body.slice(prefix[0].length).trim();
    }

    const rankMatch = /^(\d+)\s+([A-Z].*)$/.exec(body);
    if (rankMatch) {
      segments.push({
        section: currentSection,
        rankLevel: Number.parseInt(rankMatch[1], 10),
        text: rankMatch[2].trim(),
      });
      continue;
    }

    segments.push({ section: currentSection, text: body });
  }

  return segments;
}
