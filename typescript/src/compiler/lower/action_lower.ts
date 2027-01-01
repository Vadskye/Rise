/**
 * Active-ability IR lowerer (Layer 3, pure).
 * Lowers lossless `ParsedAbility` outputs from `parser/ability_parser.ts` into
 * pure `CompiledActionIR` records (`attack` and `self_buff`), honoring explicit
 * escape-hatch registries and failing closed on unsupported mechanics.
 */

import type { AttackClauseOptions, SpatialExclusionKind } from '@src/compiler/ast';
import { ESCAPE_HATCH_REGISTRY, type EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import { assertStrictCompileResult, type LowerResult } from '@src/compiler/lower';
import {
  extractExertionConditions,
  extractHealHooks,
  extractRemoveConditions,
  extractRetaliateHooks,
  extractSpatialRiders,
  extractSupportTargetScope,
  failActionResult,
  lowerHealAbility,
  resolveDurationType,
  resolveUsageTime,
} from '@src/compiler/lower/action_support_lower';
import type {
  ActionFallbackIR,
  CompiledActionIR,
  CompiledHookIR,
  IrDurationType,
  IrUsageTime,
} from '@src/compiler/lower/ir';
import type { ParsedAbility } from '@src/compiler/parser/ability_parser';
import { parseAbilityFromUnit } from '@src/compiler/parser/functions_like_delta';
import type { AbilityCostSpec } from '@src/compiler/parser/sentence_segmenter';
import type {
  ParsedDamageFormula,
  SpellUnmodeledDomainKind,
} from '@src/compiler/parser/patterns/shared';
import type {
  CompileDiagnostic,
  CompileReasonCode,
  CorpusKind,
  IntermediateUnit,
} from '@src/compiler/types';
import type { RiseDefense } from '@src/core_mechanics/attributes';
import type { DicePool } from '@src/core_mechanics/dice_pool';
import type { EngineEffectId } from '@src/core_mechanics/effect_ids';

function combineDamageDice(formula: ParsedDamageFormula): DicePool {
  if (!formula.extraDice) {
    return formula.dice;
  }
  return formula.dice.addDice(formula.extraDice.dice).addModifier(formula.extraDice.flatModifier);
}

// "Briefly" lasts until the end of the next turn; cooldowns decrement at turn start,
// so cooldown 2 skips exactly one turn (used turn 1, skipped turn 2, ready turn 3).
function resolveCostCooldown(cost?: AbilityCostSpec): number | undefined {
  if (!cost) {
    return undefined;
  }
  if (
    cost.kind === 'brief_cooldown' ||
    cost.kind === 'barrier_cooldown' ||
    (cost.kind === 'ice_crystal' && cost.alsoBarrierCooldown)
  ) {
    return 2;
  }
  return undefined;
}

/** Explicit allowlist of unmodeled utility cantrips excluded from strict action compilation. */
export const EXCLUDED_UNMODELED_CANTRIP_KEYS: ReadonlySet<string> = new Set([
  'cantrip:aquatic freedom',
  'cantrip:feather fall',
  'cantrip:natural weapon',
  'cantrip:crystal growth',
  'cantrip:bramblepatch',
]);

/** Explicit metadata required to lower a `ParsedAbility` into `CompiledActionIR`. */
export interface ActionLowerMeta {
  readonly corpus: CorpusKind;
  readonly unitKey: string;
  readonly name: string;
  readonly rank?: number;
  readonly level?: number;
  readonly usageTime?: string;
}

/**
 * Frozen lookup map of known non-grid spatial exclusions keyed by `unitKey`.
 * Reusable by subsequent maneuver/spell/feat lowering steps.
 */
export const MANEUVER_SPATIAL_EXCLUSIONS: Readonly<
  Record<string, readonly SpatialExclusionKind[]>
> = Object.freeze({
  'maneuver:body bludgeon': Object.freeze(['target_bounce'] as const),
  'maneuver:body bludgeon+': Object.freeze(['target_bounce'] as const),
  'maneuver:rain of arrows': Object.freeze(['movement_path'] as const),
  'maneuver:rain of arrows+': Object.freeze(['movement_path'] as const),
  'maneuver:ricochet': Object.freeze(['target_bounce'] as const),
  'maneuver:ricochet+': Object.freeze(['target_bounce'] as const),
});

export const SPELL_SPATIAL_EXCLUSIONS: Readonly<Record<string, readonly SpatialExclusionKind[]>> =
  Object.freeze({
    'spell:call dust devil': Object.freeze(['vertical_height'] as const),
    'spell:call tornado': Object.freeze(['vertical_height'] as const),
    'spell:call massive tornado': Object.freeze(['vertical_height'] as const),
    'spell:rain of arrows': Object.freeze(['vertical_height'] as const),
    'spell:mighty rain of arrows': Object.freeze(['vertical_height'] as const),
    // Part 3 zone/barrier/wall geometry exclusions
    'spell:caltrops': Object.freeze(['area_square_random'] as const),
    'spell:mighty caltrops': Object.freeze(['area_square_random'] as const),
    'spell:geyser': Object.freeze(['vertical_height'] as const),
    'spell:mighty geyser': Object.freeze(['vertical_height'] as const),
    'spell:earthen fortification': Object.freeze(['vertical_height'] as const),
    'spell:raging river': Object.freeze(['movement_path'] as const),
    'spell:wind tunnel': Object.freeze(['movement_path'] as const),
    'spell:intense wind tunnel': Object.freeze(['movement_path'] as const),
    'spell:repulsion field': Object.freeze(['movement_path'] as const),
    'spell:radiant aura': Object.freeze(['movement_path'] as const),
    'spell:persistent astral rupture': Object.freeze(['movement_path'] as const),
    'spell:the shadows bite and claw': Object.freeze(['movement_path'] as const),
    'spell:the mighty shadows bite and claw': Object.freeze(['movement_path'] as const),
    'spell:solid fog cloud': Object.freeze(['movement_path'] as const),
    'spell:web': Object.freeze(['movement_path'] as const),
    'spell:massive web': Object.freeze(['movement_path'] as const),
    'spell:blade barrier': Object.freeze(['movement_path'] as const),
    'spell:blade perimeter': Object.freeze(['movement_path'] as const),
    'spell:mighty blade barrier': Object.freeze(['movement_path'] as const),
    'spell:enervating wall': Object.freeze(['movement_path'] as const),
    'spell:massive enervating wall': Object.freeze(['movement_path'] as const),
    'spell:wall of fire': Object.freeze(['movement_path'] as const),
    'spell:mighty wall of fire': Object.freeze(['movement_path'] as const),
    'spell:wall of thorns': Object.freeze(['movement_path'] as const),
    'spell:massive wall of thorns': Object.freeze(['movement_path'] as const),
    'spell:wall of water': Object.freeze(['movement_path'] as const),
    'spell:massive wall of water': Object.freeze(['movement_path'] as const),
  });

function getSpatialExclusions(unitKey: string): readonly SpatialExclusionKind[] | undefined {
  return MANEUVER_SPATIAL_EXCLUSIONS[unitKey] ?? SPELL_SPATIAL_EXCLUSIONS[unitKey];
}

type AttackSourceKind = 'maneuver' | 'spell' | 'cantrip' | 'feat_feature' | 'archetype';
type BuffSourceKind = 'maneuver' | 'spell' | 'cantrip' | 'feat_feature' | 'archetype';

function isAttackSourceKind(corpus: CorpusKind): corpus is AttackSourceKind {
  return (
    corpus === 'maneuver' ||
    corpus === 'spell' ||
    corpus === 'cantrip' ||
    corpus === 'feat_feature' ||
    corpus === 'archetype'
  );
}

function isBuffSourceKind(corpus: CorpusKind): corpus is BuffSourceKind {
  return (
    corpus === 'maneuver' ||
    corpus === 'spell' ||
    corpus === 'cantrip' ||
    corpus === 'feat_feature' ||
    corpus === 'archetype'
  );
}

function resolvePowerMultiplier(parsed: ParsedAbility): 0 | 0.5 | 1 {
  const formula = parsed.damageFormula;
  if (!formula) {
    return parsed.powerBasis === 'higher_of_mundane_or_magical' ? 1 : 0;
  }
  if (formula.powerFactor === 0.5) {
    return 0.5;
  }
  if (formula.powerFactor === 1) {
    return 1;
  }
  // `1d6 plus 1d6 per 2 power` scales with full power even without an explicit flat factor.
  return formula.powerPerDie ? 1 : 0;
}

function extractAttackHooks(
  parsed: ParsedAbility,
  defenses: readonly RiseDefense[],
  isMagical: boolean,
  powerMultiplier: 0 | 0.5 | 1,
): readonly CompiledHookIR[] {
  const hooks: CompiledHookIR[] = [];

  if (parsed.boilerplateConstants.includes('MULTIHIT_CRIT')) {
    hooks.push({ trigger: 'onCrit', kind: 'multihit_crit' });
  }

  for (const eff of parsed.hitEffects) {
    hooks.push({ trigger: 'onHit', kind: 'apply_effect', effectId: eff.effect });
  }
  for (const eff of parsed.injuryEffects) {
    hooks.push({ trigger: 'onInjury', kind: 'apply_effect', effectId: eff.effect });
  }

  for (const dot of parsed.dotSpecs) {
    if (dot.formula.kind === 'strike_damage') {
      hooks.push({
        trigger: dot.trigger === 'injury' ? 'onInjury' : 'onHit',
        kind: 'bleed_equal_to_damage',
        duration: 'brief',
      });
      continue;
    }
    if (dot.formula.kind === 'power_fraction') {
      hooks.push({
        trigger: dot.trigger === 'injury' ? 'onInjury' : 'onHit',
        kind: 'dot',
        effectId: dot.effect,
        powerMultiplier: dot.formula.powerFactor,
      });
    } else if (dot.formula.kind === 'dice_plus_power') {
      hooks.push({
        trigger: dot.trigger === 'injury' ? 'onInjury' : 'onHit',
        kind: 'dot',
        effectId: dot.effect,
        dice: combineDamageDice(dot.formula.damage),
        powerMultiplier: dot.formula.damage.powerFactor ?? 1,
      });
    }
  }

  if (parsed.delayedReactiveSpec) {
    const spec = parsed.delayedReactiveSpec;
    hooks.push({
      trigger: 'onHit',
      kind: 'delayed_damage',
      delayTurns: spec.delayTurns,
      tickOn: spec.tickOn,
      isMagical: spec.isMagical ?? isMagical,
      defenses: spec.defenses,
      ...(parsed.damageFormula ? { dice: combineDamageDice(parsed.damageFormula) } : {}),
      powerMultiplier,
      ...(parsed.areaSpec ? { areaShape: parsed.areaSpec.shape } : {}),
      ...(parsed.areaSpec ? { areaSize: parsed.areaSpec.size } : {}),
      reactiveAttack: {
        defenses: spec.defenses,
        ...(spec.accuracyModifier !== undefined ? { accuracyModifier: spec.accuracyModifier } : {}),
        ...(spec.isArea !== undefined ? { isArea: spec.isArea } : {}),
        ...(spec.targetLimit !== undefined ? { targetLimit: spec.targetLimit } : {}),
        ...(spec.fullHpAccuracyBonus !== undefined
          ? { fullHpAccuracyBonus: spec.fullHpAccuracyBonus }
          : {}),
        ...(spec.doubleExtraDamage !== undefined
          ? { doubleExtraDamage: spec.doubleExtraDamage }
          : {}),
        ...(spec.isMagical !== undefined ? { isMagical: spec.isMagical } : {}),
        ...(spec.injuryEffectId !== undefined ? { injuryEffectId: spec.injuryEffectId } : {}),
        ...(spec.halfOnMiss !== undefined ? { halfOnMiss: spec.halfOnMiss } : {}),
        ...(spec.enemiesOnly !== undefined ? { enemiesOnly: spec.enemiesOnly } : {}),
      },
    });
  } else if (parsed.delayedHook) {
    // Core detonation lowers to a delayed_damage hook; Cold-destroy bead and coordinate
    // anchor are deferred until Step 5 removes the escape hatch entry.
    hooks.push({
      trigger: 'onHit',
      kind: 'delayed_damage',
      delayTurns: parsed.delayedHook.delayTurns,
      tickOn: 'source_turn_end',
      isMagical,
      defenses,
      ...(parsed.damageFormula ? { dice: combineDamageDice(parsed.damageFormula) } : {}),
      powerMultiplier,
      ...(parsed.areaSpec ? { areaShape: parsed.areaSpec.shape } : {}),
      ...(parsed.areaSpec ? { areaSize: parsed.areaSpec.size } : {}),
    });
  }

  hooks.push(...extractHealHooks(parsed));
  hooks.push(...extractRetaliateHooks(parsed));
  for (const spec of parsed.part2Hooks ?? []) {
    hooks.push({
      trigger: 'onTurnStart',
      ...spec,
    });
  }

  return hooks;
}

function applyRankUpgrades(
  options: AttackClauseOptions,
  parsed: ParsedAbility,
  scale: number | undefined,
): AttackClauseOptions {
  if (scale === undefined || parsed.rankUpgrades.length === 0) {
    return options;
  }
  let next = options;
  for (const upgrade of parsed.rankUpgrades) {
    if (upgrade.level > scale) {
      continue;
    }
    switch (upgrade.kind) {
      case 'double_weapon_damage':
        next = { ...next, weaponMultiplier: 2 };
        break;
      case 'weapon_multiplier':
        if (upgrade.multiplier !== undefined) {
          next = { ...next, weaponMultiplier: upgrade.multiplier };
        }
        break;
      case 'global_multiplier':
        if (upgrade.multiplier === 2 || upgrade.multiplier === 3) {
          next = { ...next, globalMultiplier: upgrade.multiplier };
        }
        break;
      case 'accuracy_bonus':
        if (upgrade.value !== undefined) {
          next = {
            ...next,
            accuracyModifier: upgrade.replace
              ? upgrade.value
              : (next.accuracyModifier ?? 0) + upgrade.value,
          };
        }
        break;
      case 'extra_damage_dice':
        if (upgrade.dice) {
          next = {
            ...next,
            extraDamage: {
              ...next.extraDamage,
              dice: next.extraDamage?.dice
                ? next.extraDamage.dice
                    .addDice(upgrade.dice.dice)
                    .addModifier(upgrade.dice.flatModifier)
                : upgrade.dice,
            },
          };
        }
        break;
      case 'extra_damage_power_factor':
        if (upgrade.powerFactor !== undefined) {
          next = {
            ...next,
            extraDamage: {
              ...next.extraDamage,
              powerFactor: upgrade.powerFactor,
            },
          };
        }
        break;
      case 'extra_damage_power_per_die':
        if (upgrade.powerPerDie) {
          next = {
            ...next,
            extraDamage: {
              ...next.extraDamage,
              powerPerDie: upgrade.powerPerDie,
            },
          };
        }
        break;
      case 'conditional_multiplier_upgrade':
        if (next.conditionalMultiplier) {
          next = {
            ...next,
            conditionalMultiplier: {
              ...next.conditionalMultiplier,
              multiplier: upgrade.multiplier === 3 ? 3 : 2,
            },
          };
        }
        break;
      case 'versatile_blow_upgrade':
        if (upgrade.accuracyBonus !== undefined) {
          next = {
            ...next,
            variantChoices: [
              { label: 'Precision', accuracyModifierDelta: upgrade.accuracyBonus },
              {
                label: 'Power',
                ...(upgrade.dice ? { extraDamageDice: upgrade.dice } : {}),
                ...(upgrade.powerFactor !== undefined
                  ? { extraDamagePowerFactor: upgrade.powerFactor }
                  : {}),
                ...(upgrade.powerPerDie ? { extraDamagePowerPerDie: upgrade.powerPerDie } : {}),
              },
            ],
          };
        }
        break;
      case 'heal_dice':
      case 'extra_damage':
      case 'hybrid_power_strength':
        break;
    }
  }
  return next;
}

function lowerAttackAbility(
  parsed: ParsedAbility,
  meta: ActionLowerMeta,
  escapeHatches: EscapeHatchRegistry,
): LowerResult<CompiledActionIR> {
  if (!isAttackSourceKind(meta.corpus)) {
    return failActionResult(
      meta,
      'unsupported',
      'UNPARSED_CLAUSE',
      `Corpus "${meta.corpus}" cannot lower to an attack action.`,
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

  const hatch = escapeHatches[meta.unitKey];
  if (parsed.bespokeRider && !hatch) {
    return failActionResult(
      meta,
      'unsupported_engine_gap',
      'BESPOKE_ESCAPE_HATCH',
      `Bespoke rider "${parsed.bespokeRider.kind}" in "${meta.unitKey}" requires a registered escape hatch.`,
    );
  }

  const rawBaseOptions: AttackClauseOptions =
    parsed.clause.kind === 'clause_attack'
      ? (parsed.clause.options ?? {})
      : parsed.clause.kind === 'clause_sequence'
        ? (parsed.clause.clauses.find((c) => c.kind === 'clause_attack')?.options ?? {})
        : {};
  const baseOptions: AttackClauseOptions =
    parsed.extraDamagePowerFactor !== undefined &&
    rawBaseOptions.extraDamage?.powerFactor === undefined
      ? {
          ...rawBaseOptions,
          extraDamage: {
            ...rawBaseOptions.extraDamage,
            powerFactor: parsed.extraDamagePowerFactor,
          },
        }
      : rawBaseOptions;
  const scale = meta.corpus === 'archetype' ? meta.rank : meta.level;
  const options = applyRankUpgrades(baseOptions, parsed, scale);

  const defenses: readonly RiseDefense[] = parsed.defenses ?? ['armor_defense'];
  const isMagical = meta.corpus === 'spell' || meta.corpus === 'cantrip';
  const powerMultiplier = resolvePowerMultiplier(parsed);
  const useHigherPower = parsed.powerBasis === 'higher_of_mundane_or_magical';
  let hybridPowerStrengthFactor = parsed.hybridPowerStrengthFactor;
  if (scale !== undefined && parsed.rankUpgrades.length > 0) {
    for (const upgrade of parsed.rankUpgrades) {
      if (
        upgrade.level <= scale &&
        upgrade.kind === 'hybrid_power_strength' &&
        upgrade.powerFactor !== undefined
      ) {
        hybridPowerStrengthFactor = upgrade.powerFactor;
      }
    }
  }
  const hasEscapeHatch = Boolean(hatch && (parsed.delayedHook || parsed.bespokeRider));
  const hooks = extractAttackHooks(parsed, defenses, isMagical, powerMultiplier);

  const preSelfEffects: readonly EngineEffectId[] = parsed.preEffects.map((e) => e.effect);
  const postSelfEffects: readonly EngineEffectId[] = parsed.postEffects.map((e) => e.effect);
  const spatialRiders = extractSpatialRiders(parsed);
  const spatialExclusions = getSpatialExclusions(meta.unitKey);
  const exertionConditions = extractExertionConditions(parsed);
  const removeConditions = extractRemoveConditions(parsed);
  const usageTime: IrUsageTime = usage.usageTime;
  const cooldown = resolveCostCooldown(parsed.cost);

  const output: CompiledActionIR = {
    kind: 'attack',
    unitKey: meta.unitKey,
    name: meta.name,
    sourceKind: meta.corpus,
    rank: meta.rank ?? 1,
    isMagical,
    defenses,
    ...(parsed.damageFormula ? { damageDice: combineDamageDice(parsed.damageFormula) } : {}),
    powerMultiplier,
    ...(useHigherPower ? { useHigherPower: true } : {}),
    ...(hybridPowerStrengthFactor !== undefined ? { hybridPowerStrengthFactor } : {}),
    ...(parsed.areaSpec ? { areaShape: parsed.areaSpec.shape } : {}),
    ...(parsed.areaSpec ? { areaSize: parsed.areaSpec.size } : {}),
    // areaRange is the area origin range (distinct from cast/attack range).
    ...(parsed.areaSpec?.range ? { areaRange: parsed.areaSpec.range } : {}),
    ...(parsed.areaSpec?.selector === 'enemies' ? { areaEnemiesOnly: true } : {}),
    ...(parsed.targetRange ? { range: parsed.targetRange } : {}),
    usageTime,
    ...(duration.durationType ? { durationType: duration.durationType } : {}),
    ...(cooldown !== undefined ? { cooldown } : {}),
    options,
    hooks,
    ...(preSelfEffects.length > 0 ? { preSelfEffects } : {}),
    ...(postSelfEffects.length > 0 ? { postSelfEffects } : {}),
    ...(hasEscapeHatch ? { escapeHatch: true } : {}),
    ...(spatialRiders ? { spatialRiders } : {}),
    ...(spatialExclusions ? { spatialExclusions } : {}),
    ...(exertionConditions ? { exertionConditions } : {}),
    ...(removeConditions !== undefined ? { removeConditions } : {}),
    ...(parsed.briefHalfHpLossBelowInjuryPoint ? { briefHalfHpLossBelowInjuryPoint: true } : {}),
    ...(parsed.goadedUpgradeShortRest ? { goadedUpgradeShortRest: true } : {}),
  };

  const diagnostics: readonly CompileDiagnostic[] =
    hasEscapeHatch && hatch
      ? [
          {
            corpus: meta.corpus,
            unitKey: meta.unitKey,
            status: 'complete',
            reasonCode: hatch.reasonCode,
            clauseText: hatch.sourceClause,
            escapeHatch: true,
          },
        ]
      : [];

  return {
    corpus: meta.corpus,
    unitKey: meta.unitKey,
    status: 'complete',
    output,
    diagnostics,
  };
}

function lowerSelfBuffAbility(
  parsed: ParsedAbility,
  meta: ActionLowerMeta,
): LowerResult<CompiledActionIR> {
  if (!isBuffSourceKind(meta.corpus)) {
    return failActionResult(
      meta,
      'unsupported',
      'UNPARSED_CLAUSE',
      `Corpus "${meta.corpus}" cannot lower to a self_buff action.`,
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

  const durationType: IrDurationType = duration.durationType ?? 'instant';
  const effectDuration: 'fixed' | 'attuned' | 'sustained' =
    durationType === 'attune' ||
    durationType === 'attune_deep' ||
    durationType === 'attune_target' ||
    durationType === 'attune_deep_target'
      ? 'attuned'
      : durationType === 'sustain_minor' ||
          durationType === 'sustain_standard' ||
          durationType === 'sustain_attunable_minor' ||
          durationType === 'sustain_attunable_standard'
        ? 'sustained'
        : 'fixed';

  const effects: {
    readonly effectId: EngineEffectId;
    readonly duration: 'fixed' | 'attuned' | 'sustained';
    readonly targetTag?: string;
  }[] = parsed.preEffects.map((eff) => ({
    effectId: eff.effect,
    duration: effectDuration,
  }));
  if (parsed.damageReductionSpec?.taggedEffects) {
    for (const te of parsed.damageReductionSpec.taggedEffects) {
      effects.push({
        effectId: te.effectId,
        duration: effectDuration,
        targetTag: te.targetTag,
      });
    }
  }

  const hooks: CompiledHookIR[] = [];
  if (parsed.reactiveAttack) {
    // Fire Shield triggers on `onAttacked`, not `onBeingHit`, because the spell fires
    // whenever a creature makes a melee attack against you regardless of hit or miss (pyromancy.ts:937-951).
    hooks.push({
      trigger: 'onAttacked',
      kind: 'retaliate',
      isMagical: meta.corpus === 'spell' || meta.corpus === 'cantrip',
      defenses: parsed.reactiveAttack.defenses,
      dice: combineDamageDice(parsed.reactiveAttack.damageFormula),
      powerMultiplier: parsed.reactiveAttack.damageFormula.powerFactor ?? 1,
    });
  }
  hooks.push(...extractRetaliateHooks(parsed));
  for (const spec of parsed.part2Hooks ?? []) {
    hooks.push({
      trigger: 'onTurnStart',
      ...spec,
    });
  }
  for (const spec of parsed.conditionalCleanseSpecs ?? []) {
    hooks.push({
      trigger: 'onTurnEnd',
      kind: 'conditional_cleanse',
      cleanseMode: spec.mode,
      ...(spec.removeCount !== undefined ? { removeCount: spec.removeCount } : {}),
      ...(spec.tags ? { tags: spec.tags } : {}),
    });
  }
  if (parsed.preventNextCondition) {
    hooks.push({
      trigger: 'onTurnEnd',
      kind: 'prevent_next_condition',
      dismissSourceKey: meta.unitKey,
    });
  }
  if (parsed.delayedActionBuff) {
    hooks.push({
      trigger: 'onTurnStart',
      kind: 'delayed_action_buff',
      triggerOn: parsed.delayedActionBuff.triggerOn,
      ...(parsed.delayedActionBuff.extraMinor !== undefined
        ? { extraMinor: parsed.delayedActionBuff.extraMinor }
        : {}),
      ...(parsed.delayedActionBuff.extraStandard !== undefined
        ? { extraStandard: parsed.delayedActionBuff.extraStandard }
        : {}),
      ...(parsed.delayedActionBuff.addSpeedToMovement !== undefined
        ? { addSpeedToMovement: parsed.delayedActionBuff.addSpeedToMovement }
        : {}),
      ...(parsed.delayedActionBuff.disableMoveActions !== undefined
        ? { disableMoveActions: parsed.delayedActionBuff.disableMoveActions }
        : {}),
      ...(parsed.delayedActionBuff.zeroMovement !== undefined
        ? { zeroMovement: parsed.delayedActionBuff.zeroMovement }
        : {}),
    });
  }

  const spatialRiders = extractSpatialRiders(parsed);
  const spatialExclusions = getSpatialExclusions(meta.unitKey);
  const exertionConditions = extractExertionConditions(parsed);
  const removeConditions = extractRemoveConditions(parsed);
  const targetScope = extractSupportTargetScope(parsed);
  const staminaCost = parsed.cost?.kind === 'stamina' ? parsed.cost.amount : undefined;
  const scale = meta.corpus === 'archetype' ? meta.rank : meta.level;
  let accuracyBonus = parsed.accuracyBonus;
  if (scale !== undefined && parsed.rankUpgrades.length > 0) {
    for (const upgrade of parsed.rankUpgrades) {
      if (
        upgrade.level <= scale &&
        upgrade.kind === 'accuracy_bonus' &&
        upgrade.value !== undefined
      ) {
        accuracyBonus = upgrade.replace ? upgrade.value : (accuracyBonus ?? 0) + upgrade.value;
      }
    }
  }
  const usageTime: IrUsageTime = usage.usageTime;
  const output: CompiledActionIR = {
    kind: 'self_buff',
    unitKey: meta.unitKey,
    name: meta.name,
    sourceKind: meta.corpus,
    usageTime,
    durationType,
    ...(durationType === 'instant' ? { durationRemaining: 1 } : {}),
    ...(targetScope ? { targetScope } : {}),
    ...(staminaCost !== undefined ? { staminaCost } : {}),
    // Blood Trance gates its buffs on inclusive `hp <= injuryPoint` (rip_and_tear.ts:316-322).
    ...(parsed.selfHpLossFraction !== undefined
      ? { selfDamageFractionMaxHp: parsed.selfHpLossFraction }
      : {}),
    ...(parsed.requireInjured ? { requireInjured: true } : {}),
    effects,
    ...(parsed.speedBonus ? { speedBonus: parsed.speedBonus.amount } : {}),
    ...(accuracyBonus !== undefined ? { accuracyBonus } : {}),
    ...(hooks.length > 0 ? { hooks } : {}),
    ...(spatialRiders ? { spatialRiders } : {}),
    ...(spatialExclusions ? { spatialExclusions } : {}),
    ...(exertionConditions ? { exertionConditions } : {}),
    ...(removeConditions !== undefined ? { removeConditions } : {}),
    ...(parsed.briefConditionImmunity ? { briefConditionImmunity: true } : {}),
    ...(parsed.groundedAnchorImmunity ? { groundedAnchorImmunity: true } : {}),
    ...(parsed.groundedOptimal ? { groundedOptimal: true } : {}),
    ...(parsed.conditionImmunity && parsed.conditionImmunity.length > 0
      ? { conditionImmunity: parsed.conditionImmunity }
      : {}),
    ...(parsed.immunePartiallyUnaware ? { immunePartiallyUnaware: true } : {}),
    ...(parsed.autoResistPoison ? { autoResistPoison: true } : {}),
    ...(parsed.rangedDefenseBonus !== undefined
      ? { rangedDefenseBonus: parsed.rangedDefenseBonus }
      : {}),
    ...(parsed.magicDefenseBonus !== undefined
      ? { magicDefenseBonus: parsed.magicDefenseBonus }
      : {}),
    ...(parsed.weaponTagGrant && parsed.weaponTagGrant.length > 0
      ? { weaponTagGrant: parsed.weaponTagGrant }
      : {}),
    ...(parsed.spellRangeBonusFt !== undefined
      ? { spellRangeBonusFt: parsed.spellRangeBonusFt }
      : {}),
    ...(parsed.chainRangeBonusFt !== undefined
      ? { chainRangeBonusFt: parsed.chainRangeBonusFt }
      : {}),
    ...(parsed.chainBonus !== undefined ? { chainBonus: parsed.chainBonus } : {}),
    ...(parsed.dualChoiceBuff ? { dualChoiceBuff: parsed.dualChoiceBuff } : {}),
    ...(parsed.ignoreVitalWoundEffect ? { ignoreVitalWoundEffect: true } : {}),
    ...(parsed.grantedStandardAction ? { grantedStandardAction: true } : {}),
    ...(parsed.metallicWeaponAndTarget ? { metallicWeaponAndTarget: true } : {}),
    ...(parsed.damageReductionSpec?.damageMultiplierTaken !== undefined
      ? { damageMultiplierTaken: parsed.damageReductionSpec.damageMultiplierTaken }
      : {}),
    ...(parsed.damageReductionSpec?.missChanceValue !== undefined
      ? { missChanceValue: parsed.damageReductionSpec.missChanceValue }
      : {}),
    ...(parsed.damageReductionSpec?.missChanceScope !== undefined
      ? { missChanceScope: parsed.damageReductionSpec.missChanceScope }
      : {}),
    ...(parsed.damageReductionSpec?.missChanceRequiresShadowed !== undefined
      ? { missChanceRequiresShadowed: parsed.damageReductionSpec.missChanceRequiresShadowed }
      : {}),
    ...(parsed.damageReductionSpec?.missChanceBypassedByVisualImmunity !== undefined
      ? {
          missChanceBypassedByVisualImmunity:
            parsed.damageReductionSpec.missChanceBypassedByVisualImmunity,
        }
      : {}),
    ...(parsed.damageReductionSpec?.evasionNoMissDamage !== undefined
      ? { evasionNoMissDamage: parsed.damageReductionSpec.evasionNoMissDamage }
      : {}),
    ...(parsed.damageReductionSpec?.grantCover ? { grantCover: true as const } : {}),
    ...(parsed.damageReductionSpec?.defenseModifiers &&
    parsed.damageReductionSpec.defenseModifiers.length > 0
      ? { defenseModifiers: parsed.damageReductionSpec.defenseModifiers }
      : {}),
    ...(parsed.movementSpec?.movementModes && parsed.movementSpec.movementModes.length > 0
      ? { movementModes: parsed.movementSpec.movementModes }
      : {}),
    ...(parsed.movementSpec?.flightUnsteady !== undefined
      ? { flightUnsteady: parsed.movementSpec.flightUnsteady }
      : {}),
    ...(parsed.movementSpec?.ignoresDifficultTerrain !== undefined
      ? { ignoresDifficultTerrain: parsed.movementSpec.ignoresDifficultTerrain }
      : {}),
    ...(parsed.movementSpec?.phasing !== undefined ? { phasing: parsed.movementSpec.phasing } : {}),
    ...(parsed.movementSpec?.flickerActive !== undefined
      ? { flickerActive: parsed.movementSpec.flickerActive }
      : {}),
    ...(parsed.movementSpec?.flickerActive &&
    parsed.damageReductionSpec?.missChanceValue === undefined
      ? { missChanceValue: 0.5 as const, missChanceScope: 'targeted_attacks' as const }
      : {}),
    ...(parsed.movementSpec?.teleportDelayAura !== undefined
      ? { teleportDelayAura: parsed.movementSpec.teleportDelayAura }
      : {}),
    ...(parsed.movementSpec?.pushDistanceBonusFt !== undefined
      ? { pushDistanceBonusFt: parsed.movementSpec.pushDistanceBonusFt }
      : {}),
    ...(parsed.movementSpec?.gravityAnchorActive !== undefined
      ? { gravityAnchorActive: parsed.movementSpec.gravityAnchorActive }
      : {}),
    ...(parsed.movementSpec?.swimDefenseBonus !== undefined
      ? { swimDefenseBonus: parsed.movementSpec.swimDefenseBonus }
      : {}),
    ...(parsed.movementSpec?.grappleEscapeFree !== undefined
      ? { grappleEscapeFree: parsed.movementSpec.grappleEscapeFree }
      : {}),
    ...(parsed.polymorphSpec?.sizeDelta !== undefined
      ? { sizeDelta: parsed.polymorphSpec.sizeDelta }
      : {}),
    ...(parsed.polymorphSpec?.naturalWeaponOverlay !== undefined
      ? { naturalWeaponOverlay: parsed.polymorphSpec.naturalWeaponOverlay }
      : {}),
  };

  return {
    corpus: meta.corpus,
    unitKey: meta.unitKey,
    status: 'complete',
    output,
    diagnostics: [],
  };
}

function hasAttackClause(parsed: ParsedAbility): boolean {
  if (parsed.clause.kind === 'clause_attack') {
    return true;
  }
  if (parsed.clause.kind === 'clause_sequence') {
    return parsed.clause.clauses.some((c) => c.kind === 'clause_attack');
  }
  return false;
}

/**
 * Lowers an already-parsed active ability into a pure `CompiledActionIR` record.
 * Never re-parses prose and fails closed when an escape hatch is missing or
 * a corpus/ability shape is unsupported.
 */
export function lowerActiveAbility(
  parsed: ParsedAbility,
  meta: ActionLowerMeta,
  escapeHatches: EscapeHatchRegistry = ESCAPE_HATCH_REGISTRY,
): LowerResult<CompiledActionIR> {
  if (hasAttackClause(parsed)) {
    return lowerAttackAbility(parsed, meta, escapeHatches);
  }
  if (parsed.dispelSpec) {
    if (!isAttackSourceKind(meta.corpus)) {
      return failActionResult(
        meta,
        'unsupported',
        'UNPARSED_CLAUSE',
        `Corpus "${meta.corpus}" cannot lower a dispel action.`,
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
    const { dispelMode, affectsCurses, affectsTargetScope } = parsed.dispelSpec;
    const output: CompiledActionIR = {
      kind: 'attack',
      unitKey: meta.unitKey,
      name: meta.name,
      sourceKind: meta.corpus,
      rank: meta.rank ?? 0,
      isMagical: meta.corpus === 'spell' || meta.corpus === 'cantrip',
      defenses: ['mental'],
      powerMultiplier: 0,
      range: parsed.targetRange ?? 'medium',
      usageTime: usage.usageTime,
      ...(duration.durationType ? { durationType: duration.durationType } : {}),
      options: { cannotExplode: true },
      hooks: [
        {
          trigger: 'onHit',
          kind: 'dispel_effect',
          dispelMode,
          ...(affectsCurses !== undefined ? { affectsCurses } : {}),
          ...(affectsTargetScope !== undefined ? { affectsTargetScope } : {}),
        },
      ],
      spatialExclusions: ['area_square_random'],
    };
    return {
      corpus: meta.corpus,
      unitKey: meta.unitKey,
      status: 'complete',
      output,
      diagnostics: [],
    };
  }
  if (parsed.healSpec) {
    return lowerHealAbility(parsed, meta);
  }
  if (
    parsed.preEffects.length > 0 ||
    parsed.speedBonus !== undefined ||
    parsed.reactiveAttack !== undefined ||
    Boolean(parsed.retaliateSpecs?.length) ||
    Boolean(parsed.part2Hooks?.length) ||
    parsed.selfHpLossFraction !== undefined ||
    parsed.removeConditions !== undefined ||
    Boolean(parsed.conditionalCleanseSpecs?.length) ||
    parsed.preventNextCondition ||
    parsed.groundedAnchorImmunity ||
    parsed.groundedOptimal ||
    Boolean(parsed.conditionImmunity?.length) ||
    Boolean(parsed.tagImmunities?.length) ||
    parsed.immunePartiallyUnaware ||
    parsed.autoResistPoison ||
    parsed.rangedDefenseBonus !== undefined ||
    parsed.magicDefenseBonus !== undefined ||
    Boolean(parsed.weaponTagGrant?.length) ||
    parsed.spellRangeBonusFt !== undefined ||
    parsed.chainRangeBonusFt !== undefined ||
    parsed.chainBonus !== undefined ||
    parsed.dualChoiceBuff !== undefined ||
    parsed.ignoreVitalWoundEffect ||
    parsed.grantedStandardAction ||
    parsed.metallicWeaponAndTarget ||
    parsed.damageReductionSpec !== undefined ||
    parsed.movementSpec !== undefined ||
    parsed.polymorphSpec !== undefined ||
    parsed.accuracyBonus !== undefined
  ) {
    return lowerSelfBuffAbility(parsed, meta);
  }
  if (parsed.zoneActionSpec) {
    const duration = resolveDurationType(parsed.abilityType);
    if (!duration.ok) {
      return failActionResult(meta, 'unsupported', 'UNPARSED_CLAUSE', duration.reason);
    }
    const usage = resolveUsageTime(meta.usageTime);
    if (!usage.ok) {
      return failActionResult(meta, 'unsupported', 'UNPARSED_CLAUSE', usage.reason);
    }
    const isMagical = meta.corpus === 'spell' || meta.corpus === 'cantrip';
    const spatialExclusions = getSpatialExclusions(meta.unitKey);
    const sourceKind =
      meta.corpus === 'maneuver' ||
      meta.corpus === 'spell' ||
      meta.corpus === 'cantrip' ||
      meta.corpus === 'archetype' ||
      meta.corpus === 'feat_feature'
        ? meta.corpus
        : 'spell';
    const output: CompiledActionIR = {
      kind: 'zone',
      unitKey: meta.unitKey,
      name: meta.name,
      sourceKind,
      isMagical,
      usageTime: usage.usageTime,
      ...(duration.durationType ? { durationType: duration.durationType } : {}),
      zone: parsed.zoneActionSpec,
      ...(spatialExclusions ? { spatialExclusions } : {}),
    };
    return {
      corpus: meta.corpus,
      unitKey: meta.unitKey,
      status: 'complete',
      output,
      diagnostics: [],
    };
  }
  if (parsed.zoneBarrierSpec) {
    return failActionResult(
      meta,
      'unsupported_engine_gap',
      'MISSING_HOOK_ZONE_BARRIER',
      `Zone/barrier mechanic (${parsed.zoneBarrierSpec.kind}) in "${meta.unitKey}" has no combat simulation hook.`,
    );
  }
  if (
    parsed.delayedReactiveSpec !== undefined ||
    (parsed.hazardRepeatSpec &&
      (parsed.hazardRepeatSpec.mode === 'delayed_form' ||
        parsed.hazardRepeatSpec.mode === 'next_turn_repeat'))
  ) {
    const duration = resolveDurationType(parsed.abilityType);
    if (!duration.ok) {
      return failActionResult(meta, 'unsupported', 'UNPARSED_CLAUSE', duration.reason);
    }
    const usage = resolveUsageTime(meta.usageTime);
    if (!usage.ok) {
      return failActionResult(meta, 'unsupported', 'UNPARSED_CLAUSE', usage.reason);
    }
    const defenses: readonly RiseDefense[] = parsed.delayedReactiveSpec?.defenses ??
      parsed.defenses ?? ['armor_defense'];
    const isMagical = meta.corpus === 'spell' || meta.corpus === 'cantrip';
    const powerMultiplier = resolvePowerMultiplier(parsed);
    const damageFormula = parsed.damageFormula ?? parsed.hazardRepeatSpec?.repeatFormula;
    const tickOn =
      parsed.delayedReactiveSpec?.tickOn ??
      (parsed.hazardRepeatSpec?.mode === 'delayed_form' ? 'source_turn_start' : 'source_turn_end');
    const spatialExclusions = getSpatialExclusions(meta.unitKey);
    const output: CompiledActionIR = {
      kind: 'attack',
      unitKey: meta.unitKey,
      name: meta.name,
      sourceKind: isAttackSourceKind(meta.corpus) ? meta.corpus : 'spell',
      rank: meta.rank ?? 1,
      isMagical,
      defenses,
      ...(damageFormula ? { damageDice: combineDamageDice(damageFormula) } : {}),
      powerMultiplier,
      ...(parsed.areaSpec ? { areaShape: parsed.areaSpec.shape } : {}),
      ...(parsed.areaSpec ? { areaSize: parsed.areaSpec.size } : {}),
      // areaRange is the area origin range (distinct from cast/attack range).
      ...(parsed.areaSpec?.range ? { areaRange: parsed.areaSpec.range } : {}),
      ...(parsed.areaSpec?.selector === 'enemies' ? { areaEnemiesOnly: true } : {}),
      ...(parsed.targetRange ? { range: parsed.targetRange } : {}),
      usageTime: usage.usageTime,
      ...(duration.durationType ? { durationType: duration.durationType } : {}),
      options: {},
      hooks: [
        {
          trigger: 'onHit',
          kind: 'delayed_damage',
          delayTurns: parsed.delayedReactiveSpec?.delayTurns ?? 1,
          tickOn,
          isMagical,
          defenses,
          ...(damageFormula ? { dice: combineDamageDice(damageFormula) } : {}),
          powerMultiplier,
          ...(parsed.areaSpec ? { areaShape: parsed.areaSpec.shape } : {}),
          ...(parsed.areaSpec ? { areaSize: parsed.areaSpec.size } : {}),
          ...(parsed.delayedReactiveSpec
            ? {
                reactiveAttack: {
                  defenses: parsed.delayedReactiveSpec.defenses,
                  ...(parsed.delayedReactiveSpec.accuracyModifier !== undefined
                    ? { accuracyModifier: parsed.delayedReactiveSpec.accuracyModifier }
                    : {}),
                  ...(parsed.delayedReactiveSpec.isArea !== undefined
                    ? { isArea: parsed.delayedReactiveSpec.isArea }
                    : {}),
                  ...(parsed.delayedReactiveSpec.targetLimit !== undefined
                    ? { targetLimit: parsed.delayedReactiveSpec.targetLimit }
                    : {}),
                  ...(parsed.delayedReactiveSpec.fullHpAccuracyBonus !== undefined
                    ? { fullHpAccuracyBonus: parsed.delayedReactiveSpec.fullHpAccuracyBonus }
                    : {}),
                  ...(parsed.delayedReactiveSpec.doubleExtraDamage !== undefined
                    ? { doubleExtraDamage: parsed.delayedReactiveSpec.doubleExtraDamage }
                    : {}),
                  ...(parsed.delayedReactiveSpec.isMagical !== undefined
                    ? { isMagical: parsed.delayedReactiveSpec.isMagical }
                    : {}),
                  ...(parsed.delayedReactiveSpec.injuryEffectId !== undefined
                    ? { injuryEffectId: parsed.delayedReactiveSpec.injuryEffectId }
                    : {}),
                  ...(parsed.delayedReactiveSpec.halfOnMiss !== undefined
                    ? { halfOnMiss: parsed.delayedReactiveSpec.halfOnMiss }
                    : {}),
                  ...(parsed.delayedReactiveSpec.enemiesOnly !== undefined
                    ? { enemiesOnly: parsed.delayedReactiveSpec.enemiesOnly }
                    : {}),
                },
              }
            : {}),
        },
      ],
      ...(spatialExclusions ? { spatialExclusions } : {}),
    };
    return {
      corpus: meta.corpus,
      unitKey: meta.unitKey,
      status: 'complete',
      output,
      diagnostics: [],
    };
  }
  if (
    parsed.poisonSpec &&
    (parsed.poisonSpec.progressStages !== undefined || parsed.poisonSpec.accuracyFromSpell === true)
  ) {
    return failActionResult(
      meta,
      'unsupported_engine_gap',
      'MISSING_HOOK_POISON_STAGE',
      `Poison stage progression in "${meta.unitKey}" has no combat simulation hook.`,
    );
  }
  const fallbackDomain: SpellUnmodeledDomainKind | undefined =
    parsed.unmodeledDomain ??
    (
      {
        'cantrip:feather fall': 'movement_mode',
        'cantrip:aquatic freedom': 'movement_mode',
        'cantrip:crystal growth': 'resource_economy',
      } as Readonly<Record<string, SpellUnmodeledDomainKind | undefined>>
    )[meta.unitKey];
  if (fallbackDomain) {
    const reasonByDomain = {
      movement_mode: 'MISSING_HOOK_MOVEMENT_MODE',
      natural_weapon_form: 'MISSING_HOOK_POLYMORPH',
      summon_companion: 'MISSING_HOOK_SUMMON',
      illusion_or_social: 'MISSING_HOOK_ILLUSION_SOCIAL',
      dispel_suppress: 'MISSING_HOOK_DISPEL_SUPPRESS',
      damage_reduction: 'MISSING_HOOK_DAMAGE_REDUCTION',
      resource_economy: 'MISSING_HOOK_RESOURCE_ECONOMY',
      delayed_damage: 'MISSING_HOOK_DELAYED_DMG',
      zone_barrier: 'MISSING_HOOK_ZONE_BARRIER',
      retaliation: 'MISSING_HOOK_RETALIATION',
      modifier_rule: 'MISSING_HOOK_MODIFIER_RULE',
      non_combat_utility: 'NON_COMBAT_CLAUSE',
    } as const satisfies Record<SpellUnmodeledDomainKind, CompileReasonCode>;
    return failActionResult(
      meta,
      'unsupported_engine_gap',
      reasonByDomain[fallbackDomain],
      `Unmodeled spell domain (${fallbackDomain}) in "${meta.unitKey}" has no combat simulation hook.`,
    );
  }
  if (parsed.hitEffects.length > 0 && parsed.defenses && parsed.defenses.length > 0) {
    return lowerAttackAbility(parsed, meta, escapeHatches);
  }
  if (
    parsed.sustainTriggerSpec &&
    (parsed.sustainTriggerSpec.phase === 'on_attack_roll' ||
      parsed.sustainTriggerSpec.dismissOnUse === true)
  ) {
    return lowerSelfBuffAbility(parsed, meta);
  }
  return failActionResult(
    meta,
    'unsupported',
    'UNPARSED_CLAUSE',
    `Parsed ability "${meta.unitKey}" has neither an attack clause nor a self-buff payload.`,
  );
}

/** Structured result for compiling a single active ability without throwing on non-complete outcomes. */
export type ActiveAbilityCompileResult =
  | { readonly ok: true; readonly action: CompiledActionIR }
  | {
      readonly ok: false;
      readonly result: LowerResult<CompiledActionIR>;
      readonly fallback: ActionFallbackIR;
    };

/**
 * Parses and lowers an `IntermediateUnit` into a `CompiledActionIR` result.
 * Returns `{ ok: false, result, fallback }` on non-complete outcomes so callers
 * can choose strict fail-closed throwing or fallback reporting.
 */
export function compileActiveAbilityResult(
  unit: IntermediateUnit,
  options?: {
    readonly escapeHatches?: EscapeHatchRegistry;
    readonly rank?: number;
    readonly level?: number;
  },
): ActiveAbilityCompileResult {
  const parsed = parseAbilityFromUnit(unit);
  if (!parsed.ok) {
    const result = failActionResult(
      { corpus: unit.corpus, unitKey: unit.unitKey, name: unit.name },
      'unsupported',
      parsed.reasonCode,
      parsed.message,
    );
    return {
      ok: false,
      result,
      fallback: {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        name: unit.name,
        status: 'unsupported',
        reasonCode: parsed.reasonCode,
        message: parsed.message,
      },
    };
  }

  const lowered = lowerActiveAbility(
    parsed.ability,
    {
      corpus: unit.corpus,
      unitKey: unit.unitKey,
      name: unit.name,
      ...(options?.rank !== undefined || unit.rank !== undefined
        ? { rank: options?.rank ?? unit.rank }
        : {}),
      ...(options?.level !== undefined || unit.level !== undefined
        ? { level: options?.level ?? unit.level }
        : {}),
      ...(unit.usageTime !== undefined ? { usageTime: unit.usageTime } : {}),
    },
    options?.escapeHatches,
  );

  if (lowered.status === 'excluded_non_combat') {
    throw new Error(`Unexpected excluded_non_combat status for active ability "${unit.unitKey}".`);
  }

  if (lowered.status !== 'complete') {
    const reasonCode = lowered.diagnostics[0]?.reasonCode ?? 'UNPARSED_CLAUSE';
    const message =
      lowered.diagnostics
        .map((d) => `${d.reasonCode}${d.clauseText ? ` (${d.clauseText})` : ''}`)
        .join('; ') || `${unit.unitKey} returned ${lowered.status}`;
    return {
      ok: false,
      result: lowered,
      fallback: {
        corpus: unit.corpus,
        unitKey: unit.unitKey,
        name: unit.name,
        status: lowered.status,
        reasonCode,
        message,
      },
    };
  }

  if (!lowered.output) {
    throw new Error(`Lowerer for "${unit.unitKey}" completed without returning CompiledActionIR.`);
  }
  return { ok: true, action: lowered.output };
}

/**
 * Parses and strictly lowers an `IntermediateUnit` into a `CompiledActionIR`.
 * Throws `StrictCompileError` on any non-complete result (fail-closed).
 */
export function compileActiveAbility(
  unit: IntermediateUnit,
  options?: {
    readonly escapeHatches?: EscapeHatchRegistry;
    readonly rank?: number;
    readonly level?: number;
  },
): CompiledActionIR {
  const res = compileActiveAbilityResult(unit, options);
  if (!res.ok) {
    assertStrictCompileResult(res.result);
    throw new Error(res.fallback.message);
  }
  return res.action;
}
