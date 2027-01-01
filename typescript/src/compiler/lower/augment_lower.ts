/**
 * Pure archetype augment IR lowerer (Layer 3).
 * Translates `ParsedAugment` payloads into fail-closed `CompiledAugmentIR` records
 * and provides pure `resolveManeuverAugmentDelta` / `resolveSpellAugmentDelta` scaling.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { LowerResult } from '@src/compiler/lower';
import type { AugmentCondition, CompiledAugmentIR } from '@src/compiler/lower/ir';
import { parseAugment, type ParsedAugment } from '@src/compiler/parser/augment_parser';
import type { IntermediateUnit } from '@src/compiler/types';

/** Resolved numeric delta produced by a maneuver augment for a given `excessRank`. */
export interface ManeuverAugmentDelta {
  readonly accuracyBonus: number;
  readonly extraDamageBonus: number;
  readonly damageMultiplier: number;
  readonly extraStrikes: number;
  readonly strikeDamageMultiplier: number;
  readonly extraDamagePerStrike: number;
  readonly longshotPenaltyReduction: number;
  readonly walkFeetBonus: number;
  readonly briefAllDefensesDelta: number;
  readonly triggersSpellfusedReactiveSpell: boolean;
  readonly condition?: AugmentCondition;
  readonly conditionDoublesBonus: boolean;
}

function failLower(unit: IntermediateUnit, clauseText: string): LowerResult<CompiledAugmentIR> {
  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'unsupported',
    diagnostics: [
      {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        status: 'unsupported',
        reasonCode: 'UNPARSED_CLAUSE',
        clauseText,
      },
    ],
  };
}

/**
 * Lowers a `ParsedAugment` into a pure `CompiledAugmentIR` record.
 * Fails closed if the corpus is not `'augment'` or if no effects were parsed.
 */
export function lowerAugment(
  parsed: ParsedAugment,
  unit: IntermediateUnit,
): LowerResult<CompiledAugmentIR> {
  if (unit.corpus !== 'augment') {
    return failLower(unit, `Corpus "${unit.corpus}" cannot lower through augment_lower.`);
  }
  if (parsed.effects.length === 0) {
    return failLower(unit, `Augment "${parsed.name}" produced no effects.`);
  }

  if (parsed.targetKind === 'maneuver') {
    const ir: CompiledAugmentIR = {
      targetKind: 'maneuver',
      unitKey: parsed.unitKey,
      name: parsed.name,
      effects: parsed.effects,
      ...(parsed.condition ? { condition: parsed.condition } : {}),
      ...(parsed.conditionDoublesBonus !== undefined
        ? { conditionDoublesBonus: parsed.conditionDoublesBonus }
        : {}),
      ...(parsed.eligibility ? { eligibility: parsed.eligibility } : {}),
      ...(parsed.eligibilityNote ? { eligibilityNote: parsed.eligibilityNote } : {}),
    };
    return {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      status: 'complete',
      output: ir,
      diagnostics: [],
    };
  }

  const ir: CompiledAugmentIR = {
    targetKind: 'spell',
    unitKey: parsed.unitKey,
    name: parsed.name,
    ...(parsed.tradition ? { tradition: parsed.tradition } : {}),
    effects: parsed.effects,
    ...(parsed.condition ? { condition: parsed.condition } : {}),
    ...(parsed.eligibilityNote ? { eligibilityNote: parsed.eligibilityNote } : {}),
  };
  return {
    corpus: unit.corpus,
    unitKey: unit.unitKey,
    status: 'complete',
    output: ir,
    diagnostics: [],
  };
}

/** Parses and lowers an augment `IntermediateUnit` into `CompiledAugmentIR` in one step. */
export function compileAugment(unit: IntermediateUnit): LowerResult<CompiledAugmentIR> {
  const parsed = parseAugment(unit);
  if (!parsed.ok) {
    return failLower(unit, parsed.message);
  }
  return lowerAugment(parsed.parsed, unit);
}

/**
 * Pure runtime-agnostic resolver computing a maneuver augment's concrete deltas
 * for a given non-negative integer `excessRank`.
 *
 * `Defensive Maneuver` uses Rise's round-down minimum-1 rule:
 * `Math.max(1, Math.floor(excessRank / 2))`.
 */
