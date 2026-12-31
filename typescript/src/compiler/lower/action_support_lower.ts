/**
 * Support metadata extraction and heal-lowering helpers for active-ability lowering
 * (Layer 3, pure). Centralizes `spatialRiders`, `exertionConditions`, `retaliate`,
 * `heal`, `removeConditions`, and `targetScope` helpers shared by `action_lower.ts`.
 */

import type { LowerResult } from '@src/compiler/lower';
import type {
  CompiledActionIR,
  CompiledHookIR,
  ExertionCondition,
  IrDurationType,
  IrSupportTargetScope,
  IrUsageTime,
  SpatialControlRider,
} from '@src/compiler/lower/ir';
import type { AbilityTypeSpec, ParsedAbility } from '@src/compiler/parser/ability_parser';
import type { CompileDiagnostic, CorpusKind } from '@src/compiler/types';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

/** Metadata subset needed by active-ability lowering helpers. */
export interface SupportActionMeta {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly name: string;
  readonly usageTime?: string;
  readonly rank?: number;
  readonly level?: number;
}

const VALID_USAGE_TIMES = new Set<string>(['standard', 'minor', 'elite', 'triggered']);

/** Validates and normalizes `usageTime` onto `IrUsageTime`. */
export function resolveUsageTime(
  raw: string | undefined,
):
  | { readonly ok: true; readonly usageTime: IrUsageTime }
  | { readonly ok: false; readonly reason: string } {
  if (raw === undefined || raw.trim() === '') {
    return { ok: true, usageTime: 'standard' };
  }
  const normalized = raw.trim().toLowerCase();
  if (VALID_USAGE_TIMES.has(normalized)) {
    return { ok: true, usageTime: normalized as IrUsageTime };
  }
  return { ok: false, reason: `Unsupported usageTime "${raw}".` };
}

/** Resolves an `AbilityTypeSpec` onto `IrDurationType`. */
export function resolveDurationType(
  abilityType: AbilityTypeSpec | undefined,
):
  | { readonly ok: true; readonly durationType?: IrDurationType }
  | { readonly ok: false; readonly reason: string } {
  if (!abilityType) {
    return { ok: true };
  }
  if (abilityType.kind === 'attune') {
    if (abilityType.deep && abilityType.target) {
      return { ok: true, durationType: 'attune_deep_target' };
    }
    if (abilityType.deep) {
      return { ok: true, durationType: 'attune_deep' };
    }
    if (abilityType.target) {
      return { ok: true, durationType: 'attune_target' };
    }
    return { ok: true, durationType: 'attune' };
  }
  if (abilityType.action === 'minor') {
    return {
      ok: true,
      durationType: abilityType.attunable ? 'sustain_attunable_minor' : 'sustain_minor',
    };
  }
  if (abilityType.action === 'standard') {
    return {
      ok: true,
      durationType: abilityType.attunable ? 'sustain_attunable_standard' : 'sustain_standard',
    };
  }
  return { ok: false, reason: `Unsupported sustain action "${abilityType.action}".` };
}

/** Builds a fail-closed `LowerResult<CompiledActionIR>` diagnostic failure. */
export function failActionResult(
  meta: SupportActionMeta,
  status: 'unsupported' | 'unsupported_engine_gap',
  reasonCode: CompileDiagnostic['reasonCode'],
  clauseText: string,
): LowerResult<CompiledActionIR> {
  return {
    corpus: meta.corpus,
    unitKey: meta.unitKey,
    status,
    diagnostics: [
      {
        corpus: meta.corpus,
        unitKey: meta.unitKey,
        status,
        reasonCode,
        clauseText,
      },
    ],
  };
}

/**
 * Returns a detached, deduplicated copy of parsed spatial/control riders
 * (preserving and deduplicating `movement_path`, `random_target`, `surface_blast`,
 * and `drink_potion_free_hand`), or `undefined` if none exist.
 */
