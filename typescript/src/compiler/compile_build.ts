/**
 * Pure top-level build compiler entrypoint (root orchestrator over `parser/` and `lower/`).
 * Compiles all active archetype, feat-feature, and active-ability units for a build
 * strictly fail-closed via `assertStrictCompileResult`, emitting pure `CompiledBuildIR`.
 * Zero imports from `src/combat/`, `src/builds/`, `classes/archetypes`, or Node I/O.
 */

import type { EscapeHatchRegistry } from '@src/compiler/escape_hatches';
import { assertStrictCompileResult } from '@src/compiler/lower';
import {
  compileActiveAbilityResult,
  EXCLUDED_UNMODELED_CANTRIP_KEYS,
} from '@src/compiler/lower/action_lower';
import { compileArchetypePassive } from '@src/compiler/lower/archetype_passive_lower';
import { compileAugment } from '@src/compiler/lower/augment_lower';
import { compileFeatFeature } from '@src/compiler/lower/feat_passive_lower';
import type {
  CompiledActionIR,
  CompiledAugmentIR,
  CompiledBuildIR,
  CompiledMaterialIR,
  CompiledPassiveIR,
} from '@src/compiler/lower/ir';
import { compileMaterial } from '@src/compiler/lower/material_lower';
import type { IntermediateUnit } from '@src/compiler/types';
import type { DragonTypeRecord, MaterialRecord } from '@src/generated/materials.generated';

/** Weapon special material record paired with optional dragon type for Dragonfang materials. */
export interface BuildMaterialEntry {
  readonly record: MaterialRecord;
  readonly dragonType?: DragonTypeRecord;
}

/** Pure self-contained input contract for compiling all active units of a character build. */
export interface BuildCompileInput {
  /** Active archetype `RankAbility` units (`rank <= build rank`). */
  readonly archetypeUnits: readonly IntermediateUnit[];
  /** Active `feat_feature` units (`level <= build level`). */
  readonly featUnits: readonly IntermediateUnit[];
  /** Active maneuver, spell, and cantrip units referenced by the build. */
  readonly actionUnits: readonly IntermediateUnit[];
  /** Optional weapon special material entries for the build (defaults to empty). */
  readonly materialEntries?: readonly BuildMaterialEntry[];
  /** Optional archetype augment units for the build (defaults to empty). */
  readonly augmentUnits?: readonly IntermediateUnit[];
  /** Optional build level for level-scaled feat/action rank upgrades (e.g. Spectral Slice). */
  readonly buildLevel?: number;
  /** Optional escape-hatch registry override (defaults to `ESCAPE_HATCH_REGISTRY`). */
  readonly escapeHatches?: EscapeHatchRegistry;
}

const NARRATIVE_ONLY_ROLE = 'narrative';

function isSolelyNarrativeAbility(unit: IntermediateUnit): boolean {
  return Boolean(
    unit.roles && unit.roles.length > 0 && unit.roles.every((role) => role === NARRATIVE_ONLY_ROLE),
  );
}

/**
 * Compiles all active units of a character build strictly fail-closed into pure
 * `CompiledBuildIR`. Throws `StrictCompileError` if any unit fails strict compilation.
 */
export function compileBuildUnits(input: BuildCompileInput): CompiledBuildIR {
  const passives: CompiledPassiveIR[] = [];
  const actions: CompiledActionIR[] = [];
  const materials: CompiledMaterialIR[] = [];
  const augments: CompiledAugmentIR[] = [];
  const escapeHatchUnitKeys: string[] = [];
  const excludedUnitKeys: string[] = [];

  for (const unit of input.archetypeUnits) {
    const result = assertStrictCompileResult(compileArchetypePassive(unit));
    const bundle = result.ast;
    if (!bundle) {
      throw new Error(`Archetype unit "${unit.unitKey}" completed without CompiledFeatureBundle.`);
    }
    if (bundle.passive) {
      passives.push(bundle.passive);
    }
    for (const action of bundle.actions) {
      actions.push(action);
      if (action.kind === 'attack' && action.escapeHatch) {
        escapeHatchUnitKeys.push(action.unitKey);
      }
    }
  }

  for (const unit of input.featUnits) {
    const result = assertStrictCompileResult(
      compileFeatFeature(unit, {
        ...(input.buildLevel !== undefined ? { level: input.buildLevel } : {}),
        ...(input.escapeHatches ? { escapeHatches: input.escapeHatches } : {}),
      }),
    );
    if (result.status === 'excluded_non_combat') {
      excludedUnitKeys.push(unit.unitKey);
      continue;
    }
    const output = result.ast;
    if (!output) {
      throw new Error(`Feat unit "${unit.unitKey}" completed without output payload.`);
    }
    if (output.kind === 'bundle') {
      if (output.bundle.passive) {
        passives.push(output.bundle.passive);
      }
      for (const action of output.bundle.actions) {
        actions.push(action);
        if (action.kind === 'attack' && action.escapeHatch) {
          escapeHatchUnitKeys.push(action.unitKey);
        }
      }
    }
  }

  for (const unit of input.actionUnits) {
    if (EXCLUDED_UNMODELED_CANTRIP_KEYS.has(unit.unitKey) || isSolelyNarrativeAbility(unit)) {
      excludedUnitKeys.push(unit.unitKey);
      continue;
    }
    const res = compileActiveAbilityResult(unit, {
      ...(input.buildLevel !== undefined ? { level: input.buildLevel } : {}),
      ...(input.escapeHatches ? { escapeHatches: input.escapeHatches } : {}),
    });
    if (!res.ok) {
      assertStrictCompileResult(res.result);
      throw new Error(res.fallback.message);
    }
    actions.push(res.action);
    if (res.action.kind === 'attack' && res.action.escapeHatch) {
      escapeHatchUnitKeys.push(res.action.unitKey);
    }
  }

  for (const entry of input.materialEntries ?? []) {
    materials.push(compileMaterial(entry.record, entry.dragonType));
  }

  for (const unit of input.augmentUnits ?? []) {
    const result = assertStrictCompileResult(compileAugment(unit));
    if (!result.output) {
      throw new Error(`Augment unit "${unit.unitKey}" completed without CompiledAugmentIR.`);
    }
    augments.push(result.output);
  }

  return {
    passives,
    actions,
    materials,
    augments,
    escapeHatchUnitKeys,
    excludedUnitKeys,
  };
}
