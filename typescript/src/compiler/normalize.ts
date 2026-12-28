/**
 * Shared pure LaTeX normalizer for the Rise rules compiler (Layer 0 leaf).
 * Seeded from lib/damage.tex, lib/buffs_and_debuffs.tex, lib/commands.tex,
 * lib/tags.tex, lib/links.tex, and lib/active_abilities.tex.
 */

/** Canonicalizes a word token consistently across lexer, combinators, and clustering. */
export function canonicalizeWord(raw: string): string {
  return raw.replace(/\u2019/g, "'").toLowerCase();
}

/**
 * Strips LaTeX `%` comments while preserving escaped `\%` and `\\%` line breaks.
 * TeX treats `%` as a comment starter only when preceded by an even number of backslashes.
 */
export function stripLatexComments(text: string): string {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      let slashEnd = i;
      while (slashEnd < text.length && text[slashEnd] === '\\') {
        slashEnd++;
      }
      out.push(text.slice(i, slashEnd));
      if (slashEnd < text.length && text[slashEnd] === '%') {
        if ((slashEnd - i) % 2 === 0) {
          // Even backslashes (e.g. `\\%`): comment starts at `%`.
          while (slashEnd < text.length && text[slashEnd] !== '\n') {
            slashEnd++;
          }
          i = slashEnd;
          continue;
        }
        // Odd backslashes (e.g. `\%`): literal percent sign.
        out.push('%');
        i = slashEnd + 1;
        continue;
      }
      i = slashEnd;
      continue;
    }
    if (ch === '%') {
      while (i < text.length && text[i] !== '\n') {
        i++;
      }
      continue;
    }
    out.push(ch);
    i++;
  }
  return out.join('');
}

const DAMAGE_RANKS: readonly (readonly [string, string, string])[] = [
  ['zero', '1d4 {u} + half power', '1d6 {u}'],
  ['one', '1d6 {u} + half power', '1d10 {u}'],
  ['two', '1d10 {u} + half power', '1d8+1d6 {u}'],
  ['three', '1d8 {u} + power', '3d8 {u}'],
  ['four', '2d6 {u} + power', '5d6 {u}'],
  ['five', '1d6 {u} plus 1d6 per 2 power', '7d6 {u}'],
  ['six', '3d6 {u} plus 1d6 per 2 power', '6d10 {u}'],
  ['seven', '3d8 {u} plus 1d8 per 2 power', '9d10 {u}'],
  ['eight', '3d10 {u} plus 1d10 per 2 power', '12d10 {u}'],
  ['nine', '6d6 {u} plus 1d6 per power', '17d10 {u}'],
  ['ten', '6d8 {u} plus 1d8 per power', '22d10 {u}'],
];

const CONDITION_MACROS = (
  'blinded charmed confused dazed dazzled deafened dominated enraged exposed ' +
  'frightened goaded grappled helpless panicked prone sickened slowed squeezing ' +
  'stasis unsteady unaware unconscious distracted braced empowered focused ' +
  'fortified honed maximized primed shielded steeled resistant vulnerable'
).split(' ');

const ABILITY_TAG_NAMES = (
  'Attune Auditory Blood Brawling Compulsion Creation Curse Detection Emotion ' +
  'Impact Keen Life Manifestation Physical Ritual Scrying Soul Speech Spell ' +
  'Subdual Subtle Sustain Trap Visual Barrier Acid Air Cold Earth Electricity ' +
  'Fire Poison Water'
).split(' ');

function buildDamageMacroMap(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [rank, full, low] of DAMAGE_RANKS) {
    map[`damagerank${rank}`] = full.replace('{u}', 'damage');
    map[`damagerank${rank}low`] = low.replace('{u}', 'damage');
    map[`hprank${rank}`] = full.replace('{u}', 'hit points');
    map[`hprank${rank}low`] = low.replace('{u}', 'hit points');
  }
  return map;
}