export function extractSpatialRiders(
  parsed: ParsedAbility,
): readonly SpatialControlRider[] | undefined {
  if (!parsed.spatialRiders || parsed.spatialRiders.length === 0) {
    return undefined;
  }
  const riders: SpatialControlRider[] = [];
  let hasDrinkPotion = false;
  for (const rider of parsed.spatialRiders) {
    if (rider.kind === 'drink_potion_free_hand') {
      if (!hasDrinkPotion) {
        hasDrinkPotion = true;
        riders.push({ kind: 'drink_potion_free_hand' });
      }
      continue;
    }
    if (rider.kind === 'movement_path') {
      const idx = riders.findIndex((r) => r.kind === 'movement_path');
      if (idx !== -1 && riders[idx].kind === 'movement_path') {
        const existing = riders[idx];
        const mode = existing.mode !== 'line' ? existing.mode : rider.mode;
        riders[idx] = {
          kind: 'movement_path',
          mode,
          ...(existing.invisibleDuringMove || rider.invisibleDuringMove
            ? { invisibleDuringMove: true }
            : {}),
        };
        continue;
      }
      riders.push({ ...rider });
      continue;
    }
    if (rider.kind === 'random_target' || rider.kind === 'surface_blast') {
      const idx = riders.findIndex((r) => r.kind === rider.kind);
      if (idx !== -1) {
        riders[idx] = { ...rider };
        continue;
      }
      riders.push({ ...rider });
      continue;
    }
    riders.push(rider);
  }
  return riders;
}

/** Returns a detached copy of parsed exertion conditions, or `undefined` if none exist. */
export function extractExertionConditions(
  parsed: ParsedAbility,
): readonly ExertionCondition[] | undefined {
  if (!parsed.exertionConditions || parsed.exertionConditions.length === 0) {
    return undefined;
  }
  return [...parsed.exertionConditions];
}

/** Extracts `retaliate` hooks from parsed retaliate specs (distinct from spell `reactiveAttack`). */
export function extractRetaliateHooks(parsed: ParsedAbility): readonly CompiledHookIR[] {
  if (!parsed.retaliateSpecs || parsed.retaliateSpecs.length === 0) {
    return [];
  }
  return parsed.retaliateSpecs.map((spec) => ({
    trigger: spec.trigger,
    kind: 'retaliate' as const,
    isMagical: spec.isMagical,
    ...(spec.defenses ? { defenses: spec.defenses } : {}),
    ...(spec.damageFormula
      ? {
          dice: spec.damageFormula.dice,
          powerMultiplier: spec.damageFormula.powerFactor ?? 1,
        }
      : {}),
    ...(spec.flat !== undefined ? { flat: spec.flat } : {}),
    ...(spec.halfOnMiss !== undefined ? { halfOnMiss: spec.halfOnMiss } : {}),
    ...(spec.oncePerTurn !== undefined ? { oncePerTurn: spec.oncePerTurn } : {}),
    ...(spec.sourceKey !== undefined ? { sourceKey: spec.sourceKey } : {}),
  }));
}

/** Extracts attack-attached `heal` hooks from `parsed.attackHealHooks`. */
export function extractHealHooks(parsed: ParsedAbility): readonly CompiledHookIR[] {
  if (!parsed.attackHealHooks || parsed.attackHealHooks.length === 0) {
    return [];
  }
  return parsed.attackHealHooks.map((spec) => ({
    trigger: spec.trigger ?? 'onHit',
    kind: 'heal' as const,
    ...(spec.dice ? { dice: spec.dice } : {}),
    ...(spec.flat !== undefined ? { flat: spec.flat } : {}),
    ...(spec.powerMultiplier !== undefined ? { powerMultiplier: spec.powerMultiplier } : {}),
    ...(spec.self !== undefined ? { self: spec.self } : {}),
  }));
}

/** Returns the parsed unconditional condition-removal count, or `undefined`. */
export function extractRemoveConditions(parsed: ParsedAbility): number | undefined {
  return parsed.removeConditions;
}

/** Returns the parsed support `targetScope`, or `undefined`. */
export function extractSupportTargetScope(parsed: ParsedAbility): IrSupportTargetScope | undefined {
  return parsed.targetScope;
}

