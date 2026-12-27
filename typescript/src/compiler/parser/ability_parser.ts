/**
 * Single-stream multi-sentence parser for active Rise abilities (Layer 3, pure).
 * Combines `constants_match.ts` boilerplate short-circuiting, `combinators.ts`
 * token-cursor slicing, and `clause_patterns.ts` validated registries to produce
 * structured `ClauseAst` nodes plus lossless closed-union specs for Step 4b lowering.
 */

import {
  defenseHandle,
  effectHandle,
  type AreaShape,
  type AreaSizeCode,
  type AttackClauseOptions,
  type AttackExtraDamageOptions,
  type AttackRerollOptions,
  type ClauseAst,
  type ConditionalSecondaryDefenseIR,
  type DurationAst,
  type RangeBandCode,
  type TargetAst,
} from '@src/compiler/ast';
import { createCursor, isAtEnd, peek, advance } from '@src/compiler/combinators';
import { matchWholeConstant, type BoilerplateConstantKey } from '@src/compiler/constants_match';
import type { Token } from '@src/compiler/lexer';
import {
  coreAttackDefenseRegistry,
  maneuverModifierRegistry,
  spellBuffRegistry,
  type ParsedClauseItem,
  type ParsedDamageFormula,
} from '@src/compiler/parser/clause_patterns';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

/** Outcome section label attached to a sentence inside an active ability description. */
export type ClauseSection = 'body' | 'hit' | 'injury' | 'crit' | 'miss';

/** Closed cost specification parsed from leading `Cost:` text. */
export type AbilityCostSpec =
  | { readonly kind: 'stamina'; readonly amount: number }
  | { readonly kind: 'see_text' };

/** Closed ability duration/type specification parsed from leading `Type:` text. */
export type AbilityTypeSpec =
  | { readonly kind: 'sustain'; readonly action: 'standard' | 'minor' | 'move' }
  | { readonly kind: 'attune' };

/** Structured damage-over-time specification extracted from a hit/injury clause. */
export interface ParsedDotSpec {
  readonly trigger: 'hit' | 'injury';
  readonly effect: EngineEffectId;
  readonly duration: 'brief';
  readonly formula:
    | { readonly kind: 'power_fraction'; readonly powerFactor: 0.5 | 1 }
    | { readonly kind: 'strike_damage' }
    | { readonly kind: 'dice_plus_power'; readonly damage: ParsedDamageFormula };
  readonly noDotOnMiss?: boolean;
}

/** Structured self or target effect specification paired with a timing phase. */
export interface ParsedEffectSpec {
  readonly effect: EngineEffectId;
  readonly duration: 'brief' | 'condition';
}

/** Structured area targeting metadata preserving Rise size/range codes. */
export interface ParsedAreaSpec {
  readonly shape: AreaShape;
  readonly size: AreaSizeCode;
  readonly range?: RangeBandCode;
  readonly selector: 'everything' | 'creature';
}

/** Structured reactive attack payload for counter-attack buffs such as Fire Shield. */
export interface ParsedReactiveAttack {
  readonly trigger: 'on_melee_attack_against_self';
  readonly duration: 'brief';
  readonly defenses: readonly RiseDefense[];
  readonly damageFormula: ParsedDamageFormula;
}

/** Structured delayed-detonation hook marker (e.g. `spell:delayed fireball`). */
export interface DelayedHookSpec {
  readonly kind: 'delayed_detonation';
  readonly delayTurns: 1;
  readonly timing: 'end_of_next_turn';
  readonly beadSize: 'fine' | AreaSizeCode;
  readonly range: RangeBandCode;
  readonly cancelDamageType?: string;
}

/** Structured bespoke rider marker (e.g. `maneuver:two-weapon rend`). */
export interface BespokeRiderSpec {
  readonly kind: 'bleed_equal_to_strike_damage';
  readonly trigger: 'hit';
}

/** Structured feat-level rank upgrade attached to embedded active abilities (e.g. Spectral Slice). */
export interface ParsedRankUpgrade {
  readonly level: number;
  readonly kind: 'double_weapon_damage' | 'extra_damage';
  readonly dice?: DicePool;
  readonly powerFactor?: 0.5 | 1;
}