/** Semantic macros seeded from lib/damage.tex, lib/buffs_and_debuffs.tex, lib/commands.tex, lib/tags.tex. */
export const SEMANTIC_MACRO_MAP: Readonly<Record<string, string>> = {
  ...buildDamageMacroMap(),
  ...Object.fromEntries(CONDITION_MACROS.map((name) => [name, name])),
  partiallyunaware: 'partially unaware',
  ...Object.fromEntries(ABILITY_TAG_NAMES.map((tag) => [`at${tag}`, tag])),
  atSizeBased: 'Size-Based',

  // lib/commands.tex
  minus: '-',
  plus: '+',
  add: ' + ',
  sub: ' - ',
  mult: 'x',
  x: 'x',
  tdash: '---',
  rngshort: 'Short',
  rngmed: 'Medium',
  rnglong: 'Long',
  rngdist: 'Distant',
  shortrange: 'Short range',
  medrange: 'Medium range',
  longrange: 'Long range',
  distrange: 'Distant range',
  extrange: 'Extreme range',
  shortrangeless: 'Short',
  medrangeless: 'Medium',
  longrangeless: 'Long',
  distrangeless: 'Distant',
  extrangeless: 'Extreme',
  areatiny: 'Tiny',
  areasmall: 'Small',
  areamed: 'Medium',
  arealarge: 'Large',
  areahuge: 'Huge',
  areagarg: 'Gargantuan',
  tinyarea: 'Tiny',
  smallarea: 'Small',
  medarea: 'Medium',
  largearea: 'Large',
  hugearea: 'Huge',
  gargarea: 'Gargantuan',
  tinyarealong: 'Tiny',
  smallarealong: 'Small',
  medarealong: 'Medium',
  largearealong: 'Large',
  hugearealong: 'Huge',
  gargarealong: 'Gargantuan',
  brief: 'brief',
  briefly: 'briefly',
  magical: 'magical',
  hit: 'Hit: ',
  injury: 'Injury: ',
  crit: 'Critical hit: ',
  miss: 'Miss: ',
  critcondition:
    'Critical hit: The condition must be removed an additional time before the effect ends.',
  featpre: 'Prerequisite: ',
  featpres: 'Prerequisites: ',
  abilitycost: 'Cost: ',
  abilityusagetime: 'Usage time: ',
  abilitytags: 'Tags: ',
  advancement: 'Advancement: ',
};

const HEADER_UNWRAP_MACROS: ReadonlySet<string> = new Set(
  'parhead parheadindent itemhead subcf subsk subparhead classbasics domainability magicaldomainability'.split(
    ' ',
  ),
);

/** Formatting/link macros whose required `{...}` argument is unwrapped and normalized recursively. */
export const UNWRAP_FORMATTING_MACROS: ReadonlySet<string> = new Set([
  ...HEADER_UNWRAP_MACROS,
  ...(
    'glossterm abilitytag weapontag debuff buff trait sense creatureorigin creaturetype ' +
    'creaturesubtype sphereterm pcref tref emph textit textbf textrm textmd textsf ' +
    'texttt textsc textsuperscript mbox tb spelldesc spell cantrip maneuver stance ' +
    'ritual ability combatstyle sphere magicitem mitem featref magicalfeatref itemref ' +
    'itemname fn nth reminder target targets rank level featlevel trefnp columncaption'
  ).split(' '),
]);

/** Macros whose `{...}` argument is dropped completely during normalization. */
export const STRIP_FORMATTING_MACROS: ReadonlySet<string> = new Set([
  'nonsectionlabel',
  'label',
  'hypertargetraised',
  'longreminder',
]);

const INLINE_NOOP_MACROS: ReadonlySet<string> = new Set(
  'xspace sparkle poison potion dismissable'.split(' '),
);

/** Zero-argument formatting/layout macros removed cleanly during normalization. */
export const NOOP_FORMATTING_MACROS: ReadonlySet<string> = new Set([
  ...INLINE_NOOP_MACROS,
  ...'rankline noindent indent par pari newline hrulefill phantomsection tableheaderrule targetrule item textwidth columnwidth lcol beginraggeditemize endraggeditemize'.split(
    ' ',
  ),
]);

/**
 * List environments whose `\begin{<env>}` and `\end{<env>}` tags are stripped
 * while keeping inner content. Intentionally omits `raggeditemize`:
 * `passive_stat_rules.ts:46` depends on `\beginraggeditemize ... \endraggeditemize`
 * across 13 archetype choice lists.
 */
export const NOOP_LIST_ENVIRONMENTS: ReadonlySet<string> = new Set([
  'itemize',
  'mdframeditemize',
  'mdframedraggeditemize',
]);

/** Environment names defined in lib/active_abilities.tex. */
export const KNOWN_ABILITY_ENVIRONMENTS: ReadonlySet<string> = new Set(
  (
    'eliteability magicaleliteability triggeredability magicaltriggeredability ' +
    'activeability magicalactiveability sustainability magicalsustainability ' +
    'attuneability magicalattuneability'
  ).split(' '),
);

