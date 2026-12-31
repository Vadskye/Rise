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
      readonly fromTarget?: boolean;
      readonly perTarget?: boolean;
      readonly onlyIfCreature?: boolean;
      readonly exertionCondition?: 'unless_vital_wound' | 'only_if_hits';
    }
  | { readonly kind: 'no_move_rest_of_turn' }
  | { readonly kind: 'barrier_cooldown' }
  | { readonly kind: 'brief_cooldown'; readonly dazed?: boolean }
  | { readonly kind: 'stamina_dazed_short_rest_cooldown'; readonly amount: number }
  | {
      readonly kind: 'ice_crystal';
      readonly amount: number;
      readonly optional?: boolean;
      readonly alsoBarrierCooldown?: boolean;
    }
  | { readonly kind: 'optional_stamina_for_minor' }
  | { readonly kind: 'vital_wound_no_effect' }
  | { readonly kind: 'see_text' };

/** Closed ability duration/type specification parsed from leading `Type:` text. */
export type AbilityTypeSpec =
  | {
      readonly kind: 'sustain';
      readonly action: 'standard' | 'minor' | 'move';
      readonly attunable?: boolean;
    }
  | { readonly kind: 'attune'; readonly deep?: boolean; readonly target?: boolean };

/** Sentence segment tagged with its active outcome section and optional feat rank level. */
export interface RawSegment {
  readonly section: ClauseSection;
  readonly text: string;
  readonly rankLevel?: number;
}

const ABBREVIATION_SUFFIXES: ReadonlySet<string> = new Set(['vs', 'ft', 'lb', 'lbs', 'e.g', 'i.e']);

const SECTION_PREFIX_RE = /^(hit|injury|critical hit|miss)\s*:\s*/i;
const COST_STAMINA_DAZED_SHORT_REST_RE =
  /^cost\s*:\s*(\d+)\s+stamina,\s*and you are dazed as a condition\.\s*you also cannot cast this spell again until you finish a short rest\.?\s*/i;
const COST_STAMINA_RE =
  /^cost\s*:\s*(\d+)\s+stamina(?:\s+from\s+(the|each)\s+target(\s+if it is a creature)?)?(?:\s*,\s*(unless you have a vital wound|only if the strike hits))?\.?\s*/i;
const COST_NO_MOVE_RE = /^cost\s*:\s*you can't move for the rest of your turn\.?\s*/i;
const COST_BARRIER_COOLDOWN_RE =
  /^cost\s*:\s*you briefly cannot use this ability or any other Barrier ability\.?\s*/i;
const COST_BRIEF_COOLDOWN_RE =
  /^cost\s*:\s*(?:you are briefly dazed and can't use this ability again|you briefly can't use this ability again)\.?\s*/i;
const COST_ICE_CRYSTAL_RE =
  /^cost\s*:\s*(\d+)\s+(optional\s+)?ice crystal\.{1,2}(?:\s+in addition,\s*you briefly cannot use this ability or any other Barrier ability\.?)?\s*/i;
const COST_OPTIONAL_STAMINA_FOR_MINOR_RE =
  /^cost\s*:\s*you can spend \d+ stamina to use this ability as a minor action\.?\s*/i;
const COST_VITAL_WOUND_NO_EFFECT_RE =
  /^cost\s*:\s*you gain a vital wound that has no vital wound effect\.?\s*/i;
const COST_SEE_TEXT_RE = /^cost\s*:\s*see text\.?\s*/i;
const TYPE_SUSTAIN_RE = /^type\s*:\s*sustain\s*\((attunable,\s*)?(standard|minor|move)\)\s*/i;
const TYPE_ATTUNE_RE = /^type\s*:\s*attune(?:\s*\((deep,\s*target|deep|target)\))?\s*/i;
const TAGS_PREFIX_RE =
  /^tags\s*:\s*[A-Za-z][A-Za-z0-9,\s-]*?(?=\s+(?:make|you|choose|if|the|as|remove|when|whenever|target|each|up|roll|gain|create)\b)/i;
const EMBEDDED_TITLE_RE = /^[A-Z][A-Za-z0-9\s'-]+:\s*(?=make\b)/i;
const PAREN_SEE_RE = /\s*\(see [^)]+\)/gi;