/** Lossless parsed active ability ready for Step 4b lowering without re-parsing raw prose. */
export interface ParsedAbility {
  readonly sourceKey: string;
  readonly clause: ClauseAst;
  readonly cost?: AbilityCostSpec;
  readonly abilityType?: AbilityTypeSpec;
  readonly boilerplateConstants: readonly BoilerplateConstantKey[];
  readonly powerBasis?: 'higher_of_mundane_or_magical';
  readonly defenses?: readonly RiseDefense[];
  readonly defenseOverride?: { readonly defense: RiseDefense; readonly replaces: RiseDefense };
  readonly targetRange?: RangeBandCode;
  readonly areaSpec?: ParsedAreaSpec;
  readonly damageFormula?: ParsedDamageFormula;
  readonly dotSpecs: readonly ParsedDotSpec[];
  readonly preEffects: readonly ParsedEffectSpec[];
  readonly postEffects: readonly ParsedEffectSpec[];
  readonly hitEffects: readonly ParsedEffectSpec[];
  readonly injuryEffects: readonly ParsedEffectSpec[];
  readonly selfHpLossFraction?: number;
  readonly requireInjured?: boolean;
  readonly speedBonus?: { readonly amount: number; readonly bonusType: 'enhancement' };
  readonly reactiveAttack?: ParsedReactiveAttack;
  readonly delayedHook?: DelayedHookSpec;
  readonly bespokeRider?: BespokeRiderSpec;
  readonly rankUpgrades: readonly ParsedRankUpgrade[];
}

/** Parse failure payload for malformed or unrecognized clauses. */
export interface AbilityParseFailure {
  readonly ok: false;
  readonly sourceKey: string;
  readonly reasonCode: 'UNPARSED_CLAUSE';
  readonly unparsedClauses: readonly string[];
  readonly message: string;
}

/** Discriminated result returned by `parseActiveAbility`. */
export type AbilityParseResult =
  | { readonly ok: true; readonly ability: ParsedAbility }
  | AbilityParseFailure;

interface RawSegment {
  readonly section: ClauseSection;
  readonly text: string;
  readonly rankLevel?: number;
}

const BRIEF_DURATION: DurationAst = { kind: 'duration_rounds', count: 1 };
const TARGET_ENEMY: TargetAst = { kind: 'target_single', selector: 'enemy' };
const TARGET_SELF: TargetAst = { kind: 'target_self' };

const SECTION_PREFIX_RE = /^(hit|injury|critical hit|miss)\s*:\s*/i;
const COST_STAMINA_RE = /^cost\s*:\s*(\d+)\s+stamina\.?\s*/i;
const COST_SEE_TEXT_RE = /^cost\s*:\s*see text\.?\s*/i;
const TYPE_SUSTAIN_RE = /^type\s*:\s*sustain\s*\((standard|minor|move)\)\s*/i;
const TYPE_ATTUNE_RE = /^type\s*:\s*attune\s*/i;
const EMBEDDED_TITLE_RE = /^[A-Z][A-Za-z0-9\s'-]+:\s*(?=make\b)/i;
const PAREN_SEE_RE = /\s*\(see [^)]+\)/gi;

