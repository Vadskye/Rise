import type { RiseAttribute } from '@src/character_sheet/rise_data';
import { Creature } from '@src/character_sheet/creature';
import {
  createCharacterSheet,
  deleteCharacterSheet,
} from '@src/character_sheet/current_character_sheet';
import { applyArchetypeActiveAbilities } from '@src/classes/archetypes/apply_archetypes';
import { buildSnapshotForCreature } from '@src/combat/combat_scenario';
import { rebindUnboundStrikeActions } from '@src/combat/weapon_selection';
import { compileBuildUnits } from '@src/compiler/compile_build';
import type { PassiveModPayload } from '@src/compiler/ast';
import type { CompiledBuildIR } from '@src/compiler/lower/ir';
import type { MonsterWeapon } from '@src/monsters/weapons';
import { lookupManeuverCanonicalName, lookupSpellCanonicalName } from './ability_index';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import { diffSheetSnapshot } from './build_parity';
import type {
  AugmentRuntimeMetadata,
  BuildCombatState,
  BuildCompileSummary,
  BuildDiagnostic,
  CharacterBuildSpec,
  CreaturePassiveMod,
  LoadedBuild,
  SnapshotPassiveMod,
} from './build_spec_types';
import { assertValidBuildSpec, parseBuildSpec } from './build_validator';
import {
  expandActionIrVariants,
  extractBuildCompileInput,
  mergeCompiledActions,
  resolveArmorExpertiseDelta,
  resolveGhostbladeHpDelta,
  resolveMageArmorDelta,
  resolveSanctifiedGarbDelta,
  translateActionIr,
  translatePassiveMod,
} from './compiler_adapter';
import {
  applyCompiledAugmentsToSnapshot,
  applyCompiledMaterialsToSnapshot,
  bindWeaponIndicesOnSnapshot,
} from './material_augment_adapter';
import { getSpeciesDefinition, type SpeciesDefinition } from './species_registry';
import { applySnapshotPassives, applyStaticPassivesToCreature } from './static_passives';

