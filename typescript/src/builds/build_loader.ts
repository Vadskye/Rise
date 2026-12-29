import { Creature } from '@src/character_sheet/creature';
import {
  createCharacterSheet,
  deleteCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import { applyArchetypeActiveAbilities } from '@src/classes/archetypes/apply_archetypes';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { compileBuildUnits } from '@src/compiler/compile_build';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import type { MonsterWeapon } from '@src/monsters/weapons';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import {
  lookupManeuverCanonicalName,
  lookupSpellCanonicalName,
  normalizeBuildSpec,
} from './build_normalizer';
import { diffSheetSnapshot } from './build_parity';
import type {
  BuildCompileSummary,
  BuildDiagnostic,
  CharacterBuildSpec,
  CreaturePassiveMod,
  LoadedBuild,
  SnapshotPassiveMod,
} from './build_spec_types';
import { assertValidBuildSpec, validateBuildSpec } from './build_validator';
import {
  extractBuildCompileInput,
  mergeCompiledActions,
  resolveArmorExpertiseDelta,
  resolveGhostbladeHpDelta,
  resolveMageArmorDelta,
  translateActionIr,
  translatePassiveMod,
} from './compiler_adapter';
import {
  applyCompiledAugmentsToSnapshot,
  applyCompiledMaterialsToSnapshot,
  bindWeaponIndicesOnSnapshot,
} from './material_augment_adapter';
import { applySnapshotPassives, applyStaticPassivesToCreature } from './static_passives';

export interface LoadBuildOptions {
  teamName?: string;
  throwOnError?: boolean;
  strict?: boolean;
  useCompiler?: boolean;
  actionMode?: 'strict' | 'fallback';
  creaturePassives?: readonly CreaturePassiveMod[];
  snapshotPassives?: readonly SnapshotPassiveMod[];
}

export interface BuiltCreatureContext {
  readonly spec: CharacterBuildSpec;
  readonly creature: Creature;
  readonly diagnostics: BuildDiagnostic[];
  readonly compiled?: CompiledBuildIR;
}

let stagingCounter = 0;

function nextStagingSheetId(): string {
  stagingCounter += 1;
  return `__build_loader_${stagingCounter}`;
}

function resolveFeatSubChoice(spec: CharacterBuildSpec, unitKey: string): string | undefined {
  if (!unitKey.startsWith('feat_feature:')) {
    return undefined;
  }
  const rest = unitKey.slice('feat_feature:'.length);
  for (const feat of spec.feats) {
    if (rest.startsWith(`${feat.name}:`)) {
      return feat.subChoice;
    }
  }
  return undefined;
}

function collectPreRecalcCompiledPassives(
  spec: CharacterBuildSpec,
  compiled: CompiledBuildIR,
): CreaturePassiveMod[] {
  const mods: CreaturePassiveMod[] = [];
  for (const passive of compiled.passives) {
    for (const mod of passive.mods) {
      if (mod.kind === 'armor_class_conditional' || mod.kind === 'optional_shield_armor') {
        continue;
      }
      if (mod.kind === 'derived_stat' && mod.minConstitution !== undefined) {
        continue;
      }
      mods.push(...translatePassiveMod(mod, { sourceKey: passive.unitKey, spec }).creaturePassives);
    }
  }
  return mods;
}

function collectPostRecalcCompiledPassives(
  spec: CharacterBuildSpec,
  creature: Creature,
  compiled: CompiledBuildIR,
): CreaturePassiveMod[] {
  const mods: CreaturePassiveMod[] = [];
  for (const passive of compiled.passives) {
    for (const mod of passive.mods) {
      if (mod.kind === 'armor_class_conditional') {
        mods.push(...resolveArmorExpertiseDelta(spec, creature.dexterity, mod, passive.unitKey));
      } else if (mod.kind === 'optional_shield_armor') {
        mods.push(...resolveMageArmorDelta(spec, mod, passive.unitKey));
      } else if (mod.kind === 'derived_stat' && mod.minConstitution !== undefined) {
        if (creature.constitution >= mod.minConstitution) {
          mods.push({
            kind: 'derived_stat',
            stat: mod.stat,
            value: mod.value,
            sourceKey: passive.unitKey,
          });
        }
      } else if (mod.kind === 'hp_attr_override' && mod.rule === 'lower_dex_wil') {
        const hpDelta = resolveGhostbladeHpDelta(creature);
        if (hpDelta !== 0) {
          mods.push({
            kind: 'derived_stat',
            stat: 'hit_points_max',
            value: hpDelta,
            sourceKey: passive.unitKey,
          });
        }
      }
    }
  }
  return mods;
}

function collectCompiledSnapshotPassives(
  spec: CharacterBuildSpec,
  compiled: CompiledBuildIR,
  weapons: ReturnType<typeof buildSnapshotForCreature>['weapons'],
): SnapshotPassiveMod[] {
  const mods: SnapshotPassiveMod[] = [];
  for (const passive of compiled.passives) {
    const subChoice = resolveFeatSubChoice(spec, passive.unitKey);
    for (const mod of passive.mods) {
      mods.push(
        ...translatePassiveMod(mod, {
          sourceKey: passive.unitKey,
          spec,
          weapons,
          subChoice,
        }).snapshotPassives,
      );
    }
  }
  return mods;
}

/**
 * Normalizes, validates, and constructs a staging `Creature` on an isolated CharacterSheet,
 * invoking `fn` and guaranteeing sheet cleanup in a `finally` block.
 * Shared with parity checks so staging setup is never duplicated.
 */
export function withBuiltCreature<T>(
  raw: unknown,
  options: LoadBuildOptions,
  fn: (ctx: BuiltCreatureContext) => T,
): T {
  const throwOnError = options.throwOnError ?? true;
  const strict = options.strict ?? false;
  const useCompiler = options.useCompiler ?? true;
  const actionMode = options.actionMode ?? 'strict';

  const normalized = normalizeBuildSpec(raw);
  const { spec, diagnostics } = validateBuildSpec(normalized);

  if (!spec) {
    assertValidBuildSpec(diagnostics, strict);
    throw new Error('Invalid build spec: validation returned no compiled spec.');
  }

  if (throwOnError) {
    assertValidBuildSpec(diagnostics, strict);
  }

  const typedSpec = spec as CharacterBuildSpec;
  const stagingId = nextStagingSheetId();
  try {
    const sheet = createCharacterSheet(stagingId);
    const creature = new Creature(sheet);
    creature.setProperties({ name: typedSpec.name });

    creature.setRequiredProperties({
      alignment: typedSpec.identity.alignment ?? 'neutral',
      base_class: typedSpec.identity.baseClass,
      elite: Boolean(typedSpec.identity.elite),
      creature_origin: typedSpec.identity.origin ?? 'natural',
      creature_types: typedSpec.identity.creatureTypes ?? ['humanoid'],
      level: typedSpec.identity.level,
      size: typedSpec.identity.size,
    });

    creature.setBaseAttributes([
      typedSpec.baseAttributes.strength,
      typedSpec.baseAttributes.dexterity,
      typedSpec.baseAttributes.constitution,
      typedSpec.baseAttributes.intelligence,
      typedSpec.baseAttributes.perception,
      typedSpec.baseAttributes.willpower,
    ]);

    const scalingProps: Record<string, number> = {};
    for (const [attr, value] of Object.entries(typedSpec.attributeScaling)) {
      if (value !== undefined) {
        scalingProps[`${attr}_level_scaling`] = value;
      }
    }
    if (Object.keys(scalingProps).length > 0) {
      creature.setProperties(scalingProps);
    }

    if (typedSpec.equipment.bodyArmor || typedSpec.equipment.shield) {
      const armorOpts = {
        bodyArmor: typedSpec.equipment.bodyArmor,
        shield: typedSpec.equipment.shield,
      };
      creature.setEquippedArmorName(armorOpts);
      creature.setEquippedArmorEffects(armorOpts);
    }

    const addedWeapons = new Set<string>();
    for (const weapon of typedSpec.equipment.weapons) {
      creature.addWeapon(weapon as MonsterWeapon);
      addedWeapons.add(weapon.toLowerCase());
    }
    // Keep weaponMult weapons visible to buildWeaponSnapshots() when equipment.weapons is non-empty.
    if (typedSpec.equipment.weapons.length > 0 && typedSpec.equipment.weaponMults) {
      for (const weapon of typedSpec.equipment.weaponMults) {
        if (!addedWeapons.has(weapon.toLowerCase())) {
          creature.addWeapon(weapon as MonsterWeapon);
          addedWeapons.add(weapon.toLowerCase());
        }
      }
    }

    const activeArchetypes = typedSpec.archetypes.filter(
      (
        choice,
      ): choice is {
        archetype: Exclude<typeof choice.archetype, 'Blank'>;
        rank: number;
      } => choice.archetype !== 'Blank' && choice.rank >= 1,
    );

    let compiled: CompiledBuildIR | undefined;
    if (useCompiler) {
      compiled = compileBuildUnits({ ...extractBuildCompileInput(typedSpec), actionMode });
      const preMods = collectPreRecalcCompiledPassives(typedSpec, compiled);
      if (preMods.length > 0) {
        applyStaticPassivesToCreature(creature, preMods);
      }
    } else {
      // Legacy path: apply passive archetype modifiers first, then clear sample abilities.
      for (const choice of activeArchetypes) {
        ARCHETYPE_REGISTRY[choice.archetype].applyModifiers(creature, choice.rank);
      }
    }

    creature.resetActiveAbilities();

    for (const choice of activeArchetypes) {
      applyArchetypeActiveAbilities(
        creature,
        ARCHETYPE_REGISTRY[choice.archetype].getRankAbilities(),
        choice.rank,
      );
    }

    if (typedSpec.identity.elite === true) {
      creature.addManeuver('Elite Cleanse');
    }

    for (const weapon of typedSpec.equipment.weaponMults ?? []) {
      creature.addWeaponMult(weapon as MonsterWeapon);
    }
    for (const maneuver of typedSpec.abilities.maneuvers) {
      creature.addManeuver(lookupManeuverCanonicalName(maneuver) ?? maneuver);
    }
    for (const spell of typedSpec.abilities.spells) {
      creature.addSpell(lookupSpellCanonicalName(spell) ?? spell);
    }

    if (options.creaturePassives && options.creaturePassives.length > 0) {
      applyStaticPassivesToCreature(creature, options.creaturePassives);
    }

    sheet.triggerRecalculation();

    if (compiled) {
      const postMods = collectPostRecalcCompiledPassives(typedSpec, creature, compiled);
      if (postMods.length > 0) {
        applyStaticPassivesToCreature(creature, postMods);
        sheet.triggerRecalculation();
      }
    }

    return fn({ spec: typedSpec, creature, diagnostics, compiled });
  } finally {
    deleteCharacterSheet(stagingId);
  }
}

/**
 * Normalizes, validates, compiles on an isolated staging CharacterSheet, and snapshots a build spec.
 */
export function loadBuildSpec(
  spec: CharacterBuildSpec,
  options: LoadBuildOptions = {},
): LoadedBuild {
  const teamName = options.teamName ?? 'Party';
  const throwOnError = options.throwOnError ?? true;
  const strict = options.strict ?? false;

  return withBuiltCreature(
    spec,
    { ...options, actionMode: options.actionMode ?? 'fallback' },
    ({ spec, creature, diagnostics, compiled }) => {
      const activeAttunementCost = (spec.equipment.attunements ?? [])
        .filter((entry) => entry.active)
        .reduce((sum, entry) => sum + (entry.deep ? 2 : 1), 0);
      const maxAttunements = creature.attunement_points || 0;
      if (activeAttunementCost > maxAttunements) {
        const overflowDiagnostic: BuildDiagnostic = {
          severity: 'error',
          code: 'ATTUNEMENT_OVERFLOW',
          path: 'equipment.attunements',
          message: `Active attunement cost (${activeAttunementCost}) exceeds attunement points (${maxAttunements}).`,
        };
        diagnostics.push(overflowDiagnostic);
      }

      let snapshot = bindWeaponIndicesOnSnapshot(
        buildSnapshotForCreature(creature, teamName, spec.simHints),
      );
      let compileSummary: BuildCompileSummary | undefined;
      if (compiled) {
        const legacyActionNames = new Set(
          snapshot.actions
            .filter(
              (a) =>
                a.sourceKind !== 'default' &&
                a.sourceKind !== 'elite_default' &&
                a.sourceKind !== 'weapon',
            )
            .map((a) => a.name.trim().toLowerCase()),
        );
        let fallbackActions = 0;
        let droppedActions = 0;
        for (const fb of compiled.actionFallbacks ?? []) {
          if (legacyActionNames.has(fb.name.trim().toLowerCase())) {
            fallbackActions += 1;
            diagnostics.push({
              severity: 'warning',
              code: 'COMPILER_ACTION_FALLBACK',
              path: fb.unitKey,
              message: `${fb.name} fell back to legacy parser (${fb.status}: ${fb.reasonCode}): ${fb.message}`,
            });
          } else {
            droppedActions += 1;
            diagnostics.push({
              severity: 'warning',
              code: 'COMPILER_ACTION_DROPPED',
              path: fb.unitKey,
              message: `${fb.name} dropped (no compiler or legacy action; ${fb.status}: ${fb.reasonCode}): ${fb.message}`,
            });
          }
        }
        compileSummary = {
          compiledActions: compiled.actions.length,
          fallbackActions,
          droppedActions,
          escapeHatchUnitKeys: compiled.escapeHatchUnitKeys,
          excludedUnitKeys: compiled.excludedUnitKeys,
        };

        const actionCtx = {
          magicalPower: snapshot.magicalPower,
          mundanePower: snapshot.mundanePower,
          defaultRank: snapshot.rank,
        };
        const compiledActions = compiled.actions.map((ir) => translateActionIr(ir, actionCtx));
        snapshot = {
          ...snapshot,
          actions: mergeCompiledActions(snapshot.actions, compiledActions),
        };
        const compiledSnapshotPassives = collectCompiledSnapshotPassives(
          spec,
          compiled,
          snapshot.weapons,
        );
        if (compiledSnapshotPassives.length > 0) {
          snapshot = applySnapshotPassives(snapshot, compiledSnapshotPassives);
        }
        if (compiled.materials && compiled.materials.length > 0) {
          snapshot = applyCompiledMaterialsToSnapshot(
            snapshot,
            spec,
            compiled.materials,
            translateActionIr,
            actionCtx,
          ).snapshot;
        }
        if (compiled.augments && compiled.augments.length > 0) {
          snapshot = applyCompiledAugmentsToSnapshot(snapshot, spec, compiled.augments).snapshot;
        }
      }

      if (options.snapshotPassives && options.snapshotPassives.length > 0) {
        snapshot = applySnapshotPassives(snapshot, options.snapshotPassives);
      }
      const { parityDiffs, diagnostics: parityDiagnostics } = diffSheetSnapshot(
        creature,
        spec.sheetSnapshot,
      );
      diagnostics.push(...parityDiagnostics);

      if (throwOnError) {
        assertValidBuildSpec(diagnostics, strict);
      }

      return {
        ...(compileSummary ? { compileSummary } : {}),
        diagnostics,
        parityDiffs,
        snapshot,
        spec,
      };
    },
  );
}