function stripHeaderMetadata(input: string): {
  readonly text: string;
  readonly cost?: AbilityCostSpec;
  readonly abilityType?: AbilityTypeSpec;
} {
  let rest = input
    .replace(/\u2019/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  let cost: AbilityCostSpec | undefined;
  let abilityType: AbilityTypeSpec | undefined;

  const staminaMatch = COST_STAMINA_RE.exec(rest);
  if (staminaMatch) {
    cost = { kind: 'stamina', amount: Number.parseInt(staminaMatch[1], 10) };
    rest = rest.slice(staminaMatch[0].length);
  } else {
    const seeMatch = COST_SEE_TEXT_RE.exec(rest);
    if (seeMatch) {
      cost = { kind: 'see_text' };
      rest = rest.slice(seeMatch[0].length);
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
    text: rest.replace(PAREN_SEE_RE, '').trim(),
    ...(cost ? { cost } : {}),
    ...(abilityType ? { abilityType } : {}),
  };
}

function splitIntoSentences(text: string): readonly string[] {
  const sentences: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '.') {
      continue;
    }
    const prev = text.slice(Math.max(0, i - 2), i).toLowerCase();
    if (prev === 'vs') {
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

function sectionFromLabel(label: string): ClauseSection {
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

function segmentSentences(text: string): readonly RawSegment[] {
  const segments: RawSegment[] = [];
  let currentSection: ClauseSection = 'body';

  for (const raw of splitIntoSentences(text)) {
    let body = raw;
    const prefix = SECTION_PREFIX_RE.exec(body);
    if (prefix) {
      currentSection = sectionFromLabel(prefix[1]);
      body = body.slice(prefix[0].length).trim();
    }

    const rankMatch = /^(\d+)\s+(.+)$/.exec(body);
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

function trimTrailingPeriod(tokens: readonly Token[]): readonly Token[] {
  const eofIndex = tokens.findIndex((t) => t.kind === 'eof');
  const end = eofIndex === -1 ? tokens.length : eofIndex;
  if (end > 0 && tokens[end - 1].kind === 'punct' && tokens[end - 1].value === '.') {
    return [...tokens.slice(0, end - 1), tokens[end]];
  }
  return tokens;
}

function stripLeadingThen(tokens: readonly Token[]): {
  readonly tokens: readonly Token[];
  readonly hadThen: boolean;
} {
  if (
    tokens.length >= 2 &&
    tokens[0].kind === 'word' &&
    tokens[0].value === 'then' &&
    tokens[1].kind === 'punct' &&
    tokens[1].value === ','
  ) {
    return { tokens: tokens.slice(2), hadThen: true };
  }
  return { tokens, hadThen: false };
}

function matchClausePatterns(
  sentence: string,
): { readonly ok: true; readonly item: ParsedClauseItem; readonly hadThen: boolean } | undefined {
  const fullCursor = createCursor(sentence);
  const trimmed = trimTrailingPeriod(fullCursor.tokens);
  const { tokens, hadThen } = stripLeadingThen(trimmed);
  const cursor = createCursor(sentence, tokens);

  const registries = [
    coreAttackDefenseRegistry,
    maneuverModifierRegistry,
    spellBuffRegistry,
  ] as const;

  for (const registry of registries) {
    const res = registry.parse(cursor);
    if (res.ok && isAtEnd(res.cursor)) {
      return { ok: true, item: res.value, hadThen };
    }
  }

  // Fallback: match the unmodified sentence (e.g. `Then, you are briefly focused.`).
  if (hadThen) {
    const fullTrimmedCursor = createCursor(sentence, trimmed);
    for (const registry of registries) {
      const res = registry.parse(fullTrimmedCursor);
      if (res.ok && isAtEnd(res.cursor)) {
        return { ok: true, item: res.value, hadThen: true };
      }
    }
  }

  return undefined;
}

function consumeOptionalEndPeriod(cursor: ReturnType<typeof createCursor>): boolean {
  const tok = peek(cursor);
  if (tok.kind === 'punct' && tok.value === '.') {
    return isAtEnd(advance(cursor));
  }
  return isAtEnd(cursor);
}

/**
 * Checks whether a sentence is strictly empty or contains only whitespace/punctuation.
 * Malformed or unrecognized sentences are rejected loudly rather than skipped.
 */
function hasMeaningfulTokens(sentence: string): boolean {
  const cursor = createCursor(sentence);
  if (isAtEnd(cursor)) {
    return false;
  }
  return !consumeOptionalEndPeriod(cursor);
}

function buildEffectClause(effect: EngineEffectId, target: TargetAst, isBrief: boolean): ClauseAst {
  return {
    kind: 'clause_action',
    action: {
      kind: 'action_apply_effect',
      effect: effectHandle(effect),
      target,
      ...(isBrief ? { duration: BRIEF_DURATION } : {}),
    },
  };
}

function toAreaSizeRange(size: AreaSizeCode): number {
  switch (size) {
    case 'tiny':
      return 1;
    case 'small':
      return 2;
    case 'med':
      return 3;
    case 'large':
      return 4;
    case 'huge':
      return 5;
    case 'gargantuan':
      return 6;
  }
}

function buildTargetAst(
  areaSpec: ParsedAreaSpec | undefined,
  range: RangeBandCode | undefined,
): TargetAst {
  if (areaSpec) {
    return {
      kind: 'target_area',
      shape: areaSpec.shape,
      size: toAreaSizeRange(areaSpec.size),
      selector: 'creature',
    };
  }
  return {
    kind: 'target_single',
    selector: 'enemy',
    ...(range === 'short' ? { range: 1 } : {}),
  };
}

function combineClauses(clauses: readonly ClauseAst[]): ClauseAst {
  if (clauses.length === 0) {
    return { kind: 'clause_all', clauses: [] };
  }
  if (clauses.length === 1) {
    return clauses[0];
  }
  return { kind: 'clause_sequence', clauses };
}

/**
 * Parses normalized active-ability rules text (maneuver, spell, or embedded feat ability)
 * into a validated `ClauseAst` and lossless closed-union specs for Step 4b lowering.
 */
export function parseActiveAbility(
  normalizedText: string,
  sourceKey = 'unknown',
): AbilityParseResult {
  const { text, cost, abilityType } = stripHeaderMetadata(normalizedText);
  if (text.length === 0) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: [''],
      message: `Empty active ability text for "${sourceKey}".`,
    };
  }

  const segments = segmentSentences(text);
  const boilerplateConstants: BoilerplateConstantKey[] = [];
  const unparsedClauses: string[] = [];

  let isStrike = false;
  let isMelee = false;
  let isDualStrike = false;
  let strikeCount: number | undefined;
  let accuracyModifier: number | undefined;
  let critAccuracyBonus: number | undefined;
  let weaponMultiplier: number | undefined;
  let globalMultiplier: number | undefined;
  let halfOnMiss = false;
  let cannotCrit = false;
  let cannotDesperateExertion = false;
  let reroll: AttackRerollOptions | undefined;
  let extraDamage: AttackExtraDamageOptions | undefined;
  let conditionalExtra: ConditionalSecondaryDefenseIR | undefined;
  let hasAttack = false;
  let defenses: readonly RiseDefense[] | undefined;
  let defenseOverride:
    | { readonly defense: RiseDefense; readonly replaces: RiseDefense }
    | undefined;
  let targetRange: RangeBandCode | undefined;
  let areaSpec: ParsedAreaSpec | undefined;
  let damageFormula: ParsedDamageFormula | undefined;
  let powerBasis: 'higher_of_mundane_or_magical' | undefined;
  let selfHpLossFraction: number | undefined;
  let requireInjured = false;
  let speedBonus: { readonly amount: number; readonly bonusType: 'enhancement' } | undefined;
  let reactiveAttack: ParsedReactiveAttack | undefined;
  let pendingReactiveDefenses: readonly RiseDefense[] | undefined;
  let beadSize: 'fine' | AreaSizeCode | undefined;
  let beadRange: RangeBandCode | undefined;
  let beadCancelType: string | undefined;
  let hasDelayedExplode = false;
  let bespokeRider: BespokeRiderSpec | undefined;

  const dotSpecs: ParsedDotSpec[] = [];
  const preEffects: ParsedEffectSpec[] = [];
  const postEffects: ParsedEffectSpec[] = [];
  const hitEffects: ParsedEffectSpec[] = [];
  const injuryEffects: ParsedEffectSpec[] = [];
  const rankUpgrades: ParsedRankUpgrade[] = [];

  for (const segment of segments) {
    if (!hasMeaningfulTokens(segment.text)) {
      continue;
    }

    const constantKey = matchWholeConstant(segment.text);
    if (constantKey !== undefined) {
      boilerplateConstants.push(constantKey);
      if (constantKey === 'BURNING_HALF') {
        halfOnMiss = true;
        for (let i = 0; i < dotSpecs.length; i++) {
          if (dotSpecs[i].effect === 'burn') {
            dotSpecs[i] = { ...dotSpecs[i], noDotOnMiss: true };
          }
        }
      } else if (constantKey === 'BLEEDING_HALF') {
        halfOnMiss = true;
        for (let i = 0; i < dotSpecs.length; i++) {
          if (dotSpecs[i].effect === 'bleed') {
            dotSpecs[i] = { ...dotSpecs[i], noDotOnMiss: true };
          }
        }
      } else if (constantKey === 'DELAYED_HALF') {
        halfOnMiss = true;
      }
      continue;
    }

    const matched = matchClausePatterns(segment.text);
    if (!matched) {
      unparsedClauses.push(segment.text);
      continue;
    }

    const { item } = matched;
    if (segment.rankLevel !== undefined) {
      if (item.kind === 'rank_double_weapon_damage') {
        rankUpgrades.push({ level: segment.rankLevel, kind: 'double_weapon_damage' });
      } else if (item.kind === 'rank_extra_damage') {
        rankUpgrades.push({
          level: segment.rankLevel,
          kind: 'extra_damage',
          ...(item.dice ? { dice: item.dice } : {}),
          powerFactor: item.powerFactor,
        });
      } else {
        unparsedClauses.push(segment.text);
      }
      continue;
    }

    switch (item.kind) {
      case 'strike':
        hasAttack = true;
        isStrike = true;
        if (item.isMelee) {
          isMelee = true;
        }
        if (item.isDualStrike) {
          isDualStrike = true;
        }
        strikeCount = item.strikeCount;
        if (item.accuracyModifier !== undefined) {
          accuracyModifier = item.accuracyModifier;
        }
        if (item.weaponMultiplier !== undefined) {
          weaponMultiplier = item.weaponMultiplier;
        }
        if (item.globalMultiplier !== undefined) {
          globalMultiplier = item.globalMultiplier;
        }
        break;
      case 'attack_single':
        hasAttack = true;
        defenses = item.defenses;
        targetRange = item.range;
        break;
      case 'attack_area':
        hasAttack = true;
        defenses = item.defenses;
        areaSpec = {
          shape: item.shape,
          size: item.size,
          ...(item.range ? { range: item.range } : {}),
          selector: 'everything',
        };
        if (item.range) {
          targetRange = item.range;
        }
        break;
      case 'defense_override':
        defenseOverride = { defense: item.defense, replaces: item.replaces };
        defenses = [item.defense];
        break;
      case 'secondary_hit_effect':
        conditionalExtra = {
          ...conditionalExtra,
          defense: item.defense,
          hitConditionEffect: item.effect,
          triggerOn: segment.section === 'injury' ? 'injury' : 'hit',
        };
        if (segment.section === 'injury') {
          injuryEffects.push({
            effect: item.effect,
            duration: item.asCondition ? 'condition' : 'brief',
          });
        } else {
          hitEffects.push({
            effect: item.effect,
            duration: item.asCondition ? 'condition' : 'brief',
          });
        }
        break;
      case 'secondary_hit_damage':
        conditionalExtra = {
          ...conditionalExtra,
          defense: item.defense,
          extraDamagePowerFactor: item.extraDamagePowerFactor,
        };
        break;
      case 'miss_accuracy_penalty':
        if (conditionalExtra) {
          conditionalExtra = {
            ...conditionalExtra,
            missAccuracyPenalty: item.penalty,
            missPenaltyDuration: 'fixed',
          };
        } else {
          unparsedClauses.push(segment.text);
        }
        break;
      case 'crit_accuracy_bonus':
        critAccuracyBonus = item.bonus;
        break;
      case 'cannot_crit':
        cannotCrit = true;
        break;
      case 'cannot_desperate_exertion':
        cannotDesperateExertion = true;
        break;
      case 'reroll_lower':
        reroll = { mode: 'lower' };
        break;
      case 'reroll_spend_stamina':
        reroll = {
          mode: 'replace_with_bonus',
          staminaCost: item.staminaCost,
          accuracyBonus: item.accuracyBonus,
        };
        break;
      case 'extra_damage_prone':
        extraDamage = { requires: 'prone', powerFactor: item.powerFactor };
        break;
      case 'extra_damage_sneak':
        extraDamage = { requires: 'unaware_or_ally', dice: item.dice };
        break;
      case 'extra_damage_double_unaware':
        if (extraDamage) {
          extraDamage = { ...extraDamage, doubleIfFullyUnaware: true };
        } else {
          unparsedClauses.push(segment.text);
        }
        break;
      case 'extra_damage_no_crit_immune':
        if (extraDamage) {
          extraDamage = { ...extraDamage, noIfCritImmune: true };
        } else {
          unparsedClauses.push(segment.text);
        }
        break;
      case 'bleed_power_fraction':
        dotSpecs.push({
          trigger: segment.section === 'injury' ? 'injury' : 'hit',
          effect: 'bleed',
          duration: 'brief',
          formula: { kind: 'power_fraction', powerFactor: item.powerFactor },
        });
        break;
      case 'bleed_strike_damage':
        dotSpecs.push({
          trigger: segment.section === 'injury' ? 'injury' : 'hit',
          effect: 'bleed',
          duration: 'brief',
          formula: { kind: 'strike_damage' },
        });
        bespokeRider = { kind: 'bleed_equal_to_strike_damage', trigger: 'hit' };
        break;
      case 'brief_effect_target':
        if (segment.section === 'injury') {
          injuryEffects.push({ effect: item.effect, duration: 'brief' });
        } else {
          hitEffects.push({ effect: item.effect, duration: 'brief' });
        }
        break;
      case 'brief_effect_self':
        if (item.isThen || hasAttack) {
          postEffects.push({ effect: item.effect, duration: 'brief' });
        } else {
          preEffects.push({ effect: item.effect, duration: 'brief' });
        }
        break;
      case 'higher_power_basis':
        powerBasis = 'higher_of_mundane_or_magical';
        break;
      case 'self_hp_loss_quarter':
        selfHpLossFraction = 0.25;
        break;
      case 'then_injured_dual_buff':
        requireInjured = true;
        for (const eff of item.effects) {
          preEffects.push({ effect: eff, duration: 'brief' });
        }
        break;
      case 'damage_formula':
        if (pendingReactiveDefenses) {
          reactiveAttack = {
            trigger: 'on_melee_attack_against_self',
            duration: 'brief',
            defenses: pendingReactiveDefenses,
            damageFormula: item.formula,
          };
          pendingReactiveDefenses = undefined;
        } else {
          damageFormula = item.formula;
        }
        break;
      case 'burn_for_damage':
        dotSpecs.push({
          trigger: 'hit',
          effect: 'burn',
          duration: 'brief',
          formula: { kind: 'dice_plus_power', damage: item.formula },
        });
        break;
      case 'half_damage':
        if (segment.section === 'miss') {
          halfOnMiss = true;
        } else {
          unparsedClauses.push(segment.text);
        }
        break;
      case 'speed_enhancement_bonus':
        speedBonus = { amount: item.amount, bonusType: 'enhancement' };
        break;
      case 'sustain_self_buff':
        preEffects.push({ effect: item.effect, duration: 'brief' });
        break;
      case 'reactive_attack':
        pendingReactiveDefenses = item.defenses;
        break;
      case 'delayed_bead_create':
        beadSize = item.beadSize;
        beadRange = item.range;
        break;
      case 'delayed_bead_light':
        break;
      case 'delayed_bead_cancel':
        beadCancelType = item.damageType;
        break;
      case 'delayed_bead_explode':
        hasAttack = true;
        hasDelayedExplode = true;
        defenses = item.defenses;
        areaSpec = {
          shape: item.shape,
          size: item.size,
          ...(beadRange ? { range: beadRange } : {}),
          selector: 'everything',
        };
        if (beadRange) {
          targetRange = beadRange;
        }
        break;
      case 'rank_double_weapon_damage':
      case 'rank_extra_damage':
        unparsedClauses.push(segment.text);
        break;
    }
  }

  if (unparsedClauses.length > 0) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses,
      message: `Unparsed clause(s) in "${sourceKey}": ${unparsedClauses.join(' | ')}`,
    };
  }

  const sequence: ClauseAst[] = [];

  if (preEffects.length > 0) {
    const preClauses = preEffects.map((e) =>
      buildEffectClause(e.effect, TARGET_SELF, e.duration === 'brief'),
    );
    const wrapped = requireInjured
      ? ({
          kind: 'clause_conditional',
          condition: 'if_injured',
          thenClause: combineClauses(preClauses),
        } satisfies ClauseAst)
      : combineClauses(preClauses);
    sequence.push(wrapped);
  }

  if (hasAttack) {
    const options: AttackClauseOptions = {
      ...(isStrike ? { isStrike: true } : {}),
      ...(isMelee ? { isMelee: true } : {}),
      ...(isDualStrike ? { isDualStrike: true } : {}),
      ...(strikeCount !== undefined && strikeCount > 1 ? { strikeCount } : {}),
      ...(accuracyModifier !== undefined ? { accuracyModifier } : {}),
      ...(critAccuracyBonus !== undefined ? { critAccuracyBonus } : {}),
      ...(weaponMultiplier !== undefined ? { weaponMultiplier } : {}),
      ...(globalMultiplier !== undefined ? { globalMultiplier } : {}),
      ...(halfOnMiss ? { halfOnMiss: true } : {}),
      ...(cannotCrit ? { cannotCrit: true } : {}),
      ...(cannotDesperateExertion ? { cannotDesperateExertion: true } : {}),
      ...(cost?.kind === 'stamina' ? { staminaCost: cost.amount } : {}),
      ...(reroll ? { reroll } : {}),
      ...(extraDamage ? { extraDamage } : {}),
      ...(conditionalExtra ? { conditionalExtra } : {}),
    };

    const onHitClauses: ClauseAst[] = [];
    if (damageFormula) {
      onHitClauses.push({
        kind: 'clause_action',
        action: {
          kind: 'action_deal_damage',
          pool: damageFormula.dice,
          target: buildTargetAst(areaSpec, targetRange),
        },
      });
    }
    for (const eff of hitEffects) {
      onHitClauses.push(buildEffectClause(eff.effect, TARGET_ENEMY, eff.duration === 'brief'));
    }
    for (const eff of injuryEffects) {
      onHitClauses.push(buildEffectClause(eff.effect, TARGET_ENEMY, eff.duration === 'brief'));
    }
    for (const dot of dotSpecs) {
      onHitClauses.push(buildEffectClause(dot.effect, TARGET_ENEMY, dot.duration === 'brief'));
    }

    const attackClause: ClauseAst = {
      kind: 'clause_attack',
      defense: defenseHandle(defenses?.[0] ?? 'armor_defense'),
      target: buildTargetAst(areaSpec, targetRange),
      onHit: combineClauses(onHitClauses),
      ...(Object.keys(options).length > 0 ? { options } : {}),
    };
    sequence.push(attackClause);
  }

  for (const eff of postEffects) {
    sequence.push(buildEffectClause(eff.effect, TARGET_SELF, eff.duration === 'brief'));
  }

  if (reactiveAttack) {
    sequence.push({
      kind: 'clause_trigger',
      timing: 'on_hit',
      clause: {
        kind: 'clause_attack',
        defense: defenseHandle(reactiveAttack.defenses[0] ?? 'armor_defense'),
        target: TARGET_ENEMY,
        onHit: {
          kind: 'clause_action',
          action: {
            kind: 'action_deal_damage',
            pool: reactiveAttack.damageFormula.dice,
            target: TARGET_ENEMY,
          },
        },
      },
    });
  }

  if (speedBonus) {
    sequence.push({
      kind: 'clause_action',
      action: {
        kind: 'action_passive_mod',
        mod: { kind: 'derived_stat', stat: 'speed', value: speedBonus.amount },
        sourceKey,
      },
    });
  }

  const delayedHook: DelayedHookSpec | undefined =
    hasDelayedExplode && beadSize && beadRange
      ? {
          kind: 'delayed_detonation',
          delayTurns: 1,
          timing: 'end_of_next_turn',
          beadSize,
          range: beadRange,
          ...(beadCancelType ? { cancelDamageType: beadCancelType } : {}),
        }
      : undefined;

  return {
    ok: true,
    ability: {
      sourceKey,
      clause: combineClauses(sequence),
      ...(cost ? { cost } : {}),
      ...(abilityType ? { abilityType } : {}),
      boilerplateConstants,
      ...(powerBasis ? { powerBasis } : {}),
      ...(defenses ? { defenses } : {}),
      ...(defenseOverride ? { defenseOverride } : {}),
      ...(targetRange ? { targetRange } : {}),
      ...(areaSpec ? { areaSpec } : {}),
      ...(damageFormula ? { damageFormula } : {}),
      dotSpecs,
      preEffects,
      postEffects,
      hitEffects,
      injuryEffects,
      ...(selfHpLossFraction !== undefined ? { selfHpLossFraction } : {}),
      ...(requireInjured ? { requireInjured } : {}),
      ...(speedBonus ? { speedBonus } : {}),
      ...(reactiveAttack ? { reactiveAttack } : {}),
      ...(delayedHook ? { delayedHook } : {}),
      ...(bespokeRider ? { bespokeRider } : {}),
      rankUpgrades,
    },
  };
}