export interface LoadBuildOptions {
  teamName?: string;
  throwOnError?: boolean;
  strict?: boolean;
  useCompiler?: boolean;
  actionMode?: 'strict' | 'fallback';
  combatState?: BuildCombatState;
  creaturePassives?: readonly CreaturePassiveMod[];
  snapshotPassives?: readonly SnapshotPassiveMod[];
  initialDiagnostics?: readonly BuildDiagnostic[];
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

function resolveFeatSubChoice(
  spec: CharacterBuildSpec,
  unitKey: string,
  mod?: PassiveModPayload,
): string | undefined {
  if (!unitKey.startsWith('feat_feature:')) {
    return undefined;
  }
  const rest = unitKey.slice('feat_feature:'.length);
  for (const feat of spec.feats) {
    if (rest.startsWith(`${feat.name}:`)) {
      if (feat.subChoice) {
        return feat.subChoice;
      }
      break;
    }
  }
  if (
    mod &&
    'requiresSubChoice' in mod &&
    mod.requiresSubChoice === true &&
    spec.equipment.weapons.length === 1 &&
    unitKey.startsWith('feat_feature:Weapon Focus:')
  ) {
    return spec.equipment.weapons[0];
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
  speciesDef: SpeciesDefinition | undefined,
  creature: Creature,
  compiled: CompiledBuildIR,
): CreaturePassiveMod[] {
  const mods: CreaturePassiveMod[] = [];
  for (const passive of compiled.passives) {
    if (passive.unitKey === 'feat_feature:Ascetic:1:3') {
      mods.push(
        ...resolveSanctifiedGarbDelta(
          spec,
          speciesDef,
          creature,
          spec.identity.level,
          passive.unitKey,
        ),
      );
    }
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
    for (const mod of passive.mods) {
      const subChoice = resolveFeatSubChoice(spec, passive.unitKey, mod);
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
 * Constructs a staging `Creature` from an already-validated `CharacterBuildSpec` on an isolated
 * CharacterSheet, invoking `fn` and guaranteeing sheet cleanup in a `finally` block.
 * Shared with parity checks so staging setup is never duplicated.
 *
 * Invariant: `spec.sheetSnapshot.modifiers` is strictly parity-only and is never read during
 * build math.
 */
export function withBuiltCreature<T>(
  spec: CharacterBuildSpec,
  options: LoadBuildOptions,
  fn: (ctx: BuiltCreatureContext) => T,
): T {
  const useCompiler = options.useCompiler ?? true;
  const actionMode = options.actionMode ?? 'strict';
  const diagnostics: BuildDiagnostic[] = [...(options.initialDiagnostics ?? [])];
  const stagingId = nextStagingSheetId();
  try {
    const sheet = createCharacterSheet(stagingId);
    const creature = new Creature(sheet);
    creature.setProperties({ name: spec.name });

    creature.setRequiredProperties({
      alignment: spec.identity.alignment ?? 'neutral',
      base_class: spec.identity.baseClass,
      elite: Boolean(spec.identity.elite),
      creature_origin: spec.identity.origin ?? 'natural',
      creature_types: spec.identity.creatureTypes ?? ['humanoid'],
      level: spec.identity.level,
      size: spec.identity.size,
    });

    creature.setBaseAttributes([
      spec.baseAttributes.strength,
      spec.baseAttributes.dexterity,
      spec.baseAttributes.constitution,
      spec.baseAttributes.intelligence,
      spec.baseAttributes.perception,
      spec.baseAttributes.willpower,
    ]);

    const scalingProps: Record<string, number> = {};
    for (const [attr, value] of Object.entries(spec.attributeScaling)) {
      if (value !== undefined) {
        scalingProps[`${attr}_level_scaling`] = value;
      }
    }
    if (Object.keys(scalingProps).length > 0) {
      creature.setProperties(scalingProps);
    }

    if (spec.equipment.bodyArmor || spec.equipment.shield) {
      const armorOpts = {
        bodyArmor: spec.equipment.bodyArmor,
        shield: spec.equipment.shield,
      };
      creature.setEquippedArmorName(armorOpts);
      creature.setEquippedArmorEffects(armorOpts);
    }

    const addedWeapons = new Set<string>();
    for (const weapon of spec.equipment.weapons) {
      creature.addWeapon(weapon as MonsterWeapon);
      addedWeapons.add(weapon.toLowerCase());
    }
    // Keep weaponMult weapons visible to buildWeaponSnapshots() when equipment.weapons is non-empty.
    if (spec.equipment.weapons.length > 0 && spec.equipment.weaponMults) {
      for (const weapon of spec.equipment.weaponMults) {
        if (!addedWeapons.has(weapon.toLowerCase())) {
          creature.addWeapon(weapon as MonsterWeapon);
          addedWeapons.add(weapon.toLowerCase());
        }
      }
    }

    const activeArchetypes = spec.archetypes.filter(
      (
        choice,
      ): choice is {
        archetype: Exclude<typeof choice.archetype, 'Blank'>;
        rank: number;
      } => choice.archetype !== 'Blank' && choice.rank >= 1,
    );

    const speciesDef = getSpeciesDefinition(spec.identity.species);
    if (speciesDef) {
      const speciesPreMods: CreaturePassiveMod[] = [];
      for (const [attr, value] of Object.entries(speciesDef.attributes)) {
        if (value !== undefined && value !== 0) {
          speciesPreMods.push({
            kind: 'attribute',
            attribute: attr as RiseAttribute,
            value,
            sourceKey: `species:${speciesDef.id}:attributes`,
          });
        }
      }
      if (spec.identity.speciesAttributeChoices) {
        for (const [attr, value] of Object.entries(spec.identity.speciesAttributeChoices)) {
          if (value !== undefined && value !== 0) {
            speciesPreMods.push({
              kind: 'attribute',
              attribute: attr as RiseAttribute,
              value,
              sourceKey: `species:${speciesDef.id}:attributeChoices`,
            });
          }
        }
      }
      // Winged Agility+ (Harpy rank 3+) replaces the base +2 Armor bonus with +3 rather than stacking.
      const hasWingedAgilityPlus =
        speciesDef.id === 'harpy' &&
        activeArchetypes.some((choice) => choice.archetype === 'Harpy' && choice.rank >= 3);
      for (const passive of speciesDef.basePassives) {
        if (
          hasWingedAgilityPlus &&
          passive.kind === 'derived_stat' &&
          passive.sourceKey === 'species:harpy:Winged Agility'
        ) {
          speciesPreMods.push({ ...passive, value: 3 });
        } else {
          speciesPreMods.push(passive);
        }
      }
      if (speciesPreMods.length > 0) {
        applyStaticPassivesToCreature(creature, speciesPreMods);
      }
    }

    let compiled: CompiledBuildIR | undefined;
    if (useCompiler) {
      compiled = compileBuildUnits({ ...extractBuildCompileInput(spec), actionMode });
      const preMods = collectPreRecalcCompiledPassives(spec, compiled);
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

    if (spec.identity.elite === true) {
      creature.addManeuver('Elite Cleanse');
    }

    for (const weapon of spec.equipment.weaponMults ?? []) {
      creature.addWeaponMult(weapon as MonsterWeapon);
    }
    for (const maneuver of spec.abilities.maneuvers) {
      // Player builds opt out of implicit Mighty Maneuver scaling; explicit augments are declared in spec.abilities.augments.
      creature.addManeuver(lookupManeuverCanonicalName(maneuver) ?? maneuver, {
        defaultScaling: false,
      });
    }
    for (const spell of spec.abilities.spells) {
      creature.addSpell(lookupSpellCanonicalName(spell) ?? spell);
    }

    if (options.creaturePassives && options.creaturePassives.length > 0) {
      applyStaticPassivesToCreature(creature, options.creaturePassives);
    }

    sheet.triggerRecalculation();

    const postMods: CreaturePassiveMod[] = [];
    if (compiled) {
      postMods.push(...collectPostRecalcCompiledPassives(spec, speciesDef, creature, compiled));
    }
    const hasSanctifiedGarb =
      compiled?.passives.some((p) => p.unitKey === 'feat_feature:Ascetic:1:3') ?? false;
    // Skip standalone barding when Sanctified Garb is present so Step 2 applies it at most once inside max().
    if (speciesDef?.usesBarding && !hasSanctifiedGarb && (creature.body_armor_defense ?? 0) > 0) {
      postMods.push({
        kind: 'derived_stat',
        stat: 'armor_defense',
        value: -1,
        sourceKey: `species:${speciesDef.id}:barding`,
      });
    }
    // Cancel negative body_armor_speed penalties via an explicit offset rather than modifying sheet_worker.ts's shared speed formula.
    if (speciesDef?.ignoresArmorSpeedPenalty && (creature.body_armor_speed ?? 0) < 0) {
      postMods.push({
        kind: 'derived_stat',
        stat: 'speed',
        value: -(creature.body_armor_speed ?? 0),
        sourceKey: `species:${speciesDef.id}:Slow and Steady:armor_offset`,
      });
    }
    const combatState = options.combatState ?? 'baseline';
    const hasBattleragerRage =
      combatState === 'in_combat' &&
      activeArchetypes.some((choice) => choice.archetype === 'Battlerager' && choice.rank >= 1);
    if (hasBattleragerRage) {
      postMods.push(
        {
          kind: 'derived_stat',
          stat: 'armor_defense',
          value: -2,
          sourceKey: 'combat_state:Battlerager:Rage',
        },
        {
          kind: 'derived_stat',
          stat: 'reflex',
          value: -2,
          sourceKey: 'combat_state:Battlerager:Rage',
        },
      );
    }
    if (postMods.length > 0) {
      applyStaticPassivesToCreature(creature, postMods);
      sheet.triggerRecalculation();
    }

    return fn({ spec, creature, diagnostics, compiled });
  } finally {
    deleteCharacterSheet(stagingId);
  }
}

export interface LoadedBuildContext {
  readonly creature: Creature;
  readonly loaded: LoadedBuild;
  readonly compiled?: CompiledBuildIR;
}

/**
 * Compiles a validated build spec on an isolated staging CharacterSheet, computes the
 * post-passive snapshot, and invokes `fn` with both `creature` and `loaded` before cleanup.
 */
export function withLoadedBuild<T>(
  spec: CharacterBuildSpec,
  options: LoadBuildOptions,
  fn: (ctx: LoadedBuildContext) => T,
): T {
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
      let augmentMetadata: AugmentRuntimeMetadata[] = [];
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
        const compiledActions = compiled.actions.flatMap((ir) =>
          expandActionIrVariants(ir, actionCtx),
        );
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
        // Rebind auto-bound strikes after passives (e.g. Weapon Focus) and material upgrades,
        // before augments so best-weapon selection and weapon-derived stats reflect both.
        snapshot = rebindUnboundStrikeActions(snapshot);
        if (compiled.augments && compiled.augments.length > 0) {
          const augmentResult = applyCompiledAugmentsToSnapshot(snapshot, spec, compiled.augments);
          snapshot = augmentResult.snapshot;
          augmentMetadata = augmentResult.metadata;
        }
      }

      if (options.snapshotPassives && options.snapshotPassives.length > 0) {
        snapshot = applySnapshotPassives(snapshot, options.snapshotPassives);
      }
      // Keep baseAccuracy/brawlingAccuracy at baseline so Rage never leaks into magical or projectile attacks.
      const combatState = options.combatState ?? 'baseline';
      const hasBattleragerRage =
        combatState === 'in_combat' &&
        spec.archetypes.some((choice) => choice.archetype === 'Battlerager' && choice.rank >= 1);
      if (hasBattleragerRage) {
        snapshot = {
          ...snapshot,
          mundaneNonProjectileAccuracy: (snapshot.mundaneNonProjectileAccuracy ?? 0) + 2,
        };
      }
      const { parityDiffs, diagnostics: parityDiagnostics } = diffSheetSnapshot(
        creature,
        spec.sheetSnapshot,
      );
      diagnostics.push(...parityDiagnostics);

      if (throwOnError) {
        assertValidBuildSpec(diagnostics, strict);
      }

      const loaded: LoadedBuild = {
        ...(compileSummary ? { compileSummary } : {}),
        ...(augmentMetadata.length > 0 ? { augmentMetadata } : {}),
        diagnostics,
        parityDiffs,
        snapshot,
        spec,
      };
      return fn({ creature, loaded, compiled });
    },
  );
}

/**
 * Compiles a validated build spec on an isolated staging CharacterSheet and snapshots it.
 */
export function loadBuildSpec(
  spec: CharacterBuildSpec,
  options: LoadBuildOptions = {},
): LoadedBuild {
  return withLoadedBuild(spec, options, ({ loaded }) => loaded);
}

/**
 * Normalizes and validates an untrusted build payload once, then delegates to `loadBuildSpec`.
 */
export function loadRawBuild(raw: unknown, options: LoadBuildOptions = {}): LoadedBuild {
  const throwOnError = options.throwOnError ?? true;
  const strict = options.strict ?? false;
  const { spec, diagnostics } = parseBuildSpec(raw);

  if (!spec) {
    assertValidBuildSpec(diagnostics, strict);
    throw new Error('Invalid build spec: validation returned no compiled spec.');
  }

  if (throwOnError) {
    assertValidBuildSpec(diagnostics, strict);
  }

  return loadBuildSpec(spec, { ...options, initialDiagnostics: diagnostics });
}
