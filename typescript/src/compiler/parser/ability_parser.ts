/**
 * Single-stream multi-sentence parser for active Rise abilities (Layer 3, pure).
 * Combines `constants_match.ts` boilerplate short-circuiting, `sentence_segmenter.ts`,
 * and the single validated `activeAbilityRegistry` in `clause_patterns.ts` to emit
 * `ClauseAst` nodes plus lossless closed-union specs for lowering.
 */

import {
  defenseHandle,
  effectHandle,
  type AreaShape,
  type AreaSizeCode,
  type AttackClauseOptions,
  type ClauseAst,
  type DurationAst,
  type RangeBandCode,
  type TargetAst,
} from '@src/compiler/ast';
import { advance, createCursor, isAtEnd, peek } from '@src/compiler/combinators';
import { matchWholeConstant, type BoilerplateConstantKey } from '@src/compiler/constants_match';
import type { Token } from '@src/compiler/lexer';
import type { IrSupportTargetScope, SpatialControlRider } from '@src/compiler/lower/ir';
import {
  activeAbilityRegistry,
  type ExertionConditionKind,
  type ParsedClauseArea,
  type ParsedClauseItem,
  type ParsedDamageFormula,
} from '@src/compiler/parser/clause_patterns';
import {
  segmentSentences,
  stripHeaderMetadata,
  type AbilityCostSpec,
  type AbilityTypeSpec,
  type ClauseSection,
  type RawSegment,
} from '@src/compiler/parser/sentence_segmenter';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

export type { AbilityCostSpec, AbilityTypeSpec, ClauseSection };

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Structured damage-over-time specification extracted from a hit/injury clause. */
export interface ParsedDotSpec {
  readonly trigger: 'hit' | 'injury';
  readonly effect: EngineEffectId;
  readonly duration: 'brief' | 'condition';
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
  readonly selector:
    | 'everything'
    | 'creature'
    | 'enemies'
    | 'supported_by_surface'
    | 'creature_or_object';
  readonly widthFt?: number;
  readonly lengthFt?: number;
  readonly maxTargets?: number;
  readonly from?: 'you' | 'target_corner';
  readonly adjacentDuringMovement?: boolean;
  readonly groundedSameSurface?: boolean;
}

/** Structured range penalty metadata extracted from ranged strike clauses. */
export interface ParsedRangePenalty {
  readonly mode: 'weapon_max_and_longshot' | 'adjacent_projectile_penalty' | 'reduce_longshot';
  readonly amount?: number;
}

/** Structured direction/adjacency constraint for line attacks (e.g. Lunge). */
export interface ParsedLineConstraint {
  readonly directlyAway: boolean;
  readonly maxAdjacentSpaces?: number;
}

/** Structured reactive attack payload for counter-attack buffs such as Fire Shield. */
export interface ParsedReactiveAttack {
  readonly trigger: 'on_melee_attack_against_self';
  readonly duration: 'brief';
  readonly defenses: readonly RiseDefense[];
  readonly damageFormula: ParsedDamageFormula;
}

/** Structured retaliate hook specification for parry/counter maneuvers and reactive strikes. */
export interface ParsedRetaliateSpec {
  readonly trigger: 'onAttacked' | 'onBeingHit' | 'onMissAgainstSelf';
  readonly defenses?: readonly RiseDefense[];
  readonly damageFormula?: ParsedDamageFormula;
  readonly flat?: number;
  readonly isMagical: boolean;
}