function parseCostPrefix(rest: string): {
  readonly rest: string;
  readonly cost?: AbilityCostSpec;
} {
  const dazedShortRestMatch = COST_STAMINA_DAZED_SHORT_REST_RE.exec(rest);
  if (dazedShortRestMatch) {
    return {
      cost: {
        kind: 'stamina_dazed_short_rest_cooldown',
        amount: Number.parseInt(dazedShortRestMatch[1], 10),
      },
      rest: rest.slice(dazedShortRestMatch[0].length),
    };
  }

  const staminaMatch = COST_STAMINA_RE.exec(rest);
  if (staminaMatch) {
    const scopeRaw = staminaMatch[2]?.toLowerCase();
    const onlyIfCreature = Boolean(staminaMatch[3]);
    const condRaw = staminaMatch[4]?.toLowerCase();
    const exertionCondition =
      condRaw === 'unless you have a vital wound'
        ? 'unless_vital_wound'
        : condRaw === 'only if the strike hits'
          ? 'only_if_hits'
          : undefined;
    return {
      cost: {
        kind: 'stamina',
        amount: Number.parseInt(staminaMatch[1], 10),
        ...(scopeRaw ? { fromTarget: true } : {}),
        ...(scopeRaw === 'each' ? { perTarget: true } : {}),
        ...(onlyIfCreature ? { onlyIfCreature: true } : {}),
        ...(exertionCondition ? { exertionCondition } : {}),
      },
      rest: rest.slice(staminaMatch[0].length),
    };
  }

  const noMoveMatch = COST_NO_MOVE_RE.exec(rest);
  if (noMoveMatch) {
    return { cost: { kind: 'no_move_rest_of_turn' }, rest: rest.slice(noMoveMatch[0].length) };
  }

  const barrierMatch = COST_BARRIER_COOLDOWN_RE.exec(rest);
  if (barrierMatch) {
    return { cost: { kind: 'barrier_cooldown' }, rest: rest.slice(barrierMatch[0].length) };
  }

  const briefMatch = COST_BRIEF_COOLDOWN_RE.exec(rest);
  if (briefMatch) {
    const dazed = /dazed/i.test(briefMatch[0]);
    return {
      cost: { kind: 'brief_cooldown', ...(dazed ? { dazed: true } : {}) },
      rest: rest.slice(briefMatch[0].length),
    };
  }

  const iceCrystalMatch = COST_ICE_CRYSTAL_RE.exec(rest);
  if (iceCrystalMatch) {
    const optional = Boolean(iceCrystalMatch[2]);
    const alsoBarrierCooldown = /Barrier ability/i.test(iceCrystalMatch[0]);
    return {
      cost: {
        kind: 'ice_crystal',
        amount: Number.parseInt(iceCrystalMatch[1], 10),
        ...(optional ? { optional: true } : {}),
        ...(alsoBarrierCooldown ? { alsoBarrierCooldown: true } : {}),
      },
      rest: rest.slice(iceCrystalMatch[0].length),
    };
  }

  const optMinorMatch = COST_OPTIONAL_STAMINA_FOR_MINOR_RE.exec(rest);
  if (optMinorMatch) {
    return {
      cost: { kind: 'optional_stamina_for_minor' },
      rest: rest.slice(optMinorMatch[0].length),
    };
  }

  const vitalWoundMatch = COST_VITAL_WOUND_NO_EFFECT_RE.exec(rest);
  if (vitalWoundMatch) {
    return {
      cost: { kind: 'vital_wound_no_effect' },
      rest: rest.slice(vitalWoundMatch[0].length),
    };
  }

  const seeMatch = COST_SEE_TEXT_RE.exec(rest);
  if (seeMatch) {
    return { cost: { kind: 'see_text' }, rest: rest.slice(seeMatch[0].length) };
  }

  return { rest };
}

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
  const normalized = input
    .replace(/\u2019/g, "'")
    .replace(PAREN_SEE_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parsedCost = parseCostPrefix(normalized);
  let rest = parsedCost.rest;
  const cost = parsedCost.cost;
  let abilityType: AbilityTypeSpec | undefined;

  const sustainMatch = TYPE_SUSTAIN_RE.exec(rest);
  if (sustainMatch) {
    const attunable = Boolean(sustainMatch[1]);
    abilityType = {
      kind: 'sustain',
      action: sustainMatch[2].toLowerCase() as 'standard' | 'minor' | 'move',
      ...(attunable ? { attunable: true } : {}),
    };
    rest = rest.slice(sustainMatch[0].length);
  } else {
    const attuneMatch = TYPE_ATTUNE_RE.exec(rest);
    if (attuneMatch) {
      const qual = attuneMatch[1]?.toLowerCase().replace(/\s+/g, '');
      const deep = qual === 'deep' || qual === 'deep,target';
      const target = qual === 'target' || qual === 'deep,target';
      abilityType = {
        kind: 'attune',
        ...(deep ? { deep: true } : {}),
        ...(target ? { target: true } : {}),
      };
      rest = rest.slice(attuneMatch[0].length);
    }
  }

  const tagsMatch = TAGS_PREFIX_RE.exec(rest);
  if (tagsMatch) {
    rest = rest.slice(tagsMatch[0].length);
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
  const cleaned = text
    .replace(/\\(?:begin|end)raggeditemize\b/g, ' ')
    .replace(/(\bextra damage)\s+(?=\d+\s+[+-]\d+)/gi, '$1. ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const raw of splitIntoSentences(cleaned)) {
    let body = raw;
    const prefix = SECTION_PREFIX_RE.exec(body);
    if (prefix) {
      currentSection = sectionFromLabel(prefix[1]);
      body = body.slice(prefix[0].length).trim();
    }

    const rankMatch = /^(\d+)\s+((?:[A-Z]|[+-]\d).*)$/.exec(body);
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