/** Complete set of recognized LaTeX macro names (used by audit_rules.ts to flag unmapped macros). */
export const KNOWN_LATEX_MACROS: ReadonlySet<string> = new Set([
  ...Object.keys(SEMANTIC_MACRO_MAP),
  ...UNWRAP_FORMATTING_MACROS,
  ...STRIP_FORMATTING_MACROS,
  ...NOOP_FORMATTING_MACROS,
]);

const NUMBER_WORDS: Readonly<Record<string, string>> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
};

const PRONOUN_ONE_PREDECESSORS: ReadonlySet<string> = new Set([
  'no',
  'any',
  'each',
  'every',
  'another',
  'this',
  'that',
]);

const PROPER_NOUN_CONNECTORS: ReadonlySet<string> = new Set(['of', 'the', 'and']);

function skipWhitespaceAndOptionalArg(text: string, start: number): number {
  let i = start;
  while (i < text.length && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n')) {
    i++;
  }
  if (text[i] === '[') {
    let depth = 1;
    i++;
    while (i < text.length && depth > 0) {
      if (text[i] === '[') {
        depth++;
      } else if (text[i] === ']') {
        depth--;
      }
      i++;
    }
    while (i < text.length && (text[i] === ' ' || text[i] === '\t')) {
      i++;
    }
  }
  return i;
}

function readBalancedBracedArg(
  text: string,
  start: number,
): { readonly content: string; readonly end: number } | undefined {
  let i = start;
  while (i < text.length && (text[i] === ' ' || text[i] === '\t')) {
    i++;
  }
  if (text[i] !== '{') {
    return undefined;
  }
  let depth = 1;
  const contentStart = i + 1;
  i++;
  while (i < text.length && depth > 0) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (text[i] === '{') {
      depth++;
    } else if (text[i] === '}') {
      depth--;
    }
    i++;
  }
  if (depth !== 0) {
    return undefined;
  }
  return { content: text.slice(contentStart, i - 1), end: i };
}

function expandMacros(text: string): string {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') {
      if (i + 1 >= text.length) {
        out.push(ch);
        i++;
        continue;
      }
      const next = text[i + 1];
      if (next === '%' || next === '$' || next === '&' || next === '#' || next === '_') {
        out.push(next);
        i += 2;
        continue;
      }
      if (next === '\\' || next === ',' || next === ' ') {
        out.push(' ');
        i += 2;
        continue;
      }
      if (!/[a-zA-Z]/.test(next)) {
        out.push(ch, next);
        i += 2;
        continue;
      }
      let end = i + 1;
      while (end < text.length && /[a-zA-Z]/.test(text[end])) {
        end++;
      }
      const macroName = text.slice(i + 1, end);
      const afterStar = text[end] === '*' ? end + 1 : end;

      if (Object.prototype.hasOwnProperty.call(SEMANTIC_MACRO_MAP, macroName)) {
        out.push(SEMANTIC_MACRO_MAP[macroName]);
        i = end;
        continue;
      }
      if (macroName === 'begin' || macroName === 'end') {
        const arg = readBalancedBracedArg(text, skipWhitespaceAndOptionalArg(text, afterStar));
        if (arg && NOOP_LIST_ENVIRONMENTS.has(arg.content.trim())) {
          out.push(' ');
          i = skipWhitespaceAndOptionalArg(text, arg.end);
          continue;
        }
      }
      if (NOOP_FORMATTING_MACROS.has(macroName)) {
        if (!INLINE_NOOP_MACROS.has(macroName)) {
          out.push(' ');
        }
        i = afterStar;
        continue;
      }
      if (STRIP_FORMATTING_MACROS.has(macroName)) {
        const arg = readBalancedBracedArg(text, skipWhitespaceAndOptionalArg(text, afterStar));
        if (arg) {
          out.push(' ');
          i = arg.end;
          continue;
        }
        i = afterStar;
        continue;
      }
      if (UNWRAP_FORMATTING_MACROS.has(macroName)) {
        const arg = readBalancedBracedArg(text, skipWhitespaceAndOptionalArg(text, afterStar));
        if (arg) {
          const inner = expandMacros(arg.content);
          if (macroName === 'reminder') {
            out.push('(', inner, ')');
          } else if (HEADER_UNWRAP_MACROS.has(macroName)) {
            out.push(inner, ':');
          } else {
            out.push(inner);
          }
          i = arg.end;
          continue;
        }
      }
      // Unrecognized macro: pass through verbatim so lexer emits a `macro` token.
      out.push(`\\${macroName}`);
      i = end;
      continue;
    }
    if (ch === '{' || ch === '}') {
      i++;
      continue;
    }
    out.push(ch === '~' ? ' ' : ch);
    i++;
  }
  return out.join('');
}