/** Structured healing specification for standalone heal actions or attack-attached heal hooks. */
export interface ParsedHealSpec {
  readonly trigger?: 'onHit' | 'onInjury' | 'onCrit';
  readonly dice?: DicePool;
  readonly flat?: number;
  readonly powerMultiplier?: 0 | 0.5 | 1;
  readonly self?: boolean;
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

/** Lossless parsed active ability ready for lowering without re-parsing raw prose. */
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
  readonly retaliateSpecs?: readonly ParsedRetaliateSpec[];
  readonly delayedHook?: DelayedHookSpec;
  readonly bespokeRider?: BespokeRiderSpec;
  readonly rankUpgrades: readonly ParsedRankUpgrade[];
  readonly exertionConditions?: readonly ExertionConditionKind[];
  readonly spatialRiders?: readonly SpatialControlRider[];
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly weaponRequirement?:
    | 'natural_punch_kick'
    | 'heavy'
    | 'shield'
    | 'projectile'
    | 'thrown'
    | 'two_weapons'
    | 'grappling_creature';
  readonly targetStableSurface?: boolean;
  readonly surfaceExclusive?: boolean;
  readonly rangePenalties?: readonly ParsedRangePenalty[];
  readonly lineConstraint?: ParsedLineConstraint;
  readonly targetScope?: IrSupportTargetScope;
  readonly healSpec?: ParsedHealSpec;
  readonly attackHealHooks?: readonly ParsedHealSpec[];
  readonly removeConditions?: number;
  readonly conditionalCleanseOnly?: boolean;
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

/** Mutable fold state accumulated across segmented sentences of one active ability. */
export interface AbilityAccumulator {
  boilerplateConstants: BoilerplateConstantKey[];
  unparsedClauses: string[];
  hasAttack: boolean;
  attackOpts: Mutable<AttackClauseOptions>;
  defenses?: readonly RiseDefense[];
  defenseOverride?: { readonly defense: RiseDefense; readonly replaces: RiseDefense };
  targetRange?: RangeBandCode;
  areaSpec?: ParsedAreaSpec;
  damageFormula?: ParsedDamageFormula;
  powerBasis?: 'higher_of_mundane_or_magical';
  selfHpLossFraction?: number;
  requireInjured: boolean;
  speedBonus?: { readonly amount: number; readonly bonusType: 'enhancement' };
  reactiveAttack?: ParsedReactiveAttack;
  pendingReactiveDefenses?: readonly RiseDefense[];
  retaliateSpecs: ParsedRetaliateSpec[];
  beadSize?: 'fine' | AreaSizeCode;
  beadRange?: RangeBandCode;
  beadCancelType?: string;
  hasDelayedExplode: boolean;
  bespokeRider?: BespokeRiderSpec;
  dotSpecs: ParsedDotSpec[];
  preEffects: ParsedEffectSpec[];
  postEffects: ParsedEffectSpec[];
  hitEffects: ParsedEffectSpec[];
  injuryEffects: ParsedEffectSpec[];
  rankUpgrades: ParsedRankUpgrade[];
  exertionConditions: ExertionConditionKind[];
  spatialRiders: SpatialControlRider[];
  extraDamagePowerFactor?: 0.5 | 1;
  weaponRequirement?:
    | 'natural_punch_kick'
    | 'heavy'
    | 'shield'
    | 'projectile'
    | 'thrown'
    | 'two_weapons'
    | 'grappling_creature';
  targetStableSurface?: boolean;
  surfaceExclusive?: boolean;
  rangePenalties: ParsedRangePenalty[];
  lineConstraint?: ParsedLineConstraint;
  targetScope?: IrSupportTargetScope;
  rawHealSpecs: ParsedHealSpec[];
  removeConditions?: number;
  conditionalCleanseSeen: boolean;
}

const BRIEF_DURATION: DurationAst = { kind: 'duration_rounds', count: 1 };
const TARGET_ENEMY: TargetAst = { kind: 'target_single', selector: 'enemy' };
const TARGET_SELF: TargetAst = { kind: 'target_self' };
const AREA_SIZE_RANGE: Readonly<Record<AreaSizeCode, number>> = {
  tiny: 1,
  small: 2,
  med: 3,
  large: 4,
  huge: 5,
  gargantuan: 6,
};

function createAccumulator(): AbilityAccumulator {
  return {
    boilerplateConstants: [],
    unparsedClauses: [],
    hasAttack: false,
    attackOpts: {},
    requireInjured: false,
    hasDelayedExplode: false,
    dotSpecs: [],
    preEffects: [],
    postEffects: [],
    hitEffects: [],
    injuryEffects: [],
    rankUpgrades: [],
    exertionConditions: [],
    spatialRiders: [],
    rangePenalties: [],
    retaliateSpecs: [],
    rawHealSpecs: [],
    conditionalCleanseSeen: false,
  };
}

function pushOrMergeSpatialRider(list: SpatialControlRider[], rider: SpatialControlRider): void {
  if (rider.kind === 'grapple') {
    const idx = list.findIndex((r) => r.kind === 'grapple');
    if (idx !== -1 && list[idx].kind === 'grapple') {
      const existing = list[idx];
      list[idx] = {
        kind: 'grapple',
        ...(existing.controlsOnCrit || rider.controlsOnCrit ? { controlsOnCrit: true } : {}),
        ...(existing.muzzles || rider.muzzles ? { muzzles: true } : {}),
      };
      return;
    }
  } else if (rider.kind === 'disarm') {
    const idx = list.findIndex((r) => r.kind === 'disarm');
    if (idx !== -1 && list[idx].kind === 'disarm') {
      const existing = list[idx];
      list[idx] = {
        kind: 'disarm',
        ...(existing.stealWeapon || rider.stealWeapon ? { stealWeapon: true } : {}),
      };
      return;
    }
  } else if (rider.kind === 'prone_size_based') {
    const idx = list.findIndex((r) => r.kind === 'prone_size_based');
    if (idx !== -1) {
      list[idx] = rider;
      return;
    }
  } else if (rider.kind === 'movement_path') {
    const idx = list.findIndex((r) => r.kind === 'movement_path');
    if (idx !== -1 && list[idx].kind === 'movement_path') {
      const existing = list[idx];
      const mode = existing.mode !== 'line' ? existing.mode : rider.mode;
      list[idx] = {
        kind: 'movement_path',
        mode,
        ...(existing.invisibleDuringMove || rider.invisibleDuringMove
          ? { invisibleDuringMove: true }
          : {}),
      };
      return;
    }
  } else if (rider.kind === 'random_target') {
    const idx = list.findIndex((r) => r.kind === 'random_target');
    if (idx !== -1) {
      list[idx] = rider;
      return;
    }
  } else if (rider.kind === 'surface_blast') {
    const idx = list.findIndex((r) => r.kind === 'surface_blast');
    if (idx !== -1) {
      list[idx] = rider;
      return;
    }
  } else if (rider.kind === 'drink_potion_free_hand') {
    if (list.some((r) => r.kind === 'drink_potion_free_hand')) {
      return;
    }
  }
  list.push(rider);
}

function pushUniqueExertion(list: ExertionConditionKind[], condition: ExertionConditionKind): void {
  if (!list.includes(condition)) {
    list.push(condition);
  }
}

function toParsedAreaSpec(area: ParsedClauseArea, range?: RangeBandCode): ParsedAreaSpec {
  return {
    shape: area.shape,
    size: area.size ?? 'tiny',
    ...(range ? { range } : {}),
    selector: area.selector,
    ...(area.widthFt !== undefined ? { widthFt: area.widthFt } : {}),
    ...(area.lengthFt !== undefined ? { lengthFt: area.lengthFt } : {}),
    ...(area.maxTargets !== undefined ? { maxTargets: area.maxTargets } : {}),
    ...(area.from ? { from: area.from } : {}),
    ...(area.adjacentDuringMovement ? { adjacentDuringMovement: true } : {}),
    ...(area.groundedSameSurface ? { groundedSameSurface: true } : {}),
  };
}

function trimTrailingPeriod(tokens: readonly Token[]): readonly Token[] {
  const end = tokens.findIndex((t) => t.kind === 'eof');
  const limit = end === -1 ? tokens.length : end;
  if (limit > 0 && tokens[limit - 1].kind === 'punct' && tokens[limit - 1].value === '.') {
    return [...tokens.slice(0, limit - 1), tokens[limit]];
  }
  return tokens;
}

function stripLeadingThen(tokens: readonly Token[]): {
  readonly tokens: readonly Token[];
  readonly hadThen: boolean;
} {
  if (tokens.length >= 2 && tokens[0].kind === 'word' && tokens[0].value === 'then') {
    if (tokens[1].kind === 'punct' && tokens[1].value === ',') {
      return { tokens: tokens.slice(2), hadThen: true };
    }
  }
  return { tokens, hadThen: false };
}

function matchClausePatterns(sentence: string): ParsedClauseItem | undefined {
  const trimmed = trimTrailingPeriod(createCursor(sentence).tokens);
  const { tokens, hadThen } = stripLeadingThen(trimmed);
  const res = activeAbilityRegistry.parse(createCursor(sentence, tokens));
  if (res.ok && isAtEnd(res.cursor)) {
    return res.value;
  }
  if (hadThen) {
    const fullRes = activeAbilityRegistry.parse(createCursor(sentence, trimmed));
    if (fullRes.ok && isAtEnd(fullRes.cursor)) {
      return fullRes.value;
    }
  }
  return undefined;
}

function hasMeaningfulTokens(sentence: string): boolean {
  const cursor = createCursor(sentence);
  if (isAtEnd(cursor)) {
    return false;
  }
  const tok = peek(cursor);
  return !(tok.kind === 'punct' && tok.value === '.' && isAtEnd(advance(cursor)));
}

function effectClause(effect: EngineEffectId, target: TargetAst, isBrief: boolean): ClauseAst {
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

function buildTargetAst(area?: ParsedAreaSpec, range?: RangeBandCode): TargetAst {
  if (area) {
    return {
      kind: 'target_area',
      shape: area.shape,
      size: AREA_SIZE_RANGE[area.size],
      selector: 'creature',
    };
  }
  return { kind: 'target_single', selector: 'enemy', ...(range === 'short' ? { range: 1 } : {}) };
}

function combineClauses(clauses: readonly ClauseAst[]): ClauseAst {
  if (clauses.length === 0) {
    return { kind: 'clause_all', clauses: [] };
  }
  return clauses.length === 1 ? clauses[0] : { kind: 'clause_sequence', clauses };
}

function applyBoilerplateConstant(acc: AbilityAccumulator, key: BoilerplateConstantKey): void {
  acc.boilerplateConstants.push(key);
  if (key !== 'BURNING_HALF' && key !== 'BLEEDING_HALF' && key !== 'DELAYED_HALF') {
    return;
  }
  acc.attackOpts.halfOnMiss = true;
  const dotEffect = key === 'BURNING_HALF' ? 'burn' : key === 'BLEEDING_HALF' ? 'bleed' : undefined;
  if (!dotEffect) {
    return;
  }
  acc.dotSpecs = acc.dotSpecs.map((d) =>
    d.effect === dotEffect ? { ...d, noDotOnMiss: true } : d,
  );
}

/** Folds one parsed clause item into the active-ability accumulator. */
export function foldClauseItem(
  acc: AbilityAccumulator,
  item: ParsedClauseItem,
  segment: RawSegment,
): void {
  if (segment.rankLevel !== undefined) {
    if (item.kind === 'rank_double_weapon_damage') {
      acc.rankUpgrades.push({ level: segment.rankLevel, kind: 'double_weapon_damage' });
    } else if (item.kind === 'rank_extra_damage') {
      acc.rankUpgrades.push({
        level: segment.rankLevel,
        kind: 'extra_damage',
        ...(item.dice ? { dice: item.dice } : {}),
        powerFactor: item.powerFactor,
      });
    } else {
      acc.unparsedClauses.push(segment.text);
    }
    return;
  }

  const opts = acc.attackOpts;
  const isInjury = segment.section === 'injury';
  const trigger = isInjury ? 'injury' : 'hit';
  const pushTargetEffect = (eff: ParsedEffectSpec): number =>
    (isInjury ? acc.injuryEffects : acc.hitEffects).push(eff);

  switch (item.kind) {
    case 'strike':
      acc.hasAttack = true;
      opts.isStrike = true;
      if (item.isMelee) {
        opts.isMelee = true;
      }
      if (item.isDualStrike) {
        opts.isDualStrike = true;
      }
      if (item.strikeCount > 1) {
        opts.strikeCount = item.strikeCount;
      } else {
        delete opts.strikeCount;
      }
      if (item.accuracyModifier !== undefined) {
        opts.accuracyModifier = item.accuracyModifier;
      }
      if (item.weaponMultiplier !== undefined) {
        opts.weaponMultiplier = item.weaponMultiplier;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      if (item.targetRange) {
        acc.targetRange = item.targetRange;
      }
      if (item.weaponRequirement) {
        acc.weaponRequirement = item.weaponRequirement;
      }
      if (item.isAdditional) {
        opts.strikeCount = (opts.strikeCount ?? 1) + 1;
      }
      if (item.extraDamagePowerFactor !== undefined) {
        acc.extraDamagePowerFactor = item.extraDamagePowerFactor;
      }
      if (item.area) {
        acc.areaSpec = toParsedAreaSpec(item.area);
      }
      if (item.targetStableSurface) {
        acc.targetStableSurface = true;
      }
      if (item.surfaceExclusive) {
        acc.surfaceExclusive = true;
      }
      return;
    case 'strike_multiplier':
      if (item.weaponMultiplier !== undefined) {
        opts.weaponMultiplier = item.weaponMultiplier;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      return;
    case 'strike_target_area': {
      const areaRange = item.area.range ?? acc.areaSpec?.range;
      acc.areaSpec = toParsedAreaSpec(item.area, areaRange);
      if (item.area.range) {
        acc.targetRange = item.area.range;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      return;
    }
    case 'on_miss_half_damage':
      opts.halfOnMiss = true;
      return;
    case 'attack_single':
      acc.hasAttack = true;
      acc.defenses = item.defenses;
      acc.targetRange = item.range;
      return;
    case 'attack_area':
      acc.hasAttack = true;
      acc.defenses = item.defenses;
      acc.areaSpec = toParsedAreaSpec(
        {
          shape: item.shape,
          size: item.size,
          selector: item.selector ?? 'everything',
          ...(item.widthFt !== undefined ? { widthFt: item.widthFt } : {}),
          ...(item.from ? { from: item.from } : {}),
          ...(item.groundedSameSurface ? { groundedSameSurface: true } : {}),
        },
        item.range,
      );
      if (item.range) {
        acc.targetRange = item.range;
      }
      return;
    case 'line_direction_constraint':
      acc.lineConstraint = {
        directlyAway: item.directlyAway || Boolean(acc.lineConstraint?.directlyAway),
        ...(item.maxAdjacentSpaces !== undefined
          ? { maxAdjacentSpaces: item.maxAdjacentSpaces }
          : acc.lineConstraint?.maxAdjacentSpaces !== undefined
            ? { maxAdjacentSpaces: acc.lineConstraint.maxAdjacentSpaces }
            : {}),
      };
      return;
    case 'range_penalty':
      acc.rangePenalties.push({
        mode: item.mode,
        ...(item.amount !== undefined ? { amount: item.amount } : {}),
      });
      return;
    case 'exertion':
      pushUniqueExertion(acc.exertionConditions, item.condition);
      return;
    case 'defense_override':
      acc.defenseOverride = { defense: item.defense, replaces: item.replaces };
      acc.defenses = [item.defense];
      return;
    case 'secondary_hit_effect':
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        defense: item.defense,
        hitConditionEffect: item.effect,
        triggerOn: trigger,
      };
      pushTargetEffect({ effect: item.effect, duration: item.asCondition ? 'condition' : 'brief' });
      return;
    case 'secondary_hit_damage':
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        defense: item.defense,
        extraDamagePowerFactor: item.extraDamagePowerFactor,
      };
      return;
    case 'miss_accuracy_penalty':
      if (!opts.conditionalExtra) {
        acc.unparsedClauses.push(segment.text);
        return;
      }
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        missAccuracyPenalty: item.penalty,
        missPenaltyDuration: 'fixed',
      };
      return;
    case 'crit_accuracy_bonus':
      opts.critAccuracyBonus = item.bonus;
      return;
    case 'cannot_crit':
      opts.cannotCrit = true;
      return;
    case 'cannot_desperate_exertion':
      opts.cannotDesperateExertion = true;
      return;
    case 'reroll_lower':
      opts.reroll = { mode: 'lower' };
      return;
    case 'reroll_spend_stamina':
      opts.reroll = {
        mode: 'replace_with_bonus',
        staminaCost: item.staminaCost,
        accuracyBonus: item.accuracyBonus,
      };
      return;
    case 'extra_damage_prone':
      opts.extraDamage = { requires: 'prone', powerFactor: item.powerFactor };
      return;
    case 'extra_damage_sneak':
      opts.extraDamage = { requires: 'unaware_or_ally', dice: item.dice };
      return;
    case 'extra_damage_double_unaware':
      if (!opts.extraDamage) {
        acc.unparsedClauses.push(segment.text);
        return;
      }
      opts.extraDamage = { ...opts.extraDamage, doubleIfFullyUnaware: true };
      return;
    case 'extra_damage_no_crit_immune':
      if (!opts.extraDamage) {
        acc.unparsedClauses.push(segment.text);
        return;
      }
      opts.extraDamage = { ...opts.extraDamage, noIfCritImmune: true };
      return;
    case 'bleed_power_fraction':
      acc.dotSpecs.push({
        trigger,
        effect: 'bleed',
        duration: 'brief',
        formula: { kind: 'power_fraction', powerFactor: item.powerFactor },
      });
      return;
    case 'bleed_strike_damage':
      acc.dotSpecs.push({
        trigger,
        effect: 'bleed',
        duration: 'brief',
        formula: { kind: 'strike_damage' },
      });
      acc.bespokeRider = { kind: 'bleed_equal_to_strike_damage', trigger: 'hit' };
      return;
    case 'brief_effect_target':
      pushTargetEffect({ effect: item.effect, duration: 'brief' });
      return;
    case 'brief_effect_self':
      (item.isThen || acc.hasAttack ? acc.postEffects : acc.preEffects).push({
        effect: item.effect,
        duration: 'brief',
      });
      return;
    case 'higher_power_basis':
      acc.powerBasis = 'higher_of_mundane_or_magical';
      return;
    case 'self_hp_loss_quarter':
      acc.selfHpLossFraction = 0.25;
      return;
    case 'then_injured_dual_buff':
      acc.requireInjured = true;
      for (const effect of item.effects) {
        acc.preEffects.push({ effect, duration: 'brief' });
      }
      return;
    case 'damage_formula':
      if (acc.pendingReactiveDefenses) {
        acc.reactiveAttack = {
          trigger: 'on_melee_attack_against_self',
          duration: 'brief',
          defenses: acc.pendingReactiveDefenses,
          damageFormula: item.formula,
        };
        acc.pendingReactiveDefenses = undefined;
      } else {
        acc.damageFormula = item.formula;
      }
      return;
    case 'burn_for_damage':
      acc.dotSpecs.push({
        trigger: 'hit',
        effect: 'burn',
        duration: 'brief',
        formula: { kind: 'dice_plus_power', damage: item.formula },
      });
      return;
    case 'half_damage':
      if (segment.section === 'miss') {
        opts.halfOnMiss = true;
      } else {
        acc.unparsedClauses.push(segment.text);
      }
      return;
    case 'speed_enhancement_bonus':
      acc.speedBonus = { amount: item.amount, bonusType: 'enhancement' };
      return;
    case 'sustain_self_buff':
      acc.preEffects.push({ effect: item.effect, duration: 'brief' });
      return;
    case 'reactive_attack':
      acc.pendingReactiveDefenses = item.defenses;
      return;
    case 'delayed_bead_create':
      acc.beadSize = item.beadSize;
      acc.beadRange = item.range;
      return;
    case 'delayed_bead_light':
      return;
    case 'delayed_bead_cancel':
      acc.beadCancelType = item.damageType;
      return;
    case 'delayed_bead_explode':
      acc.hasAttack = true;
      acc.hasDelayedExplode = true;
      acc.defenses = item.defenses;
      acc.areaSpec = {
        shape: item.shape,
        size: item.size,
        ...(acc.beadRange ? { range: acc.beadRange } : {}),
        selector: 'everything',
      };
      if (acc.beadRange) {
        acc.targetRange = acc.beadRange;
      }
      return;
    case 'rank_double_weapon_damage':
    case 'rank_extra_damage':
      acc.unparsedClauses.push(segment.text);
      return;
    case 'brawling_attack':
      acc.hasAttack = true;
      acc.defenses = item.defenses;
      acc.targetRange = 'adjacent';
      return;
    case 'spatial_rider': {
      const rider =
        item.rider.kind === 'fling_feet'
          ? {
              ...item.rider,
              trigger:
                segment.section === 'crit'
                  ? ('crit' as const)
                  : segment.section === 'injury'
                    ? ('injury' as const)
                    : ('hit' as const),
            }
          : item.rider;
      pushOrMergeSpatialRider(acc.spatialRiders, rider);
      if (item.defense) {
        opts.conditionalExtra = { ...opts.conditionalExtra, defense: item.defense };
      }
      return;
    }
    case 'target_effect':
      if (item.defense) {
        opts.conditionalExtra = {
          ...opts.conditionalExtra,
          defense: item.defense,
          hitConditionEffect: item.effect,
          triggerOn: trigger,
        };
      }
      pushTargetEffect({ effect: item.effect, duration: item.duration });
      return;
    case 'self_effect':
      (item.isThen || acc.hasAttack ? acc.postEffects : acc.preEffects).push({
        effect: item.effect,
        duration: item.duration,
      });
      return;
    case 'target_damage_clause':
      acc.damageFormula = item.formula;
      if (item.alsoProne) {
        pushTargetEffect({ effect: 'prone', duration: 'condition' });
      }
      return;
    case 'target_unable_to_stand':
      return;
    case 'grapple_control_on_crit':
      pushOrMergeSpatialRider(acc.spatialRiders, { kind: 'grapple', controlsOnCrit: true });
      return;
    case 'grapple_muzzle':
      pushOrMergeSpatialRider(acc.spatialRiders, { kind: 'grapple', muzzles: true });
      return;
    case 'grapple_pin_penalty':
      return;
    case 'called_shot_setup':
      acc.hasAttack = true;
      opts.isStrike = true;
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      return;
    case 'reactive_strike_ready':
      acc.hasAttack = true;
      opts.isStrike = true;
      if (item.isMelee) {
        opts.isMelee = true;
      }
      return;
    case 'boilerplate_constant':
      applyBoilerplateConstant(acc, item.key);
      return;
    case 'retaliate_clause':
      acc.retaliateSpecs.push({
        trigger: item.trigger,
        ...(item.defenses ? { defenses: item.defenses } : {}),
        ...(item.damageFormula ? { damageFormula: item.damageFormula } : {}),
        ...(item.flat !== undefined ? { flat: item.flat } : {}),
        isMagical: item.isMagical,
      });
      if (item.redirectScope) {
        pushOrMergeSpatialRider(acc.spatialRiders, {
          kind: 'redirect_attack',
          scope: item.redirectScope,
        });
      }
      return;
    case 'parry_sustain_buff':
      for (const effect of item.effects) {
        acc.preEffects.push({ effect, duration: 'brief' });
      }
      return;
    case 'target_effect_pair':
      if (item.defense) {
        opts.conditionalExtra = {
          ...opts.conditionalExtra,
          defense: item.defense,
          hitConditionEffect: item.effects[0],
          triggerOn: trigger,
        };
      }
      for (const effect of item.effects) {
        pushTargetEffect({ effect, duration: item.duration });
      }
      return;
    case 'self_effect_pair':
      for (const effect of item.effects) {
        (item.isThen || acc.hasAttack ? acc.postEffects : acc.preEffects).push({
          effect,
          duration: item.duration,
        });
      }
      return;
    case 'secondary_hit_effect_multi':
      opts.conditionalExtra = {
        ...opts.conditionalExtra,
        defense: item.defenses[0],
        hitConditionEffect: item.effect,
        triggerOn: trigger,
      };
      pushTargetEffect({ effect: item.effect, duration: item.duration });
      return;
    case 'damage_and_effect':
      if (item.formula) {
        acc.damageFormula = item.formula;
      }
      if (item.globalMultiplier !== undefined) {
        opts.globalMultiplier = item.globalMultiplier;
      }
      if (item.effect && item.duration) {
        pushTargetEffect({ effect: item.effect, duration: item.duration });
      }
      if (item.becomesCondition) {
        applyBoilerplateConstant(acc, 'CRIT_BECOMES_CONDITION');
      }
      return;
    case 'clause_annotation':
      if (item.tag === 'fragmentary_penalty') {
        if (item.accuracyModifier !== undefined) {
          opts.accuracyModifier = item.accuracyModifier;
        }
        if (item.globalMultiplier !== undefined) {
          opts.globalMultiplier = item.globalMultiplier;
        }
      } else if (item.tag === 'chargebreaker_rule' && item.accuracyModifier !== undefined) {
        opts.accuracyModifier = item.accuracyModifier;
      } else if (item.tag === 'barrage_penalty' && item.accuracyModifier !== undefined) {
        opts.accuracyModifier = item.accuracyModifier;
      }
      return;
    case 'dot_clause':
      acc.dotSpecs.push({
        trigger: item.trigger ?? trigger,
        effect: item.effect,
        duration: item.duration,
        formula: item.formula,
      });
      return;
    case 'sustain_self_effect':
      for (const effect of item.effects) {
        acc.preEffects.push({ effect, duration: 'brief' });
      }
      if (item.speedBonus !== undefined) {
        acc.speedBonus = { amount: item.speedBonus, bonusType: 'enhancement' };
      }
      return;
    case 'heal_clause':
      if (item.targetScope && acc.targetScope !== 'self_and_allies') {
        acc.targetScope = item.targetScope;
      }
      acc.rawHealSpecs.push({
        ...(item.trigger ? { trigger: item.trigger } : {}),
        ...(item.dice ? { dice: item.dice } : {}),
        ...(item.flat !== undefined ? { flat: item.flat } : {}),
        ...(item.powerMultiplier !== undefined ? { powerMultiplier: item.powerMultiplier } : {}),
        ...(item.self !== undefined ? { self: item.self } : {}),
      });
      return;
    case 'cleanse_clause':
      if (item.isConditional) {
        acc.conditionalCleanseSeen = true;
        return;
      }
      acc.removeConditions = (acc.removeConditions ?? 0) + item.count;
      if (item.targetScope && acc.targetScope !== 'self_and_allies') {
        acc.targetScope = item.targetScope;
      }
      return;
    case 'ally_boon_target':
      if (acc.targetScope !== 'self_and_allies') {
        acc.targetScope = item.targetScope;
      }
      if (item.effects) {
        for (const effect of item.effects) {
          acc.preEffects.push({ effect, duration: item.duration ?? 'brief' });
        }
      }
      return;
  }
}

/** Finalizes an accumulated active-ability parse into a lossless `ParsedAbility`. */
export function buildParsedAbility(
  acc: AbilityAccumulator,
  sourceKey: string,
  cost?: AbilityCostSpec,
  abilityType?: AbilityTypeSpec,
): ParsedAbility {
  const sequence: ClauseAst[] = [];
  if (acc.preEffects.length > 0) {
    const pre = combineClauses(
      acc.preEffects.map((e) => effectClause(e.effect, TARGET_SELF, e.duration === 'brief')),
    );
    sequence.push(
      acc.requireInjured
        ? { kind: 'clause_conditional', condition: 'if_injured', thenClause: pre }
        : pre,
    );
  }
  if (acc.hasAttack) {
    const options: AttackClauseOptions = {
      ...acc.attackOpts,
      ...(cost?.kind === 'stamina' ? { staminaCost: cost.amount } : {}),
    };
    const target = buildTargetAst(acc.areaSpec, acc.targetRange);
    const onHitClauses: ClauseAst[] = [];
    if (acc.damageFormula) {
      onHitClauses.push({
        kind: 'clause_action',
        action: { kind: 'action_deal_damage', pool: acc.damageFormula.dice, target },
      });
    }
    for (const eff of [...acc.hitEffects, ...acc.injuryEffects]) {
      onHitClauses.push(effectClause(eff.effect, TARGET_ENEMY, eff.duration === 'brief'));
    }
    for (const dot of acc.dotSpecs) {
      onHitClauses.push(effectClause(dot.effect, TARGET_ENEMY, dot.duration === 'brief'));
    }
    sequence.push({
      kind: 'clause_attack',
      defense: defenseHandle(acc.defenses?.[0] ?? 'armor_defense'),
      target,
      onHit: combineClauses(onHitClauses),
      ...(Object.keys(options).length > 0 ? { options } : {}),
    });
  }
  for (const eff of acc.postEffects) {
    sequence.push(effectClause(eff.effect, TARGET_SELF, eff.duration === 'brief'));
  }
  if (acc.reactiveAttack) {
    sequence.push({
      kind: 'clause_trigger',
      timing: 'on_hit',
      clause: {
        kind: 'clause_attack',
        defense: defenseHandle(acc.reactiveAttack.defenses[0] ?? 'armor_defense'),
        target: TARGET_ENEMY,
        onHit: {
          kind: 'clause_action',
          action: {
            kind: 'action_deal_damage',
            pool: acc.reactiveAttack.damageFormula.dice,
            target: TARGET_ENEMY,
          },
        },
      },
    });
  }
  if (acc.speedBonus) {
    sequence.push({
      kind: 'clause_action',
      action: {
        kind: 'action_passive_mod',
        mod: { kind: 'derived_stat', stat: 'speed', value: acc.speedBonus.amount },
        sourceKey,
      },
    });
  }
  const delayedHook: DelayedHookSpec | undefined =
    acc.hasDelayedExplode && acc.beadSize && acc.beadRange
      ? {
          kind: 'delayed_detonation',
          delayTurns: 1,
          timing: 'end_of_next_turn',
          beadSize: acc.beadSize,
          range: acc.beadRange,
          ...(acc.beadCancelType ? { cancelDamageType: acc.beadCancelType } : {}),
        }
      : undefined;

  const exertionConditions: ExertionConditionKind[] = [...acc.exertionConditions];
  if (cost?.kind === 'no_move_rest_of_turn') {
    pushUniqueExertion(exertionConditions, 'no_move_rest_of_turn');
  } else if (cost?.kind === 'stamina' && cost.exertionCondition) {
    pushUniqueExertion(exertionConditions, cost.exertionCondition);
  }

  const attackHealHooks: readonly ParsedHealSpec[] | undefined =
    acc.hasAttack && acc.rawHealSpecs.length > 0
      ? acc.rawHealSpecs.map((spec) => ({ ...spec, trigger: spec.trigger ?? 'onHit' }))
      : undefined;
  const healSpec: ParsedHealSpec | undefined =
    !acc.hasAttack && acc.rawHealSpecs.length > 0 ? acc.rawHealSpecs[0] : undefined;
  const conditionalCleanseOnly =
    acc.conditionalCleanseSeen &&
    !acc.hasAttack &&
    acc.rawHealSpecs.length === 0 &&
    acc.preEffects.length === 0 &&
    acc.removeConditions === undefined;

  return {
    sourceKey,
    clause: combineClauses(sequence),
    ...(cost ? { cost } : {}),
    ...(abilityType ? { abilityType } : {}),
    boilerplateConstants: acc.boilerplateConstants,
    ...(acc.powerBasis ? { powerBasis: acc.powerBasis } : {}),
    ...(acc.defenses ? { defenses: acc.defenses } : {}),
    ...(acc.defenseOverride ? { defenseOverride: acc.defenseOverride } : {}),
    ...(acc.targetRange ? { targetRange: acc.targetRange } : {}),
    ...(acc.areaSpec ? { areaSpec: acc.areaSpec } : {}),
    ...(acc.damageFormula ? { damageFormula: acc.damageFormula } : {}),
    dotSpecs: acc.dotSpecs,
    preEffects: acc.preEffects,
    postEffects: acc.postEffects,
    hitEffects: acc.hitEffects,
    injuryEffects: acc.injuryEffects,
    ...(acc.selfHpLossFraction !== undefined ? { selfHpLossFraction: acc.selfHpLossFraction } : {}),
    ...(acc.requireInjured ? { requireInjured: acc.requireInjured } : {}),
    ...(acc.speedBonus ? { speedBonus: acc.speedBonus } : {}),
    ...(acc.reactiveAttack ? { reactiveAttack: acc.reactiveAttack } : {}),
    ...(acc.retaliateSpecs.length > 0 ? { retaliateSpecs: acc.retaliateSpecs } : {}),
    ...(delayedHook ? { delayedHook } : {}),
    ...(acc.bespokeRider ? { bespokeRider: acc.bespokeRider } : {}),
    rankUpgrades: acc.rankUpgrades,
    ...(exertionConditions.length > 0 ? { exertionConditions } : {}),
    ...(acc.spatialRiders.length > 0 ? { spatialRiders: acc.spatialRiders } : {}),
    ...(acc.extraDamagePowerFactor !== undefined
      ? { extraDamagePowerFactor: acc.extraDamagePowerFactor }
      : {}),
    ...(acc.weaponRequirement ? { weaponRequirement: acc.weaponRequirement } : {}),
    ...(acc.targetStableSurface ? { targetStableSurface: true } : {}),
    ...(acc.surfaceExclusive ? { surfaceExclusive: true } : {}),
    ...(acc.rangePenalties.length > 0 ? { rangePenalties: acc.rangePenalties } : {}),
    ...(acc.lineConstraint ? { lineConstraint: acc.lineConstraint } : {}),
    ...(acc.targetScope ? { targetScope: acc.targetScope } : {}),
    ...(healSpec ? { healSpec } : {}),
    ...(attackHealHooks ? { attackHealHooks } : {}),
    ...(acc.removeConditions !== undefined ? { removeConditions: acc.removeConditions } : {}),
    ...(conditionalCleanseOnly ? { conditionalCleanseOnly: true } : {}),
  };
}

/** Parses normalized active-ability rules text into a validated `ClauseAst` and lossless specs. */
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
  const acc = createAccumulator();
  for (const segment of segmentSentences(text)) {
    if (!hasMeaningfulTokens(segment.text)) {
      continue;
    }
    const constantKey = matchWholeConstant(segment.text);
    if (constantKey !== undefined) {
      applyBoilerplateConstant(acc, constantKey);
      continue;
    }
    const item = matchClausePatterns(segment.text);
    if (!item) {
      acc.unparsedClauses.push(segment.text);
    } else {
      foldClauseItem(acc, item, segment);
    }
  }
  if (acc.unparsedClauses.length > 0) {
    return {
      ok: false,
      sourceKey,
      reasonCode: 'UNPARSED_CLAUSE',
      unparsedClauses: acc.unparsedClauses,
      message: `Unparsed clause(s) in "${sourceKey}": ${acc.unparsedClauses.join(' | ')}`,
    };
  }
  return { ok: true, ability: buildParsedAbility(acc, sourceKey, cost, abilityType) };
}