type HealSourceKind = 'maneuver' | 'spell' | 'cantrip' | 'feat_feature' | 'archetype';

function isHealSourceKind(corpus: CorpusKind): corpus is HealSourceKind {
  return (
    corpus === 'maneuver' ||
    corpus === 'spell' ||
    corpus === 'cantrip' ||
    corpus === 'feat_feature' ||
    corpus === 'archetype'
  );
}

/** Lowers a standalone `healSpec` ability into `CompiledActionIR` (`kind: 'heal'`). */
export function lowerHealAbility(
  parsed: ParsedAbility,
  meta: SupportActionMeta,
): LowerResult<CompiledActionIR> {
  if (!isHealSourceKind(meta.corpus)) {
    return failActionResult(
      meta,
      'unsupported',
      'UNPARSED_CLAUSE',
      `Corpus "${meta.corpus}" cannot lower to a heal action.`,
    );
  }
  const heal = parsed.healSpec;
  if (!heal) {
    return failActionResult(
      meta,
      'unsupported',
      'UNPARSED_CLAUSE',
      `Ability "${meta.unitKey}" has no standalone healSpec.`,
    );
  }
  const duration = resolveDurationType(parsed.abilityType);
  if (!duration.ok) {
    return failActionResult(meta, 'unsupported', 'UNPARSED_CLAUSE', duration.reason);
  }
  const usage = resolveUsageTime(meta.usageTime);
  if (!usage.ok) {
    return failActionResult(meta, 'unsupported', 'UNPARSED_CLAUSE', usage.reason);
  }

  const targetScope: IrSupportTargetScope = extractSupportTargetScope(parsed) ?? 'self';
  const staminaCost = parsed.cost?.kind === 'stamina' ? parsed.cost.amount : undefined;
  const staminaCostFromTarget =
    parsed.cost?.kind === 'stamina' && parsed.cost.fromTarget ? true : undefined;
  const scale = meta.corpus === 'archetype' ? meta.rank : meta.level;
  let healDice = heal.dice;
  if (scale !== undefined && parsed.rankUpgrades.length > 0) {
    for (const upgrade of parsed.rankUpgrades) {
      if (upgrade.level <= scale && upgrade.kind === 'heal_dice' && upgrade.dice) {
        healDice = upgrade.dice;
      }
    }
  }
  const exertionConditions = extractExertionConditions(parsed);
  const removeConditions = extractRemoveConditions(parsed);
  const spatialRiders = extractSpatialRiders(parsed);
  const effects: readonly EngineEffectId[] = parsed.preEffects.map((e) => e.effect);
  const hooks = extractRetaliateHooks(parsed);

  const output: CompiledActionIR = {
    kind: 'heal',
    unitKey: meta.unitKey,
    name: meta.name,
    sourceKind: meta.corpus,
    usageTime: usage.usageTime,
    ...(duration.durationType ? { durationType: duration.durationType } : {}),
    targetScope,
    ...(healDice ? { dice: healDice } : {}),
    ...(heal.flat !== undefined ? { flat: heal.flat } : {}),
    ...(heal.powerMultiplier !== undefined ? { powerMultiplier: heal.powerMultiplier } : {}),
    ...(staminaCost !== undefined ? { staminaCost } : {}),
    ...(staminaCostFromTarget ? { staminaCostFromTarget } : {}),
    ...(parsed.doubleIfGainedVitalWoundSinceLastTurn
      ? { doubleIfGainedVitalWoundSinceLastTurn: true }
      : {}),
    ...(parsed.deferExcessHealingToEndOfNextTurn
      ? { deferExcessHealingToEndOfNextTurn: true }
      : {}),
    ...(exertionConditions ? { exertionConditions } : {}),
    ...(removeConditions !== undefined ? { removeConditions } : {}),
    ...(effects.length > 0 ? { effects } : {}),
    ...(hooks.length > 0 ? { hooks } : {}),
    ...(spatialRiders ? { spatialRiders } : {}),
  };

  return {
    corpus: meta.corpus,
    unitKey: meta.unitKey,
    status: 'complete',
    output,
    diagnostics: [],
  };
}