function isCapitalizedWord(word: string): boolean {
  return word.length > 0 && word[0] >= 'A' && word[0] <= 'Z';
}

function isPrecededByProperNoun(
  text: string,
  matches: readonly RegExpMatchArray[],
  idx: number,
): boolean {
  let cursorIdx = idx;
  for (let steps = 0; steps < 2 && cursorIdx > 0; steps++) {
    const curStart = matches[cursorIdx].index ?? 0;
    const prev = matches[cursorIdx - 1];
    const gap = text.slice((prev.index ?? 0) + prev[0].length, curStart);
    if (!/^[ \t]+$/.test(gap)) {
      return false;
    }
    if (isCapitalizedWord(prev[0])) {
      return true;
    }
    if (!PROPER_NOUN_CONNECTORS.has(prev[0].toLowerCase())) {
      return false;
    }
    cursorIdx--;
  }
  return false;
}

function rewriteNumberWordsPreservingProperNouns(text: string): string {
  const matches = [...text.matchAll(/[A-Za-z]+/g)];
  if (matches.length === 0) {
    return text;
  }
  const out: string[] = [];
  let cursor = 0;
  for (let idx = 0; idx < matches.length; idx++) {
    const match = matches[idx];
    const start = match.index ?? 0;
    const raw = match[0];
    const end = start + raw.length;
    out.push(text.slice(cursor, start));

    const lower = raw.toLowerCase();
    const digit = Object.prototype.hasOwnProperty.call(NUMBER_WORDS, lower)
      ? NUMBER_WORDS[lower]
      : undefined;

    let shouldRewrite = digit !== undefined;
    if (shouldRewrite && isCapitalizedWord(raw)) {
      const next = idx + 1 < matches.length ? matches[idx + 1] : undefined;
      const nextGap = next ? text.slice(end, next.index ?? end) : '';
      const adjacentCapNext =
        next !== undefined && /^[ \t-]+$/.test(nextGap) && isCapitalizedWord(next[0]);
      if (adjacentCapNext || isPrecededByProperNoun(text, matches, idx)) {
        shouldRewrite = false;
      }
    }
    if (shouldRewrite && lower === 'one' && idx > 0) {
      const prev = matches[idx - 1];
      const prevGap = text.slice((prev.index ?? 0) + prev[0].length, start);
      if (/^[ \t]+$/.test(prevGap) && PRONOUN_ONE_PREDECESSORS.has(prev[0].toLowerCase())) {
        shouldRewrite = false;
      }
    }

    out.push(shouldRewrite && digit !== undefined ? digit : raw);
    cursor = end;
  }
  out.push(text.slice(cursor));
  return out.join('');
}

/**
 * Normalizes a LaTeX rules text unit into a single clean stream while keeping
 * sentence punctuation (`.`) intact for multi-sentence parsing.
 */
export function normalizeUnitText(raw: string): string {
  const withoutComments = stripLatexComments(raw);
  const withoutTables = withoutComments
    .replace(/\\begin\{columntable\}[\s\S]*?\\end\{columntable\}/g, ' ')
    .replace(/\\begin\{dtabularx\}[\s\S]*?\\end\{dtabularx\}/g, ' ');
  const quotesNormalized = withoutTables
    .replace(/``/g, '"')
    .replace(/''/g, '"')
    .replace(/\u2019/g, "'");
  const expanded = expandMacros(quotesNormalized);
  const withCreatureName = expanded.replace(/\$name\b/g, 'creature');
  const collapsed = withCreatureName.replace(/\s+/g, ' ').trim();
  return rewriteNumberWordsPreservingProperNouns(collapsed);
}

/**
 * Produces a clustering key for unparsed-clause frequency analysis (`audit_rules.ts`),
 * sharing the exact same normalizer as the compiler front-ends.
 */
export function normalizeForClustering(raw: string): string {
  const normalized = canonicalizeWord(normalizeUnitText(raw));
  return normalized
    .replace(/\b\d+d\d+\b/g, '<dice>')
    .replace(/\b\d+(?:st|nd|rd|th)\b/g, '<ord>')
    .replace(/\b\d+\b/g, '<n>');
}