export function resolveManeuverAugmentDelta(
  ir: Extract<CompiledAugmentIR, { targetKind: 'maneuver' }>,
  excessRank: number,
): ManeuverAugmentDelta {
  if (!Number.isFinite(excessRank) || !Number.isInteger(excessRank) || excessRank < 0) {
    throw new RangeError(
      `Invalid excessRank (${String(excessRank)}) for augment "${ir.name}": must be a non-negative integer.`,
    );
  }

  let accuracyBonus = 0;
  let extraDamageBonus = 0;
  let damageMultiplier = 1;
  let extraStrikes = 0;
  let strikeDamageMultiplier = 1;
  let extraDamagePerStrike = 0;
  let longshotPenaltyReduction = 0;
  let walkFeetBonus = 0;
  let briefAllDefensesDelta = 0;
  let triggersSpellfusedReactiveSpell = false;

  for (const effect of ir.effects) {
    switch (effect.kind) {
      case 'extra_damage_per_excess':
        extraDamageBonus += effect.perRank * excessRank;
        break;
      case 'accuracy_per_excess':
        accuracyBonus += effect.perRank * excessRank;
        break;
      case 'damage_multiplier':
        damageMultiplier *= effect.multiplier;
        break;
      case 'extra_strike':
        extraStrikes += 1;
        strikeDamageMultiplier *= effect.strikeDamageMultiplier;
        extraDamagePerStrike += effect.extraDamagePerExcess * excessRank;
        break;
      case 'longshot_reduction_per_excess':
        longshotPenaltyReduction += effect.perRank * excessRank;
        break;
      case 'walk_feet_per_excess':
        walkFeetBonus += effect.feetPerRank * excessRank;
        break;
      case 'brief_all_defenses_half_excess_min_1':
        briefAllDefensesDelta += Math.max(1, Math.floor(excessRank / 2));
        break;
      case 'brief_all_defenses_flat':
        briefAllDefensesDelta += effect.value;
        break;
      case 'spellfused_reactive_spell':
        triggersSpellfusedReactiveSpell = true;
        break;
    }
  }

  return {
    accuracyBonus,
    extraDamageBonus,
    damageMultiplier,
    extraStrikes,
    strikeDamageMultiplier,
    extraDamagePerStrike,
    longshotPenaltyReduction,
    walkFeetBonus,
    briefAllDefensesDelta,
    triggersSpellfusedReactiveSpell,
    ...(ir.condition ? { condition: ir.condition } : {}),
    conditionDoublesBonus: ir.conditionDoublesBonus ?? false,
  };
}

/** Resolved numeric and structural delta produced by a spell augment for a given `archetypeRank`. */
export interface SpellAugmentDelta {
  readonly rangeStepDelta: number;
  readonly areaStepDelta: number;
  readonly forceConeArea: boolean;
  readonly extraDamageBonus: number;
  readonly accuracyBonus: number;
  readonly addTagOptions: readonly string[];
  readonly powerAttrOverride?: 'intelligence';
  readonly allyImmune: boolean;
  readonly calculatedRoll: boolean;
  readonly desperateExertionStaminaCost?: 1;
  readonly incendiaryRepeatDamageMultiplier?: 0.5;
  readonly condition?: AugmentCondition;
}

/**
 * Pure runtime-agnostic resolver computing a spell augment's concrete deltas
 * for a given non-negative integer `archetypeRank`.
 */
export function resolveSpellAugmentDelta(
  ir: Extract<CompiledAugmentIR, { targetKind: 'spell' }>,
  archetypeRank: number,
): SpellAugmentDelta {
  if (!Number.isFinite(archetypeRank) || !Number.isInteger(archetypeRank) || archetypeRank < 0) {
    throw new RangeError(
      `Invalid archetypeRank (${String(archetypeRank)}) for augment "${ir.name}": must be a non-negative integer.`,
    );
  }

  let rangeStepDelta = 0;
  let areaStepDelta = 0;
  let forceConeArea = false;
  let extraDamageBonus = 0;
  let accuracyBonus = 0;
  const addTagOptions: string[] = [];
  let powerAttrOverride: 'intelligence' | undefined;
  let allyImmune = false;
  let calculatedRoll = false;
  let desperateExertionStaminaCost: 1 | undefined;
  let incendiaryRepeatDamageMultiplier: 0.5 | undefined;

  for (const effect of ir.effects) {
    switch (effect.kind) {
      case 'range_step_delta':
        rangeStepDelta += effect.delta;
        break;
      case 'area_step_delta':
        areaStepDelta += effect.delta;
        break;
      case 'force_cone_area':
        forceConeArea = true;
        break;
      case 'extra_damage_per_archetype_rank':
        extraDamageBonus += effect.perRank * archetypeRank;
        break;
      case 'accuracy_flat':
        accuracyBonus += effect.value;
        break;
      case 'add_tag_options':
        addTagOptions.push(...effect.tags);
        break;
      case 'power_attr_override':
        powerAttrOverride = effect.attribute;
        break;
      case 'ally_immune':
        allyImmune = true;
        break;
      case 'calculated_roll':
        calculatedRoll = true;
        break;
      case 'desperate_exertion_boost':
        desperateExertionStaminaCost = effect.staminaCost;
        break;
      case 'incendiary_zone_repeat':
        incendiaryRepeatDamageMultiplier = effect.repeatDamageMultiplier;
        break;
    }
  }

  return {
    rangeStepDelta,
    areaStepDelta,
    forceConeArea,
    extraDamageBonus,
    accuracyBonus,
    addTagOptions,
    ...(powerAttrOverride ? { powerAttrOverride } : {}),
    allyImmune,
    calculatedRoll,
    ...(desperateExertionStaminaCost !== undefined ? { desperateExertionStaminaCost } : {}),
    ...(incendiaryRepeatDamageMultiplier !== undefined ? { incendiaryRepeatDamageMultiplier } : {}),
    ...(ir.condition ? { condition: ir.condition } : {}),
  };
}
